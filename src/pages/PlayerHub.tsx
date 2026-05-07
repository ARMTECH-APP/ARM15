// src/pages/PlayerHub.tsx
// Phase 21.0 — Player Availability Hub (Permanent Link)
// Public route: /hub/:slug
// Zero-login identity via localStorage + phone/name match within the club.

import { useEffect, useMemo, useState, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import {
  supabase, normalisePhone,
  type Player, type Position, type Week, type WeekTeam,
  type AvailabilityResponse, type Availability,
  POSITIONS,
} from '../lib/supabase'

// ── Local identity (localStorage) ─────────────────────────────────────────────

const IDENTITY_KEY = 'arm_player_identity'

interface StoredIdentity {
  name: string
  phone: string
  playerId?: string  // populated after first successful match
  email?: string
  birthday?: string
}

const PLACEHOLDER_DOB = '2000-01-01'

function readIdentity(): StoredIdentity | null {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.name === 'string' && typeof parsed?.phone === 'string') return parsed
    return null
  } catch { return null }
}

function writeIdentity(id: StoredIdentity) {
  try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(id)) } catch { /* ignore */ }
}

function clearIdentity() {
  try { localStorage.removeItem(IDENTITY_KEY) } catch { /* ignore */ }
}

// ── Hub data shape ────────────────────────────────────────────────────────────

interface HubMatch {
  week: Week
  team: WeekTeam | null  // first associated team for label/note context
  response: AvailabilityResponse | null
}

interface HubState {
  status: 'loading' | 'ready' | 'no-club' | 'error'
  clubId: string | null
  clubName: string
  player: Player | null
  matches: HubMatch[]
  requireContactInfo: boolean
  requireBirthday: boolean
  errorMsg?: string
}

// ── Tiny UI primitives ────────────────────────────────────────────────────────

function StatusPill({ status }: { status: Availability }) {
  const map: Record<Availability, { bg: string; fg: string; label: string }> = {
    Available:    { bg: 'bg-green-100', fg: 'text-green-700', label: '✓ Available' },
    Unavailable:  { bg: 'bg-red-100',   fg: 'text-red-700',   label: '✕ Unavailable' },
    TBC:          { bg: 'bg-amber-100', fg: 'text-amber-700', label: '? TBC' },
  }
  const s = map[status]
  return (
    <span className={`inline-block ${s.bg} ${s.fg} text-xs font-semibold px-2.5 py-1 rounded-full`}>
      {s.label}
    </span>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function PlayerHub() {
  const { slug } = useParams<{ slug: string }>()
  const [state, setState] = useState<HubState>({
    status: 'loading', clubId: null, clubName: '', player: null, matches: [],
    requireContactInfo: false, requireBirthday: false,
  })
  const [identity, setIdentity] = useState<StoredIdentity | null>(() => readIdentity())
  const [profileSaved, setProfileSaved] = useState(false)

  // ── Resolve club + (optionally) match player ────────────────────────────────
  const loadHub = useCallback(async () => {
    if (!slug) return
    setState(s => ({ ...s, status: 'loading' }))

    // 1. Resolve slug → club
    const { data: club, error: clubErr } = await supabase
      .from('clubs')
      .select('id, name')
      .eq('slug', slug)
      .maybeSingle()

    if (clubErr) return setState(s => ({ ...s, status: 'error', errorMsg: clubErr.message }))
    if (!club) return setState(s => ({ ...s, status: 'no-club' }))

    const clubId = club.id as string
    const clubName = club.name as string

    // 1b. Fetch club_settings for data-collection flags (Phase 21.1)
    const { data: settingsRow } = await supabase
      .from('club_settings')
      .select('require_contact_info, require_birthday')
      .eq('club_id', clubId)
      .limit(1)
      .maybeSingle()
    const requireContactInfo = (settingsRow?.require_contact_info as boolean | null) ?? false
    const requireBirthday = (settingsRow?.require_birthday as boolean | null) ?? false

    // 2. Match player if we have stored identity
    let player: Player | null = null
    if (identity?.phone && identity?.name) {
      const normPhone = normalisePhone(identity.phone)
      const { data: roster } = await supabase
        .from('players')
        .select('*')
        .eq('club_id', clubId)
      // Match in JS to support normalised phone + case-insensitive name
      const matched = (roster as Player[] | null)?.find(p => {
        if (p.phone && normalisePhone(p.phone) === normPhone) return true
        if (p.name?.toLowerCase().trim() === identity.name.toLowerCase().trim()) return true
        return false
      }) ?? null
      player = matched
      if (matched) {
        const next: StoredIdentity = { ...identity, playerId: matched.id }
        // Hydrate email/birthday from player record if not already in localStorage
        if (!next.email && matched.email) next.email = matched.email
        if (!next.birthday && matched.date_of_birth && matched.date_of_birth !== PLACEHOLDER_DOB) {
          next.birthday = matched.date_of_birth
        }
        if (JSON.stringify(next) !== JSON.stringify(identity)) {
          writeIdentity(next)
          setIdentity(next)
        }
      }
    }

    // 3. If matched, fetch playable weeks (Open + ALL teams unscored) and prior responses
    let matches: HubMatch[] = []
    if (player) {
      const [{ data: weeksRaw }, { data: teamsRaw }, { data: respRaw }] = await Promise.all([
        supabase.from('weeks').select('*').eq('club_id', clubId).eq('status', 'Open'),
        supabase.from('week_teams').select('*'),
        supabase.from('availability_responses').select('*').eq('player_id', player.id),
      ])

      const weeks = (weeksRaw as Week[] | null) ?? []
      const teams = (teamsRaw as WeekTeam[] | null) ?? []
      const responses = (respRaw as AvailabilityResponse[] | null) ?? []

      const teamsByWeek = new Map<string, WeekTeam[]>()
      teams.forEach(t => {
        const list = teamsByWeek.get(t.week_id) ?? []
        list.push(t)
        teamsByWeek.set(t.week_id, list)
      })

      // "Self-cleaning" filter — a week is hidden as soon as ANY team has a score.
      const playableWeeks = weeks.filter(w => {
        const wt = teamsByWeek.get(w.id) ?? []
        if (wt.length === 0) return true  // no teams yet — still playable
        return wt.every(t => t.score_for === null && t.score_against === null)
      })

      const respByWeek = new Map(responses.map(r => [r.week_id, r]))

      matches = playableWeeks
        .map(week => ({
          week,
          team: (teamsByWeek.get(week.id) ?? [])[0] ?? null,
          response: respByWeek.get(week.id) ?? null,
        }))
        .sort((a, b) => a.week.start_date.localeCompare(b.week.start_date))
    }

    setState({ status: 'ready', clubId, clubName, player, matches, requireContactInfo, requireBirthday })
  }, [slug, identity])

  useEffect(() => { void loadHub() }, [loadHub])

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleOnboard = useCallback((name: string, phone: string, email?: string, birthday?: string) => {
    const next: StoredIdentity = {
      name: name.trim(),
      phone: phone.trim(),
      ...(email ? { email: email.trim() } : {}),
      ...(birthday ? { birthday } : {}),
    }
    writeIdentity(next)
    setIdentity(next)
  }, [])

  const handleEditIdentity = useCallback(() => {
    clearIdentity()
    setIdentity(null)
    setState(s => ({ ...s, player: null, matches: [] }))
  }, [])

  const handleResponseSubmit = useCallback(async (
    weekId: string, availability: Availability, note: string,
  ) => {
    if (!state.player || !state.clubId) return { ok: false, error: 'No player' }
    // Phase 21.1 — guard mandatory profile fields before accepting any submission
    if (state.requireContactInfo && !identity?.email?.trim()) {
      return { ok: false, error: 'Please add your email address to your profile before submitting.' }
    }
    if (state.requireBirthday && (!identity?.birthday || identity.birthday === PLACEHOLDER_DOB)) {
      return { ok: false, error: 'Please add your birthday to your profile before submitting.' }
    }
    const { error } = await supabase
      .from('availability_responses')
      .upsert({
        week_id: weekId,
        player_id: state.player.id,
        club_id: state.clubId,
        availability,
        availability_note: note.trim() || null,
      }, { onConflict: 'week_id,player_id' })
    if (error) return { ok: false, error: error.message }
    await loadHub()
    return { ok: true }
  }, [state.player, state.clubId, loadHub])

  const handleProfileSave = useCallback(async (
    primary: Position | '', secondary: Position[], email?: string, birthday?: string,
  ) => {
    if (!state.player) return { ok: false, error: 'No player' }
    const patch: Record<string, unknown> = {
      primary_position: primary || null,
      secondary_positions: secondary,
    }
    if (email) patch.email = email
    if (birthday && birthday !== PLACEHOLDER_DOB) patch.date_of_birth = birthday
    const { error } = await supabase
      .from('players')
      .update(patch)
      .eq('id', state.player.id)
    if (error) return { ok: false, error: error.message }
    // Persist to localStorage
    if (identity && (email || birthday)) {
      const next = { ...identity, ...(email ? { email } : {}), ...(birthday ? { birthday } : {}) }
      writeIdentity(next)
      setIdentity(next)
    }
    setProfileSaved(true)
    setTimeout(() => setProfileSaved(false), 2500)
    setState(s => s.player ? {
      ...s,
      player: { ...s.player, primary_position: primary || null, secondary_positions: secondary } as Player,
    } : s)
    return { ok: true }
  }, [state.player, identity])

  // ── Render ──────────────────────────────────────────────────────────────────

  if (state.status === 'loading') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    )
  }

  if (state.status === 'no-club') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">Club not found</h1>
          <p className="text-sm text-gray-500">
            The link <span className="font-mono">/hub/{slug}</span> isn't connected to a club.
            Double-check the URL with your coach.
          </p>
        </div>
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">Something went wrong</h1>
          <p className="text-sm text-red-600">{state.errorMsg}</p>
        </div>
      </div>
    )
  }

  // status === 'ready'
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Profile header (sticky) */}
      <ProfileHeader
        clubName={state.clubName}
        identity={identity}
        player={state.player}
        profileSaved={profileSaved}
        requireContactInfo={state.requireContactInfo}
        requireBirthday={state.requireBirthday}
        onOnboard={handleOnboard}
        onEdit={handleEditIdentity}
        onSave={handleProfileSave}
      />

      <main className="max-w-2xl mx-auto px-4 py-6 pb-20 space-y-8">
        {!state.player && identity ? (
          <NoMatchState onEdit={handleEditIdentity} />
        ) : !state.player ? null : (
          <MatchesView matches={state.matches} onSubmit={handleResponseSubmit} />
        )}
      </main>
    </div>
  )
}

// ── Profile header ────────────────────────────────────────────────────────────

function ProfileHeader({
  clubName, identity, player, profileSaved, requireContactInfo, requireBirthday,
  onOnboard, onEdit, onSave,
}: {
  clubName: string
  identity: StoredIdentity | null
  player: Player | null
  profileSaved: boolean
  requireContactInfo: boolean
  requireBirthday: boolean
  onOnboard: (name: string, phone: string, email?: string, birthday?: string) => void
  onEdit: () => void
  onSave: (primary: Position | '', secondary: Position[], email?: string, birthday?: string) => Promise<{ ok: boolean; error?: string }>
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [birthday, setBirthday] = useState('')
  const [submitErr, setSubmitErr] = useState('')

  const [primary, setPrimary] = useState<Position | ''>(player?.primary_position ?? '')
  const [secondary, setSecondary] = useState<Position[]>(player?.secondary_positions ?? [])
  const [editEmail, setEditEmail] = useState(identity?.email ?? '')
  const [editBirthday, setEditBirthday] = useState(
    identity?.birthday && identity.birthday !== PLACEHOLDER_DOB ? identity.birthday : ''
  )
  const [savingProfile, setSavingProfile] = useState(false)

  useEffect(() => {
    setPrimary(player?.primary_position ?? '')
    setSecondary(player?.secondary_positions ?? [])
  }, [player])

  useEffect(() => {
    setEditEmail(identity?.email ?? '')
    setEditBirthday(
      identity?.birthday && identity.birthday !== PLACEHOLDER_DOB ? identity.birthday : ''
    )
  }, [identity])

  const isOnboarding = !identity

  function handleOnboardSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitErr('')
    if (!name.trim() || !phone.trim()) {
      setSubmitErr('Name and phone are both required')
      return
    }
    if (requireContactInfo && !email.trim()) {
      setSubmitErr('Email address is required')
      return
    }
    if (requireContactInfo && email.trim() && !(email.includes('@') && email.includes('.'))) {
      setSubmitErr('Enter a valid email address')
      return
    }
    if (requireBirthday && !birthday) {
      setSubmitErr('Birthday is required')
      return
    }
    onOnboard(name, phone, email || undefined, birthday || undefined)
  }

  async function handleSavePositions() {
    setSavingProfile(true)
    await onSave(primary, secondary, editEmail || undefined, editBirthday || undefined)
    setSavingProfile(false)
  }

  const positionsDirty = useMemo(() => {
    if (!player) return false
    const sameSecondary =
      secondary.length === (player.secondary_positions?.length ?? 0) &&
      secondary.every(p => player.secondary_positions?.includes(p))
    const emailChanged = requireContactInfo && editEmail !== (identity?.email ?? '')
    const birthdayChanged = requireBirthday && editBirthday !== (
      identity?.birthday && identity.birthday !== PLACEHOLDER_DOB ? identity.birthday : ''
    )
    return primary !== (player.primary_position ?? '') || !sameSecondary || emailChanged || birthdayChanged
  }, [primary, secondary, player, editEmail, editBirthday, identity, requireContactInfo, requireBirthday])

  return (
    <header className="sticky top-0 z-20 bg-gray-50 border-b border-gray-200">
      <div className="max-w-2xl mx-auto px-4 py-4">
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <h1 className="text-base font-bold text-gray-900 truncate">{clubName}</h1>
          <span className="text-xs text-gray-500">Player Hub</span>
        </div>

        {isOnboarding ? (
          <form onSubmit={handleOnboardSubmit} className="space-y-2">
            <p className="text-sm text-gray-600">
              Welcome — enter your details to get started.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={name} onChange={e => setName(e.target.value)}
                placeholder="Full name *"
                className="px-3 py-2 border border-gray-300 rounded-lg text-gray-900 text-sm"
              />
              <input
                type="tel" inputMode="tel"
                value={phone} onChange={e => setPhone(e.target.value)}
                placeholder="Phone number *"
                className="px-3 py-2 border border-gray-300 rounded-lg text-gray-900 text-sm"
              />
            </div>
            {requireContactInfo && (
              <input
                type="email"
                value={email} onChange={e => setEmail(e.target.value)}
                placeholder="Email address *"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 text-sm"
              />
            )}
            {requireBirthday && (
              <div>
                <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Birthday *</label>
                <input
                  type="date"
                  value={birthday} onChange={e => setBirthday(e.target.value)}
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 text-sm"
                />
              </div>
            )}
            {submitErr && <p className="text-xs font-medium text-red-600">{submitErr}</p>}
            <button
              type="submit"
              className="w-full h-11 bg-brand-primary text-white rounded-xl text-sm font-semibold"
            >
              Continue
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-gray-900 truncate">
                  {player?.name ?? identity.name}
                </div>
                <div className="text-xs text-gray-500 truncate">{identity.phone}</div>
              </div>
              <button
                onClick={onEdit}
                className="text-xs font-medium text-brand-primary hover:underline flex-shrink-0"
              >
                Edit
              </button>
            </div>

            {player && (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Primary</label>
                    <select
                      value={primary}
                      onChange={e => setPrimary(e.target.value as Position | '')}
                      className="mt-1 w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white"
                    >
                      <option value="">—</option>
                      {POSITIONS.filter(p => p !== 'Unspecified').map(p => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Secondary</label>
                    <SecondaryPicker
                      value={secondary}
                      primary={primary}
                      onChange={setSecondary}
                    />
                  </div>
                </div>

                {/* Phase 21.1 — conditional email/birthday fields */}
                {requireContactInfo && (
                  <div>
                    <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                      Email *
                    </label>
                    <input
                      type="email"
                      value={editEmail}
                      onChange={e => setEditEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1 w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-900"
                    />
                  </div>
                )}
                {requireBirthday && (
                  <div>
                    <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                      Birthday *
                    </label>
                    <input
                      type="date"
                      value={editBirthday}
                      onChange={e => setEditBirthday(e.target.value)}
                      className="mt-1 w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-900"
                    />
                  </div>
                )}

                {positionsDirty && (
                  <button
                    onClick={handleSavePositions}
                    disabled={savingProfile}
                    className="w-full h-9 bg-white border border-brand-primary text-brand-primary rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    {savingProfile ? 'Saving…' : 'Save profile'}
                  </button>
                )}

                {profileSaved && (
                  <div className="text-xs font-semibold text-green-700 flex items-center gap-1">
                    ✓ Profile updated
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}

// ── Secondary positions multi-select (compact) ───────────────────────────────

function SecondaryPicker({
  value, primary, onChange,
}: {
  value: Position[]; primary: Position | ''; onChange: (next: Position[]) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative mt-1">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-left bg-white text-gray-900 truncate"
      >
        {value.length === 0 ? 'None' : value.join(', ')}
      </button>
      {open && (
        <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-gray-200 rounded-lg shadow-lg p-2 max-h-56 overflow-y-auto">
          {POSITIONS.filter(p => p !== 'Unspecified' && p !== primary).map(p => {
            const checked = value.includes(p)
            return (
              <label key={p} className="flex items-center gap-2 py-1 px-1 cursor-pointer hover:bg-gray-50 rounded">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onChange(checked ? value.filter(x => x !== p) : [...value, p])}
                  className="accent-brand-primary"
                />
                <span className="text-sm text-gray-800">{p}</span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── No-match state ────────────────────────────────────────────────────────────

function NoMatchState({ onEdit }: { onEdit: () => void }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 text-center shadow-sm">
      <h2 className="text-base font-semibold text-gray-900 mb-1">We couldn't find your record</h2>
      <p className="text-sm text-gray-500 mb-4">
        Your name and phone number don't match anyone on this club's roster yet.
        Ask your coach to add you, or check the spelling.
      </p>
      <button
        onClick={onEdit}
        className="h-10 px-4 bg-brand-primary text-white rounded-lg text-sm font-semibold"
      >
        Try a different name / phone
      </button>
    </div>
  )
}

// ── Matches view (Priority + Schedule) ───────────────────────────────────────

function MatchesView({
  matches, onSubmit,
}: {
  matches: HubMatch[]
  onSubmit: (weekId: string, availability: Availability, note: string) => Promise<{ ok: boolean; error?: string }>
}) {
  const priority = matches.filter(m => !m.response || m.response.availability === 'TBC')
  const schedule = matches.filter(m => m.response && m.response.availability !== 'TBC')

  if (matches.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-8 text-center shadow-sm">
        <h2 className="text-base font-semibold text-gray-900 mb-1">All clear</h2>
        <p className="text-sm text-gray-500">No upcoming games need a response right now.</p>
      </div>
    )
  }

  return (
    <>
      {priority.length > 0 && (
        <section>
          <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-3">
            Needs Response · {priority.length}
          </h2>
          <div className="space-y-3">
            {priority.map(m => (
              <MatchCard key={m.week.id} match={m} mode="priority" onSubmit={onSubmit} />
            ))}
          </div>
        </section>
      )}

      {schedule.length > 0 && (
        <section>
          <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-3">
            My Schedule · {schedule.length}
          </h2>
          <div className="space-y-2">
            {schedule.map(m => (
              <MatchCard key={m.week.id} match={m} mode="compact" onSubmit={onSubmit} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

// ── Match card ───────────────────────────────────────────────────────────────

function formatWindow(w: Week): string {
  try {
    const start = new Date(w.start_date)
    return start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  } catch { return w.label || w.start_date }
}

function MatchCard({
  match, mode, onSubmit,
}: {
  match: HubMatch
  mode: 'priority' | 'compact'
  onSubmit: (weekId: string, availability: Availability, note: string) => Promise<{ ok: boolean; error?: string }>
}) {
  const [expanded, setExpanded] = useState(mode === 'priority')
  const [note, setNote] = useState(match.response?.availability_note ?? '')
  const [showNote, setShowNote] = useState(false)
  const [busy, setBusy] = useState<Availability | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => { setNote(match.response?.availability_note ?? '') }, [match.response])

  // In priority mode the card stays expanded. In compact mode the user taps "Edit"
  // to expand it back into the priority editor.
  const isExpanded = mode === 'priority' ? true : expanded

  async function pick(value: Availability) {
    setBusy(value); setErr('')
    const res = await onSubmit(match.week.id, value, note)
    setBusy(null)
    if (!res.ok) setErr(res.error ?? 'Could not save')
    else if (mode === 'compact') setExpanded(false)
  }

  if (!isExpanded && match.response) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center justify-between opacity-80 shadow-sm">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 truncate">{match.week.label}</div>
          <div className="text-xs text-gray-500">{formatWindow(match.week)}</div>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <StatusPill status={match.response.availability} />
          <button
            onClick={() => setExpanded(true)}
            className="text-xs font-medium text-brand-primary hover:underline"
          >
            Edit
          </button>
        </div>
      </div>
    )
  }

  // Priority / expanded view
  return (
    <div className="bg-white rounded-xl border-l-4 border-brand-primary border-y border-r border-gray-200 shadow-md p-4">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 truncate">{match.week.label}</div>
          <div className="text-xs text-gray-500">{formatWindow(match.week)}</div>
        </div>
        {match.response && (
          <div className="flex items-center gap-2">
            <StatusPill status={match.response.availability} />
            {mode === 'compact' && (
              <button
                onClick={() => setExpanded(false)}
                className="text-xs text-gray-400 hover:text-gray-600"
                aria-label="Collapse"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      {match.week.notes && (
        <div className="bg-brand-light text-gray-800 text-xs rounded-lg px-3 py-2 mb-3 whitespace-pre-line">
          {match.week.notes}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 mb-3">
        {(['Available', 'TBC', 'Unavailable'] as Availability[]).map(opt => {
          const active = match.response?.availability === opt
          const isBusy = busy === opt
          return (
            <button
              key={opt}
              disabled={busy !== null}
              onClick={() => pick(opt)}
              className={`h-11 rounded-lg text-sm font-semibold transition border ${
                active
                  ? 'bg-brand-primary text-white border-brand-primary'
                  : 'bg-white text-brand-primary border-brand-primary hover:bg-brand-light'
              } disabled:opacity-50`}
            >
              {isBusy ? '…' : opt}
            </button>
          )
        })}
      </div>

      <button
        onClick={() => setShowNote(s => !s)}
        className="text-xs font-medium text-gray-500 hover:text-gray-800"
      >
        {showNote ? '− Hide note' : note ? '✎ Edit note' : '+ Add a note'}
      </button>
      {showNote && (
        <textarea
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Selection note for the coach…"
          rows={2}
          className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 resize-y"
        />
      )}

      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </div>
  )
}
