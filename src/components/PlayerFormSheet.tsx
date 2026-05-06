import { useState, useEffect, FormEvent } from 'react'
import { X } from 'lucide-react'
import {
  supabase, Player, Position, PlayerType, PlayerStatus,
  POSITIONS, PLAYER_STATUSES, DEFAULT_PLAYER_TYPES, normalisePhone,
} from '../lib/supabase'
import { usePlayerDetails, PlayerStats } from '../hooks/usePlayerDetails'
import { useAuth } from '../contexts/AuthContext'
import { useClubSettings } from '../hooks/useClubSettings'

interface Props {
  player: Player | null   // null = add mode
  onClose: () => void
  onSaved: () => void
  readOnly?: boolean      // true = RDO view-only mode
  onMerge?: (player: Player) => void  // Phase 19.0 — opens MergePlayerModal
  weekNote?: string
}

interface FormState {
  name: string
  email: string
  phone: string
  date_of_birth: string
  primary_position: Position | ''
  secondary_positions: Position[]
  player_type: PlayerType
  status: PlayerStatus
  subscription_paid: boolean
  notes: string
  court_fines: string
}

const EMPTY: FormState = {
  name: '',
  email: '',
  phone: '',
  date_of_birth: '',
  primary_position: '',
  secondary_positions: [],
  player_type: 'Open',
  status: 'Active',
  subscription_paid: false,
  notes: '',
  court_fines: '',
}

export default function PlayerFormSheet({ player, onClose, onSaved, readOnly = false, onMerge, weekNote }: Props) {
  const { activeClubId } = useAuth()
  const { clubSettings } = useClubSettings()
  const playerTypeOptions = clubSettings?.player_types ?? DEFAULT_PLAYER_TYPES
  const isEdit = player !== null
  const [form, setForm] = useState<FormState>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})

  const { fetchPlayerStats } = usePlayerDetails()
  const [stats, setStats] = useState<PlayerStats | null>(null)
  const [statsLoading, setStatsLoading] = useState(false)
  const [statsError, setStatsError] = useState<string | null>(null)

  // Lock body scroll while sheet is open
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  // Populate form when editing
  useEffect(() => {
    if (player) {
      setForm({
        name: player.name,
        email: player.email ?? '',
        phone: player.phone ?? '',
        date_of_birth: player.date_of_birth ?? '',
        primary_position: player.primary_position ?? '',
        secondary_positions: player.secondary_positions ?? [],
        player_type: player.player_type,
        status: player.status,
        subscription_paid: player.subscription_paid,
        notes: player.notes ?? '',
        court_fines: player.court_fines ?? '',
      })
      // Load career stats lazily
      setStats(null)
      setStatsLoading(true)
      setStatsError(null)
      fetchPlayerStats(player.id)
        .then(s => setStats(s))
        .catch((e: unknown) => setStatsError(e instanceof Error ? e.message : 'Failed to load stats'))
        .finally(() => setStatsLoading(false))

    } else {
      setForm(EMPTY)
      setStats(null)
    }
  }, [player, fetchPlayerStats])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(f => ({ ...f, [key]: value }))
    setErrors(e => ({ ...e, [key]: undefined }))
  }

  function toggleSecondary(pos: Position) {
    setForm(f => {
      const has = f.secondary_positions.includes(pos)
      return {
        ...f,
        secondary_positions: has
          ? f.secondary_positions.filter(p => p !== pos)
          : [...f.secondary_positions, pos],
      }
    })
  }

  function validate(): boolean {
    const errs: Partial<Record<keyof FormState, string>> = {}
    if (!form.name.trim())        errs.name = 'Name is required'
    if (!form.email.trim())       errs.email = 'Email is required'
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
                                  errs.email = 'Enter a valid email'
    if (!form.date_of_birth)      errs.date_of_birth = 'Date of birth is required'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!validate()) return
    if (!activeClubId) {
      setErrors({ name: 'No active club — please re-login' })
      return
    }
    setSaving(true)

    const payload = {
      name:                form.name.trim(),
      email:               form.email.trim().toLowerCase(),
      phone:               normalisePhone(form.phone),
      date_of_birth:       form.date_of_birth,
      primary_position:    form.primary_position || null,
      secondary_positions: form.secondary_positions,
      player_type:         form.player_type,
      status:              form.status,
      subscription_paid:   form.subscription_paid,
      notes:               form.notes.trim() || null,
      court_fines:         form.court_fines.trim() || null,
      club_id:             activeClubId,
    }

    let err
    if (isEdit && player) {
      const res = await supabase
        .from('players')
        .update(payload)
        .eq('id', player.id)
        .eq('club_id', activeClubId)
      err = res.error
    } else {
      const res = await supabase.from('players').insert(payload)
      err = res.error
    }

    setSaving(false)
    if (err) {
      setErrors({ name: err.message })
    } else {
      onSaved()
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.4)',
          zIndex: 50,
        }}
      />

      {/* Sheet / modal */}
      <div style={{
        position: 'fixed',
        zIndex: 51,
        background: '#FFFFFF',
        // Mobile: bottom sheet ~85% height
        bottom: 0, left: 0, right: 0,
        borderTopLeftRadius: '20px',
        borderTopRightRadius: '20px',
        maxHeight: '92dvh',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        touchAction: 'pan-y',
        // Tablet+: centred modal
        // (override via media query below)
      }}
        className="player-sheet"
      >
        {/* Header */}
        <div style={{
          position: 'sticky', top: 0,
          background: '#FFFFFF',
          borderBottom: '1px solid #E5E7EB',
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 1,
        }}>
          <h2 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: '#111827' }}>
            {isEdit ? 'Edit Player' : 'Add Player'}
          </h2>
          <button
            onClick={onClose}
            style={{
              background: '#F3F4F6', border: 'none', borderRadius: '50%',
              width: '32px', height: '32px', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={16} color="#6B7280" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ padding: '20px' }}>

          {/* Week availability note */}
          {weekNote && weekNote.trim().length > 0 && (
            <div style={{
              background: '#EFF6FF', border: '1px solid #BFDBFE',
              borderRadius: 10, padding: '12px 14px', marginBottom: 16,
            }}>
              <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 700, color: '#1D4ED8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Availability Note
              </p>
              <p style={{ margin: 0, fontSize: 14, color: '#1E40AF' }}>
                {weekNote.trim()}
              </p>
            </div>
          )}

          {/* Error summary */}
          {errors.name && errors.name.length > 40 && (
            <div style={{
              background: '#FEE2E2', color: '#B91C1C',
              borderRadius: '8px', padding: '12px 14px',
              fontSize: '13px', marginBottom: '16px',
            }}>
              {errors.name}
            </div>
          )}

          {/* Name */}
          <Field label="Name *" error={errors.name}>
            <input
              value={form.name}
              onChange={e => set('name', e.target.value)}
              placeholder="Full name"
              style={inputStyle(!!errors.name)}
            />
          </Field>

          {/* Email */}
          <Field label="Email *" error={errors.email}>
            <input
              type="email"
              value={form.email}
              onChange={e => set('email', e.target.value)}
              placeholder="email@example.com"
              style={inputStyle(!!errors.email)}
            />
          </Field>

          {/* Phone */}
          <Field label="Phone" error={errors.phone}>
            <input
              type="tel"
              value={form.phone}
              onChange={e => set('phone', e.target.value)}
              placeholder="+44 7700 000000"
              style={inputStyle(!!errors.phone)}
            />
          </Field>

          {/* Date of birth */}
          <Field label="Date of Birth *" error={errors.date_of_birth}>
            <input
              type="date"
              value={form.date_of_birth}
              onChange={e => set('date_of_birth', e.target.value)}
              style={inputStyle(!!errors.date_of_birth)}
            />
          </Field>

          {/* Primary position */}
          <Field label="Primary Position">
            <select
              value={form.primary_position}
              onChange={e => set('primary_position', e.target.value as Position | '')}
              style={inputStyle(false)}
            >
              <option value="">— Select position —</option>
              {POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>

          {/* Secondary positions */}
          <Field label="Secondary Positions">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {POSITIONS.filter(p => p !== 'Unspecified').map(pos => {
                const active = form.secondary_positions.includes(pos)
                return (
                  <button
                    type="button"
                    key={pos}
                    onClick={() => toggleSecondary(pos)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '999px',
                      border: '1px solid',
                      borderColor: active ? '#0062F4' : '#E5E7EB',
                      background: active ? '#E8F0FE' : '#FFFFFF',
                      color: active ? '#0062F4' : '#6B7280',
                      fontSize: '12px',
                      fontWeight: active ? '600' : '400',
                      cursor: 'pointer',
                    }}
                  >
                    {pos}
                  </button>
                )
              })}
            </div>
          </Field>

          {/* Two-col row: Type + Status */}
          <div style={{ display: 'flex', gap: '12px' }}>
            <Field label="Type" style={{ flex: 1 }}>
              <select
                value={form.player_type}
                onChange={e => set('player_type', e.target.value as PlayerType)}
                style={inputStyle(false)}
              >
                {playerTypeOptions.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Status" style={{ flex: 1 }}>
              <select
                value={form.status}
                onChange={e => set('status', e.target.value as PlayerStatus)}
                style={inputStyle(false)}
              >
                {PLAYER_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
          </div>

          {/* Subscription paid */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <input
              type="checkbox"
              id="sub-paid"
              checked={form.subscription_paid}
              onChange={e => set('subscription_paid', e.target.checked)}
              style={{ width: '18px', height: '18px', accentColor: '#0062F4', cursor: 'pointer' }}
            />
            <label htmlFor="sub-paid" style={{ fontSize: '14px', color: '#111827', cursor: 'pointer' }}>
              Subscription paid
            </label>
          </div>

          {/* Notes */}
          <Field label="Notes">
            <textarea
              value={form.notes}
              onChange={e => set('notes', e.target.value)}
              placeholder="Any additional notes…"
              rows={3}
              style={{ ...inputStyle(false), resize: 'vertical' }}
            />
          </Field>

          {/* ── CRM section (edit mode only) ── */}
          {isEdit && (
            <>
              <div style={{ height: '1px', background: '#E5E7EB', margin: '8px 0 20px' }} />

              {/* Career Stats */}
              <p style={{ margin: '0 0 12px', fontSize: '11px', fontWeight: '700', color: '#374151', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Career Stats
              </p>

              {statsLoading && (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
                  <div style={{
                    width: 24, height: 24,
                    border: '3px solid #E5E7EB',
                    borderTopColor: '#0062F4',
                    borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                  }} />
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                </div>
              )}

              {!statsLoading && statsError && (
                <p style={{ fontSize: '13px', color: '#92400E', background: '#FEF3C7', borderRadius: '8px', padding: '8px 12px', margin: '0 0 16px' }}>
                  Could not load stats: {statsError}
                </p>
              )}

              {!statsLoading && !statsError && (
                (() => {
                  const hasStats = stats && (
                    stats.tries > 0 || stats.conversions > 0 || stats.penalties > 0 ||
                    stats.dropGoals > 0 || stats.yellowCards > 0 || stats.redCards > 0 ||
                    stats.dotd > 0 || stats.mvpPoints > 0
                  )
                  const hasExtras = stats?.totalPoints != null || stats?.kickingPercentage != null
                  if (!hasStats && !hasExtras) return (
                    <p style={{ fontSize: '13px', fontStyle: 'italic', color: '#9CA3AF', textAlign: 'center', padding: '12px 0 20px', margin: 0 }}>
                      No match events recorded
                    </p>
                  )
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '20px' }}>
                      {stats?.totalPoints !== null && stats?.totalPoints !== undefined && <StatCard value={stats.totalPoints} label="Total Points" />}
                      {stats && stats.tries > 0       && <StatCard value={stats.tries}       label="Tries" />}
                      {stats && stats.conversions > 0 && <StatCard value={stats.conversions} label="Conversions" />}
                      {stats && stats.penalties > 0   && <StatCard value={stats.penalties}   label="Penalties" />}
                      {stats && stats.dropGoals > 0   && <StatCard value={stats.dropGoals}   label="Drop Goals" />}
                      {stats?.kickingPercentage !== null && stats?.kickingPercentage !== undefined && <StatCard value={`${stats.kickingPercentage}%`} label="Kicking %" />}
                      {stats && stats.yellowCards > 0 && <StatCard value={stats.yellowCards} label="Yellow Cards" />}
                      {stats && stats.redCards > 0    && <StatCard value={stats.redCards}    label="Red Cards" />}
                      {stats && stats.dotd > 0        && <StatCard value={stats.dotd}        label="DOTD" />}
                      {stats && stats.mvpPoints > 0   && <StatCard value={stats.mvpPoints}   label="MVP Points" />}
                    </div>
                  )
                })()
              )}

              {/* Total Caps (read-only from database) */}
              <Field label="Total Caps">
                <input
                  type="number"
                  value={player?.total_caps ?? 0}
                  readOnly
                  style={{ ...inputStyle(false), background: '#F9FAFB', color: '#6B7280', cursor: 'not-allowed' }}
                />
              </Field>

              {/* Court Fines */}
              <Field label="Court Fines">
                <textarea
                  value={form.court_fines}
                  onChange={e => set('court_fines', e.target.value)}
                  maxLength={1000}
                  placeholder="Record any court fines or notes…"
                  rows={3}
                  style={{ ...inputStyle(false), resize: 'vertical' }}
                />
                <div style={{ fontSize: '12px', color: '#9CA3AF', textAlign: 'right', marginTop: '2px' }}>
                  {form.court_fines.length}/1000
                </div>
              </Field>
            </>
          )}

          {/* Merge (Phase 19.0) — edit mode only, hidden for new/readOnly. Amber to signal caution. */}
          {isEdit && !readOnly && player && onMerge && (
            <button
              type="button"
              onClick={() => onMerge(player)}
              style={{
                width: '100%', minHeight: '44px',
                marginTop: '8px', marginBottom: '12px',
                background: '#FFFBEB',
                color: '#B45309',
                border: '1px solid #FCD34D',
                borderRadius: '10px',
                fontSize: '14px', fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Merge into existing player
            </button>
          )}

          {/* Actions */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '8px', paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 1, minHeight: '48px',
                border: '1px solid #E5E7EB', borderRadius: '10px',
                background: '#FFFFFF', color: '#6B7280',
                fontSize: '15px', fontWeight: '600', cursor: 'pointer',
              }}
            >
              {readOnly ? 'Close' : 'Cancel'}
            </button>
            {!readOnly && (
              <button
                type="submit"
                disabled={saving}
                style={{
                  flex: 2, minHeight: '48px',
                  background: saving ? '#7B2FFF' : '#0062F4',
                  color: '#FFFFFF', border: 'none', borderRadius: '10px',
                  fontSize: '15px', fontWeight: '600',
                  cursor: saving ? 'not-allowed' : 'pointer',
                  opacity: saving ? 0.75 : 1,
                }}
              >
                {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Player'}
              </button>
            )}
          </div>
        </form>

        {/* Responsive: centred modal on tablet/desktop */}
        <style>{`
          @media (min-width: 768px) {
            .player-sheet {
              top: 50% !important;
              left: 50% !important;
              right: auto !important;
              bottom: auto !important;
              transform: translate(-50%, -50%) !important;
              width: 520px !important;
              border-radius: 16px !important;
              max-height: 90vh !important;
            }
          }
        `}</style>
      </div>
    </>
  )
}

// ── Small helpers ──────────────────────────────────────────

function Field({
  label, error, children, style,
}: {
  label: string
  error?: string
  children: React.ReactNode
  style?: React.CSSProperties
}) {
  return (
    <div style={{ marginBottom: '14px', ...style }}>
      <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#374151', marginBottom: '5px' }}>
        {label}
      </label>
      {children}
      {error && <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#DC2626' }}>{error}</p>}
    </div>
  )
}

function StatCard({ value, label }: { value: number | string; label: string }) {
  return (
    <div style={{
      background: '#F9FAFB',
      borderRadius: '10px',
      padding: '12px',
      textAlign: 'center',
    }}>
      <div style={{ fontSize: '20px', fontWeight: '700', color: '#111827' }}>{value}</div>
      <div style={{ fontSize: '11px', fontWeight: '500', color: '#6B7280', marginTop: '2px' }}>{label}</div>
    </div>
  )
}

function inputStyle(hasError: boolean): React.CSSProperties {
  return {
    width: '100%',
    padding: '10px 12px',
    border: `1px solid ${hasError ? '#DC2626' : '#E5E7EB'}`,
    borderRadius: '8px',
    fontSize: '15px',
    color: '#111827',
    background: '#FFFFFF',
    outline: 'none',
    boxSizing: 'border-box',
  }
}
