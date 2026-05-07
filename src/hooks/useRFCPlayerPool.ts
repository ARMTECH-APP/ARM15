// src/hooks/useRFCPlayerPool.ts
// Phase 17.5 — Fetches all players across RDO-managed clubs via RPC
// Phase 17.8 — Also fetches club settings player types for dynamic filter options
// Phase 20.2.0 — Upgraded to Regional Data Fetcher with availability matrix
// Phase 20.2.1 — Deduplication fix, audit fields, refetch trigger

import { useEffect, useState, useMemo, useCallback } from 'react'
import { supabase, type PlayerPoolRow, type Week, type AvailabilityResponse } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export interface DateWindow {
  index: number
  monday: Date
  sunday: Date
  label: string
}

export type CellStatus = 'Available' | 'TBC' | 'Unavailable' | 'No Response' | 'No Game'

export interface MatrixCell {
  status: CellStatus
  weekId?: string
  note?: string
  overriddenByEmail?: string
  updatedAt?: string
}

export type AvailabilityMatrix = Record<string, Record<number, MatrixCell>>

function getDateWindows(): DateWindow[] {
  const now = new Date()
  const day = now.getDay()
  const daysToMonday = day === 0 ? -6 : 1 - day
  const baseMonday = new Date(now)
  baseMonday.setDate(now.getDate() + daysToMonday)
  baseMonday.setHours(0, 0, 0, 0)

  return Array.from({ length: 4 }, (_, i) => {
    const mon = new Date(baseMonday)
    mon.setDate(baseMonday.getDate() + i * 7)
    const sun = new Date(mon)
    sun.setDate(mon.getDate() + 6)
    sun.setHours(23, 59, 59, 999)
    const sat = new Date(mon)
    sat.setDate(mon.getDate() + 5)
    const label = sat.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    return { index: i, monday: mon, sunday: sun, label: `Sat ${label}` }
  })
}

export function useRFCPlayerPool() {
  const { user, role } = useAuth()
  const [data, setData] = useState<PlayerPoolRow[]>([])
  const [playerTypeOptions, setPlayerTypeOptions] = useState<string[]>([])
  const [weeks, setWeeks] = useState<Week[]>([])
  const [responses, setResponses] = useState<AvailabilityResponse[]>([])
  const [draftMap, setDraftMap] = useState<Record<string, boolean>>({})
  const [clubIds, setClubIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [fetchKey, setFetchKey] = useState(0)

  const refetch = useCallback(() => setFetchKey(k => k + 1), [])

  const windows = useMemo(() => getDateWindows(), [])

  useEffect(() => {
    if (role !== 'rdo' || !user) {
      setData([])
      setPlayerTypeOptions([])
      setWeeks([])
      setResponses([])
      setDraftMap({})
      setClubIds([])
      setLoading(false)
      return
    }

    let ignore = false
    const userId = user.id

    async function fetchPlayerPool() {
      setLoading(true)
      setError(null)

      try {
        const [poolResult, clubAccessResult] = await Promise.all([
          supabase.rpc('get_rfc_player_pool'),
          supabase.from('rdo_club_access').select('club_id').eq('user_id', userId),
        ])

        if (ignore) return
        if (poolResult.error) throw new Error(poolResult.error.message)
        if (clubAccessResult.error) throw new Error(clubAccessResult.error.message)

        // Deduplicate by player_id — RPC left-join on responses produces one row per response
        const seen = new Map<string, PlayerPoolRow>()
        ;((poolResult.data as PlayerPoolRow[]) ?? []).forEach(row => {
          if (!seen.has(row.player_id)) seen.set(row.player_id, row)
        })
        const poolData = [...seen.values()]

        const ids = (clubAccessResult.data ?? []).map(r => r.club_id)

        setData(poolData)
        setClubIds(ids)

        if (ids.length === 0) {
          if (!ignore) setLoading(false)
          return
        }

        const [settingsResult, weeksResult] = await Promise.all([
          supabase.from('club_settings').select('player_types').in('club_id', ids),
          supabase.from('weeks').select('*').in('club_id', ids).eq('status', 'Open'),
        ])

        if (ignore) return
        if (weeksResult.error) throw new Error(weeksResult.error.message)

        const fetchedWeeks = (weeksResult.data as Week[]) ?? []
        setWeeks(fetchedWeeks)

        if (settingsResult.data) {
          const allTypes = [...new Set(settingsResult.data.flatMap(s => (s.player_types as string[]) ?? []))]
          if (!ignore) setPlayerTypeOptions(allTypes.sort())
        }

        const weekIds = fetchedWeeks.map(w => w.id)
        if (weekIds.length > 0) {
          const [responsesResult, selectionsResult] = await Promise.all([
            supabase.from('availability_responses').select('*').in('week_id', weekIds),
            supabase.from('team_selections').select('player_order').in('week_id', weekIds),
          ])

          if (ignore) return
          if (responsesResult.error) throw new Error(responsesResult.error.message)

          setResponses((responsesResult.data as AvailabilityResponse[]) ?? [])

          if (selectionsResult.data) {
            const drafted = new Set<string>()
            selectionsResult.data.forEach(sel => {
              ;(sel.player_order as (string | null)[]).forEach(id => { if (id) drafted.add(id) })
            })
            if (!ignore) setDraftMap(Object.fromEntries([...drafted].map(id => [id, true])))
          }
        }

        if (!ignore) setLoading(false)
      } catch (err) {
        if (!ignore) {
          setError(err instanceof Error ? err.message : 'Failed to fetch player pool')
          setLoading(false)
        }
      }
    }

    fetchPlayerPool()
    return () => { ignore = true }
  }, [user, role, fetchKey])

  const availabilityMatrix = useMemo<AvailabilityMatrix>(() => {
    const clubWindowWeek: Record<string, Record<number, Week>> = {}
    for (const week of weeks) {
      const cid = week.club_id!
      if (!clubWindowWeek[cid]) clubWindowWeek[cid] = {}
      for (const win of windows) {
        const weekStart = new Date(week.start_date)
        const weekEnd = new Date(week.end_date)
        if (weekStart <= win.sunday && weekEnd >= win.monday) {
          clubWindowWeek[cid][win.index] = week
        }
      }
    }

    // Keep only the latest response per player per week
    const respMap: Record<string, AvailabilityResponse> = {}
    for (const r of responses) {
      const key = `${r.week_id}:${r.player_id}`
      const existing = respMap[key]
      if (!existing || new Date(r.updated_at) > new Date(existing.updated_at)) {
        respMap[key] = r
      }
    }

    const matrix: AvailabilityMatrix = {}
    for (const player of data) {
      matrix[player.player_id] = {}
      for (const win of windows) {
        const week = clubWindowWeek[player.club_id]?.[win.index]
        if (!week) {
          matrix[player.player_id][win.index] = { status: 'No Game' }
        } else {
          const resp = respMap[`${week.id}:${player.player_id}`]
          matrix[player.player_id][win.index] = resp
            ? {
                status: resp.availability as CellStatus,
                weekId: week.id,
                note: resp.availability_note ?? undefined,
                overriddenByEmail: resp.overridden_by_email ?? undefined,
                updatedAt: resp.updated_at,
              }
            : { status: 'No Response', weekId: week.id }
        }
      }
    }
    return matrix
  }, [data, weeks, responses, windows])

  return {
    data,
    loading,
    error,
    playerTypeOptions,
    clubIds,
    windows,
    weeks,
    availabilityMatrix,
    draftMap,
    refetch,
  }
}
