
ACTIVE SPEC: Phase 21.0 — Player Availability Hub (Permanent Link)

🎯 Why
Coaches currently have to distribute fresh availability links for every new week. Players find it tedious to fill out repetitive forms for multiple upcoming games. This phase creates a permanent Player Availability Hub (e.g., /hub/belsize-park) where players can manage their permanent profile and submit availability for all upcoming, unscored games in a single view.

🏗️ Architecture Decisions (Locked)

1. Permanent Routing & Discovery
Slug Column: Add a slug column to the clubs table (e.g., belsize-park).

Unique Constraint: The slug must be unique and indexed for O(1) lookups.

Route: The Hub will live at a public, non-auth route: /hub/:slug.

2. Zero-Login Identity Flow (Hydration Waterfall)
Persistence: Use localStorage to store a JSON object arm_player_identity: { name: string, phone: string }.

Match Logic: On load, the page searches the players table for a record matching the normalized phone number OR a case-insensitive name match within that specific club_id.

Normalisation: All phone lookups must use the existing normalisePhone utility from src/lib/supabase.ts to ensure data integrity (e.g., "07700 123 456" matches "07700123456").

Onboarding Mode: If no local identity is found, the page renders a "Welcome" header with Name and Phone inputs. Once the first submission occurs, the identity is saved locally.

3. The "Self-Cleaning" Visibility Filter
Filter Definition: A week only appears in the Hub if:

weeks.status = 'Open'

AND Every associated week_teams row has score_for IS NULL and score_against IS NULL.

Result: As soon as a coach enters a result for any team in a week, that week is considered "Played" and automatically vanishes from the Player Hub list.

4. Dual-State Data Sync
Permanent Profile: Updating "Positions" in the Hub updates the players table directly (Permanent CRM update).

Weekly Responses: Updating a Match Card updates/upserts the availability_responses table (Local weekly update).

📁 Files to Touch
supabase/migrations/038_add_club_slug.sql

Add slug (text, unique) to clubs.

Index slug and players.phone.

src/lib/supabase.ts

Update Club and ClubSettings interfaces to include slug.

src/pages/ClubSettings.tsx

Add a text input to set/edit the Club Slug.

src/pages/PlayerHub.tsx (NEW)

The primary functional container.

src/App.tsx

Register the public route /hub/:slug.

🎨 UI Implementation

1. Global Profile (Sticky Top)
Background: bg-gray-50 border-b border-gray-200

Fields:

Name/Phone (Read-only if identified, "Edit" button to clear local storage).

Positions: Primary and Secondary select dropdowns. Changing these shows a "Profile Updated" success checkmark.

2. Group 1: Priority Queue (Needs Response)
Matches where the player has NO response OR is marked as 'TBC'.

Style: border-l-4 border-brand-primary bg-white shadow-md

Game Info: Render weeks.notes inside a bg-brand-light callout.

Buttons: Horizontal row of [Available] [TBC] [Unavailable] using Brand Blue.

Note: Expandable textarea for the Selection Note.

3. Group 2: My Schedule (Confirmed)
Matches where the player is marked as 'Available' or 'Unavailable'.

Style: Compact flex row. opacity-80 to indicate completion.

Choice Pill: Small badge (Green for Avail, Red for Unavail).

Action: "Edit" text button to expand the card back into the Priority view for modifications.

✅ Acceptance Criteria (Binary)

Migration 038 successfully adds the slug and necessary performance indexes.

Tapping "Submit" on any card creates/updates an availability_response correctly linked to the identified player_id.

Modifying Positions in the Hub header updates the players table for that specific user.

The Hub correctly identifies a returning player using localStorage without requiring a login.

The "Self-Cleaning" logic correctly hides weeks as soon as a score is entered in the Results tab.

The UI splits matches into the requested "Priority" and "Schedule" groups.

If no matches meet the criteria, the list is simply empty (Standard ARM empty state).

Standard normalisePhone utility is used for all player matching.

Zero TypeScript errors on build.
⚠️ Edge Cases for Claude to Handle
Device Swap: If a player uses a new phone, they type their name/phone once; the system matches them to their existing profile and saves the ID to the new device's localStorage.

Stale Slug: If a coach changes the slug in settings, existing links break. Add a warning in ClubSettings.tsx.

Score Partiality: If a week has two teams, and only the 1st XV score is entered, the week must still be hidden (Logic: Score anywhere = Hidden).

🚀 Implementation Order
Database: Create and run migration 038.

Settings: Implement the Slug editor in ClubSettings.tsx.

Identification Hook: In PlayerHub.tsx, build the usePlayerIdentity hook to handle localStorage logic and normalized phone lookups.

Data Fetching: Build the "Playable Weeks" fetch that joins weeks and week_teams to filter by scores.

Component Library: Build the MatchCard with its Priority and Compact states.

Form Logic: Build the unified handleSubmit that handles both the permanent profile sync and the weekly response upsert.
