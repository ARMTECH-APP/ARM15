# ⚡ ARM App — Code Quality & Efficiency Review

**Date:** 2026-05-05  
**Reviewer:** Principal Architect (AI-assisted)  
**Focus:** React performance, Supabase query efficiency, and technical debt  
**Phase:** ~20 active phases, multi-tenant architecture, RDO layer

---

## ⚡ 1. React Performance & Efficiency

### Issue 1.1: BoardContent Missing React.memo — Drag Lag on Mobile

**File:** `src/components/SelectionBoard.tsx`

**The Code Smell:** The `BoardContent` component renders the entire drag-and-drop list (23+ rows) but lacks `React.memo`. Because the parent `SelectionBoard` manages the `draggingId` state, every single pixel of mouse movement during a drag triggers a full re-render of the entire board, causing severe drag lag on mobile devices.

**The Refactor:** Wrap `BoardContent` in `React.memo` so it only re-renders when its specific props (like the team layout) actually change.

```tsx
// Change the component definition from:
// function BoardContent({ team, availabilityMap, sheetOpen, onTapPlayer, onRemove, defaultSquadSize }: BoardContentProps) {

// To:
const BoardContent = React.memo(function BoardContent({ 
  team, 
  availabilityMap, 
  sheetOpen, 
  onTapPlayer, 
  onRemove, 
  defaultSquadSize 
}: BoardContentProps) {
  const { weekTeam, players, captainId } = team
  const startersCount = weekTeam.starters_count ?? 15
  const benchCount    = Math.max(0, defaultSquadSize - startersCount)

  const starterPlayers = players.slice(0, startersCount)
  const benchPlayers   = players.slice(startersCount)

  const startersAssigned = starterPlayers.filter(Boolean).length
  const benchAssigned    = benchPlayers.filter(Boolean).length

  return (
    <>
      <SectionHeader label="STARTERS" count={startersAssigned} total={startersCount} />
      {Array.from({ length: startersCount }, (_, i) => {
        const slot = i + 1
        const p    = players[i]
        if (!p) return <DroppableGhostRow key={`ghost-starter-${slot}`} slot={slot} startersCount={startersCount} />
        const av = availabilityMap[p.id]?.availability ?? null
        return (
          <FilledRow
            key={p.id}
            slot={slot}
            playerId={p.id}
            playerName={p.name}
            primaryPosition={p.primary_position}
            availColor={availDotColor(av)}
            isCaptain={captainId === p.id}
            sheetOpen={sheetOpen}
            onTapInfo={() => onTapPlayer(p.id)}
            onRemove={() => onRemove(p.id)}
          />
        )
      })}

      <BenchDivider />

      <SectionHeader label="BENCH" count={benchAssigned} />
      {Array.from({ length: benchCount }, (_, i) => {
        const slot = startersCount + i + 1
        const p    = players[startersCount + i]
        if (!p) return <DroppableGhostRow key={`ghost-bench-${slot}`} slot={slot} startersCount={startersCount} />
        const av = availabilityMap[p.id]?.availability ?? null
        return (
          <FilledRow
            key={p.id}
            slot={slot}
            playerId={p.id}
            playerName={p.name}
            primaryPosition={p.primary_position}
            availColor={availDotColor(av)}
            isCaptain={captainId === p.id}
            sheetOpen={sheetOpen}
            onTapInfo={() => onTapPlayer(p.id)}
            onRemove={() => onRemove(p.id)}
          />
        )
      })}

      <div style={{ height: PILL_H + BOTTOM_NAV_H }} />
    </>
  )
})
```

---

## 🗄️ 2. Supabase Data Fetching & State

### Issue 2.1: Duplicate UPDATE Queries in AvailabilityForm

**File:** `src/pages/AvailabilityForm.tsx`

**The Code Smell:** When an existing player submits their availability, the code executes two separate UPDATE queries to the `players` table back-to-back (one for contact info, one for position sync). This doubles the write load and increases the chance of partial failures.

**The Refactor:** Merge the contact info and position sync payloads into a single database update.

```typescript
// Replace sections 2c and 2d (lines 212-243) with this consolidated update:

if (!isNewPlayer) {
  const profileUpdate: Record<string, unknown> = {}
  
  // 1. Contact & Birthday Sync
  if (requireContactInfo && form.email) profileUpdate.email = form.email
  if (requireBirthday && form.birthday) {
    const defaultBirthday = '2000-01-01'
    const currentDob = byName?.date_of_birth || byPhone?.date_of_birth
    if (!currentDob || currentDob === defaultBirthday) {
      profileUpdate.date_of_birth = form.birthday
    }
  }
  if (normPhone) profileUpdate.phone = normPhone

  // 2. Position Sync (Only on Available submissions)
  if (isAvailable && (form.primaryPosition || form.secondaryPositions.length > 0)) {
    if (form.primaryPosition) profileUpdate.primary_position = form.primaryPosition
    if (form.secondaryPositions.length > 0) profileUpdate.secondary_positions = form.secondaryPositions
  }

  // 3. Single Database Call
  if (Object.keys(profileUpdate).length > 0) {
    await supabase
      .from('players')
      .update({ ...profileUpdate, club_id: week.club_id })
      .eq('id', playerId)
      .eq('club_id', week.club_id)
  }
}
```

---

## 🧹 3. Clean Code & Maintainability (Tech Debt)

### Issue 3.1: Duplicate fetchWeeks() on Match Save

**Files:** `src/hooks/useWeeks.ts` & `src/pages/ResultDetail.tsx`

**The Code Smell:** `updateMatchScore` and `updateMatchReport` are separate functions that both trigger a full `fetchWeeks()` reload. When a coach clicks "Save Result", both functions run sequentially, causing the app to fetch the entire club's history twice in a row.

**The Refactor:** Combine them into a single `updateMatchDetails` function that accepts a partial patch, halving the database writes and eliminating the duplicate re-fetch.

```typescript
// 1. In src/hooks/useWeeks.ts
// Replace updateMatchScore and updateMatchReport with a single function:
const updateMatchDetails = async (
  weekTeamId: string,
  patch: Partial<Pick<WeekTeam, 'score_for' | 'score_against' | 'match_report'>>
) => {
  if (!activeClubId) {
    console.error('activeClubId is null - cannot update match details')
    return
  }
  await supabase
    .from('week_teams')
    .update({ ...patch, club_id: activeClubId })
    .eq('id', weekTeamId)
    .eq('club_id', activeClubId)
    
  await fetchWeeks()
}

// (Don't forget to update the UseWeeksResult interface to export updateMatchDetails instead)


// 2. In src/pages/ResultDetail.tsx
// Update the TeamResultCardProps interface:
interface TeamResultCardProps {
  weekId: string
  team: WeekTeam
  players: Player[]
  onSaveMatchDetails: (weekTeamId: string, patch: Partial<Pick<WeekTeam, 'score_for' | 'score_against' | 'match_report'>>) => Promise<void>
}
```
