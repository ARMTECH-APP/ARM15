-- Migration 038: Phase 21.0 — Player Availability Hub
--
-- 1. Add slug column to clubs (unique, indexed)
-- 2. Index players.phone for O(1) hub identity lookups
-- 3. Anon RLS policies enabling the public /hub/:slug route

-- ============================================================
-- 1. clubs.slug
-- ============================================================
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS slug text;

CREATE UNIQUE INDEX IF NOT EXISTS clubs_slug_unique_idx
  ON public.clubs (slug)
  WHERE slug IS NOT NULL;

-- ============================================================
-- 2. players.phone index (hub identity lookup)
-- ============================================================
CREATE INDEX IF NOT EXISTS players_phone_idx
  ON public.players (phone);

-- ============================================================
-- 3. Anon RLS for the public hub
-- Scope: only clubs that have published a slug AND have at
-- least one Open week. Mirrors the existing anon INSERT
-- policies added in migration 036.
-- ============================================================

-- clubs: read by slug
DROP POLICY IF EXISTS clubs_anon_select_by_slug ON public.clubs;
CREATE POLICY clubs_anon_select_by_slug ON public.clubs
  FOR SELECT TO anon
  USING (slug IS NOT NULL);

-- weeks: read Open weeks for slug-published clubs
DROP POLICY IF EXISTS weeks_anon_select_for_hub ON public.weeks;
CREATE POLICY weeks_anon_select_for_hub ON public.weeks
  FOR SELECT TO anon
  USING (
    status = 'Open'
    AND club_id IN (SELECT id FROM public.clubs WHERE slug IS NOT NULL)
  );

-- week_teams: read teams for visible Open weeks (for score-gating)
DROP POLICY IF EXISTS week_teams_anon_select_for_hub ON public.week_teams;
CREATE POLICY week_teams_anon_select_for_hub ON public.week_teams
  FOR SELECT TO anon
  USING (
    week_id IN (
      SELECT id FROM public.weeks
      WHERE status = 'Open'
      AND club_id IN (SELECT id FROM public.clubs WHERE slug IS NOT NULL)
    )
  );

-- players: read for slug-published clubs with Open weeks
DROP POLICY IF EXISTS players_anon_select_for_hub ON public.players;
CREATE POLICY players_anon_select_for_hub ON public.players
  FOR SELECT TO anon
  USING (
    club_id IN (
      SELECT id FROM public.clubs
      WHERE slug IS NOT NULL
      AND id IN (SELECT club_id FROM public.weeks WHERE status = 'Open')
    )
  );

-- players: update positions only for the same scope
DROP POLICY IF EXISTS players_anon_update_for_hub ON public.players;
CREATE POLICY players_anon_update_for_hub ON public.players
  FOR UPDATE TO anon
  USING (
    club_id IN (
      SELECT id FROM public.clubs
      WHERE slug IS NOT NULL
      AND id IN (SELECT club_id FROM public.weeks WHERE status = 'Open')
    )
  )
  WITH CHECK (
    club_id IN (
      SELECT id FROM public.clubs
      WHERE slug IS NOT NULL
      AND id IN (SELECT club_id FROM public.weeks WHERE status = 'Open')
    )
  );

-- availability_responses: read prior responses for visible Open weeks
DROP POLICY IF EXISTS availability_responses_anon_select_for_hub ON public.availability_responses;
CREATE POLICY availability_responses_anon_select_for_hub ON public.availability_responses
  FOR SELECT TO anon
  USING (
    week_id IN (
      SELECT id FROM public.weeks
      WHERE status = 'Open'
      AND club_id IN (SELECT id FROM public.clubs WHERE slug IS NOT NULL)
    )
  );

-- availability_responses: update existing responses (upsert path)
DROP POLICY IF EXISTS availability_responses_anon_update_for_hub ON public.availability_responses;
CREATE POLICY availability_responses_anon_update_for_hub ON public.availability_responses
  FOR UPDATE TO anon
  USING (
    week_id IN (
      SELECT id FROM public.weeks
      WHERE status = 'Open'
      AND club_id IN (SELECT id FROM public.clubs WHERE slug IS NOT NULL)
    )
  )
  WITH CHECK (
    week_id IN (
      SELECT id FROM public.weeks
      WHERE status = 'Open'
      AND club_id IN (SELECT id FROM public.clubs WHERE slug IS NOT NULL)
    )
  );
