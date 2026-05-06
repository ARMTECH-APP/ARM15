# 🚨 ARM App — Security, Performance & Code Quality Audit

**Date:** 2026-05-05  
**Reviewer:** Principal Architect (AI-assisted)  
**Focus:** Security vulnerabilities, multi-tenancy leaks, N+1 queries, race conditions, tech debt, code smells  
**Phase:** ~20 active phases, multi-tenant architecture, RDO layer

---

## 🚨 1. CRITICAL: Security & Multi-Tenancy Leaks

### Issue 1.1: Cross-Tenant Data Deletion via RPC
**File:** `supabase/migrations/034_fix_merge_players_jsonb.sql`

**The Problem:** Your `merge_players` RPC is a `SECURITY DEFINER` function (which bypasses RLS). It verifies that the `primary_id` and `duplicate_id` belong to the same club, but it never verifies that the caller actually has access to that club. Any authenticated user (a coach from Club A) can pass UUIDs belonging to Club B and permanently delete their players.

**The Solution:**
Add an authorization guard immediately after looking up the club IDs.

```sql
CREATE OR REPLACE FUNCTION public.merge_players(primary_id UUID, duplicate_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_primary_club   UUID;
  v_duplicate_club UUID;
BEGIN
  IF primary_id = duplicate_id THEN RAISE EXCEPTION 'Cannot merge a player into themselves'; END IF;

  SELECT club_id INTO v_primary_club FROM players WHERE id = primary_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Primary player not found'; END IF;

  -- NEW: Authorization Guard
  IF NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND club_id = v_primary_club
    UNION
    SELECT 1 FROM rdo_club_access WHERE user_id = auth.uid() AND club_id = v_primary_club
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You do not have access to this club';
  END IF;

  SELECT club_id INTO v_duplicate_club FROM players WHERE id = duplicate_id;
  IF v_primary_club IS DISTINCT FROM v_duplicate_club THEN
    RAISE EXCEPTION 'Players must belong to the same club';
  END IF;

  -- ... [Keep the rest of the function exactly as is] ...
```

### Issue 1.2: RDO Privilege Escalation via Parameter Spoofing
**File:** `supabase/migrations/023_phase_17_5_rfc_pool.sql`

**The Problem:** The `get_rfc_player_pool(user_uuid UUID)` RPC takes the user's UUID as an argument from the frontend and uses it to check `rdo_club_access`. Because it is a `SECURITY DEFINER` function, a malicious RDO could pass the UUID of another RDO and view their entire player pool.

**The Solution:**
Remove the parameter entirely. Trust only the secure `auth.uid()` provided by the database context.

```sql
-- 1. Drop the old function
DROP FUNCTION IF EXISTS get_rfc_player_pool(UUID);

-- 2. Create the secure version
CREATE OR REPLACE FUNCTION get_rfc_player_pool()
RETURNS TABLE (
  player_id UUID, first_name TEXT, last_name TEXT, position_primary TEXT,
  player_type TEXT, status TEXT, team_name TEXT, club_id UUID, current_availability TEXT
) SECURITY DEFINER SET search_path = public LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  SELECT 
    p.id AS player_id, split_part(p.name, ' ', 1) AS first_name,
    TRIM(SUBSTRING(p.name FROM POSITION(' ' IN p.name))) AS last_name,
    COALESCE(p.primary_position::TEXT, 'Unspecified') AS position_primary,
    p.player_type AS player_type, p.status::TEXT AS status,
    c.name AS team_name, p.club_id AS club_id,
    COALESCE(
      CASE ar.availability WHEN 'Available' THEN 'Available' WHEN 'Unavailable' THEN 'Unavailable' WHEN 'TBC' THEN 'Pending' END,
      'No Response'
    ) AS current_availability
  FROM players p
  JOIN clubs c ON p.club_id = c.id
  JOIN rdo_club_access rca ON c.id = rca.club_id AND rca.user_id = auth.uid() -- CRITICAL FIX
  LEFT JOIN weeks w ON c.id = w.club_id AND w.status = 'Open'
  LEFT JOIN availability_responses ar ON p.id = ar.player_id AND w.id = ar.week_id
  WHERE p.status != 'Archived'
  ORDER BY c.name, p.name;
END;
$$;
```
(You must also update `src/hooks/useRFCPlayerPool.ts` line 31 to `supabase.rpc('get_rfc_player_pool')` without arguments).

### Issue 1.3: Anonymous Data Poisoning (RLS Bypass)
**File:** `supabase/migrations/020_phase_16_3_lockdown.sql`

**The Problem:** Your anonymous insert policies for the public Availability Form are dangerously broad: `WITH CHECK (club_id IS NOT NULL)`. Anyone with your public Supabase Anon key can run a script to insert millions of fake players and availability responses into ANY club's database, inflating storage and ruining rosters.

**The Solution:**
Restrict anonymous inserts so they can only target clubs that currently have an Open week.

```sql
DROP POLICY IF EXISTS players_anon_insert ON players;
CREATE POLICY players_anon_insert ON players FOR INSERT TO anon
WITH CHECK (club_id IN (SELECT club_id FROM weeks WHERE status = 'Open'));

DROP POLICY IF EXISTS availability_responses_anon_insert ON availability_responses;
CREATE POLICY availability_responses_anon_insert ON availability_responses FOR INSERT TO anon
WITH CHECK (club_id IN (SELECT club_id FROM weeks WHERE status = 'Open'));
```

---

## ⚠️ 2. HIGH: Performance Bottlenecks & N+1 Queries

### Issue 2.1: The 400-Coach Thursday Night N+1 DDoS
**File:** `src/pages/ResultDetail.tsx` (Lines 495-528)

**The Problem:** You are running `Promise.all(activeTeams.map(async team => ...))` inside a `useEffect`. Inside that map, you await TWO Supabase queries (`team_selections` and `players`). If a club has 4 teams, that's 8 concurrent queries. Multiply by 400 coaches hitting the dashboard, and you instantly exhaust your Supabase connection pool.

**The Solution:**
Fetch all data flatly in two queries, then group in memory.

```typescript
async function loadPlayers() {
      const teamIds = activeTeams.map(t => t.id)
      
      // 1. Fetch all selections for this week in ONE query
      const { data: selData } = await supabase
        .from('team_selections')
        .select('week_team_id, player_order, captain_id')
        .eq('week_id', week!.id)
        .in('week_team_id', teamIds)

      const allPlayerIds = new Set<string>()
      const teamConfigs: Record<string, { order: string[], captain: string | null }> = {}

      activeTeams.forEach(t => { teamConfigs[t.id] = { order:[], captain: null } })

      selData?.forEach(sel => {
        const rawOrder = (sel.player_order ?? []) as (string | null)[]
        const pIds = Array.isArray(rawOrder) ? rawOrder.filter((id): id is string => id !== null) :[]
        pIds.forEach(id => allPlayerIds.add(id))
        teamConfigs[sel.week_team_id] = { order: pIds, captain: sel.captain_id }
      })

      // 2. Fetch all required players in ONE query
      let playerData: Player[] =[]
      if (allPlayerIds.size > 0) {
        const { data } = await supabase
          .from('players')
          .select('*')
          .in('id', Array.from(allPlayerIds))
        playerData = data ??[]
      }

      // 3. Reconstruct into state
      const newTeamPlayers: Record<string, Player[]> = {}
      const newTeamCaptains: Record<string, string | null> = {}

      activeTeams.forEach(team => {
        const config = teamConfigs[team.id]
        newTeamPlayers[team.id] = config.order
          .map(id => playerData.find(p => p.id === id))
          .filter((p): p is Player => !!p)
        newTeamCaptains[team.id] = config.captain
      })

      setTeamPlayers(newTeamPlayers)
      setTeamCaptains(newTeamCaptains)
    }
```

### Issue 2.2: RDO Launchpad Mega-Join Timeout Risk
**File:** `src/hooks/useRDOReadiness.ts` (Lines 98-120)

**The Problem:** Your `rdo_club_access` query nests `weeks(..., availability_responses(...), team_selections(...))`. This instructs PostgREST to return the entire historical record of every week, for every team, for every club the RDO manages. This will balloon into a multi-megabyte JSON payload that will freeze the browser and time out the server.

**The Solution:**
Split the fetch into targeted queries. Fetch clubs, then fetch only Open weeks.

```typescript
async function fetchReadinessData() {
      setLoading(true); setError(null);

      // 1. Get clubs
      const { data: accessData, error: accessErr } = await supabase
        .from('rdo_club_access')
        .select(`club_id, clubs(id, name, club_settings(logo_url))`)
        .eq('user_id', userId);

      if (accessErr || !accessData) { setError(accessErr?.message); setLoading(false); return; }
      
      const clubIds = accessData.map(r => r.club_id);
      if (clubIds.length === 0) { setData([]); setLoading(false); return; }

      // 2. Get ONLY active players (lightweight count substitute)
      const { data: activePlayers } = await supabase
        .from('players')
        .select('id, club_id')
        .in('club_id', clubIds)
        .eq('status', 'Active');

      // 3. Get ONLY Open weeks
      const { data: openWeeks } = await supabase
        .from('weeks')
        .select(`id, club_id, start_date, availability_responses(availability), team_selections(player_order)`)
        .in('club_id', clubIds)
        .eq('status', 'Open');

      if (ignore) return;

      const readiness: ClubReadiness[] = accessData.map(entry => {
        const club = entry.clubs as any;
        const rosterSize = activePlayers?.filter(p => p.club_id === entry.club_id).length || 0;
        
        const clubWeeks = openWeeks?.filter(w => w.club_id === entry.club_id) ||[];
        clubWeeks.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());
        const currentWeek = clubWeeks[0];

        const availCount = currentWeek?.availability_responses?.filter((r: any) => r.availability === 'Available').length || 0;
        const availabilityPercent = rosterSize > 0 ? Math.round((availCount / rosterSize) * 100) : 0;
        const hasSelections = currentWeek?.team_selections?.some((ts: any) => ts.player_order?.length > 0);

        return {
          clubId: entry.club_id,
          clubName: club.name,
          logoUrl: club.club_settings?.[0]?.logo_url || null,
          rosterSize,
          availabilityPercent,
          selectionStatus: !currentWeek ? 'missing' : (hasSelections ? 'locked' : 'draft'),
          currentWeekId: currentWeek?.id || null,
        };
      }).sort((a, b) => a.clubName.localeCompare(b.clubName));

      setData(readiness);
      setLoading(false);
    }
```

### Issue 2.3: Bulk-Add Race Condition (Silent State Wipe)
**File:** `src/hooks/useSelectionBoard.ts` (Lines 378-430)

**The Problem:** `assignPlayer` reads state from the closure: `const prevSelections = [...selections]`. Because React state updates are asynchronous, if a coach taps "+" on three players rapidly, the 2nd and 3rd taps use the stale `selections` array from the initial render. The final database and UI state will only contain the 3rd player, silently wiping out the first two.

**The Solution:**
Use functional state updates `setSelections(prev => ...)` to guarantee you are always modifying the absolute latest state.

```typescript
const assignPlayer = useCallback(async (teamId: string, playerId: string) => {
    if (!activeWeekId) return
    const squadSize = clubSettings?.default_squad_size ?? 22

    // Use functional state update to prevent race conditions
    setSelections(prevSelections => {
      const existing = prevSelections.find(s => s.player_order?.includes(playerId))
      
      let newSelections = prevSelections.map(s => {
        if (existing && s.week_team_id === existing.week_team_id) {
          return { ...s, player_order: s.player_order.filter(id => id !== playerId) }
        }
        return s
      })

      const targetSel = newSelections.find(s => s.week_team_id === teamId)
      if (!targetSel) {
        newSelections.push({
          id: `optimistic-${teamId}`, week_id: activeWeekId, week_team_id: teamId,
          player_order: [playerId], captain_id: null,
          saved_at: new Date().toISOString(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        } as TeamSelection)
      } else {
        const currentOrder = targetSel.player_order ??[]
        const trimmed = trimTrailingNulls(currentOrder)

        if (trimmed.length < squadSize) {
          newSelections = newSelections.map(s => s.week_team_id === teamId ? { ...s, player_order: [...trimmed, playerId] } : s)
        } else {
          const gapIndex = currentOrder.slice(0, squadSize).indexOf(null)
          if (gapIndex !== -1) {
            const newOrder = [...currentOrder]
            newOrder[gapIndex] = playerId
            newSelections = newSelections.map(s => s.week_team_id === teamId ? { ...s, player_order: newOrder } : s)
          } else {
            flashToast('Team is full (maximum squad size reached)')
            return prevSelections // Abort update
          }
        }
      }

      // Fire async side-effects outside the state updater
      setTimeout(async () => {
        try {
          if (existing) {
            const updatedOrder = existing.player_order.filter(id => id !== playerId)
            await upsertSelection(existing.week_team_id, { player_order: updatedOrder })
          }
          const currentOrder = newSelections.find(s => s.week_team_id === teamId)?.player_order ?? [playerId]
          await upsertSelection(teamId, { player_order: currentOrder })
          flashSaved()
        } catch (err) {
          console.error('assignPlayer error:', err)
          setSelections(prevSelections) // Rollback
          flashError()
        }
      }, 0)

      return newSelections
    })
  }, [activeWeekId, clubSettings])
```

### Issue 2.4: Non-Deterministic Availability Grid (Data Integrity)
**File:** `src/hooks/useGrid.ts` (Lines 93-97)

**The Problem:** You fetch `availability_responses` without an `ORDER BY` clause. The JS loop `m[r.player_id][r.week_id] = r.availability` relies on the last row processed. Without `ORDER BY created_at ASC`, Postgres returns rows in arbitrary order, potentially overwriting a newer response with an older one.

**The Solution:**
Force Postgres to return the rows chronologically.

```typescript
const { data: respData, error: respError } = await supabase
      .from('availability_responses')
      .select('player_id, week_id, availability')
      .in('player_id', Array.isArray(playerIds) ? playerIds :[])
      .in('week_id', Array.isArray(weekIds) ? weekIds :[])
      .order('created_at', { ascending: true }) // CRITICAL FIX
```

---

## 🛠️ 3. MEDIUM: Tech Debt & "Duct Tape"

### Issue 3.1: The Club Settings Race Condition
**File:** `src/hooks/useClubSettings.ts` (Lines 76-100)

**The Problem:** You actively commented: *"decide whether to UPDATE the existing row or INSERT a new one. This sidesteps the need for a UNIQUE constraint..."*. Doing a `.select()` followed by an `.insert()`/`.update()` in client-side code is a textbook race condition. If an admin double-clicks "Save", you will insert two rows, permanently breaking `.single()` queries.

**The Solution:**

Fix your database schema immediately:

```sql
ALTER TABLE club_settings ADD CONSTRAINT club_settings_club_id_key UNIQUE (club_id);
```

Refactor `updateClubSettings` to use native upsert:

```typescript
const updateClubSettings = useCallback(async (settings: Partial<ClubSettings>) => {
    if (!activeClubId) return { error: 'No active club' };
    const patch = { ...settings };
    delete patch.id;

    const { error } = await supabase
      .from('club_settings')
      .upsert(
        { ...patch, club_id: activeClubId }, 
        { onConflict: 'club_id' }
      );

    if (error) return { error: error.message };
    await fetchClubSettings();
    return { error: null };
  },[activeClubId, fetchClubSettings]);
```

### Issue 3.2: Duplicated Career Stats Queries
**File:** `src/components/PlayerFormSheet.tsx` (Lines 88 & 102)

**The Problem:** When a coach taps a player, you call `fetchPlayerStats(player.id)` which queries the `match_events` table. Then, 14 lines later, you run a completely separate `useEffect` that queries the exact same `match_events` table to calculate kicking percentage and total points. You are doubling your database read load per player click.

**The Solution:**
Consolidate the logic into your existing `usePlayerDetails.ts` hook.

```typescript
// 1. Update PlayerStats interface in src/hooks/usePlayerDetails.ts
export interface PlayerStats {
  tries: number; conversions: number; penalties: number; dropGoals: number;
  yellowCards: number; redCards: number; dotd: number; mvpPoints: number;
  totalPoints: number | null; kickingPercentage: number | null; // NEW
}

// 2. Update the fetchPlayerStats loop in usePlayerDetails.ts
    let kickMakes = 0; let kickTotal = 0;
    for (const event of (data ??[])) {
      switch (event.event_type) {
        case 'try':         stats.tries++;                         break
        case 'conversion':  stats.conversions++; kickMakes++; kickTotal++; break
        case 'penalty':     stats.penalties++; kickMakes++; kickTotal++; break
        case 'drop_goal':   stats.dropGoals++;                     break
        case 'yellow_card': stats.yellowCards++;                   break
        case 'red_card':    stats.redCards++;                      break
        case 'dotd':        stats.dotd++;                          break
        case 'Conversion Miss': kickTotal++;                       break
        case 'Penalty Miss':    kickTotal++;                       break
        case 'mvp_3': case 'mvp_2': case 'mvp_1': stats.mvpPoints += (event.points ?? 0); break
      }
    }
    
    const pts = (stats.tries * 5) + (stats.conversions * 2) + (stats.penalties * 3) + (stats.dropGoals * 3);
    stats.totalPoints = pts > 0 ? pts : null;
    stats.kickingPercentage = kickTotal > 0 ? Math.round((kickMakes / kickTotal) * 100) : null;

    return stats;

// 3. Remove the second useEffect entirely from PlayerFormSheet.tsx
```

---

## 💡 4. LOW: Code Smell & UI/UX Best Practices

### Issue 4.1: Render-time Navigation Mutation
**File:** `src/pages/Login.tsx` (Lines 16-19)

**The Problem:** You are calling `navigate('/', { replace: true })` directly in the main body of a functional component. This is a React anti-pattern that triggers console warnings because it forces a state update on another component (BrowserRouter) while Login is currently rendering.

**The Solution:**
Wrap the programmatic navigation in a `useEffect`.

```typescript
useEffect(() => {
    if (session) {
      navigate('/', { replace: true });
    }
  }, [session, navigate]);

  if (session) return null; // Prevent flashes of login UI
```

### Issue 4.2: Unhandled Promise Rejection on Overlay
**File:** `src/components/PlayerOverlay.tsx` (Line 104)

**The Problem:** `supabase.rpc('calculate_player_caps')` is called in a `useEffect` without a `.catch()` block. If the network drops exactly as the overlay opens, it throws an unhandled promise rejection.

**The Solution:**
Add a `.catch()` block.

```typescript
useEffect(() => {
    let cancelled = false
    setTotalCaps(null)
    supabase.rpc('calculate_player_caps', { p_player_id: player.id })
      .then(({ data }) => { if (!cancelled && data !== null) setTotalCaps(data) })
      .catch(err => console.error('Failed to fetch caps:', err)) // NEW
    return () => { cancelled = true }
  }, [player.id])
```
