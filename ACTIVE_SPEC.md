This update expands the RDO Regional Player Pool into a full-scale availability
dashboard. It addresses the complexity of disparate club schedules by
implementing a Calendar-First Mapping Engine that aligns individual club "weeks"
into unified regional "date windows."

ACTIVE SPEC: Phase 20.2.0 — RDO Master Availability Matrix

🎯 The Goal

Create a unified availability dashboard for RDOs to monitor readiness across all
managed clubs. It must align different club schedules into a standardized
timeline, provide deep filtering (Club, Position, Type), and allow for
club-specific availability exports.

🗺️ Context & Data Flow

  - The Timeline Problem: Club A plays Saturday (labels "Rd 1"); Club B plays
    Friday (labels "Week 1").
  - The Solution: Calculate 4 "Unified Windows" starting from the current week's
    Monday.
  - Data Flow: useRFCPlayerPool.ts must be upgraded to fetch the regional data
    set (players, weeks, responses).
  - "No Game" Logic:
      - If a club has a week record overlapping a date window -> show
        availability status (or "—" if no response).
      - If a club has NO week record overlapping a date window -> show "No Game"
        status.

📁 Files to Modify & Objectives

1. src/hooks/useRFCPlayerPool.ts

  - Objective: Upgrade to a "Regional Data Fetcher."
  - Fetch all players (status IN Active, Injured, Unavailable).
  - Fetch all weeks (status = Open) for all clubs managed by the RDO.
  - Fetch all availability_responses linked to those weeks.
  - Return a structured draftMap (for selection indicators) and an
    availabilityMatrix.

2. src/pages/RfcPlayerPool.tsx

  - Objective (View Toggle): Add a toggle for List vs Grid.
  - Objective (Filter Bar): Implement a comprehensive filter bar (Club, Position
    Category, Player Type, Specific Position).
  - Objective (Matrix):
      - Render a table with 4 columns titled by the Saturday date of that week.
      - Rows grouped by Club Name.
      - Tapping cells opens PlayerFormSheet (God Mode enabled).
  - Objective (Export): Upgrade the Export Modal.
      - Selection 1: Pick Club.
      - Selection 2: Pick Date Window (from the 4 columns).
      - Output: Non-responders for that club/week combo.

3. src/components/PlayerFormSheet.tsx

  - Objective: Support the weekNote prop (from 20.1.9) to surface regional
    notes.

🚧 Constraints & Rules (LOCKED)

  - Date Windows: A window is defined as Monday 00:00 to Sunday 23:59.
  - "No Game" Status: Display in a neutral gray style (distinct from
    "Unavailable").
  - Styling: Use inline style={} objects in RfcPlayerPool.tsx for the matrix
    components to maintain consistency with Grid.tsx.
  - Exclusion: Completely ignore Retired and Archived players.

✅ Acceptance Criteria (Binary)

- [ ] RDO can filter the entire matrix by a specific Club.
- [ ] Timeline columns correctly represent the next 4 calendar weeks
  (Monday–Sunday windows).
- [ ] Cells display "No Game" if the specific club hasn't created a week for
  that date range.
- [ ] Players are grouped by Club in the sticky left-hand column.
- [ ] Export tool requires the RDO to select a specific Club before generating
  the name list.
- [ ] Clipboard output includes the link specific to the selected club's week.
- [ ] "Forwards/Backs" filter correctly partitions the regional pool using
  positionMapper.

⚠️ Edge Cases for Claude to Handle

  - Cross-Window Weeks: If a coach creates a "Fortnight" week (14 days), it
    should appear in both relevant calendar columns.
  - Multiple Managed Clubs: RDOs with 10+ clubs will have huge lists; ensure
    sticky headers and columns work perfectly for performance.
  - No Weeks Created: If an RDO has no clubs with open weeks, the grid should
    show players with "No Game" across all 4 columns.

🚀 Implementation Order

1.  Hook Expansion: Update useRFCPlayerPool to fetch regional
    weeks/responses/selections.
2.  Timeline Utility: Write a helper to generate the 4 date-window ranges based
    on new Date().
3.  Grouped Matrix: Implement the grouped table in RfcPlayerPool.tsx.
4.  Enhanced Filters: Build the multi-criteria filter bar.
5.  Regional Export: Build the Club -> Week -> Name export flow.

Tech Lead Note: Focus on the Date overlap logic first. If week.start_date or
week.end_date falls within your Monday-Sunday window, that's a match. Run:
/compact and begin.
