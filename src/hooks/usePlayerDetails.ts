// Client-side aggregation (MVP). TODO: RPC migration for scaling.
import { useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { PlayerStatus } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export interface PlayerStats {
  tries: number
  conversions: number
  penalties: number
  dropGoals: number
  yellowCards: number
  redCards: number
  dotd: number
  mvpPoints: number
  totalPoints: number | null
  kickingPercentage: number | null
}

export interface PlayerCRMPatch {
  historical_caps?: number
  court_fines?: string | null
  status?: PlayerStatus
}

export function usePlayerDetails() {
  const { activeClubId } = useAuth()

  const fetchPlayerStats = useCallback(async (playerId: string): Promise<PlayerStats> => {
    if (!activeClubId) {
      console.error('activeClubId is null - cannot fetch player stats')
      return { tries: 0, conversions: 0, penalties: 0, dropGoals: 0, yellowCards: 0, redCards: 0, dotd: 0, mvpPoints: 0, totalPoints: null, kickingPercentage: null }
    }
    const { data, error } = await supabase
      .from('match_events')
      .select('event_type, points')
      .eq('player_id', playerId)
      .eq('club_id', activeClubId)

    if (error) throw new Error(error.message)

    const stats: PlayerStats = {
      tries: 0, conversions: 0, penalties: 0, dropGoals: 0,
      yellowCards: 0, redCards: 0, dotd: 0, mvpPoints: 0,
      totalPoints: null, kickingPercentage: null,
    }

    let kickMakes = 0
    let kickTotal = 0

    for (const event of (data ?? [])) {
      switch (event.event_type) {
        case 'try':              stats.tries++;                                  break
        case 'conversion':       stats.conversions++; kickMakes++; kickTotal++;  break
        case 'penalty':          stats.penalties++;   kickMakes++; kickTotal++;  break
        case 'drop_goal':        stats.dropGoals++;                              break
        case 'yellow_card':      stats.yellowCards++;                            break
        case 'red_card':         stats.redCards++;                               break
        case 'dotd':             stats.dotd++;                                   break
        case 'Conversion Miss':  kickTotal++;                                    break
        case 'Penalty Miss':     kickTotal++;                                    break
        case 'mvp_3':
        case 'mvp_2':
        case 'mvp_1':            stats.mvpPoints += (event.points ?? 0);         break
      }
    }

    const pts = (stats.tries * 5) + (stats.conversions * 2) + (stats.penalties * 3) + (stats.dropGoals * 3)
    stats.totalPoints = pts > 0 ? pts : null
    stats.kickingPercentage = kickTotal > 0 ? Math.round((kickMakes / kickTotal) * 100) : null

    return stats
  }, [activeClubId])

  const fetchKickingPercentage = useCallback(async (playerId: string): Promise<number | null> => {
    if (!activeClubId) {
      console.error('activeClubId is null - cannot fetch kicking percentage')
      return null
    }
    const { data, error } = await supabase
      .from('match_events')
      .select('event_type')
      .eq('player_id', playerId)
      .eq('club_id', activeClubId)

    if (error) throw new Error(error.message)

    let makes = 0
    let total = 0

    for (const event of (data ?? [])) {
      if (event.event_type === 'conversion' || event.event_type === 'penalty') {
        makes++
        total++
      } else if (event.event_type === 'Conversion Miss' || event.event_type === 'Penalty Miss') {
        total++
      }
    }

    if (total > 0) {
      return Math.round((makes / total) * 100)
    } else {
      return null
    }
  }, [activeClubId])

  // Invalidate usePlayers cache: caller must invoke refetch() on the parent after this resolves
  const updatePlayerCRM = useCallback(async (playerId: string, patch: PlayerCRMPatch): Promise<void> => {
    if (!activeClubId) {
      throw new Error('No active club')
    }
    const { error } = await supabase
      .from('players')
      .update({ ...patch, club_id: activeClubId })
      .eq('id', playerId)
      .eq('club_id', activeClubId)

    if (error) throw new Error(error.message)
  }, [activeClubId])

  return { fetchPlayerStats, fetchKickingPercentage, updatePlayerCRM }
}
