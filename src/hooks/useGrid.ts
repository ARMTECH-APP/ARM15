import { useEffect, useState, useCallback, useMemo } from 'react'
import { supabase, AvailabilityResponse, Availability, Position, SelectionLookup } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export interface AuditInfo {
  overridden_by: string | null
  overridden_by_email: string | null
  updated_at: string | null
}

export type AuditMatrix = Record<string, Record<string, AuditInfo | null>>

export interface GridPlayer {
  id: string
  name: string
  primary_position: Position | null
}

export interface GridWeek {
  id: string
  label: string
  start_date: string
  end_date: string
  availability_link_token: string
}

// 2D lookup: availabilityMatrix[playerId][weekId] = Availability | null
export type AvailabilityMatrix = Record<string, Record<string, Availability | null>>

// 2D lookup: noteMatrix[playerId][weekId] = availability_note | null
export type NoteMatrix = Record<string, Record<string, string | null>>

interface SelectionRow {
  week_id: string
  player_order: (string | null)[]
}

export interface UseGridResult {
  players: GridPlayer[]
  weeks: GridWeek[]
  matrix: AvailabilityMatrix
  noteMatrix: NoteMatrix
  auditMatrix: AuditMatrix
  selectionLookup: SelectionLookup
  loading: boolean
  error: string | null
  refetch: () => void
  updateAvailability: (playerId: string, weekId: string, availability: Availability) => Promise<void>
}

export function useGrid(): UseGridResult {
  const { activeClubId } = useAuth()
  const [players, setPlayers] = useState<GridPlayer[]>([])
  const [weeks, setWeeks] = useState<GridWeek[]>([])
  const [responses, setResponses] = useState<AvailabilityResponse[]>([])
  const [selectionRows, setSelectionRows] = useState<SelectionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchAll = useCallback(async (sig?: { cancelled: boolean }) => {
    if (!activeClubId) {
      setPlayers([])
      setWeeks([])
      setResponses([])
      setSelectionRows([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)

    const today = new Date().toISOString().split('T')[0]

    const [playersRes, weeksRes] = await Promise.all([
      supabase
        .from('players')
        .select('id, name, primary_position')
        .eq('club_id', activeClubId)
        .in('status', ['Active', 'Injured', 'Unavailable'])
        .order('name', { ascending: true }),
      supabase
        .from('weeks')
        .select('id, label, start_date, end_date, availability_link_token')
        .eq('club_id', activeClubId)
        .gte('end_date', today)
        .eq('status', 'Open')
        .order('start_date', { ascending: true }),
    ])

    if (sig?.cancelled) return
    if (playersRes.error) {
      setError(playersRes.error.message)
      setLoading(false)
      return
    }
    if (weeksRes.error) {
      setError(weeksRes.error.message)
      setLoading(false)
      return
    }

    const fetchedPlayers = (playersRes.data ?? []) as GridPlayer[]
    const fetchedWeeks = (weeksRes.data ?? []) as GridWeek[]

    setPlayers(fetchedPlayers)
    setWeeks(fetchedWeeks)

    if (fetchedPlayers.length === 0 || fetchedWeeks.length === 0) {
      setResponses([])
      setSelectionRows([])
      setLoading(false)
      return
    }

    const playerIds = fetchedPlayers.map(p => p.id)
    const weekIds = fetchedWeeks.map(w => w.id)

    const [respResult, selectionsResult] = await Promise.all([
      supabase
        .from('availability_responses')
        .select('player_id, week_id, availability, availability_note, overridden_by, overridden_by_email, updated_at')
        .in('player_id', Array.isArray(playerIds) ? playerIds : [])
        .in('week_id', Array.isArray(weekIds) ? weekIds : [])
        .order('created_at', { ascending: true }),
      supabase
        .from('team_selections')
        .select('week_id, player_order')
        .in('week_id', Array.isArray(weekIds) ? weekIds : []),
    ])

    if (sig?.cancelled) return
    if (respResult.error) {
      setError(respResult.error.message)
      setLoading(false)
      return
    }

    setResponses((respResult.data ?? []) as AvailabilityResponse[])
    setSelectionRows((selectionsResult.data ?? []) as SelectionRow[])
    setLoading(false)
  }, [activeClubId])

  useEffect(() => {
    const sig = { cancelled: false }
    fetchAll(sig)
    return () => { sig.cancelled = true }
  }, [fetchAll])

  // Build 2D dictionary: matrix[playerId][weekId] = Availability | null
  const matrix = useMemo<AvailabilityMatrix>(() => {
    const m: AvailabilityMatrix = {}
    for (const r of responses) {
      if (!m[r.player_id]) m[r.player_id] = {}
      m[r.player_id][r.week_id] = r.availability
    }
    return m
  }, [responses])

  const noteMatrix = useMemo<NoteMatrix>(() => {
    const m: NoteMatrix = {}
    for (const r of responses) {
      if (!m[r.player_id]) m[r.player_id] = {}
      m[r.player_id][r.week_id] = r.availability_note ?? null
    }
    return m
  }, [responses])

  const auditMatrix = useMemo<AuditMatrix>(() => {
    const m: AuditMatrix = {}
    for (const r of responses) {
      if (!m[r.player_id]) m[r.player_id] = {}
      m[r.player_id][r.week_id] = {
        overridden_by: r.overridden_by ?? null,
        overridden_by_email: r.overridden_by_email ?? null,
        updated_at: r.updated_at ?? null,
      }
    }
    return m
  }, [responses])

  const selectionLookup = useMemo<SelectionLookup>(() => {
    const lookup: SelectionLookup = {}
    for (const sel of selectionRows) {
      if (!lookup[sel.week_id]) lookup[sel.week_id] = new Set()
      for (const pid of sel.player_order ?? []) {
        if (pid !== null) lookup[sel.week_id].add(pid)
      }
    }
    return lookup
  }, [selectionRows])

  const updateAvailability = useCallback(async (playerId: string, weekId: string, availability: Availability) => {
    if (!activeClubId) return
    const { data: { session } } = await supabase.auth.getSession()
    const user = session?.user ?? null
    const now = new Date().toISOString()

    setResponses(prev => {
      const existing = prev.find(r => r.player_id === playerId && r.week_id === weekId)
      if (existing) {
        return prev.map(r =>
          r.player_id === playerId && r.week_id === weekId
            ? { ...r, availability, overridden_by: user?.id ?? null, overridden_by_email: user?.email ?? null, updated_at: now }
            : r
        )
      }
      return [...prev, {
        id: `temp-${playerId}-${weekId}`,
        club_id: activeClubId,
        week_id: weekId,
        player_id: playerId,
        availability,
        submitted_primary_position: null,
        submitted_secondary_positions: [],
        availability_note: null,
        overridden_by: user?.id ?? null,
        overridden_by_email: user?.email ?? null,
        updated_at: now,
        created_at: now,
      }]
    })

    await supabase
      .from('availability_responses')
      .upsert(
        {
          player_id: playerId,
          week_id: weekId,
          club_id: activeClubId,
          availability,
          overridden_by: user?.id ?? null,
          overridden_by_email: user?.email ?? null,
          updated_at: now,
        },
        { onConflict: 'player_id,week_id' }
      )
  }, [activeClubId])

  return { players, weeks, matrix, noteMatrix, auditMatrix, selectionLookup, loading, error, refetch: fetchAll, updateAvailability }
}
