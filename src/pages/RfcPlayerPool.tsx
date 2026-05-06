// src/pages/RfcPlayerPool.tsx
// Phase 17.5 — RFC Player Pool: master grid of all players across managed clubs
// Phase 20.2.0 — RDO Master Availability Matrix with date windows, grouped view, export
// Phase 20.2.1 — Deduplication fix, club sorting, Quick Override Sheet, filter repair

import { useState, useMemo, useCallback } from 'react'
import { X, Users, LayoutList, LayoutGrid, Download } from 'lucide-react'
import { useRFCPlayerPool, type DateWindow, type MatrixCell, type AvailabilityMatrix } from '../hooks/useRFCPlayerPool'
import { supabase, type PlayerPoolRow, type PlayerPoolFilters, type Player, type Position, type Week, type Availability } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import PlayerFormSheet from '../components/PlayerFormSheet'

const FORWARDS: Position[] = ['Prop', 'Hooker', 'Lock', 'Flanker', 'Number 8']
const BACKS: Position[] = ['Scrum-half', 'Fly-half', 'Centre', 'Wing', 'Fullback']

interface MatrixFilters {
  clubId?: string
  positionCategory?: 'Forwards' | 'Backs'
  playerType?: string
  position?: string
}

function formatAuditTime(isoStr: string): string {
  const d = new Date(isoStr)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${min}`
}

function getClubRank(name: string): number {
  if (/prem/i.test(name))        return 1
  if (/colt/i.test(name))        return 2
  if (/raider|u85/i.test(name))  return 3
  if (/women/i.test(name))       return 4
  return 5
}

// ── Availability badge (list view) ────────────────────────────────────────────

function AvailabilityBadge({ value }: { value: string }) {
  const styles: Record<string, React.CSSProperties> = {
    Available:      { background: '#DCFCE7', color: '#15803D' },
    Unavailable:    { background: '#FEE2E2', color: '#B91C1C' },
    Pending:        { background: '#FEF9C3', color: '#92400E' },
    'No Response':  { background: '#F3F4F6', color: '#6B7280' },
  }
  const style = styles[value] ?? styles['No Response']
  return (
    <span style={{
      ...style,
      padding: '2px 8px',
      borderRadius: '999px',
      fontSize: '12px',
      fontWeight: '600',
      whiteSpace: 'nowrap',
    }}>
      {value}
    </span>
  )
}

// ── Status badge ───────────────────────────────────────────────────────────────

function StatusBadge({ value }: { value: string }) {
  const styles: Record<string, React.CSSProperties> = {
    Active:      { background: '#DCFCE7', color: '#15803D' },
    Injured:     { background: '#FEE2E2', color: '#B91C1C' },
    Unavailable: { background: '#FEF3C7', color: '#92400E' },
    Retired:     { background: '#F3F4F6', color: '#6B7280' },
    Archived:    { background: '#F3F4F6', color: '#9CA3AF' },
  }
  const style = styles[value] ?? { background: '#F3F4F6', color: '#6B7280' }
  return (
    <span style={{
      ...style,
      padding: '2px 8px',
      borderRadius: '999px',
      fontSize: '12px',
      fontWeight: '600',
      whiteSpace: 'nowrap',
    }}>
      {value}
    </span>
  )
}

// ── Matrix cell badge ──────────────────────────────────────────────────────────

function CellBadge({ cell }: { cell: MatrixCell | undefined }) {
  if (!cell) return <span style={{ fontSize: '12px', color: '#9CA3AF' }}>—</span>

  const map: Record<string, React.CSSProperties> = {
    Available:     { background: '#DCFCE7', color: '#15803D' },
    TBC:           { background: '#FEF9C3', color: '#92400E' },
    Unavailable:   { background: '#FEE2E2', color: '#B91C1C' },
    'No Response': { background: '#F3F4F6', color: '#6B7280' },
    'No Game':     { background: '#F9FAFB', color: '#9CA3AF' },
  }
  const style = map[cell.status] ?? map['No Response']
  const label = cell.status === 'No Response' ? '—' : cell.status

  return (
    <span style={{
      ...style,
      display: 'inline-block',
      padding: '3px 8px',
      borderRadius: '999px',
      fontSize: '11px',
      fontWeight: '600',
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}

// ── List view filter bar ───────────────────────────────────────────────────────

interface FilterBarProps {
  data: PlayerPoolRow[]
  filters: PlayerPoolFilters
  onChange: (f: PlayerPoolFilters) => void
  playerTypeOptions: string[]
}

function FilterBar({ data, filters, onChange, playerTypeOptions }: FilterBarProps) {
  const teams              = useMemo(() => [...new Set(data.map(r => r.team_name))].sort(), [data])
  const derivedPlayerTypes = useMemo(() => [...new Set(data.map(r => r.player_type))].sort(), [data])
  const playerTypes        = playerTypeOptions.length > 0 ? playerTypeOptions : derivedPlayerTypes
  const statuses           = useMemo(() => [...new Set(data.map(r => r.status))].sort(), [data])
  const positions          = useMemo(() => [...new Set(data.map(r => r.position_primary).filter(Boolean))].sort(), [data])
  const availabilities     = ['Available', 'Unavailable', 'Pending', 'No Response']
  const hasFilters         = Object.values(filters).some(v => v && v !== '')

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 mb-4">
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Team</label>
          <select
            value={filters.team ?? ''}
            onChange={e => onChange({ ...filters, team: e.target.value || undefined })}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            <option value="">All Teams</option>
            {teams.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Player Type</label>
          <select
            value={filters.playerType ?? ''}
            onChange={e => onChange({ ...filters, playerType: e.target.value || undefined })}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            <option value="">All Types</option>
            {playerTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Status</label>
          <select
            value={filters.status ?? ''}
            onChange={e => onChange({ ...filters, status: e.target.value || undefined })}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            <option value="">All Statuses</option>
            {statuses.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Position</label>
          <select
            value={filters.position ?? ''}
            onChange={e => onChange({ ...filters, position: e.target.value || undefined })}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            <option value="">All Positions</option>
            {positions.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Availability</label>
          <select
            value={filters.availability ?? ''}
            onChange={e => onChange({ ...filters, availability: e.target.value || undefined })}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            <option value="">All</option>
            {availabilities.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>

        {hasFilters && (
          <button
            onClick={() => onChange({})}
            className="text-sm text-gray-500 hover:text-gray-800 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors self-end"
          >
            Clear All
          </button>
        )}
      </div>
    </div>
  )
}

// ── Matrix filter bar ──────────────────────────────────────────────────────────

interface MatrixFilterBarProps {
  data: PlayerPoolRow[]
  filters: MatrixFilters
  onChange: (f: MatrixFilters) => void
  playerTypeOptions: string[]
}

function MatrixFilterBar({ data, filters, onChange, playerTypeOptions }: MatrixFilterBarProps) {
  const clubs = useMemo(() => {
    const map = new Map<string, string>()
    data.forEach(p => map.set(p.club_id, p.team_name))
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [data])

  const playerTypes = useMemo(() => {
    const derived = [...new Set(data.map(r => r.player_type))].sort()
    return playerTypeOptions.length > 0 ? playerTypeOptions : derived
  }, [data, playerTypeOptions])

  const positions = useMemo(() => {
    const base = [...new Set(data.map(r => r.position_primary).filter(Boolean))].sort()
    if (filters.positionCategory === 'Forwards') return base.filter(p => FORWARDS.includes(p as Position))
    if (filters.positionCategory === 'Backs')    return base.filter(p => BACKS.includes(p as Position))
    return base
  }, [data, filters.positionCategory])

  const hasFilters = Object.values(filters).some(Boolean)

  const selectStyle: React.CSSProperties = {
    fontSize: '13px',
    border: '1px solid #E5E7EB',
    borderRadius: '8px',
    padding: '6px 10px',
    background: '#FFFFFF',
    color: '#111827',
    outline: 'none',
    cursor: 'pointer',
    minWidth: '140px',
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '11px',
    fontWeight: '700',
    color: '#6B7280',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    marginBottom: '4px',
  }

  return (
    <div style={{
      background: '#FFFFFF',
      border: '1px solid #E5E7EB',
      borderRadius: '10px',
      padding: '14px 16px',
      marginBottom: '16px',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '12px',
      alignItems: 'flex-end',
    }}>
      <div>
        <label style={labelStyle}>Club</label>
        <select
          value={filters.clubId ?? ''}
          onChange={e => onChange({ ...filters, clubId: e.target.value || undefined })}
          style={selectStyle}
        >
          <option value="">All Clubs</option>
          {clubs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>

      <div>
        <label style={labelStyle}>Category</label>
        <select
          value={filters.positionCategory ?? ''}
          onChange={e => onChange({
            ...filters,
            positionCategory: (e.target.value as MatrixFilters['positionCategory']) || undefined,
            position: undefined,
          })}
          style={selectStyle}
        >
          <option value="">All</option>
          <option value="Forwards">Forwards</option>
          <option value="Backs">Backs</option>
        </select>
      </div>

      <div>
        <label style={labelStyle}>Type</label>
        <select
          value={filters.playerType ?? ''}
          onChange={e => onChange({ ...filters, playerType: e.target.value || undefined })}
          style={selectStyle}
        >
          <option value="">All Types</option>
          {playerTypes.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      <div>
        <label style={labelStyle}>Position</label>
        <select
          value={filters.position ?? ''}
          onChange={e => onChange({ ...filters, position: e.target.value || undefined })}
          style={selectStyle}
        >
          <option value="">All Positions</option>
          {positions.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>

      {hasFilters && (
        <button
          onClick={() => onChange({})}
          style={{
            fontSize: '13px',
            color: '#6B7280',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '6px 8px',
            borderRadius: '6px',
            alignSelf: 'flex-end',
          }}
        >
          Clear
        </button>
      )}
    </div>
  )
}

// ── Read-only player panel (list view) ─────────────────────────────────────────

function PlayerPanel({ player, onClose }: { player: PlayerPoolRow; onClose: () => void }) {
  return (
    <>
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50 }}
        aria-hidden="true"
      />
      <div
        style={{
          position: 'fixed',
          top: 0, right: 0, bottom: 0,
          width: '360px',
          background: '#FFFFFF',
          zIndex: 51,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '-4px 0 24px rgba(0,0,0,0.12)',
        }}
        role="dialog"
        aria-label={`${player.first_name} ${player.last_name} player details`}
      >
        <div style={{
          padding: '20px',
          borderBottom: '1px solid #E5E7EB',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '12px',
        }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#111827' }}>
              {player.first_name} {player.last_name}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#6B7280' }}>{player.team_name}</p>
            <span style={{
              display: 'inline-block', marginTop: '6px',
              padding: '2px 8px', borderRadius: '999px',
              fontSize: '11px', fontWeight: '600',
              background: '#E8F0FE', color: '#0062F4',
            }}>
              Read-Only View
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close panel"
            style={{
              background: '#F3F4F6', border: 'none', borderRadius: '50%',
              width: '32px', height: '32px', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}
          >
            <X size={16} color="#6B7280" />
          </button>
        </div>

        <div style={{ padding: '20px', flex: 1, overflowY: 'auto' }}>
          <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {[
              { label: 'Team', value: player.team_name },
              { label: 'Position', value: player.position_primary || '—' },
              { label: 'Player Type', value: player.player_type },
            ].map(({ label, value }) => (
              <div key={label}>
                <dt style={{ fontSize: '12px', fontWeight: '600', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>{label}</dt>
                <dd style={{ margin: 0, fontSize: '15px', color: '#111827' }}>{value}</dd>
              </div>
            ))}
            <div>
              <dt style={{ fontSize: '12px', fontWeight: '600', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Player Status</dt>
              <dd style={{ margin: 0 }}><StatusBadge value={player.status} /></dd>
            </div>
            <div style={{ paddingTop: '16px', borderTop: '1px solid #E5E7EB' }}>
              <dt style={{ fontSize: '12px', fontWeight: '600', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Current Week Availability</dt>
              <dd style={{ margin: 0 }}><AvailabilityBadge value={player.current_availability} /></dd>
            </div>
          </dl>
        </div>

        <div style={{ padding: '16px 20px', borderTop: '1px solid #E5E7EB' }}>
          <button
            onClick={onClose}
            style={{
              width: '100%', minHeight: '44px',
              border: '1px solid #E5E7EB', borderRadius: '10px',
              background: '#FFFFFF', color: '#6B7280',
              fontSize: '15px', fontWeight: '600', cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </>
  )
}

// ── Skeleton rows ──────────────────────────────────────────────────────────────

function SkeletonRows({ cols = 6 }: { cols?: number }) {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => (
        <tr key={i}>
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} style={{ padding: '14px 16px' }}>
              <div style={{
                height: '14px', borderRadius: '6px',
                background: '#F3F4F6',
                width: j === 0 ? '120px' : j === 1 ? '90px' : '70px',
                animation: 'pulse 1.4s ease-in-out infinite',
              }} />
            </td>
          ))}
        </tr>
      ))}
      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }`}</style>
    </>
  )
}

// ── Apply list filters ─────────────────────────────────────────────────────────

function applyFilters(data: PlayerPoolRow[], filters: PlayerPoolFilters): PlayerPoolRow[] {
  return data.filter(row => {
    if (filters.team        && row.team_name             !== filters.team)         return false
    if (filters.playerType  && row.player_type           !== filters.playerType)   return false
    if (filters.status      && row.status                !== filters.status)       return false
    if (filters.position    && row.position_primary      !== filters.position)     return false
    if (filters.availability && row.current_availability !== filters.availability) return false
    return true
  })
}

// ── Apply matrix filters ───────────────────────────────────────────────────────

function applyMatrixFilters(data: PlayerPoolRow[], filters: MatrixFilters): PlayerPoolRow[] {
  return data
    .filter(p => !['Retired', 'Archived'].includes(p.status))
    .filter(p => !filters.clubId     || p.club_id         === filters.clubId)
    .filter(p => !filters.playerType || p.player_type     === filters.playerType)
    .filter(p => !filters.position   || p.position_primary === filters.position)
    .filter(p => {
      if (!filters.positionCategory) return true
      const pos = p.position_primary as Position
      if (filters.positionCategory === 'Forwards') return FORWARDS.includes(pos)
      if (filters.positionCategory === 'Backs')    return BACKS.includes(pos)
      return true
    })
}

// ── Export modal ───────────────────────────────────────────────────────────────

interface ExportModalProps {
  onClose: () => void
  data: PlayerPoolRow[]
  weeks: Week[]
  availabilityMatrix: AvailabilityMatrix
  windows: DateWindow[]
}

function ExportModal({ onClose, data, weeks, availabilityMatrix, windows }: ExportModalProps) {
  const [step, setStep]                 = useState<1 | 2>(1)
  const [selectedClubId, setSelectedClubId]     = useState('')
  const [selectedWindowIndex, setSelectedWindowIndex] = useState<number | null>(null)
  const [copied, setCopied]             = useState(false)

  const clubs = useMemo(() => {
    const map = new Map<string, string>()
    data
      .filter(p => !['Retired', 'Archived'].includes(p.status))
      .forEach(p => map.set(p.club_id, p.team_name))
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [data])

  const selectedClubName = clubs.find(([id]) => id === selectedClubId)?.[1] ?? ''

  const selectedWeek = useMemo<Week | undefined>(() => {
    if (!selectedClubId || selectedWindowIndex === null) return undefined
    const win = windows[selectedWindowIndex]
    return weeks.find(w => {
      if (w.club_id !== selectedClubId) return false
      const weekStart = new Date(w.start_date)
      const weekEnd   = new Date(w.end_date)
      return weekStart <= win.sunday && weekEnd >= win.monday
    })
  }, [selectedClubId, selectedWindowIndex, weeks, windows])

  const nonResponders = useMemo<PlayerPoolRow[]>(() => {
    if (!selectedClubId || selectedWindowIndex === null) return []
    return data
      .filter(p => p.club_id === selectedClubId && !['Retired', 'Archived'].includes(p.status))
      .filter(p => availabilityMatrix[p.player_id]?.[selectedWindowIndex]?.status === 'No Response')
      .sort((a, b) => a.last_name.localeCompare(b.last_name))
  }, [selectedClubId, selectedWindowIndex, data, availabilityMatrix])

  function buildClipboard(): string {
    const win   = selectedWindowIndex !== null ? windows[selectedWindowIndex] : null
    const lines = [`Non-responders — ${selectedClubName} — ${win?.label ?? ''}`]
    lines.push('')
    if (nonResponders.length === 0) {
      lines.push('All players have responded.')
    } else {
      nonResponders.forEach((p, i) => lines.push(`${i + 1}. ${p.first_name} ${p.last_name}`))
    }
    lines.push('')
    if (selectedWeek) {
      lines.push(`Availability Link:\n${window.location.origin}/respond/${selectedWeek.availability_link_token}`)
    } else {
      lines.push('No game scheduled for this window.')
    }
    return lines.join('\n')
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildClipboard())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard unavailable
    }
  }

  const boxStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, zIndex: 60,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: '16px',
  }

  const modalStyle: React.CSSProperties = {
    background: '#FFFFFF',
    borderRadius: '16px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
    width: '100%',
    maxWidth: '440px',
    overflow: 'hidden',
  }

  const headerStyle: React.CSSProperties = {
    padding: '18px 20px',
    borderBottom: '1px solid #E5E7EB',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  }

  const bodyStyle: React.CSSProperties = {
    padding: '20px',
  }

  const selectStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid #E5E7EB',
    borderRadius: '8px',
    fontSize: '14px',
    color: '#111827',
    background: '#FFFFFF',
    outline: 'none',
    marginTop: '6px',
  }

  const labelStyle: React.CSSProperties = {
    fontSize: '13px',
    fontWeight: '600',
    color: '#374151',
  }

  const btnPrimary: React.CSSProperties = {
    flex: 1, minHeight: '44px',
    background: '#0062F4', color: '#FFFFFF',
    border: 'none', borderRadius: '10px',
    fontSize: '14px', fontWeight: '600', cursor: 'pointer',
  }

  const btnSecondary: React.CSSProperties = {
    flex: 1, minHeight: '44px',
    background: '#FFFFFF', color: '#6B7280',
    border: '1px solid #E5E7EB', borderRadius: '10px',
    fontSize: '14px', fontWeight: '600', cursor: 'pointer',
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 59 }} />
      <div style={boxStyle}>
        <div style={modalStyle}>
          <div style={headerStyle}>
            <div>
              <p style={{ margin: 0, fontSize: '11px', fontWeight: '700', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Step {step} of 2
              </p>
              <h2 style={{ margin: '2px 0 0', fontSize: '17px', fontWeight: '700', color: '#111827' }}>
                {step === 1 ? 'Select Club' : 'Select Date Window'}
              </h2>
            </div>
            <button onClick={onClose} style={{ background: '#F3F4F6', border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <X size={16} color="#6B7280" />
            </button>
          </div>

          <div style={bodyStyle}>
            {step === 1 && (
              <>
                <label style={labelStyle}>Club</label>
                <select
                  value={selectedClubId}
                  onChange={e => setSelectedClubId(e.target.value)}
                  style={selectStyle}
                >
                  <option value="">— Select a club —</option>
                  {clubs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>

                <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                  <button onClick={onClose} style={btnSecondary}>Cancel</button>
                  <button
                    onClick={() => setStep(2)}
                    disabled={!selectedClubId}
                    style={{ ...btnPrimary, opacity: selectedClubId ? 1 : 0.4, cursor: selectedClubId ? 'pointer' : 'not-allowed' }}
                  >
                    Next →
                  </button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div style={{ marginBottom: '14px', padding: '8px 12px', background: '#F0F4FF', borderRadius: '8px', fontSize: '13px', color: '#0062F4', fontWeight: '600' }}>
                  {selectedClubName}
                </div>

                <label style={labelStyle}>Date Window</label>
                <select
                  value={selectedWindowIndex ?? ''}
                  onChange={e => setSelectedWindowIndex(e.target.value !== '' ? Number(e.target.value) : null)}
                  style={selectStyle}
                >
                  <option value="">— Select a window —</option>
                  {windows.map(win => <option key={win.index} value={win.index}>{win.label}</option>)}
                </select>

                {selectedWindowIndex !== null && (
                  <div style={{ marginTop: '16px', padding: '12px 14px', background: '#F9FAFB', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
                    {!selectedWeek ? (
                      <p style={{ margin: 0, fontSize: '13px', color: '#9CA3AF', fontStyle: 'italic' }}>No game scheduled for this window.</p>
                    ) : nonResponders.length === 0 ? (
                      <p style={{ margin: 0, fontSize: '13px', color: '#15803D', fontWeight: '600' }}>All players have responded.</p>
                    ) : (
                      <>
                        <p style={{ margin: '0 0 8px', fontSize: '12px', fontWeight: '700', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {nonResponders.length} Non-responder{nonResponders.length !== 1 ? 's' : ''}
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '160px', overflowY: 'auto' }}>
                          {nonResponders.map(p => (
                            <span key={p.player_id} style={{ fontSize: '13px', color: '#374151' }}>
                              {p.first_name} {p.last_name}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                  <button onClick={() => { setStep(1); setSelectedWindowIndex(null); setCopied(false) }} style={btnSecondary}>← Back</button>
                  <button
                    onClick={handleCopy}
                    disabled={selectedWindowIndex === null}
                    style={{
                      ...btnPrimary,
                      background: copied ? '#15803D' : '#0062F4',
                      opacity: selectedWindowIndex !== null ? 1 : 0.4,
                      cursor: selectedWindowIndex !== null ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {copied ? '✓ Copied!' : 'Copy to Clipboard'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// ── Availability matrix view ───────────────────────────────────────────────────

interface MatrixViewProps {
  data: PlayerPoolRow[]
  filters: MatrixFilters
  windows: DateWindow[]
  availabilityMatrix: AvailabilityMatrix
  loading: boolean
  onBadgeTap: (player: PlayerPoolRow, cell: MatrixCell, windowLabel: string) => void
  onNameTap: (player: PlayerPoolRow) => void
}

function MatrixView({ data, filters, windows, availabilityMatrix, loading, onBadgeTap, onNameTap }: MatrixViewProps) {
  const filtered = useMemo(() => applyMatrixFilters(data, filters), [data, filters])

  const clubGroups = useMemo(() => {
    const map = new Map<string, { name: string; players: PlayerPoolRow[] }>()
    filtered.forEach(p => {
      if (!map.has(p.club_id)) map.set(p.club_id, { name: p.team_name, players: [] })
      map.get(p.club_id)!.players.push(p)
    })
    return [...map.entries()]
      .sort((a, b) => {
        const ra = getClubRank(a[1].name)
        const rb = getClubRank(b[1].name)
        if (ra !== rb) return ra - rb
        return a[1].name.localeCompare(b[1].name)
      })
      .map(([clubId, { name, players }]) => ({
        clubId,
        name,
        players: [...players].sort((a, b) => a.last_name.localeCompare(b.last_name)),
      }))
  }, [filtered])

  const thStyle: React.CSSProperties = {
    padding: '10px 14px',
    fontSize: '11px',
    fontWeight: '700',
    color: '#6B7280',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    whiteSpace: 'nowrap',
    borderBottom: '1px solid #E5E7EB',
    background: '#F9FAFB',
    textAlign: 'left',
  }

  const stickyNameTh: React.CSSProperties = {
    ...thStyle,
    position: 'sticky',
    left: 0,
    zIndex: 3,
    minWidth: '160px',
  }

  return (
    <div style={{ background: '#FFFFFF', borderRadius: '10px', border: '1px solid #E5E7EB', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: `${160 + windows.length * 160}px` }}>
          <thead>
            <tr>
              <th style={stickyNameTh}>Player</th>
              {windows.map(win => (
                <th key={win.index} style={thStyle}>{win.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonRows cols={1 + windows.length} />
            ) : clubGroups.length === 0 ? (
              <tr>
                <td colSpan={1 + windows.length} style={{ padding: '40px 16px', textAlign: 'center', fontSize: '14px', color: '#9CA3AF' }}>
                  {data.length === 0 ? 'No players found across managed clubs.' : 'No players match the selected filters.'}
                </td>
              </tr>
            ) : (
              clubGroups.flatMap(({ clubId, name, players }) => [
                <tr key={`club-${clubId}`}>
                  <td
                    colSpan={1 + windows.length}
                    style={{
                      padding: '8px 14px',
                      background: '#F0F4FF',
                      borderTop: '2px solid #E5E7EB',
                      borderBottom: '1px solid #DBEAFE',
                      fontSize: '12px',
                      fontWeight: '700',
                      color: '#0062F4',
                      letterSpacing: '0.04em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {name}
                  </td>
                </tr>,

                ...players.map((player, idx) => (
                  <tr
                    key={player.player_id}
                    style={{ borderBottom: idx < players.length - 1 ? '1px solid #F9FAFB' : undefined }}
                  >
                    {/* Sticky name cell — taps open PlayerFormSheet */}
                    <td style={{
                      position: 'sticky',
                      left: 0,
                      zIndex: 1,
                      background: '#FFFFFF',
                      padding: '10px 14px',
                      borderRight: '1px solid #F3F4F6',
                    }}>
                      <button
                        onClick={() => onNameTap(player)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          fontSize: '13px',
                          fontWeight: '600',
                          color: '#111827',
                          textAlign: 'left',
                        }}
                      >
                        {player.first_name} {player.last_name}
                      </button>
                    </td>

                    {/* Availability cells — taps open QuickOverrideSheet */}
                    {windows.map(win => {
                      const cell = availabilityMatrix[player.player_id]?.[win.index]
                      const tappable = cell?.status !== 'No Game'
                      return (
                        <td
                          key={win.index}
                          onClick={() => tappable && onBadgeTap(player, cell ?? { status: 'No Response' }, win.label)}
                          style={{
                            padding: '10px 14px',
                            cursor: tappable ? 'pointer' : 'default',
                            transition: 'background 0.1s',
                          }}
                          onMouseEnter={e => { if (tappable) (e.currentTarget as HTMLElement).style.background = '#F9FAFB' }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '' }}
                        >
                          <CellBadge cell={cell} />
                        </td>
                      )
                    })}
                  </tr>
                )),
              ])
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function RfcPlayerPool() {
  const { user } = useAuth()
  const { data, loading, error, playerTypeOptions, windows, weeks, availabilityMatrix, refetch } = useRFCPlayerPool()

  const [view, setView]                 = useState<'list' | 'matrix'>('list')
  const [listFilters, setListFilters]   = useState<PlayerPoolFilters>({})
  const [matrixFilters, setMatrixFilters] = useState<MatrixFilters>({})
  const [selectedListPlayer, setSelectedListPlayer] = useState<PlayerPoolRow | null>(null)
  const [selectedFormPlayer, setSelectedFormPlayer] = useState<Player | null>(null)
  const [fetchingPlayer, setFetchingPlayer] = useState(false)
  const [exportOpen, setExportOpen]     = useState(false)
  const [overrideTarget, setOverrideTarget] = useState<{
    player: PlayerPoolRow
    cell: MatrixCell
    windowLabel: string
  } | null>(null)

  const filteredListData = useMemo(() => applyFilters(data, listFilters), [data, listFilters])

  const handleNameTap = useCallback(async (player: PlayerPoolRow) => {
    if (fetchingPlayer) return
    setFetchingPlayer(true)
    const { data: playerData, error: fetchErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', player.player_id)
      .single()
    setFetchingPlayer(false)
    if (playerData && !fetchErr) {
      setSelectedFormPlayer(playerData as Player)
    }
  }, [fetchingPlayer])

  const handleBadgeTap = useCallback((player: PlayerPoolRow, cell: MatrixCell, windowLabel: string) => {
    setOverrideTarget({ player, cell, windowLabel })
  }, [])

  const handleStatusOverride = useCallback(async (status: Availability) => {
    if (!overrideTarget) return
    const { player, cell } = overrideTarget
    if (!cell.weekId) return
    setOverrideTarget(null)
    await supabase.from('availability_responses').upsert({
      week_id: cell.weekId,
      player_id: player.player_id,
      club_id: player.club_id,
      availability: status,
      overridden_by: user?.id ?? null,
      overridden_by_email: user?.email ?? null,
    }, { onConflict: 'week_id,player_id' })
    refetch()
  }, [overrideTarget, user, refetch])

  return (
    <div className="p-6">
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '2px' }}>
            <Users size={22} color="#0062F4" />
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: '800', color: '#111827' }}>RFC Player Pool</h1>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: '#6B7280', marginLeft: '32px' }}>
            Master view of all players across your managed teams
          </p>
        </div>

        {/* Controls */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* View toggle */}
          <div style={{ display: 'flex', background: '#F3F4F6', borderRadius: '8px', padding: '3px' }}>
            {([['list', LayoutList, 'List'], ['matrix', LayoutGrid, 'Matrix']] as const).map(([v, Icon, label]) => (
              <button
                key={v}
                onClick={() => setView(v)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '5px',
                  padding: '5px 12px',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '13px', fontWeight: '600',
                  cursor: 'pointer',
                  background: view === v ? '#FFFFFF' : 'transparent',
                  color: view === v ? '#111827' : '#6B7280',
                  boxShadow: view === v ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.15s',
                }}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>

          {/* Export button (matrix view only) */}
          {view === 'matrix' && (
            <button
              onClick={() => setExportOpen(true)}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                padding: '7px 14px',
                background: '#FFFFFF',
                border: '1px solid #E5E7EB',
                borderRadius: '8px',
                fontSize: '13px', fontWeight: '600',
                color: '#374151', cursor: 'pointer',
              }}
            >
              <Download size={14} />
              Export
            </button>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm mb-4">
          {error}
        </div>
      )}

      {/* ── LIST VIEW ── */}
      {view === 'list' && (
        <>
          <FilterBar data={data} filters={listFilters} onChange={setListFilters} playerTypeOptions={playerTypeOptions} />

          {!loading && (
            <p className="text-sm text-gray-500 mb-3">
              {filteredListData.length === data.length
                ? `${data.length} players`
                : `${filteredListData.length} of ${data.length} players`}
            </p>
          )}

          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '640px' }}>
                <thead>
                  <tr style={{ background: '#F9FAFB', borderBottom: '1px solid #E5E7EB' }}>
                    {['Name', 'Team', 'Position', 'Type', 'Status', 'This Week'].map(col => (
                      <th key={col} style={{
                        padding: '10px 16px',
                        textAlign: 'left',
                        fontSize: '11px', fontWeight: '700', color: '#6B7280',
                        textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap',
                      }}>
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <SkeletonRows cols={6} />
                  ) : filteredListData.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '40px 16px', textAlign: 'center' }}>
                        <p style={{ margin: 0, fontSize: '14px', color: '#9CA3AF' }}>
                          {data.length === 0 ? 'No players found across managed clubs.' : 'No players match the selected filters.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredListData.map((row, idx) => (
                      <tr
                        key={row.player_id}
                        onClick={() => setSelectedListPlayer(row)}
                        style={{
                          borderBottom: idx < filteredListData.length - 1 ? '1px solid #F3F4F6' : undefined,
                          cursor: 'pointer',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = '#FAFAFA')}
                        onMouseLeave={e => (e.currentTarget.style.background = '')}
                      >
                        <td style={{ padding: '12px 16px' }}>
                          <span style={{ fontWeight: '600', color: '#111827', fontSize: '14px' }}>
                            {row.first_name} {row.last_name}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: '13px', color: '#6B7280' }}>{row.team_name}</td>
                        <td style={{ padding: '12px 16px', fontSize: '13px', color: '#374151' }}>{row.position_primary || '—'}</td>
                        <td style={{ padding: '12px 16px', fontSize: '13px', color: '#6B7280' }}>{row.player_type}</td>
                        <td style={{ padding: '12px 16px' }}><StatusBadge value={row.status} /></td>
                        <td style={{ padding: '12px 16px' }}><AvailabilityBadge value={row.current_availability} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {selectedListPlayer && (
            <PlayerPanel player={selectedListPlayer} onClose={() => setSelectedListPlayer(null)} />
          )}
        </>
      )}

      {/* ── MATRIX VIEW ── */}
      {view === 'matrix' && (
        <>
          <MatrixFilterBar
            data={data}
            filters={matrixFilters}
            onChange={setMatrixFilters}
            playerTypeOptions={playerTypeOptions}
          />

          {fetchingPlayer && (
            <div style={{ fontSize: '13px', color: '#6B7280', marginBottom: '8px' }}>Loading player…</div>
          )}

          <MatrixView
            data={data}
            filters={matrixFilters}
            windows={windows}
            availabilityMatrix={availabilityMatrix}
            loading={loading}
            onBadgeTap={handleBadgeTap}
            onNameTap={handleNameTap}
          />
        </>
      )}

      {/* God Mode player form (name tap) */}
      {selectedFormPlayer && (
        <PlayerFormSheet
          player={selectedFormPlayer}
          onClose={() => setSelectedFormPlayer(null)}
          onSaved={() => { setSelectedFormPlayer(null); refetch() }}
          readOnly={false}
        />
      )}

      {/* Quick Override Sheet (badge tap) */}
      {overrideTarget && (() => {
        const { player, cell, windowLabel } = overrideTarget
        const currentStatus = (cell.status !== 'No Response' && cell.status !== 'No Game')
          ? cell.status as Availability
          : null
        const hasNote = !!cell.note?.trim()
        return (
          <>
            <div
              onClick={() => setOverrideTarget(null)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200 }}
            />
            <div style={{
              position: 'fixed', top: '50%', left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 201,
              background: '#FFFFFF',
              borderRadius: 16,
              width: 'calc(100% - 48px)', maxWidth: 340,
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
            }}>
              {/* Header */}
              <div style={{
                background: '#FFFFFF',
                borderBottom: '1px solid #E5E7EB',
                padding: '14px 16px',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#111827' }}>
                    {player.first_name} {player.last_name}
                  </div>
                  <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{windowLabel}</div>
                </div>
                <button
                  onClick={() => setOverrideTarget(null)}
                  style={{
                    background: '#F3F4F6', border: 'none', borderRadius: '50%',
                    width: 28, height: 28, cursor: 'pointer', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                  aria-label="Close"
                >
                  <X size={14} color="#6B7280" />
                </button>
              </div>

              {/* Body */}
              <div style={{ padding: '14px 16px' }}>
                {hasNote && (
                  <div style={{
                    background: '#FFFBEB', borderRadius: 8, borderLeft: '3px solid #F59E0B',
                    padding: '8px 12px', marginBottom: 12,
                  }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#92400E', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Player Note
                    </div>
                    <div style={{ fontSize: 12, color: '#78350F', lineHeight: 1.5 }}>{cell.note!.trim()}</div>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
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
                          width: '100%', minHeight: 42,
                          padding: '10px 14px', borderRadius: 8,
                          border: `${isActive ? '2px' : '1px'} solid ${isActive ? activeBorder : '#E5E7EB'}`,
                          background: isActive ? activeBg : '#FAFAFA',
                          color: isActive ? color : '#374151',
                          fontSize: 14, fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        }}
                      >
                        <span>{label}</span>
                        {isActive && <span style={{ fontSize: 14, color }}>✓</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Audit footer */}
              <div style={{
                borderTop: '1px solid #F3F4F6',
                padding: '10px 16px',
                fontSize: 10, color: '#9CA3AF', textAlign: 'center',
              }}>
                {cell.overriddenByEmail
                  ? `Updated by ${cell.overriddenByEmail}${cell.updatedAt ? ` · ${formatAuditTime(cell.updatedAt)}` : ''}`
                  : currentStatus
                  ? 'Updated by player'
                  : 'No previous record'}
              </div>
            </div>
          </>
        )
      })()}

      {/* Export modal */}
      {exportOpen && (
        <ExportModal
          onClose={() => setExportOpen(false)}
          data={data}
          weeks={weeks}
          availabilityMatrix={availabilityMatrix}
          windows={windows}
        />
      )}
    </div>
  )
}
