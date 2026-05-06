// src/components/PlayerOverlay.tsx
// CP7-A Rebuild — full dark theme, captain toggle, positions chips,
// info grid, auto-save coach notes, conditional selection note
// CP7-B — lastTeam / lastPlayed wired from playerHistory (replaces "—" placeholders)

import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import type { Player, AvailabilityResponse, Availability } from '../lib/supabase'

const STATUS_STYLE_DARK: Record<string, { bg: string; color: string }> = {
  Available:   { bg: 'rgba(34,197,94,0.15)',  color: '#22c55e' },
  TBC:         { bg: 'rgba(245,158,11,0.15)', color: '#f59e0b' },
  Unavailable: { bg: 'rgba(239,68,68,0.15)',  color: '#ef4444' },
}

interface WeekAvailability {
  week: { id: string; label: string; start_date: string }
  availability: Availability | null
  overridden_by_email: string | null
  updated_at: string | null
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface PlayerOverlayProps {
  player: Player
  slot: number | null
  isCaptain: boolean
  availabilityResponse: AvailabilityResponse | null
  lastTeam: string | null    // CP7-B: from playerHistory RPC
  lastPlayed: string | null  // CP7-B: formatted "d MMM" or null
  weekLabel: string | null   // BUG-FIX-B: current week label for Availability Note heading
  onSetCaptain: (isCaptain: boolean) => void
  onClose: () => void
}

// ─── Info Cell ────────────────────────────────────────────────────────────────

function InfoCell({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <div style={{ background: '#1a1a1a', borderRadius: 10, padding: '10px 12px', flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 10, textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', letterSpacing: '0.06em', marginBottom: 4 }}>
        {label}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, color: valueColor ?? '#fff' }}>
        {value}
      </div>
    </div>
  )
}

// ─── Captain Toggle ───────────────────────────────────────────────────────────

function CaptainToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <div
      onClick={onToggle}
      style={{
        width: 44, height: 26,
        background: on ? '#0062F4' : '#333',
        borderRadius: 13, position: 'relative', cursor: 'pointer',
        transition: 'background 0.2s', flexShrink: 0,
      }}
    >
      <div style={{
        position: 'absolute',
        top: 3, left: on ? 21 : 3,
        width: 20, height: 20,
        background: '#fff', borderRadius: '50%',
        transition: 'left 0.2s',
        boxShadow: '0 1px 3px rgba(0,0,0,0.4)',
      }} />
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PlayerOverlay({
  player, slot, isCaptain, availabilityResponse, lastTeam, lastPlayed, weekLabel, onSetCaptain, onClose,
}: PlayerOverlayProps) {
  const { activeClubId } = useAuth()
  const [captainState, setCaptainState] = useState(isCaptain)
  const [coachNotes, setCoachNotes] = useState(player.notes ?? '')
  const [notesSaveStatus, setNotesSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Training attendance for the active week
  const [trainingAttended, setTrainingAttended] = useState<number | null>(null)
  const [trainingTotal, setTrainingTotal] = useState<number | null>(null)
  const [totalCaps, setTotalCaps] = useState<number | null>(null)

  // Upcoming availability
  const [upcomingAvailability, setUpcomingAvailability] = useState<WeekAvailability[]>([])
  const [upcomingLoading, setUpcomingLoading] = useState(false)

  // Lock body scroll while overlay is open
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  // Sync when player changes
  useEffect(() => {
    setCaptainState(isCaptain)
    setCoachNotes(player.notes ?? '')
    setNotesSaveStatus('idle')
  }, [player.id, isCaptain, player.notes])

  // Fetch training attendance for active week
  useEffect(() => {
    let cancelled = false
    setTrainingAttended(null)
    setTrainingTotal(null)

    async function fetchTraining() {
      const today = new Date().toISOString().split('T')[0]
      const { data: weekData } = await supabase
        .from('weeks')
        .select('id')
        .gte('end_date', today)
        .eq('status', 'Open')
        .order('start_date', { ascending: true })
        .limit(1)
        .single()

      if (!weekData || cancelled) return

      const [attRes, settingsRes] = await Promise.all([
        supabase
          .from('training_attendance')
          .select('attended')
          .eq('player_id', player.id)
          .eq('week_id', weekData.id),
        supabase
          .from('club_settings')
          .select('training_days')
          .limit(1)
          .single(),
      ])

      if (cancelled) return

      if (!attRes.error && attRes.data) {
        setTrainingAttended(attRes.data.filter((r: { attended: boolean }) => r.attended).length)
      }
      if (!settingsRes.error && settingsRes.data?.training_days) {
        const days = settingsRes.data.training_days as { id: string }[]
        setTrainingTotal(days.length)
      }
    }

    fetchTraining()
    return () => { cancelled = true }
  }, [player.id])

  useEffect(() => {
    let cancelled = false
    setTotalCaps(null)
    supabase.rpc('calculate_player_caps', { p_player_id: player.id })
      .then(
        ({ data }) => { if (!cancelled && data !== null) setTotalCaps(data) },
        (err: unknown) => console.error('Failed to fetch caps:', err)
      )
    return () => { cancelled = true }
  }, [player.id])

  useEffect(() => {
    let cancelled = false
    setUpcomingLoading(true)
    setUpcomingAvailability([])

    async function fetchUpcoming() {
      const clubId = player.club_id ?? activeClubId
      if (!clubId) { setUpcomingLoading(false); return }
      const today = new Date().toISOString().split('T')[0]

      const [weeksRes, responsesRes] = await Promise.all([
        supabase
          .from('weeks')
          .select('id, label, start_date')
          .eq('club_id', clubId)
          .eq('status', 'Open')
          .gte('end_date', today)
          .order('start_date', { ascending: true }),
        supabase
          .from('availability_responses')
          .select('week_id, availability, overridden_by_email, updated_at')
          .eq('player_id', player.id),
      ])

      if (cancelled) return

      const weeks = (weeksRes.data ?? []) as { id: string; label: string; start_date: string }[]
      const resps = (responsesRes.data ?? []) as {
        week_id: string
        availability: Availability
        overridden_by_email: string | null
        updated_at: string | null
      }[]
      const respMap = Object.fromEntries(resps.map(r => [r.week_id, r]))

      setUpcomingAvailability(weeks.map(w => ({
        week: w,
        availability: respMap[w.id]?.availability ?? null,
        overridden_by_email: respMap[w.id]?.overridden_by_email ?? null,
        updated_at: respMap[w.id]?.updated_at ?? null,
      })))
      setUpcomingLoading(false)
    }

    fetchUpcoming()
    return () => { cancelled = true }
  }, [player.id, player.club_id, activeClubId])

  async function overrideAvailability(weekId: string, newAvailability: Availability) {
    const { data: { session } } = await supabase.auth.getSession()
    const user = session?.user ?? null
    const now = new Date().toISOString()
    const clubId = player.club_id ?? activeClubId ?? ''

    setUpcomingAvailability(prev => prev.map(wa =>
      wa.week.id === weekId
        ? { ...wa, availability: newAvailability, overridden_by_email: user?.email ?? null, updated_at: now }
        : wa
    ))

    await supabase
      .from('availability_responses')
      .upsert(
        {
          player_id: player.id,
          week_id: weekId,
          club_id: clubId,
          availability: newAvailability,
          overridden_by: user?.id ?? null,
          overridden_by_email: user?.email ?? null,
          updated_at: now,
        },
        { onConflict: 'player_id,week_id' }
      )
  }

  // Debounced save for coach notes
  const saveNotes = useCallback(async (value: string) => {
    if (!activeClubId) {
      console.error('saveNotes aborted: no active club ID')
      setNotesSaveStatus('error')
      return
    }
    const { error } = await supabase
      .from('players')
      .update({ notes: value.trim() || null, club_id: activeClubId })
      .eq('id', player.id)
      .eq('club_id', activeClubId)

    if (!error) {
      setNotesSaveStatus('saved')
      setTimeout(() => setNotesSaveStatus('idle'), 1800)
    } else {
      setNotesSaveStatus('error')
    }
  }, [player.id, activeClubId])

  function handleNotesInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value
    setCoachNotes(val)
    setNotesSaveStatus('idle')
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => saveNotes(val), 800)
  }

  useEffect(() => {
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [])

  function handleCaptainToggle() {
    const newVal = !captainState
    setCaptainState(newVal)
    onSetCaptain(newVal)
  }

  // Availability display
  const av = availabilityResponse?.availability ?? null
  const avLabel = av === 'Available' ? 'Available' : av === 'TBC' ? 'TBC' : '—'
  const avColor = av === 'Available' ? '#22c55e' : av === 'TBC' ? '#f59e0b' : undefined

  // Positions
  const primaryPos = player.primary_position ?? null
  const secondaryPos = player.secondary_positions ?? []
  const allPositions = primaryPos
    ? [primaryPos, ...secondaryPos.filter(p => p !== primaryPos)]
    : secondaryPos

  // Selection note (availability_note from player's submission)
  const selectionNote = availabilityResponse?.availability_note ?? null

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 50, touchAction: 'none' }}
      />

      {/* Sheet */}
      <div style={{
        position: 'fixed', bottom: 0, left: 0, right: 0,
        zIndex: 51,
        background: '#111',
        borderRadius: '16px 16px 0 0',
        maxHeight: '88vh',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        WebkitOverflowScrolling: 'touch',
        touchAction: 'pan-y',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}>
        {/* Drag pill */}
        <div style={{ width: 36, height: 4, background: '#333', borderRadius: 2, margin: '12px auto 0' }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '16px 16px 12px' }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
              {player.name}
              {selectionNote && selectionNote.trim().length > 0 && (
                <span title={selectionNote.trim()} style={{ fontSize: 16, cursor: 'default', flexShrink: 0, lineHeight: 1 }}>💬</span>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.38)', marginTop: 2 }}>
              {primaryPos ?? 'Unspecified'}{slot ? ` · Slot ${slot}` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 28, height: 28, borderRadius: '50%', background: '#222', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >✕</button>
        </div>

        {/* Body */}
        <div style={{ padding: '0 16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Section 1 — Captain toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #1a1a1a' }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Captain</span>
            <CaptainToggle on={captainState} onToggle={handleCaptainToggle} />
          </div>

          {/* Section 2 — Info grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <InfoCell label="Last Team"   value={lastTeam   ?? '—'} />
            <InfoCell label="Last Played" value={lastPlayed ?? '—'} />
            <InfoCell label="Availability" value={avLabel} valueColor={avColor} />
            <InfoCell
              label="Training"
              value={trainingAttended !== null && trainingTotal !== null
                ? `${trainingAttended} / ${trainingTotal}`
                : '—'}
            />
            <InfoCell
              label="Total Caps"
              value={totalCaps !== null ? totalCaps.toString() : (player.total_caps ?? 0).toString()}
            />
          </div>

          {/* Section 3 — Positions */}
          {allPositions.length > 0 && (
            <div>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', letterSpacing: '0.06em', marginBottom: 8, fontWeight: 600 }}>
                Positions
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {allPositions.map((pos, i) => (
                  <span
                    key={pos}
                    style={{
                      padding: '5px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                      background: i === 0 ? 'rgba(0,98,244,0.15)' : '#1a1a1a',
                      border: i === 0 ? '1px solid rgba(0,98,244,0.35)' : '1px solid #2a2a2a',
                      color: i === 0 ? '#0062F4' : 'rgba(255,255,255,0.7)',
                    }}
                  >
                    {pos}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Section 4 — Coach Notes (auto-save debounced) */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', letterSpacing: '0.06em', fontWeight: 600 }}>
                Coach Notes
              </div>
              {notesSaveStatus === 'saved' && (
                <span style={{ fontSize: 11, fontWeight: 700, color: '#22c55e' }}>✓ Saved</span>
              )}
              {notesSaveStatus === 'error' && (
                <span style={{ fontSize: 11, color: '#ef4444' }}>Save failed</span>
              )}
            </div>
            <textarea
              value={coachNotes}
              onChange={handleNotesInput}
              placeholder="Add a note…"
              style={{
                width: '100%', boxSizing: 'border-box',
                background: '#1a1a1a',
                border: '1px solid #2a2a2a',
                borderRadius: 10, padding: '10px 12px',
                fontSize: 14, color: '#fff', resize: 'vertical',
                outline: 'none', fontFamily: 'inherit', lineHeight: 1.5,
                minHeight: 72,
                transition: 'border-color 0.15s',
              }}
              onFocus={e => (e.target.style.borderColor = 'rgba(0,98,244,0.5)')}
              onBlur={e => (e.target.style.borderColor = '#2a2a2a')}
            />
          </div>

          {/* Section 5 — Availability Note (amber callout, conditional, read-only) */}
          {selectionNote && selectionNote.trim().length > 0 && (
            <div style={{ background: '#FEF9C3', borderRadius: 10, borderLeft: '3px solid #EAB308', padding: '10px 12px' }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#92400E', marginBottom: 4 }}>
                Availability Note{weekLabel ? ` — Week of ${weekLabel}` : ''}
              </div>
              <div style={{ fontSize: 13, color: '#78350F', lineHeight: 1.5 }}>
                {selectionNote}
              </div>
            </div>
          )}

          {/* Section 6 — Upcoming Availability overrides */}
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', letterSpacing: '0.06em', marginBottom: 8, fontWeight: 600 }}>
              Upcoming Availability
            </div>
            {upcomingLoading ? (
              <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 13 }}>Loading…</div>
            ) : upcomingAvailability.length === 0 ? (
              <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 13 }}>No open weeks</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {upcomingAvailability.map(({ week, availability, overridden_by_email, updated_at }) => {
                  const s = availability ? STATUS_STYLE_DARK[availability] : null
                  const auditText = overridden_by_email
                    ? `Updated by ${overridden_by_email}`
                    : availability ? 'Submitted by Player' : null

                  return (
                    <div key={week.id} style={{ background: '#1a1a1a', borderRadius: 10, padding: '10px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>{week.label}</div>
                          {auditText && (
                            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 2 }}>{auditText}</div>
                          )}
                        </div>
                        {s && (
                          <span style={{
                            padding: '2px 8px', borderRadius: 5,
                            background: s.bg, color: s.color,
                            fontSize: 11, fontWeight: 600,
                          }}>
                            {availability}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {(['Available', 'TBC', 'Unavailable'] as const).map(status => {
                          const btn = STATUS_STYLE_DARK[status]
                          const isActive = availability === status
                          return (
                            <button
                              key={status}
                              onClick={() => overrideAvailability(week.id, status)}
                              style={{
                                flex: 1, padding: '6px 2px',
                                borderRadius: 8,
                                border: isActive ? 'none' : '1px solid #2a2a2a',
                                background: isActive ? btn.bg : '#111',
                                color: isActive ? btn.color : 'rgba(255,255,255,0.5)',
                                fontSize: 11, fontWeight: 600, cursor: 'pointer',
                              }}
                            >
                              {status}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

        </div>
      </div>
    </>
  )
}
