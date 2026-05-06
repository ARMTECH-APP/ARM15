// src/hooks/useRDOReadiness.ts
// Phase 17.4 — Aggregated club readiness data for RDO dashboard

import { useEffect, useState } from 'react'
import { supabase, type ClubReadiness, type SelectionStatus } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export function useRDOReadiness() {
  const { user, role } = useAuth()
  const [data, setData] = useState<ClubReadiness[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (role !== 'rdo' || !user) {
      setData([])
      setLoading(false)
      return
    }

    let ignore = false
    const userId = user.id

    async function fetchReadinessData() {
      setLoading(true)
      setError(null)

      // 1. Get clubs the RDO manages
      const { data: accessData, error: accessErr } = await supabase
        .from('rdo_club_access')
        .select(`club_id, clubs(id, name, club_settings(logo_url))`)
        .eq('user_id', userId)

      if (ignore) return

      if (accessErr || !accessData) {
        setError(accessErr?.message ?? 'Failed to load clubs')
        setLoading(false)
        return
      }

      const clubIds = accessData.map(r => r.club_id)
      if (clubIds.length === 0) {
        setData([])
        setLoading(false)
        return
      }

      // 2. Fetch active players (roster size) and open weeks in parallel
      const [playersRes, weeksRes] = await Promise.all([
        supabase
          .from('players')
          .select('id, club_id')
          .in('club_id', clubIds)
          .eq('status', 'Active'),
        supabase
          .from('weeks')
          .select(`id, club_id, start_date, availability_responses(availability), team_selections(player_order)`)
          .in('club_id', clubIds)
          .eq('status', 'Open'),
      ])

      if (ignore) return

      const activePlayers = playersRes.data ?? []
      const openWeeks = weeksRes.data ?? []

      const readiness: ClubReadiness[] = accessData
        .map(entry => {
          const club = entry.clubs as unknown as { id: string; name: string; club_settings: Array<{ logo_url: string | null }> } | null
          if (!club) return null

          const rosterSize = activePlayers.filter(p => p.club_id === entry.club_id).length

          const clubWeeks = openWeeks
            .filter(w => w.club_id === entry.club_id)
            .sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
          const currentWeek = clubWeeks[0] ?? null

          const availCount = (currentWeek?.availability_responses ?? [])
            .filter((r: { availability: string }) => r.availability === 'Available').length
          const availabilityPercent = rosterSize > 0 ? Math.round((availCount / rosterSize) * 100) : 0

          const hasSelections = (currentWeek?.team_selections ?? [])
            .some((ts: { player_order: unknown[] }) => (ts.player_order ?? []).length > 0)

          const selectionStatus: SelectionStatus = !currentWeek
            ? 'missing'
            : hasSelections ? 'locked' : 'draft'

          return {
            clubId: entry.club_id,
            clubName: club.name,
            logoUrl: club.club_settings?.[0]?.logo_url ?? null,
            rosterSize,
            availabilityPercent,
            selectionStatus,
            currentWeekId: currentWeek?.id ?? null,
          } as ClubReadiness
        })
        .filter((r): r is ClubReadiness => r !== null)
        .sort((a, b) => a.clubName.localeCompare(b.clubName))

      setData(readiness)
      setLoading(false)
    }

    fetchReadinessData()

    return () => {
      ignore = true
    }
  }, [user, role])

  return { data, loading, error }
}
