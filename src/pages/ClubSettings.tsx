import { useState, useEffect, useRef } from 'react'
import { Info, Copy, Check, Link } from 'lucide-react'
import { useClubSettings } from '../hooks/useClubSettings'
import { useAuth } from '../contexts/AuthContext'
import { getContrastColor, isValidHexColor } from '../lib/colorUtils'
import { DEFAULT_PLAYER_TYPES, supabase, type RenamePlayerTypeResult } from '../lib/supabase'

type RenameItem = { from: string; to: string; playerCount: number }

export default function ClubSettings() {
  const { clubSettings, loading, updateClubSettings } = useClubSettings()
  const { activeClubId } = useAuth()

  const [clubName, setClubName] = useState('')
  const [slug, setSlug] = useState('')
  const [originalSlug, setOriginalSlug] = useState<string | null>(null)
  const [slugCopied, setSlugCopied] = useState(false)
  const [brandColor, setBrandColor] = useState('#0062F4')
  const [logoUrl, setLogoUrl] = useState('')
  const [logoValid, setLogoValid] = useState(false)
  const [playerTypes, setPlayerTypes] = useState<string[]>(DEFAULT_PLAYER_TYPES)
  const [defaultTeams, setDefaultTeams] = useState<string[]>(['1st XV', '2nd XV'])
  const [defaultSquadSize, setDefaultSquadSize] = useState(22)
  const [requirePositions, setRequirePositions] = useState(true)
  const [requireContactInfo, setRequireContactInfo] = useState(false)
  const [requireBirthday, setRequireBirthday] = useState(false)
  const [showCapsOnExports, setShowCapsOnExports] = useState(true)
  const [trainingDays, setTrainingDays] = useState<{ id: string; label: string }[]>([{ id: '1', label: 'Wednesday' }])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  // Snapshot of player types last saved to DB — used to detect renames
  const loadedPlayerTypesRef = useRef<string[]>([])

  const [renameModal, setRenameModal] = useState<{
    renames: RenameItem[]
    phase: 'confirm' | 'processing' | 'error'
    errorMsg?: string
  } | null>(null)

  // Phase 21.0 — fetch slug directly from clubs table
  useEffect(() => {
    if (!activeClubId) return
    let cancelled = false
    supabase
      .from('clubs')
      .select('slug')
      .eq('id', activeClubId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return
        const s = (data.slug as string | null) ?? ''
        setSlug(s)
        setOriginalSlug(s || null)
      })
    return () => { cancelled = true }
  }, [activeClubId])

  // Sync from loaded settings
  useEffect(() => {
    if (!clubSettings) return
    setClubName(clubSettings.club_name ?? '')
    setBrandColor(clubSettings.primary_color ?? '#0062F4')
    setLogoUrl(clubSettings.logo_url ?? '')
    if (clubSettings.logo_url) {
      const testImg = new Image()
      testImg.onload = () => setLogoValid(true)
      testImg.onerror = () => setLogoValid(false)
      testImg.src = clubSettings.logo_url
    }
    const loadedTypes =
      clubSettings.player_types && clubSettings.player_types.length > 0
        ? clubSettings.player_types
        : DEFAULT_PLAYER_TYPES
    setPlayerTypes(loadedTypes)
    loadedPlayerTypesRef.current = loadedTypes
    setDefaultTeams(
      clubSettings.default_teams && clubSettings.default_teams.length > 0
        ? clubSettings.default_teams
        : ['1st XV', '2nd XV']
    )
    setDefaultSquadSize(clubSettings.default_squad_size ?? 22)
    setRequirePositions(clubSettings.require_positions_in_form ?? true)
    setRequireContactInfo(clubSettings.require_contact_info ?? false)
    setRequireBirthday(clubSettings.require_birthday ?? false)
    setShowCapsOnExports(clubSettings.show_caps_on_exports ?? true)
    const days = clubSettings.training_days
    setTrainingDays(
      days && days.length > 0 ? days : [{ id: '1', label: 'Wednesday' }]
    )
  }, [clubSettings])

  // Cleanup on unmount
  useEffect(() => {
    return () => { if (abortRef.current) abortRef.current.abort() }
  }, [])

  function addTeam() {
    if (defaultTeams.length >= 10) return
    setDefaultTeams(prev => [...prev, ''])
  }

  function removeTeam(idx: number) {
    if (defaultTeams.length <= 1) return
    setDefaultTeams(prev => prev.filter((_, i) => i !== idx))
  }

  function updateTeamName(idx: number, value: string) {
    setDefaultTeams(prev => prev.map((t, i) => i === idx ? value : t))
  }

  function addPlayerType() {
    if (playerTypes.length >= 8) return
    setPlayerTypes(prev => [...prev, ''])
  }

  function removePlayerType(idx: number) {
    if (playerTypes.length <= 1) return
    setPlayerTypes(prev => prev.filter((_, i) => i !== idx))
  }

  function updatePlayerType(idx: number, value: string) {
    setPlayerTypes(prev => prev.map((t, i) => i === idx ? value : t))
  }

  function movePlayerTypeUp(idx: number) {
    if (idx === 0) return
    setPlayerTypes(prev => {
      const next = [...prev]
      ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
      return next
    })
  }

  function movePlayerTypeDown(idx: number) {
    setPlayerTypes(prev => {
      if (idx >= prev.length - 1) return prev
      const next = [...prev]
      ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
      return next
    })
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!clubName.trim()) e.clubName = 'Club name is required'
    const trimmedSlug = slug.trim().toLowerCase()
    if (trimmedSlug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(trimmedSlug)) {
      e.slug = 'Use lowercase letters, numbers, and single hyphens (e.g. team-name)'
    } else if (trimmedSlug && (trimmedSlug.length < 3 || trimmedSlug.length > 40)) {
      e.slug = 'Slug must be 3–40 characters'
    }
    if (brandColor && !isValidHexColor(brandColor)) e.brandColor = 'Invalid hex color (e.g. #0062F4)'
    const trimmedTypes = playerTypes.map(t => t.trim())
    if (trimmedTypes.some(t => !t)) e.playerTypes = 'Player type names cannot be empty'
    const uniqueTypes = new Set(trimmedTypes.map(t => t.toLowerCase()))
    if (uniqueTypes.size !== trimmedTypes.length) e.playerTypes = 'Player types must be unique'
    const trimmedTeams = defaultTeams.map(t => t.trim()).filter(Boolean)
    if (trimmedTeams.length === 0) e.teams = 'At least one team is required'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  // Detect renames by set-diff: only treat as a rename when the count of
  // removed and added types match exactly (1-to-1 substitution). Insertion or
  // deletion alone produces unequal lengths and is treated as an add/remove,
  // not a rename — avoiding spurious cascade triggers.
  async function computeRenames(): Promise<RenameItem[]> {
    if (!activeClubId) return []
    const loaded  = loadedPlayerTypesRef.current
    const current = playerTypes.map(t => t.trim()).filter(Boolean)

    const removed = loaded.filter(t => !current.includes(t))
    const added   = current.filter(t => !loaded.includes(t))

    // Only cascade when it's a clean substitution (same count removed & added)
    if (removed.length === 0 || removed.length !== added.length) return []

    const items: RenameItem[] = []
    for (let i = 0; i < removed.length; i++) {
      const { count } = await supabase
        .from('players')
        .select('id', { count: 'exact', head: true })
        .eq('club_id', activeClubId)
        .eq('player_type', removed[i])
      items.push({ from: removed[i], to: added[i], playerCount: count ?? 0 })
    }
    return items
  }

  async function handleSave() {
    if (!validate()) return
    setSaving(true)

    const renames = await computeRenames()
    if (renames.length > 0) {
      setSaving(false)
      setRenameModal({ renames, phase: 'confirm' })
      return
    }

    await persistSettings()
  }

  async function confirmRename() {
    if (!renameModal || !activeClubId) return

    setRenameModal(prev => prev ? { ...prev, phase: 'processing' } : null)

    for (const rename of renameModal.renames) {
      const { data, error: rpcError } = await supabase.rpc('rename_custom_player_type', {
        club_uuid: activeClubId,
        old_type: rename.from,
        new_type: rename.to,
      })

      const result = data as RenamePlayerTypeResult | null

      if (rpcError || result?.success === false) {
        setRenameModal(prev => prev ? {
          ...prev,
          phase: 'error',
          errorMsg: rpcError?.message ?? result?.error ?? 'Rename failed. Please try again.',
        } : null)
        return
      }
    }

    // All renames succeeded — update snapshot so re-saves don't re-trigger
    loadedPlayerTypesRef.current = playerTypes.map(t => t.trim()).filter(Boolean)
    setRenameModal(null)

    await persistSettings()
  }

  async function persistSettings() {
    if (abortRef.current) abortRef.current.abort()
    abortRef.current = new AbortController()

    setSaving(true)
    setSaveSuccess(false)

    const trimmedTypes = playerTypes.map(t => t.trim()).filter(Boolean)
    const trimmedTeams = defaultTeams.map(t => t.trim()).filter(Boolean)
    const trimmedDays = trainingDays.map(d => ({ id: d.id, label: d.label.trim() })).filter(d => d.label)

    // Phase 21.0 — persist slug to clubs table directly
    const trimmedSlug = slug.trim().toLowerCase()
    if (trimmedSlug !== (originalSlug ?? '')) {
      const { error: slugErr } = await supabase
        .from('clubs')
        .update({ slug: trimmedSlug || null })
        .eq('id', activeClubId!)
      if (slugErr) {
        setSaving(false)
        setErrors({ slug: slugErr.code === '23505'
          ? 'This slug is already taken. Try another.'
          : slugErr.message })
        return
      }
      setOriginalSlug(trimmedSlug || null)
    }

    const { error } = await updateClubSettings({
      club_name: clubName.trim(),
      primary_color: brandColor || '#0062F4',
      logo_url: logoUrl.trim() || null,
      player_types: trimmedTypes.length > 0 ? trimmedTypes : DEFAULT_PLAYER_TYPES,
      default_teams: trimmedTeams,
      default_squad_size: defaultSquadSize,
      require_positions_in_form: requirePositions,
      require_contact_info: requireContactInfo,
      require_birthday: requireBirthday,
      show_caps_on_exports: showCapsOnExports,
      training_days: trimmedDays.length > 0 ? trimmedDays : [{ id: '1', label: 'Wednesday' }],
    })

    setSaving(false)
    if (error) {
      setErrors({ save: error })
    } else {
      setSaveSuccess(true)
      loadedPlayerTypesRef.current = playerTypes.map(t => t.trim()).filter(Boolean)
      setTimeout(() => setSaveSuccess(false), 3000)
    }
  }

  async function handleCopyHubLink() {
    const url = `${window.location.origin}/hub/${slug.trim()}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      const el = document.createElement('textarea')
      el.value = url
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    setSlugCopied(true)
    setTimeout(() => setSlugCopied(false), 2000)
  }

  const safeColor = isValidHexColor(brandColor) ? brandColor : '#0062F4'
  const textClass = getContrastColor(safeColor)

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[40vh]">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-brand-accent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 pb-20">
      <h1 className="text-xl font-bold text-gray-900 mb-2">Club Settings</h1>
      <p className="text-sm font-normal text-gray-500 mb-6">
        Customize your club's branding and default teams
      </p>

      <div className="space-y-6">

        {/* Club Name */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Club Name</label>
          <input
            type="text"
            value={clubName}
            onChange={e => {
              setClubName(e.target.value)
              if (errors.clubName) setErrors(prev => { const { clubName: _, ...rest } = prev; return rest })
            }}
            placeholder="e.g. Riverside RFC"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
          />
          {errors.clubName && <p className="text-xs font-medium text-red-600 mt-1">{errors.clubName}</p>}
        </div>

        {/* Player Hub Slug */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Player Hub Link</label>
          <p className="text-xs text-gray-500 mb-2">
            Public URL where players manage availability. Leave blank to disable.
          </p>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500 select-none">/hub/</span>
            <input
              type="text"
              value={slug}
              onChange={e => {
                setSlug(e.target.value)
                if (errors.slug) setErrors(prev => { const { slug: _, ...rest } = prev; return rest })
              }}
              placeholder="team-name"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-gray-900 lowercase"
            />
            <button
              type="button"
              onClick={handleCopyHubLink}
              disabled={!slug.trim()}
              className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            >
              {slugCopied ? <Check size={14} className="text-green-600" /> : <Link size={14} />}
              {slugCopied ? 'Copied!' : 'Copy Hub Link'}
            </button>
          </div>
          {errors.slug && <p className="text-xs font-medium text-red-600 mt-1">{errors.slug}</p>}
          {originalSlug && slug.trim().toLowerCase() !== originalSlug && (
            <div className="mt-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs font-medium text-amber-800">
                ⚠️ Changing this will break any existing links shared as <span className="font-mono">/hub/{originalSlug}</span>
              </p>
            </div>
          )}
          {originalSlug && slug.trim().toLowerCase() === originalSlug && (
            <p className="text-xs text-gray-500 mt-2">
              Live at <span className="font-mono text-brand-primary">{typeof window !== 'undefined' ? window.location.origin : ''}/hub/{originalSlug}</span>
            </p>
          )}
        </div>

        {/* Brand Color */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Brand Color</label>
          <div className="flex gap-3">
            <input
              type="text"
              value={brandColor}
              onChange={e => {
                const val = e.target.value
                setBrandColor(val)
                if (!isValidHexColor(val)) {
                  setErrors(prev => ({ ...prev, brandColor: 'Invalid hex color' }))
                } else {
                  setErrors(prev => { const { brandColor: _, ...rest } = prev; return rest })
                }
              }}
              placeholder="#0062F4"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
            />
            <input
              type="color"
              value={brandColor.startsWith('#') ? brandColor : '#0062F4'}
              onChange={e => setBrandColor(e.target.value)}
              className="w-12 h-12 p-1 border border-gray-300 rounded-lg cursor-pointer"
            />
          </div>
          {errors.brandColor && <p className="text-xs font-medium text-red-600 mt-1">{errors.brandColor}</p>}
          <p className="text-xs text-gray-500 mt-1">
            Primary color for buttons and headers.{' '}
            {textClass === 'text-gray-900' ? 'Will use black text.' : 'Will use white text.'}
          </p>
        </div>

        {/* Logo URL */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Logo URL</label>
          <input
            type="text"
            value={logoUrl}
            onChange={e => {
              setLogoUrl(e.target.value)
              if (e.target.value) {
                const testImg = new Image()
                testImg.onload = () => setLogoValid(true)
                testImg.onerror = () => setLogoValid(false)
                testImg.src = e.target.value
              } else {
                setLogoValid(false)
              }
            }}
            placeholder="https://example.com/logo.png"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
          />
          {logoUrl && !logoValid && (
            <p className="text-xs font-medium text-amber-600 mt-1">Warning: Could not load image from this URL</p>
          )}
          {logoUrl && logoValid && (
            <div className="mt-3">
              <p className="text-xs text-gray-500 mb-2">Preview:</p>
              <img
                src={logoUrl}
                alt="Logo preview"
                className="max-h-12 max-w-full object-contain"
                onError={() => setLogoValid(false)}
              />
            </div>
          )}
        </div>

        {/* Training Schedule */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Training Schedule</label>
          <p className="text-xs text-gray-500 mb-3">Days used for tracking attendance each week</p>

          <div className="space-y-3">
            {trainingDays.map((day, idx) => (
              <div key={day.id} className="flex items-center gap-3">
                <input
                  type="text"
                  value={day.label}
                  onChange={e => setTrainingDays(prev => prev.map((d, i) => i === idx ? { ...d, label: e.target.value } : d))}
                  placeholder="e.g. Wednesday"
                  className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-gray-900"
                />
                <button
                  type="button"
                  onClick={() => setTrainingDays(prev => prev.filter((_, i) => i !== idx))}
                  disabled={trainingDays.length <= 1}
                  className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Remove
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setTrainingDays(prev => [...prev, { id: String(Date.now()), label: '' }])}
              className="w-full rounded-lg bg-ui-base px-4 py-3 text-sm font-medium text-brand-accent"
            >
              + Add Training Day
            </button>
          </div>
        </div>

        {/* Default Teams */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <label className="text-sm font-medium text-gray-700">Default Teams</label>
            <div className="group relative">
              <Info className="w-4 h-4 text-gray-400" />
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-2 bg-gray-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">
                Changing defaults won't update existing weeks
                <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-1 border-4 border-transparent border-t-gray-900" />
              </div>
            </div>
          </div>
          <p className="text-xs text-gray-500 mb-3">These teams will pre-fill when creating a new week</p>

          <div className="space-y-3">
            {defaultTeams.map((team, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  value={team}
                  onChange={e => updateTeamName(idx, e.target.value)}
                  placeholder="e.g., 1st XV"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
                />
                <button
                  type="button"
                  onClick={() => removeTeam(idx)}
                  disabled={defaultTeams.length <= 1}
                  className="px-3 py-2 text-sm font-medium text-red-600 hover:text-red-700 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  Remove
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addTeam}
              disabled={defaultTeams.length >= 10}
              className="text-sm font-medium text-brand-primary hover:text-brand-accent disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              + Add Team
            </button>

            {defaultTeams.length >= 10 && (
              <p className="text-xs text-gray-500">Maximum 10 teams</p>
            )}
          </div>

          {errors.teams && <p className="text-xs font-medium text-red-600 mt-1">{errors.teams}</p>}
        </div>

        {/* Player Types */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Player Types</label>
          <p className="text-xs text-gray-500 mb-3">Squad categories shown in player forms and the selection board</p>

          <div className="space-y-3">
            {playerTypes.map((type, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => movePlayerTypeUp(idx)}
                    disabled={idx === 0}
                    className="w-6 h-5 flex items-center justify-center text-xs text-gray-400 hover:text-gray-600 disabled:opacity-30 disabled:cursor-not-allowed leading-none"
                    aria-label="Move up"
                  >▲</button>
                  <button
                    type="button"
                    onClick={() => movePlayerTypeDown(idx)}
                    disabled={idx === playerTypes.length - 1}
                    className="w-6 h-5 flex items-center justify-center text-xs text-gray-400 hover:text-gray-600 disabled:opacity-30 disabled:cursor-not-allowed leading-none"
                    aria-label="Move down"
                  >▼</button>
                </div>
                <input
                  type="text"
                  value={type}
                  onChange={e => updatePlayerType(idx, e.target.value)}
                  placeholder="e.g. Performance"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
                />
                <button
                  type="button"
                  onClick={() => removePlayerType(idx)}
                  disabled={playerTypes.length <= 1}
                  className="px-3 py-2 text-sm font-medium text-red-600 hover:text-red-700 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  Remove
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addPlayerType}
              disabled={playerTypes.length >= 8}
              className="text-sm font-medium text-brand-primary hover:text-brand-accent disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              + Add Player Type
            </button>

            {playerTypes.length >= 8 && (
              <p className="text-xs text-gray-500">Maximum 8 player types</p>
            )}
          </div>

          {errors.playerTypes && <p className="text-xs font-medium text-red-600 mt-1">{errors.playerTypes}</p>}
        </div>

        {/* Default Squad Size */}
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Default Squad Size</label>
          <input
            type="number"
            value={defaultSquadSize}
            onChange={e => {
              const val = parseInt(e.target.value, 10)
              setDefaultSquadSize(isNaN(val) ? 22 : val)
            }}
            placeholder="22"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
          />
          <p className="text-xs text-gray-500 mt-1">
            Total players (starters + bench) for new weeks. Current week: {clubSettings?.default_squad_size ?? 22}
          </p>
        </div>

        {/* Availability Form */}
        <div>
          <h3 className="text-lg font-semibold text-gray-900 mb-3">Availability Form</h3>
          <div className="space-y-4">

            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-medium text-gray-700">Ask for positions</label>
                <p className="text-xs text-gray-500">Players will see primary/secondary position dropdowns</p>
              </div>
              <button
                type="button"
                onClick={() => setRequirePositions(v => !v)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${requirePositions ? 'bg-brand-accent' : 'bg-gray-200'}`}
                role="switch"
                aria-checked={requirePositions}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${requirePositions ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-medium text-gray-700">Ask for Email and Phone</label>
                <p className="text-xs text-gray-500">Collect contact info to build out your roster database</p>
              </div>
              <button
                type="button"
                onClick={() => setRequireContactInfo(v => !v)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${requireContactInfo ? 'bg-brand-accent' : 'bg-gray-200'}`}
                role="switch"
                aria-checked={requireContactInfo}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${requireContactInfo ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-medium text-gray-700">Ask for Birthday</label>
                <p className="text-xs text-gray-500">Collect date of birth for player records</p>
              </div>
              <button
                type="button"
                onClick={() => setRequireBirthday(v => !v)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${requireBirthday ? 'bg-brand-accent' : 'bg-gray-200'}`}
                role="switch"
                aria-checked={requireBirthday}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${requireBirthday ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-medium text-gray-700">Show Player Caps on Team Exports</label>
                <p className="text-xs text-gray-500">Include the player's total caps next to their name when copying the team sheet or exporting to PDF</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCapsOnExports(v => !v)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${showCapsOnExports ? 'bg-brand-accent' : 'bg-gray-200'}`}
                role="switch"
                aria-checked={showCapsOnExports}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${showCapsOnExports ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>

          </div>
        </div>

        {/* Save error */}
        {errors.save && (
          <p className="text-sm font-medium text-red-600">{errors.save}</p>
        )}

        {/* Save button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          style={{ backgroundColor: safeColor }}
          className={`w-full h-12 hover:opacity-90 ${textClass} text-sm font-semibold rounded-xl transition-opacity disabled:opacity-50`}
        >
          {saving ? 'Saving…' : saveSuccess ? 'Saved!' : 'Save Settings'}
        </button>

      </div>

      {/* Rename confirmation / progress modal */}
      {renameModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={renameModal.phase === 'confirm' ? () => setRenameModal(null) : undefined}
          />
          <div className="relative bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">

            {renameModal.phase === 'confirm' && (
              <>
                <h2 className="text-lg font-bold text-gray-900">Rename Player Types</h2>
                <p className="text-sm text-gray-500">
                  {renameModal.renames.length === 1
                    ? 'This rename will update all affected players to use the new type name.'
                    : 'These renames will update all affected players to use the new type names.'}
                </p>

                <div className="space-y-3">
                  {renameModal.renames.map((r, i) => (
                    <div key={i} className="bg-gray-50 rounded-lg px-4 py-3">
                      <div className="flex items-center gap-2 text-sm font-medium text-gray-900 flex-wrap">
                        <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded">{r.from}</span>
                        <span className="text-gray-400">→</span>
                        <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded">{r.to}</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {r.playerCount === 0
                          ? 'No players currently tagged with this type'
                          : `${r.playerCount} player${r.playerCount !== 1 ? 's' : ''} will be updated`}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setRenameModal(null)}
                    className="flex-1 h-11 border border-gray-300 rounded-xl text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmRename}
                    className="flex-1 h-11 bg-brand-accent text-white rounded-xl text-sm font-semibold hover:bg-brand-accent/90"
                  >
                    Confirm Rename
                  </button>
                </div>
              </>
            )}

            {renameModal.phase === 'processing' && (
              <>
                <h2 className="text-lg font-bold text-gray-900">Renaming Players…</h2>
                <div className="space-y-3">
                  {renameModal.renames.map((r, i) => (
                    <div key={i} className="bg-gray-50 rounded-lg px-4 py-3">
                      <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
                        <div className="w-4 h-4 border-2 border-brand-primary border-t-transparent rounded-full animate-spin flex-shrink-0" />
                        <span>"{r.from}" → "{r.to}"</span>
                      </div>
                      {r.playerCount > 0 && (
                        <p className="text-xs text-gray-400 mt-1 ml-6">
                          Updating {r.playerCount} player{r.playerCount !== 1 ? 's' : ''}…
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {renameModal.phase === 'error' && (
              <>
                <h2 className="text-lg font-bold text-gray-900">Rename Failed</h2>
                <p className="text-sm text-red-600">{renameModal.errorMsg}</p>
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setRenameModal(null)}
                    className="flex-1 h-11 border border-gray-300 rounded-xl text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmRename}
                    className="flex-1 h-11 bg-brand-accent text-white rounded-xl text-sm font-semibold hover:bg-brand-accent/90"
                  >
                    Try Again
                  </button>
                </div>
              </>
            )}

          </div>
        </div>
      )}
    </div>
  )
}
