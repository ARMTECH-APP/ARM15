# ARM — Build Tracker
**Last updated: 2026-04-30 21:30**
**Current position: Phase 20.1–20.1.4 implemented. All brand color migration, sidebar correction, Selection Board bug fixes, and export caps toggle complete.**

---

## How to use this file

- **Dev updates this file at the end of every session** (Rule 5).
- Status values: `✅ Done` · `▶ Next` · `🔁 Needs Redo` · `⏳ Pending`
- Corrections go in the **Corrections Queue** below — not in the PRD.
- When a Needs Redo item is fixed, move it to Done and clear it from the queue.

---

## Phase Status

| Phase | Scope | Status |
|---|---|---|
| 1 | Supabase schema (6 tables), seed positions, Auth user | ✅ Done |
| 2 | Scaffold — Vite + React + TS + Tailwind + nav shell + PWA | ✅ Done |
| 3 | Roster tab — CRUD, search, filter, CSV export, Archived toggle | ✅ Done |
| 4 | Depth Chart — position columns, drag-to-reorder, detail sheet, persisted order | ✅ Done |
| 5 | Weeks — create week, auto-insert week_teams, UUID token, share link, week dropdown | ✅ Done |
| 6 | v1.8 schema migration + Availability Form (public page, match/auto-create, availability_note) | ✅ Done |
| 7 | Selection Board — tabbed UI, team sheet, unassigned pool, PlayerOverlay | ✅ Done |
| 8 | Auto-remove — Unavailable submission removes player from team_selections | ✅ Done |
| 9 | Close Week — confirmation dialog, set Closed, last_played fields, archive_game_notes insert | ✅ Done |
| 10 | Exports — jsPDF PDF + plain text, native OS share sheet | ⏳ Pending |
| 11 | v2.0 Architecture Pivot — Schema refactor for concurrent Selection/Results (Archive logic integrated into v2.0 Results view) | ✅ Done |
| 12 | UI Pivot — Sidebar Navigation, Results Mode toggle, Scoring/MVP entry, Player Overlay upgrade | ✅ Done |
| 13 | Exports — jsPDF PDF + plain text, native OS share sheet | ✅ Done |
| 14 | Polish & Performance — empty states, error banners, Saved feedback, 44px touch audit, Lighthouse 90+ | ⏳ Pending |
| 15 | Training & Analytics — Training attendance, availability dashboard, data collection mode | ✅ Done |
| 16 | Multi-Tenant Architecture — Club-based data isolation, frontend sweep, database lockdown | ✅ Done |
| 16.7 | Selection Board Positional Sorting — Rugby position order, player type hierarchy | ✅ Done |
| 17 | ARM15 MAX Enterprise Tier — RDO (Rugby Development Officer) multi-club management | ✅ Done |
| 17.1 | RDO Data Layer & RLS Expansion — Database schema, role-based access, RLS policies | ✅ Done |
| 17.2 | Command Center UX & Launchpad — RDO dashboard, club switching, God Mode banner | ✅ Done |
| 17.3 | God Mode Hydration & Data Safety — React tree remount, race condition protection | ✅ Done (2026-04-14) |
| 17.9.1 | Caps RPC RLS Fix — SECURITY DEFINER patch for calculate_player_caps function | ✅ Done (2026-04-20) |
| 17.9.2 | Caps Materialized Column — total_caps column with trigger-based synchronization | ✅ Done (2026-04-20) |
| 17.9.3 | PlayerForm Total Caps Fix — Read-only total caps display, database trigger for historical caps synchronization | ✅ Done (2026-04-20) |
| 17.8 | Dynamic Player Type Cascading — Database constraint removal, safe batch RPC, dynamic filters | ✅ Done (2026-04-20) |
| 18.0 | Touch Zoom & Movement Lockdown — Viewport meta tag, touch-action CSS, iOS auto-zoom prevention | ✅ Done (2026-04-20) |
| 18.1 | Form Layer Sheet Sideways Movement Lockdown — touch-action: pan-y on PlayerFormSheet, horizontal swipe prevention | ✅ Done (2026-04-20) |
| 19.0 | Player Merge & Public Form Duplicate Cleanup — MergePlayerModal, migration 034 jsonb fix, duplicate cleanup | ✅ Done |
| 19.0.1 | Supabase Array Operator Bug Fix — Defensive Array.isArray() guards for .in() calls across 6 files | ✅ Done (2026-04-29) |
| 19.1 | Hard Reset, Refresh Navigation & Caching Fix — Remove offline fallback, Vercel anti-caching headers, auth bypass | ✅ Done (2026-04-29) |
| 19.2 | Availability Form Profile Update Phone & Birthday — Phone sync on existing player matches, conditional birthday overwrite guard | ✅ Done (2026-04-29) |
| 19.3 | Export Functions Include Player Caps — PDF + WhatsApp export now shows total_caps and captain (C) badge | ✅ Done (2026-04-29) |
| 20.0 | Remove CloseWeek, Archive Migrate GameNotes — Clean up deprecated Close Week flow, migrate archive game notes | ✅ Done |
| 20.1 | Logo & Theme Color Overhaul — New logo assets, manifest update, brand color tokens in tailwind.config.js, CSS variables | ✅ Done (2026-04-30) |
| 20.1.1 | Full Purple-to-Blue Color Migration — 17 files swept, all `#6B21A8`/`#F3E8FF`/`purple-*` replaced with blue brand tokens | ✅ Done (2026-04-30) |
| 20.1.2 | Sidebar Color Correction — Sidebar background: `bg-brand-dark` → `bg-brand`, nav hover: `hover:bg-[#E8F0FE]`, borders: `border-white/20` | ✅ Done (2026-04-30) |
| 20.1.3 | Selection Board Drag & Drop / Capacity Fixes — Filled-slot drops snap back; `assignPlayer` respects squad capacity with backfill + toast | ✅ Done (2026-04-30) |
| 20.1.4 | Customizable Export Caps Setting — `show_caps_on_exports` toggle in ClubSettings, conditional caps in WhatsApp + PDF exports | ✅ Done (2026-04-30) |
| 20.1.5 | Global Selection Indicators — Blue dot next to selected players in Grid + PoolSheet | ▶ Next |

**Note:** Project has pivoted to v2.0 architecture. Phase 10 (Exports) deferred to focus on v2.0 features. Archive functionality is no longer a standalone locked tab; historical data is now accessed via the concurrent 'Results' toggle on the Selection Board.

---

## Checkpoint Detail

### Phase 1 ✅
| CP | Description | Status |
|---|---|---|
| 1.1–1.x | Supabase schema: 6 tables, RLS, seed, Auth user | ✅ Done |

**Note:** `players` table includes `email` (TEXT NOT NULL) and `date_of_birth` (DATE NOT NULL) — added Phase 1, accepted by product owner 2026-03-27.

---

### Phase 2 ✅
| CP | Description | Status |
|---|---|---|
| 2.1 | Vite + React + TS + Tailwind scaffold | ✅ Done |
| 2.2 | Design tokens, badge classes, base styles | ✅ Done |
| 2.3 | Nav shell: bottom tab bar (mobile) + sidebar (tablet/desktop) | ✅ Done |
| 2.4 | Auth: AuthContext, ProtectedRoute, Login page | ✅ Done |
| 2.5 | App.tsx routing (all pages + public AvailabilityForm) | ✅ Done |
| 2.6 | PWA: vite-plugin-pwa, manifest.json, offline.html, InstallPrompt | ✅ Done |
| 2.7 | Stub pages created | ✅ Done |
| 2.8 | TypeScript build errors fixed | ✅ Done |
| 2.9 | SESSION_LOG created, git initialised, GitHub push, Vercel deployed | ✅ Done |

---

### Phase 3 ✅
| CP | Description | Status |
|---|---|---|
| 3.1 | usePlayers hook + live player list from Supabase | ✅ Done |
| 3.2 | Search by name, filter by status/type/position | ✅ Done |
| 3.3 | PlayerFormSheet: bottom sheet (mobile) + centred modal (desktop) | ✅ Done |
| 3.4 | Add Player saves to Supabase | ✅ Done |
| 3.5 | Edit Player: tap card, pre-populated form, save via update | ✅ Done |
| 3.6 | DeletePlayerDialog: confirmation, irreversible delete | ✅ Done |
| 3.7 | CSV export from filter panel | ✅ Done |
| 3.8 | Build passing, committed, deployed | ✅ Done |

---

### Phase 4 ✅
| CP | Description | Status |
|---|---|---|
| 4.1 | useDepthChart hook: parallel fetch, 11 PositionColumn objects | ✅ Done |
| 4.2 | DepthChart.tsx: 11 scrollable columns, compact chips, player count badges | ✅ Done |
| 4.3–4.4 | dnd-kit drag-to-reorder within columns, optimistic update + rollback | ✅ Done |
| 4.5 | Tap player → PlayerFormSheet edit mode, refetch after save | ✅ Done |

---

### Phase 5 ✅
| CP | Description | Status |
|---|---|---|
| 5.1 | useWeeks hook: fetch weeks, createWeek, auto-insert 5 week_teams | ✅ Done |
| 5.2 | Weeks tab: week list, status badges, empty state | ✅ Done |
| 5.3 | Create Week form: bottom sheet/modal, date pickers, auto-label | ✅ Done |
| 5.4 | Link panel: Copy Link + Share (native navigator.share) | ✅ Done |
| 5.5 | Week dropdown switcher | ✅ Done |
| 5.6 | Migration 004: submitted_primary_position + submitted_secondary_positions | ✅ Done |

---

### Phase 6 ✅
| CP | Description | Status |
|---|---|---|
| 6.1 | Migration 005: rename note→availability_note, archive_game_notes table, Archived status, TypeScript types, Show Archived toggle | ✅ Done |
| 6.2–6.5 | AvailabilityForm.tsx full implementation: token lookup, form fields, submit logic, auto-create, position sync, success/error states | ✅ Done |

---

### Phase 7 ✅
| CP | Description | Status |
|---|---|---|
| 7.1 | useSelectionBoard hook: parallel fetch, derives unassignedPlayers, optimistic update + rollback | ✅ Done |
| 7.2 | Mobile unassigned list: AssignRow component with team dropdown | ✅ Done |
| 7.3 | Mobile swipe: arrow nav + dot indicator | ✅ Done |
| 7.4 | Mobile drag-to-reorder: MobileTeamView with dnd-kit SortableContext | ✅ Done |
| 7.5 | Desktop multi-column drag-drop: DndContext, useDroppable per column, DragOverlay | ✅ Done |
| 7.6 | PlayerOverlay: Coach Notes (editable) + Availability Note (read-only) | ✅ Done |
| 7.7 | Integration: SelectionBoard + PlayerOverlay wired into Weeks.tsx | ✅ Done |
| 7.8 | **Selection Board redesign:** tabbed UI, numbered position rows, avatar circles, unassigned pool with "+", removed multi-column desktop layout | ✅ Done |

### CP7-A ✅ (Selection Board Core Rebuild — scrap and replace)
| CP | Description | Status |
|---|---|---|
| 7A.0 | supabase.ts: WeekTeam.visible + TeamSelection.captain_id | ✅ Done |
| 7A.1 | New Layout.tsx (3-tab bottom nav) + App.tsx (new routing) + Board.tsx (standalone board page) | ✅ Done |
| 7A.2 | useSelectionBoard.ts: visible filter, captain_id, setCaptain mutation, saveStatus | ✅ Done |
| 7A.3+4 | SelectionBoard.tsx full rebuild: header, team tabs, filled/ghost rows, pool sheet, dnd-kit PointerSensor+TouchSensor+DragOverlay | ✅ Done |
| 7A.5 | PlayerOverlay.tsx: captain toggle, info grid, positions chips, debounced notes auto-save, selection note | ✅ Done |
| 7A.6 | Weeks.tsx stripped of SelectionBoard. Commit: 7fa7426 | ✅ Done |

### CP7-B ✅ (Selection Board Data Layer + Management)
| CP | Description | Status |
|---|---|---|
| 7B.1 | Migration 007: get_player_last_selections RPC (Postgres function) | ✅ Done |
| 7B.2 | useSelectionBoard: activeWeekId internal state, playerHistory RPC, allWeekTeams, saveTeamSettings, players week-agnostic | ✅ Done |
| 7B.3 | PlayerOverlay: lastTeam + lastPlayed wired from playerHistory (replaces — placeholders) | ✅ Done |
| 7B.4 | SelectionBoard: Team Management sheet (rename/starters/visibility), Week Picker sheet (all weeks, checkmark, empty state) | ✅ Done |
| 7B.5 | Board.tsx prop rename + commit bef62b1 | ✅ Done |

**✅ All deploy prerequisites complete:**
- Migration 006 applied (week_teams.visible + team_selections.captain_id)
- Migration 007 applied (get_player_last_selections RPC)
- Commits 55686d4 + 0ec8bad pushed, Vercel build clean

---

### Phase 8 ✅
| CP | Description | Status |
|---|---|---|
| 8.1 | DB trigger (009_cp8_trigger.sql): AFTER INSERT on availability_responses, availability=Unavailable → replace player UUID with null in player_order for all team_selections for that week. Preserves sparse array structure. | ✅ Done |

### Phase 9 ✅
| CP | Description | Status |
|---|---|---|
| 9.1 | Close Week dialog: danger modal, empty-active-team warning variant. CloseWeekDialog component in Weeks.tsx. | ✅ Done |
| 9.2 | close_week RPC (010_cp8_close_week_rpc.sql): atomic — sets Closed, updates last_played_date + last_played_team. | ✅ Done |
| 9.3 | RPC upserts archive_game_notes with player_name_snapshot, player_type_snapshot, position_snapshot. | ✅ Done |

### Phase 11 ✅ — v2.0 Architecture Pivot
**Note:** Archive functionality is no longer a standalone locked tab; historical data is now accessed via the concurrent 'Results' toggle on the Selection Board.

| CP | Description | Status |
|---|---|---|
| 11.1 | **Legacy (v1.9)** — Archive tab: reverse-chrono closed weeks, pill team tabs (hides is_active=false Bye teams), click-to-expand game notes. | ✅ Done |
| 11.2 | **Legacy (v1.9)** — Game notes: debounced auto-save on textarea change. | ✅ Done |
| 11.3 | **Legacy (v1.9)** — Player History Search: ilike query, sorted by most recent week, search cards with badges + notes preview. | ✅ Done |
| 11.4 | **Legacy (v1.9)** — Deep-link: tap search result → /archive?tab=archive&week=X&team=Y&player=Z. Auto-expands week, selects team tab, scrollIntoView(center). Back button preserves q param. | ✅ Done |
| 11.5 | Migration 011_v2_pivot.sql: club_settings table for dynamic branding | ✅ Done |
| 11.6 | Migration 011_v2_pivot.sql: match_events table for performance tracking | ✅ Done |
| 11.7 | Migration 011_v2_pivot.sql: players.historical_caps, court_fines, is_retired columns | ✅ Done |
| 11.8 | Migration 011_v2.0: week_teams.score_for, score_against, match_report columns | ✅ Done |
| 11.9 | TypeScript interfaces updated (ClubSettings, MatchEvent, Player, WeekTeam) | ✅ Done |
| 11.10 | usePlayers hook enhanced with retired/archived filtering | ✅ Done |
| 11.11 | useWeeks hook enhanced with updateMatchScore/updateMatchReport | ✅ Done |
| 11.12 | useClubSettings hook created for dynamic branding | ✅ Done |
| 11.13 | UI updates: removed hardcoded "Belsize Park RFC" strings | ✅ Done |

---

### Phase 12 — UI Pivot
| CP | Description | Status |
|---|---|---|
| 12.1 | Refactor Layout.tsx to Sidebar Navigation | ✅ Done |
| 12.2 | Layout Fixes, Results Mode & Match Events | ✅ Done |
| 12.3 | Weeks Tab UX Overhaul & Always Visible Results Ledger | ✅ Done |
| 12.4 | Club Settings — Branding, Default Teams & Game Notes | ⏳ Pending |
| 12.5 | Update Player Overlay with Caps and Court Fines display | ✅ Done |
| 12.6 | UI Polish, Grid Foundation & Bug Fixes — Specification Complete | ✅ Spec Complete |

**Phase 12.6 Specification Details:** (truncated for length — see prior version for full details)

---

### Phase 13 ✅ — Exports
| CP | Description | Status |
|---|---|---|
| 13.1 | PDF export: jsPDF, one PDF per team, numbered list, native OS share sheet | ✅ Done |

---

### Phase 14 ⏳ — Polish & Performance
| CP | Description | Status |
|---|---|---|
| 14.1 | Native App Shell Layout — Responsive sidebar, safe area support, iOS notch/dynamic island handling | ✅ Done |
| 14.2 | Depth Chart UX, Selection Board Light Mode & Bulk Add — Vertical layout, light mode colors, text wrapping | ✅ Done |
| 14.3 | Match Event UX, Kicking Stats & Career Percentage — Purple dot fix, kicking made/attempted steppers, career % in PlayerOverlay | ✅ Done |
| 14.4 | Club Settings Expansion & Critical Bug Fixes — Default squad size, position toggle, scroll fix, kicking % debug | ✅ Done |
| 14.5 | Export UX, Career Stats & Lightweight Polish — Kicking % realignment, WhatsApp export, toast notifications, empty states | ✅ Done |
| 14.6 | Error banners + Saved inline feedback | ✅ Done |
| 14.7 | Touch target audit (44px minimum) | ⏳ Pending (Skipped) |
| 14.8 | Lighthouse PWA score 90+ | ⏳ Pending (Skipped) |

**Note:** Phase 14.7-14.8 skipped to focus on Phase 15 features.

---

### Phase 15 ✅ — Training & Analytics
| CP | Description | Status |
|---|---|---|
| 15.1 | Training Attendance Tracker & Availability Dashboard — Custom training days, attendance tracking, integrated availability view | ✅ Done (2026-04-10) |
| 15.2 | Availability Form Data Collection Mode — Email/birthday collection toggles, conditional fields in availability form, player profile updates | ✅ Done (2026-04-10) |

---

### Phase 16 ✅ — Multi-Tenant Architecture
| CP | Description | Status |
|---|---|---|
| 16.0 | **Specification:** Multi-tenant database architecture with clubs, profiles tables, club_id columns, RLS policies, data backfill strategy | ✅ Done (2026-04-10) |
| 16.1 | **Database Expansion & Safe Backfill:** Migration 018 + 019 applied, club_id columns added to all tables, existing data backfilled to master club | ✅ Done (2026-04-10) |
| 16.2 | **Frontend Sweep:** All 8 data hooks updated with activeClubId checks and club filtering, AuthContext polished, AvailabilityForm uses week.club_id for anonymous submissions | ✅ Done (2026-04-10) |
| 16.3 | **Database Lockdown:** NOT NULL constraints + RLS enforcement for club_id columns, Error Boundary, Auth Airlock, defensive hooks with .maybeSingle() and activeClubId guards | ✅ Done (2026-04-10) |
| 16.3.1 | **Selection Board Save Patch:** Hotfix ensuring all mutation payloads include club_id, defensive null checks added to prevent "Save failed" errors | ✅ Done (2026-04-13) |
| 16.4 | **Exhaustive Mutation Sweep & Club Settings Upsert Fix:** Audit every Supabase mutation across hooks/components/pages, inject club_id into payloads, convert club_settings save from update() to upsert() with onConflict 'club_id' | ✅ Done (2026-04-13) |
| 16.4.1 | **Club Settings Upsert Refinement:** Replace upsert with client-side lookup+update-or-insert to handle missing UNIQUE constraint on club_id in club_settings table | ✅ Done (2026-04-13) |
| 16.5 | **iOS Splash Screens & PWA Icon Standardisation:** Generate 8 device-specific iOS splash screens with blue brand background, apple-touch-startup-image meta tags, generate-icons script | ✅ Done (2026-04-13) |
| 16.6 | **Safari iPad Date Selection Fix:** Replace native `<input type="date">` with `<input type="text">` and YYYY-MM-DD format validation in CreateWeekForm | ✅ Done (2026-04-13) |
| 16.7 | **Selection Board Positional Sorting:** Rugby positional hierarchy sorting in Selection Board unassigned pool | ✅ Done (2026-04-14) |

---

### Phase 17 ✅ — ARM15 MAX Enterprise Tier (RDO Multi-Club Management)
| CP | Description | Status |
|---|---|---|
| 17.1 | RDO Data Layer & RLS Expansion | ✅ Done (2026-04-14) |
| 17.2 | Command Center UX & Launchpad | ✅ Done (2026-04-14) |
| 17.3 | God Mode Hydration & Data Safety | ✅ Done (2026-04-14) |
| 17.9.1 | Caps RPC RLS Fix — SECURITY DEFINER patch | ✅ Done (2026-04-20) |
| 17.9.2 | Caps Materialized Column — total_caps with trigger sync | ✅ Done (2026-04-20) |
| 17.9.3 | PlayerForm Total Caps Fix — Read-only caps display | ✅ Done (2026-04-20) |
| 17.8 | Dynamic Player Type Cascading — DB constraint removal | ✅ Done (2026-04-20) |

---

## Corrections Queue

| Ref | Issue | Required Fix | Status |
|---|---|---|---|
| BUG-1 | CP7-A nav had Roster/Board/Weeks — Depth Chart unreachable | Replace Board tab with Depth Chart | ✅ Done |
| BUG-2 | CP7-A root div rendered black | Root div → #F8F8F8 bg, #111827 text | ✅ Done |
| BUG-FIX-A | Board header obscured by iOS dynamic island | paddingTop: env(safe-area-inset-top) | ✅ Done |
| BUG-FIX-B | Availability Note not rendering in PlayerOverlay | Amber callout + weekLabel prop | ✅ Done |
| BUG-FIX-C | Pool showed unavailable players; row tap assigned | Filter to Available/TBC only | ✅ Done |
| BUG-FIX-GHOST | Ghost rows not dnd-kit drop targets | DroppableGhostRow per slot | ✅ Done |

---

## Infrastructure Notes

- GitHub: https://github.com/Razorlovesrugby/arm-app.git
- Vercel: https://arm-app-black.vercel.app
- Git identity: raysairaijimckenzie@gmail.com / Razorlovesrugby
- Supabase migrations applied: 001–035
- **Migration 035_add_show_caps_setting.sql** — Adds `show_caps_on_exports boolean DEFAULT true` to `club_settings`
- **v2.0 Baseline:** Migration 011 applied. All v1.9 'Close Week' and 'Archive' logic is deprecated.
