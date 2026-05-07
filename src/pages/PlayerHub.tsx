// src/pages/PlayerHub.tsx
// Phase 21.2 — Hub Onboarding & Duplicate Prevention Flow
// State machine: login → looking → confirm → onboarding → hub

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
  phone: string         // always normalised
  playerId: string      // always set — identity without a DB record isn't valid
  email?: string
  birthday?: string
}

const PLACEHOLDER_DOB = '2000-01-01'

function readIdentity(): StoredIdentity | null {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.name === 'string' && typeof parsed?.playerId === 'string') return parsed
    return null
  } catch { return null }
}

function writeIdentity(id: StoredIdentity) {
  try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(id)) } catch { /* ignore */ }
}

function clearIdentity() {
  try { localStorage.removeItem(IDENTITY_KEY) } catch { /* ignore */ }
}

// ── Data shapes ───────────────────────────────────────────────────────────────

interface ClubInfo {
  id: string
  name: string
  playerTypes: string[]
  requireContactInfo: boolean
  requireBirthday: boolean
}

interface HubMatch {
  week: Week
  team: WeekTeam | null
  response: AvailabilityResponse | null
}

type AuthStep = 'login' | 'looking' | 'confirm' | 'onboarding' | 'hub'

// ── Tiny primitives ───────────────────────────────────────────────────────────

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

  // Club resolution (runs immediately on mount)
  const [clubStatus, setClubStatus] = useState<'loading' | 'ready' | 'no-club' | 'error'>('loading')
  const [club, setClub] = useState<ClubInfo | null>(null)
  const [clubErrorMsg, setClubErrorMsg] = useState('')

  // Auth state machine
  const [authStep, setAuthStep] = useState<AuthStep>(() =>
    readIdentity() ? 'hub' : 'login'
  )
  const [loginError, setLoginError] = useState('')
  const [pendingLogin, setPendingLogin] = useState<{ name: string; phone: string } | null>(null)

  // Hub data (valid once authStep === 'hub')
  const [identity, setIdentity] = useState<StoredIdentity | null>(() => readIdentity())
  const [player, setPlayer] = useState<Player | null>(null)
  const [matches, setMatches] = useState<HubMatch[]>([])
  const [profileSaved, setProfileSaved] = useState(false)

  // ── Step 1: Resolve slug → club (always, before any auth) ──────────────────

  useEffect(() => {
    if (!slug) { setClubStatus('no-club'); return }

    async function resolveClub() {
      const { data: clubRow, error: clubErr } = await supabase
        .from('clubs')
        .select('id, name')
        .eq('slug', slug)
        .maybeSingle()

      if (clubErr) { setClubStatus('error'); setClubErrorMsg(clubErr.message); return }
      if (!clubRow) { setClubStatus('no-club'); return }

      const { data: settingsRow } = await supabase
        .from('club_settings')
        .select('player_types, require_contact_info, require_birthday')
        .eq('club_id', clubRow.id)
        .limit(1)
        .maybeSingle()

      setClub({
        id: clubRow.id as string,
        name: clubRow.name as string,
        playerTypes: (settingsRow?.player_types as string[] | null) ?? ['Open'],
        requireContactInfo: (settingsRow?.require_contact_info as boolean | null) ?? false,
        requireBirthday: (settingsRow?.require_birthday as boolean | null) ?? false,
      })
      setClubStatus('ready')
    }

    resolveClub()
  }, [slug])

  // ── Step 2: Load hub data when authStep reaches 'hub' ──────────────────────

  const loadHubData = useCallback(async (playerId: string, clubId: string) => {
    const [{ data: playerRow }, { data: weeksRaw }, { data: teamsRaw }, { data: respRaw }] =
      await Promise.all([
        supabase.from('players').select('*').eq('id', playerId).maybeSingle(),
        supabase.from('weeks').select('*').eq('club_id', clubId).eq('status', 'Open'),
        supabase.from('week_teams').select('*'),
        supabase.from('availability_responses').select('*').eq('player_id', playerId),
      ])

    if (playerRow) setPlayer(playerRow as Player)

    const weeks  = (weeksRaw as Week[]               | null) ?? []
    const teams  = (teamsRaw as WeekTeam[]            | null) ?? []
    const resps  = (respRaw  as AvailabilityResponse[] | null) ?? []

    const teamsByWeek = new Map<string, WeekTeam[]>()
    teams.forEach(t => {
      const list = teamsByWeek.get(t.week_id) ?? []
      list.push(t)
      teamsByWeek.set(t.week_id, list)
    })

    const playableWeeks = weeks.filter(w => {
      const wt = teamsByWeek.get(w.id) ?? []
      return wt.length === 0 || wt.every(t => t.score_for === null && t.score_against === null)
    })

    const respByWeek = new Map(resps.map(r => [r.week_id, r]))
    setMatches(
      playableWeeks
        .map(week => ({
          week,
          team: (teamsByWeek.get(week.id) ?? [])[0] ?? null,
          response: respByWeek.get(week.id) ?? null,
        }))
        .sort((a, b) => a.week.start_date.localeCompare(b.week.start_date))
    )
  }, [])

  useEffect(() => {
    if (authStep !== 'hub' || !club || !identity?.playerId) return
    void loadHubData(identity.playerId, club.id)
  }, [authStep, club, identity, loadHubData])

  // ── Auth handlers ──────────────────────────────────────────────────────────

  async function handleLoginSubmit(name: string, phone: string) {
    if (!club) return
    setLoginError('')
    setAuthStep('looking')

    const normPhone = normalisePhone(phone)
    const { data: roster } = await supabase
      .from('players')
      .select('*')
      .eq('club_id', club.id)

    const matched = (roster as Player[] | null)?.find(p => {
      if (p.phone && normalisePhone(p.phone) === normPhone) return true
      if (p.name?.toLowerCase().trim() === name.toLowerCase().trim()) return true
      return false
    }) ?? null

    if (matched) {
      const next: StoredIdentity = {
        name: matched.name,
        phone: normPhone,
        playerId: matched.id,
        email: matched.email || undefined,
        birthday: matched.date_of_birth !== PLACEHOLDER_DOB ? matched.date_of_birth : undefined,
      }
      writeIdentity(next)
      setIdentity(next)
      setAuthStep('hub')
    } else {
      setPendingLogin({ name: name.trim(), phone: normPhone })
      setAuthStep('confirm')
    }
  }

  function handleConfirmNo() {
    setPendingLogin(null)
    setLoginError("Details don't match. Please ensure you use the correct phone number.")
    setAuthStep('login')
  }

  async function handleOnboardingSubmit(
    email: string, birthday: string, primaryPosition: Position,
  ): Promise<{ error: string | null }> {
    if (!club || !pendingLogin) return { error: 'Missing club or login details' }

    const defaultPlayerType = club.playerTypes[0] ?? 'Open'

    const { data: newPlayer, error: insertErr } = await supabase
      .from('players')
      .insert({
        name: pendingLogin.name,
        phone: pendingLogin.phone,
        email,
        date_of_birth: birthday,
        primary_position: primaryPosition,
        secondary_positions: [],
        player_type: defaultPlayerType,
        status: 'Active',
        subscription_paid: false,
        club_id: club.id,
      })
      .select('id')
      .single()

    if (insertErr || !newPlayer) {
      return { error: insertErr?.message ?? 'Could not create player record. Please try again.' }
    }

    const next: StoredIdentity = {
      name: pendingLogin.name,
      phone: pendingLogin.phone,
      playerId: newPlayer.id as string,
      email,
      birthday,
    }
    writeIdentity(next)
    setIdentity(next)
    setPendingLogin(null)
    setAuthStep('hub')
    return { error: null }
  }

  // ── Hub handlers ───────────────────────────────────────────────────────────

  function handleEditIdentity() {
    clearIdentity()
    setIdentity(null)
    setPlayer(null)
    setMatches([])
    setLoginError('')
    setAuthStep('login')
  }

  const handleResponseSubmit = useCallback(async (
    weekId: string, availability: Availability, note: string,
  ) => {
    if (!player || !club) return { ok: false, error: 'No player' }
    const { error } = await supabase
      .from('availability_responses')
      .upsert({
        week_id: weekId,
        player_id: player.id,
        club_id: club.id,
        availability,
        availability_note: note.trim() || null,
      }, { onConflict: 'week_id,player_id' })
    if (error) return { ok: false, error: error.message }
    if (identity?.playerId) await loadHubData(identity.playerId, club.id)
    return { ok: true }
  }, [player, club, identity, loadHubData])

  const handleProfileSave = useCallback(async (
    primary: Position | '', secondary: Position[], email?: string, birthday?: string,
  ) => {
    if (!player) return { ok: false, error: 'No player' }
    const patch: Record<string, unknown> = {
      primary_position: primary || null,
      secondary_positions: secondary,
    }
    if (email) patch.email = email
    if (birthday && birthday !== PLACEHOLDER_DOB) patch.date_of_birth = birthday
    const { error } = await supabase.from('players').update(patch).eq('id', player.id)
    if (error) return { ok: false, error: error.message }
    if (identity && (email || birthday)) {
      const next = { ...identity, ...(email ? { email } : {}), ...(birthday ? { birthday } : {}) }
      writeIdentity(next)
      setIdentity(next)
    }
    setProfileSaved(true)
    setTimeout(() => setProfileSaved(false), 2500)
    setPlayer(p => p ? { ...p, primary_position: primary || null, secondary_positions: secondary } as Player : p)
    return { ok: true }
  }, [player, identity])

  // ── Render: club resolution ────────────────────────────────────────────────

  if (clubStatus === 'loading') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    )
  }

  if (clubStatus === 'no-club') {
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

  if (clubStatus === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">Something went wrong</h1>
          <p className="text-sm text-red-600">{clubErrorMsg}</p>
        </div>
      </div>
    )
  }

  // ── Render: auth state machine ─────────────────────────────────────────────

  if (authStep === 'login') {
    return (
      <LoginView
        clubName={club!.name}
        error={loginError}
        onSubmit={handleLoginSubmit}
      />
    )
  }

  if (authStep === 'looking') {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-brand-accent rounded-full animate-spin" />
        <p className="text-sm text-gray-500">Looking up your record…</p>
      </div>
    )
  }

  if (authStep === 'confirm') {
    return (
      <ConfirmNewView
        onConfirmYes={() => setAuthStep('onboarding')}
        onConfirmNo={handleConfirmNo}
      />
    )
  }

  if (authStep === 'onboarding') {
    return (
      <OnboardingForm
        clubName={club!.name}
        pendingName={pendingLogin?.name ?? ''}
        pendingPhone={pendingLogin?.phone ?? ''}
        onSubmit={handleOnboardingSubmit}
      />
    )
  }

  // authStep === 'hub'
  return (
    <div className="min-h-screen bg-gray-50">
      <ProfileHeader
        clubName={club!.name}
        identity={identity}
        player={player}
        profileSaved={profileSaved}
        requireContactInfo={club!.requireContactInfo}
        requireBirthday={club!.requireBirthday}
        onEdit={handleEditIdentity}
        onSave={handleProfileSave}
      />
      <main className="max-w-2xl mx-auto px-4 py-6 pb-20 space-y-8">
        {player
          ? <MatchesView matches={matches} onSubmit={handleResponseSubmit} />
          : (
            <div className="bg-white rounded-xl border border-gray-200 p-6 text-center shadow-sm">
              <div className="w-8 h-8 border-4 border-gray-200 border-t-brand-accent rounded-full animate-spin mx-auto" />
            </div>
          )
        }
      </main>
    </div>
  )
}

// ── Step 1: Login view ────────────────────────────────────────────────────────

function LoginView({
  clubName, error, onSubmit,
}: {
  clubName: string
  error: string
  onSubmit: (name: string, phone: string) => void
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !phone.trim()) return
    onSubmit(name, phone)
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">{clubName}</h1>
          <p className="text-sm text-gray-500 mt-1">Player Hub</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Full Name</label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="name"
              className="mt-1 w-full px-3 py-2.5 border border-gray-300 rounded-lg text-gray-900 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Phone Number</label>
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="e.g. 07700 900123"
              autoComplete="tel"
              className="mt-1 w-full px-3 py-2.5 border border-gray-300 rounded-lg text-gray-900 text-sm"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
          )}

          <button
            type="submit"
            disabled={!name.trim() || !phone.trim()}
            className="w-full py-3 bg-brand-primary text-white rounded-lg font-semibold text-sm disabled:opacity-50"
          >
            Continue
          </button>
        </form>
      </div>
    </div>
  )
}

// ── Step 3: Confirm new player ────────────────────────────────────────────────

function ConfirmNewView({
  onConfirmYes, onConfirmNo,
}: {
  onConfirmYes: () => void
  onConfirmNo: () => void
}) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 text-center w-full max-w-sm">
        <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4">
          <span className="text-2xl">🤔</span>
        </div>
        <h2 className="text-lg font-bold text-gray-900 mb-2">We couldn't find your record</h2>
        <p className="text-sm text-gray-600 mb-6">
          We don't have a player matching those details. Are you a new player joining the club?
        </p>
        <div className="flex flex-col gap-3">
          <button
            onClick={onConfirmYes}
            className="w-full py-3 bg-brand-primary text-white rounded-lg font-semibold text-sm"
          >
            Yes, I am a new player
          </button>
          <button
            onClick={onConfirmNo}
            className="w-full py-3 bg-gray-100 text-gray-700 rounded-lg font-semibold text-sm"
          >
            No, let me try again
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Step 3b: Onboarding form ──────────────────────────────────────────────────

function OnboardingForm({
  clubName, pendingName, pendingPhone, onSubmit,
}: {
  clubName: string
  pendingName: string
  pendingPhone: string
  onSubmit: (email: string, birthday: string, position: Position) => Promise<{ error: string | null }>
}) {
  const [email, setEmail] = useState('')
  const [birthday, setBirthday] = useState('')
  const [primary, setPrimary] = useState<Position | ''>('')
  const [errors, setErrors] = useState<{ email?: string; birthday?: string; primary?: string; submit?: string }>({})
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!email.trim()) errs.email = 'Email is required'
    else if (!email.includes('@') || !email.includes('.')) errs.email = 'Enter a valid email address'
    if (!birthday) errs.birthday = 'Birthday is required'
    if (!primary) errs.primary = 'Primary position is required'
    if (Object.keys(errs).length > 0) { setErrors(errs); return }

    setSubmitting(true)
    setErrors({})
    const result = await onSubmit(email.trim(), birthday, primary as Position)
    setSubmitting(false)
    if (result.error) setErrors({ submit: result.error })
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <h1 className="text-xl font-bold text-gray-900">Join {clubName}</h1>
          <p className="text-sm text-gray-500 mt-1">Complete your profile to get started</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          {/* Pre-filled, read-only */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Name</label>
              <div className="mt-1 px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-600 truncate">
                {pendingName}
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Phone</label>
              <div className="mt-1 px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-600 truncate">
                {pendingPhone}
              </div>
            </div>
          </div>

          {/* Email — always required */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              Email Address <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={e => { setEmail(e.target.value); setErrors(v => ({ ...v, email: undefined })) }}
              placeholder="you@example.com"
              className={`mt-1 w-full px-3 py-2.5 border rounded-lg text-sm text-gray-900 ${errors.email ? 'border-red-400' : 'border-gray-300'}`}
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
          </div>

          {/* Birthday — always required */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              Birthday <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={birthday}
              onChange={e => { setBirthday(e.target.value); setErrors(v => ({ ...v, birthday: undefined })) }}
              className={`mt-1 w-full px-3 py-2.5 border rounded-lg text-sm text-gray-900 ${errors.birthday ? 'border-red-400' : 'border-gray-300'}`}
            />
            {errors.birthday && <p className="mt-1 text-xs text-red-600">{errors.birthday}</p>}
          </div>

          {/* Primary position — always required */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              Primary Position <span className="text-red-500">*</span>
            </label>
            <select
              value={primary}
              onChange={e => { setPrimary(e.target.value as Position | ''); setErrors(v => ({ ...v, primary: undefined })) }}
              className={`mt-1 w-full px-3 py-2.5 border rounded-lg text-sm text-gray-900 bg-white ${errors.primary ? 'border-red-400' : 'border-gray-300'}`}
            >
              <option value="">Select position…</option>
              {POSITIONS.filter(p => p !== 'Unspecified').map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            {errors.primary && <p className="mt-1 text-xs text-red-600">{errors.primary}</p>}
          </div>

          {errors.submit && (
            <p className="text-xs font-medium text-red-600 bg-red-50 px-3 py-2 rounded-lg">{errors.submit}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-brand-primary text-white rounded-lg font-bold text-sm mt-4 disabled:opacity-50"
          >
            {submitting ? 'Joining…' : `Join ${clubName}`}
          </button>
        </form>
      </div>
    </div>
  )
}

// ── Hub: Profile header (sticky, authenticated state only) ────────────────────

function ProfileHeader({
  clubName, identity, player, profileSaved, requireContactInfo, requireBirthday,
  onEdit, onSave,
}: {
  clubName: string
  identity: StoredIdentity | null
  player: Player | null
  profileSaved: boolean
  requireContactInfo: boolean
  requireBirthday: boolean
  onEdit: () => void
  onSave: (primary: Position | '', secondary: Position[], email?: string, birthday?: string) => Promise<{ ok: boolean; error?: string }>
}) {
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

  async function handleSave() {
    setSavingProfile(true)
    await onSave(primary, secondary, editEmail || undefined, editBirthday || undefined)
    setSavingProfile(false)
  }

  const isDirty = useMemo(() => {
    if (!player) return false
    const sameSec =
      secondary.length === (player.secondary_positions?.length ?? 0) &&
      secondary.every(p => player.secondary_positions?.includes(p))
    const emailChanged = requireContactInfo && editEmail !== (identity?.email ?? '')
    const dobChanged = requireBirthday && editBirthday !== (
      identity?.birthday && identity.birthday !== PLACEHOLDER_DOB ? identity.birthday : ''
    )
    return primary !== (player.primary_position ?? '') || !sameSec || emailChanged || dobChanged
  }, [primary, secondary, player, editEmail, editBirthday, identity, requireContactInfo, requireBirthday])

  return (
    <header className="sticky top-0 z-20 bg-gray-50 border-b border-gray-200">
      <div className="max-w-2xl mx-auto px-4 py-4">
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h1 className="text-base font-bold text-gray-900 truncate">{clubName}</h1>
          <span className="text-xs text-gray-500">Player Hub</span>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-gray-900 truncate">
                {player?.name ?? identity?.name}
              </div>
              <div className="text-xs text-gray-500 truncate">{identity?.phone}</div>
            </div>
            <button
              onClick={onEdit}
              className="text-xs font-medium text-brand-primary hover:underline flex-shrink-0"
            >
              Not me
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
                  <SecondaryPicker value={secondary} primary={primary} onChange={setSecondary} />
                </div>
              </div>

              {requireContactInfo && (
                <div>
                  <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Email *</label>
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
                  <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Birthday *</label>
                  <input
                    type="date"
                    value={editBirthday}
                    onChange={e => setEditBirthday(e.target.value)}
                    className="mt-1 w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-900"
                  />
                </div>
              )}

              {isDirty && (
                <button
                  onClick={handleSave}
                  disabled={savingProfile}
                  className="w-full h-9 bg-white border border-brand-primary text-brand-primary rounded-lg text-xs font-semibold disabled:opacity-50"
                >
                  {savingProfile ? 'Saving…' : 'Save profile'}
                </button>
              )}
              {profileSaved && (
                <div className="text-xs font-semibold text-green-700">✓ Profile updated</div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

// ── Secondary positions multi-select ─────────────────────────────────────────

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

// ── Matches view ──────────────────────────────────────────────────────────────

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

// ── Match card ────────────────────────────────────────────────────────────────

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
              >✕</button>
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
