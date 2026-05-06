// src/pages/Grid.tsx
// Phase 20.1.7 — Master Availability Grid Enhancements

import { useState, useMemo, useEffect } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Player, Position, Availability } from '../lib/supabase'
import { useGrid } from '../hooks/useGrid'
import PlayerFormSheet from '../components/PlayerFormSheet'

const FORWARDS: Position[] = ['Prop', 'Hooker', 'Lock', 'Flanker', 'Number 8']
const BACKS: Position[] = ['Scrum-half', 'Fly-half', 'Centre', 'Wing', 'Fullback']

type PosFilter = 'all' | 'forwards' | 'backs'

const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  Available:   { bg: '#DCFCE7', color: '#15803D' },
  TBC:         { bg: '#FEF3C7', color: '#B45309' },
  Unavailable: { bg: '#FEE2E2', color: '#B91C1C' },
}

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number)
  const d = new Date(year, month - 1, day)
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

function formatAuditTime(isoStr: string): string {
  const d = new Date(isoStr)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${min}`
}


export default function Grid() {
  const { players, weeks, matrix, noteMatrix, auditMatrix, selectionLookup, loading, error, refetch, updateAvailability } = useGrid()

  const [posFilter, setPosFilter] = useState<PosFilter>('all')
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [profilePlayer, setProfilePlayer] = useState<Player | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [overrideTarget, setOverrideTarget] = useState<{ playerId: string; playerName: string; weekId: string; weekLabel: string } | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportWeekId, setExportWeekId] = useState<string>('')
  const [exportSelected, setExportSelected] = useState<Set<string>>(new Set())
  const [exportCopied, setExportCopied] = useState(false)

  const visiblePlayers = useMemo(() => {
    if (posFilter === 'all') return players
    const group = posFilter === 'forwards' ? FORWARDS : BACKS
    return players.filter(p => p.primary_position !== null && group.includes(p.primary_position as Position))
  }, [players, posFilter])

  const exportMissing = useMemo(() => {
    if (!exportWeekId) return []
    return visiblePlayers.filter(p => !matrix[p.id]?.[exportWeekId])
  }, [exportWeekId, visiblePlayers, matrix])

  useEffect(() => {
    setExportSelected(new Set(exportMissing.map(p => p.id)))
  }, [exportMissing])

  useEffect(() => {
    document.body.style.overflow = overrideTarget ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [overrideTarget])

  async function openProfile(playerId: string) {
    setSelectedPlayerId(playerId)
    setProfileLoading(true)
    setProfilePlayer(null)
    const { data } = await supabase.from('players').select('*').eq('id', playerId).single()
    setProfilePlayer((data as Player) ?? null)
    setProfileLoading(false)
  }

  function closeProfile() {
    setSelectedPlayerId(null)
    setProfilePlayer(null)
    setProfileLoading(false)
  }

  function openOverride(playerId: string, playerName: string, weekId: string, weekLabel: string) {
    setOverrideTarget({ playerId, playerName, weekId, weekLabel })
  }

  function closeOverride() {
    setOverrideTarget(null)
    refetch()
  }

  function handleStatusOverride(status: Availability) {
    if (!overrideTarget) return
    updateAvailability(overrideTarget.playerId, overrideTarget.weekId, status)
    setOverrideTarget(null)
  }

  function openExport() {
    const week = weeks[0]
    if (!week) return
    setExportWeekId(week.id)
    setExportOpen(true)
    setExportCopied(false)
  }

  function toggleExportPlayer(playerId: string) {
    setExportSelected(prev => {
      const next = new Set(prev)
      if (next.has(playerId)) {
        next.delete(playerId)
      } else {
        next.add(playerId)
      }
      return next
    })
  }

  async function copyExport() {
    const selectedWeek = weeks.find(w => w.id === exportWeekId)
    const checkedNames = exportMissing
      .filter(p => exportSelected.has(p.id))
      .map(p => p.name)
    const bulletList = checkedNames.map(n => `- ${n}`).join('\n')
    const link = selectedWeek?.availability_link_token
      ? `${window.location.origin}/availability/${selectedWeek.availability_link_token}`
      : window.location.origin
    const text = `Please fill in availability for ${selectedWeek?.label ?? ''}\n\n${bulletList}\n\nLink: ${link}`
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.focus()
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setExportCopied(true)
      setTimeout(() => setExportCopied(false), 2000)
    } catch (_) {
      // ignore clipboard errors
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '40vh' }}>
        <div style={{
          width: 36, height: 36,
          border: '3px solid #E5E7EB',
          borderTopColor: '#0062F4',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ padding: '24px 16px' }}>
        <div style={{ background: '#FEE2E2', color: '#B91C1C', borderRadius: 10, padding: 16, fontSize: 14 }}>
          Failed to load availability: {error}
          <button
            onClick={refetch}
            style={{ marginLeft: 12, padding: '4px 10px', borderRadius: 6, border: '1px solid #B91C1C', background: 'transparent', color: '#B91C1C', fontSize: 13, cursor: 'pointer' }}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (!weeks.length) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 24px', gap: 12, textAlign: 'center' }}>
        <span style={{ fontSize: 40 }}>📅</span>
        <p style={{ fontSize: 16, fontWeight: 600, color: '#111827', margin: 0 }}>No current week</p>
        <p style={{ fontSize: 14, color: '#6B7280', margin: 0 }}>
          Create open weeks with future dates to see the availability grid.
        </p>
      </div>
    )
  }

  if (!players.length) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 24px', gap: 12, textAlign: 'center' }}>
        <span style={{ fontSize: 40 }}>🏉</span>
        <p style={{ fontSize: 16, fontWeight: 600, color: '#111827', margin: 0 }}>No active players</p>
        <p style={{ fontSize: 14, color: '#6B7280', margin: 0 }}>
          Add players to the roster to see them here.
        </p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#F8F8F8' }}>
      {/* Page header */}
      <div style={{ background: '#FFFFFF', borderBottom: '1px solid #E5E7EB', padding: '14px 16px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#111827' }}>Availability</h1>
          <button
            onClick={openExport}
            style={{
              fontSize: 13, fontWeight: 600, padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
              border: 'none', background: '#0062F4', color: '#FFFFFF',
            }}
          >
            Export Availability
          </button>
        </div>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: '#6B7280' }}>
          {visiblePlayers.length} players · {weeks.length} {weeks.length === 1 ? 'week' : 'weeks'}
        </p>
      </div>

      {/* Sticky filter bar */}
      <div style={{
        background: '#FFFFFF',
        borderBottom: '1px solid #E5E7EB',
        padding: '8px 16px',
        display: 'flex',
        gap: 8,
        flexShrink: 0,
      }}>
        {(['all', 'forwards', 'backs'] as PosFilter[]).map(f => {
          const label = f === 'all' ? 'All' : f === 'forwards' ? 'Forwards' : 'Backs'
          const active = posFilter === f
          return (
            <button
              key={f}
              onClick={() => setPosFilter(f)}
              style={{
                fontSize: 13, fontWeight: 600, padding: '5px 14px', borderRadius: 20, cursor: 'pointer',
                border: active ? 'none' : '1px solid #E5E7EB',
                background: active ? '#0062F4' : '#FFFFFF',
                color: active ? '#FFFFFF' : '#374151',
              }}
            >
              {label}
            </button>
          )
        })}
      </div>

      {/* Scrollable table */}
      <div style={{ flex: 1, overflow: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' as any }}>
        <table style={{ borderCollapse: 'collapse', tableLayout: 'auto' }}>
          <thead>
            <tr>
              {/* Player col — sticky top + left */}
              <th style={{
                position: 'sticky', top: 0, left: 0, zIndex: 30,
                background: '#FFFFFF',
                borderRight: '1px solid #E5E7EB',
                borderBottom: '2px solid #E5E7EB',
                padding: '10px 14px',
                minWidth: 150,
                textAlign: 'left',
              }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Player</span>
              </th>

              {/* Week columns */}
              {weeks.map(week => (
                <th key={week.id} style={{
                  position: 'sticky', top: 0, zIndex: 20,
                  background: '#FFFFFF',
                  borderBottom: '2px solid #E5E7EB',
                  borderRight: '1px solid #F3F4F6',
                  padding: '10px 12px',
                  minWidth: 110,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>{week.label}</div>
                  <div style={{ fontSize: 10, color: '#9CA3AF', marginTop: 2 }}>{formatDate(week.start_date)}</div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {visiblePlayers.map((player, idx) => {
              const isOdd = idx % 2 === 1
              const bgColor = isOdd ? '#F9FAFB' : '#FFFFFF'
              return (
                <tr key={player.id} style={{ background: bgColor }}>
                  {/* Sticky player name — tappable */}
                  <td style={{
                    position: 'sticky', left: 0, zIndex: 10,
                    background: bgColor,
                    borderRight: '1px solid #E5E7EB',
                    borderBottom: '1px solid #E5E7EB',
                    padding: '10px 14px',
                    minWidth: 150, maxWidth: 190,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>
                    <button
                      onClick={() => openProfile(player.id)}
                      style={{
                        background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                        fontSize: 13, fontWeight: 500, color: '#111827',
                        textAlign: 'left', maxWidth: 160,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}
                    >
                      {player.name}
                    </button>
                  </td>

                  {/* Availability cells — one per week */}
                  {weeks.map(week => {
                    const av = matrix[player.id]?.[week.id] ?? null
                    const note = noteMatrix[player.id]?.[week.id] ?? null
                    const hasNote = note !== null && note.trim().length > 0
                    const isDrafted = av === 'Available' && (selectionLookup[week.id]?.has(player.id) ?? false)
                    const style = av ? STATUS_STYLE[av] : null
                    return (
                      <td
                        key={week.id}
                        onClick={() => openOverride(player.id, player.name, week.id, week.label)}
                        style={{
                          borderBottom: '1px solid #E5E7EB',
                          borderRight: '1px solid #F3F4F6',
                          padding: '8px 12px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          {style ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <span
                                onClick={(e) => { e.stopPropagation(); openOverride(player.id, player.name, week.id, week.label) }}
                                style={{
                                  display: 'inline-block', padding: '3px 8px', borderRadius: 6,
                                  background: style.bg, color: style.color,
                                  fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                }}
                              >
                                {av}
                              </span>
                              {hasNote && (
                                <span style={{ fontSize: 13, lineHeight: 1, flexShrink: 0, pointerEvents: 'none' }}>💬</span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: '#9CA3AF', fontSize: 13, fontWeight: 500 }}>—</span>
                          )}
                          {isDrafted && (
                            <span style={{
                              fontSize: 10, fontWeight: 600,
                              color: '#6366F1', background: '#EEF2FF',
                              borderRadius: 4, padding: '1px 5px',
                            }}>
                              Selected
                            </span>
                          )}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Profile loading spinner */}
      {selectedPlayerId && profileLoading && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.4)',
          zIndex: 200,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{ background: '#FFFFFF', borderRadius: 12, padding: 24 }}>
            <div style={{
              width: 32, height: 32,
              border: '3px solid #E5E7EB',
              borderTopColor: '#0062F4',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        </div>
      )}

      {/* Player profile sheet (name click) */}
      {!profileLoading && profilePlayer && (
        <PlayerFormSheet
          player={profilePlayer}
          onClose={closeProfile}
          onSaved={() => { closeProfile(); refetch() }}
        />
      )}

      {/* Quick Override Sheet — badge/cell click */}
      {overrideTarget && (() => {
        const { playerId, playerName, weekId, weekLabel } = overrideTarget
        const currentStatus = matrix[playerId]?.[weekId] ?? null
        const note = noteMatrix[playerId]?.[weekId] ?? null
        const audit = auditMatrix[playerId]?.[weekId] ?? null
        const hasNote = note !== null && note.trim().length > 0
        return (
          <>
            <div
              onClick={closeOverride}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200 }}
            />
            <div style={{
              position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 201,
              background: '#FFFFFF',
              borderTopLeftRadius: 20, borderTopRightRadius: 20,
              maxHeight: '80dvh', overflowY: 'auto', overscrollBehavior: 'contain',
            }}>
              {/* Header */}
              <div style={{
                position: 'sticky', top: 0, zIndex: 1,
                background: '#FFFFFF',
                borderBottom: '1px solid #E5E7EB',
                padding: '16px 20px',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: '#111827' }}>{playerName}</div>
                  <div style={{ fontSize: 13, color: '#6B7280', marginTop: 2 }}>{weekLabel}</div>
                </div>
                <button
                  onClick={closeOverride}
                  style={{
                    background: '#F3F4F6', border: 'none', borderRadius: '50%',
                    width: 32, height: 32, cursor: 'pointer', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                  aria-label="Close"
                >
                  <X size={16} color="#6B7280" />
                </button>
              </div>

              {/* Body */}
              <div style={{ padding: '20px' }}>
                {hasNote && (
                  <div style={{
                    background: '#FFFBEB', borderRadius: 10, borderLeft: '3px solid #F59E0B',
                    padding: '10px 14px', marginBottom: 20,
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#92400E', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Player Note
                    </div>
                    <div style={{ fontSize: 13, color: '#78350F', lineHeight: 1.5 }}>{note!.trim()}</div>
                  </div>
                )}

                <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  Set Availability
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {([
                    { label: 'Available' as Availability, color: '#15803D', activeBg: '#DCFCE7', activeBorder: '#86EFAC' },
                    { label: 'TBC' as Availability, color: '#B45309', activeBg: '#FEF3C7', activeBorder: '#FCD34D' },
                    { label: 'Unavailable' as Availability, color: '#B91C1C', activeBg: '#FEE2E2', activeBorder: '#FCA5A5' },
                  ]).map(({ label, color, activeBg, activeBorder }) => {
                    const isActive = currentStatus === label
                    return (
                      <button
                        key={label}
                        onClick={() => handleStatusOverride(label)}
                        style={{
                          width: '100%', minHeight: 48,
                          padding: '12px 16px', borderRadius: 10,
                          border: `${isActive ? '2px' : '1px'} solid ${isActive ? activeBorder : '#E5E7EB'}`,
                          background: isActive ? activeBg : '#FFFFFF',
                          color: isActive ? color : '#374151',
                          fontSize: 15, fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        }}
                      >
                        <span>{label}</span>
                        {isActive && <span style={{ fontSize: 15, color }}>✓</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Audit footer */}
              <div style={{
                margin: '0 20px',
                borderTop: '1px solid #F3F4F6',
                paddingTop: 12,
                paddingBottom: 'env(safe-area-inset-bottom, 20px)',
                fontSize: 11, color: '#9CA3AF', textAlign: 'center',
              }}>
                {audit?.overridden_by_email
                  ? `Updated by ${audit.overridden_by_email}${audit.updated_at ? ` · ${formatAuditTime(audit.updated_at)}` : ''}`
                  : currentStatus
                  ? 'Updated by player'
                  : 'No previous record'}
              </div>
            </div>
          </>
        )
      })()}

      {/* Export Availability modal */}
      {exportOpen && (
        <div
          onClick={() => setExportOpen(false)}
          style={{
            position: 'fixed', inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 200,
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: '16px 16px 0 0',
              padding: '20px 20px 32px',
              width: '100%',
              maxWidth: 520,
              boxSizing: 'border-box',
              maxHeight: '80vh',
              overflowY: 'auto',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#111827' }}>Export Availability</h2>
              <button
                onClick={() => setExportOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 22, color: '#6B7280', lineHeight: 1, padding: 4 }}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {/* Week picker */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
              {weeks.map(w => {
                const active = exportWeekId === w.id
                return (
                  <button
                    key={w.id}
                    onClick={() => setExportWeekId(w.id)}
                    style={{
                      fontSize: 13, fontWeight: 600, padding: '5px 12px', borderRadius: 20, cursor: 'pointer',
                      border: active ? 'none' : '1px solid #E5E7EB',
                      background: active ? '#0062F4' : '#FFFFFF',
                      color: active ? '#FFFFFF' : '#374151',
                    }}
                  >
                    {w.label}
                  </button>
                )
              })}
            </div>

            {/* Player list */}
            {exportMissing.length === 0 ? (
              <p style={{ fontSize: 14, color: '#6B7280', textAlign: 'center', padding: '16px 0', margin: 0 }}>
                Everyone has responded for this week.
              </p>
            ) : (
              <>
                <p style={{ margin: '0 0 10px', fontSize: 12, color: '#9CA3AF' }}>
                  {exportMissing.length} player{exportMissing.length !== 1 ? 's' : ''} without a response
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 16 }}>
                  {exportMissing.map(p => (
                    <label
                      key={p.id}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, background: '#F9FAFB', cursor: 'pointer' }}
                    >
                      <input
                        type="checkbox"
                        checked={exportSelected.has(p.id)}
                        onChange={() => toggleExportPlayer(p.id)}
                        style={{ width: 16, height: 16, accentColor: '#0062F4', cursor: 'pointer' }}
                      />
                      <span style={{ fontSize: 14, color: '#111827' }}>{p.name}</span>
                    </label>
                  ))}
                </div>
                <button
                  onClick={copyExport}
                  disabled={exportSelected.size === 0}
                  style={{
                    width: '100%', padding: '13px',
                    borderRadius: 10, border: 'none',
                    background: exportSelected.size === 0 ? '#E5E7EB' : exportCopied ? '#15803D' : '#0062F4',
                    color: exportSelected.size === 0 ? '#9CA3AF' : '#FFFFFF',
                    fontSize: 14, fontWeight: 600,
                    cursor: exportSelected.size === 0 ? 'not-allowed' : 'pointer',
                    transition: 'background 0.2s',
                  }}
                >
                  {exportCopied ? 'Copied!' : 'Copy List'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
