-- Migration 036: Security Hardening — 2026-05-05 Audit Fixes
--
-- 1. Fix merge_players: add authorization guard (Issue 1.1)
-- 2. Fix get_rfc_player_pool: remove spoofable user_uuid param (Issue 1.2)
-- 3. Fix anon insert policies: restrict to clubs with Open weeks (Issue 1.3)
-- 4. Add UNIQUE constraint to club_settings.club_id (Issue 3.1)

-- ============================================================
-- 1. merge_players — add caller authorization guard
-- ============================================================
CREATE OR REPLACE FUNCTION public.merge_players(primary_id UUID, duplicate_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_primary_club   UUID;
  v_duplicate_club UUID;
BEGIN
  IF primary_id = duplicate_id THEN
    RAISE EXCEPTION 'Cannot merge a player into themselves';
  END IF;

  SELECT club_id INTO v_primary_club FROM players WHERE id = primary_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Primary player not found';
  END IF;

  -- Verify the calling user actually has access to this club
  IF NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND club_id = v_primary_club
    UNION
    SELECT 1 FROM rdo_club_access WHERE user_id = auth.uid() AND club_id = v_primary_club
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You do not have access to this club';
  END IF;

  SELECT club_id INTO v_duplicate_club FROM players WHERE id = duplicate_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duplicate player not found';
  END IF;

  IF v_primary_club IS DISTINCT FROM v_duplicate_club THEN
    RAISE EXCEPTION 'Players must belong to the same club';
  END IF;

  -- 1. Availability responses
  UPDATE availability_responses ar
  SET    player_id = primary_id
  WHERE  ar.player_id = duplicate_id
  AND    NOT EXISTS (
           SELECT 1 FROM availability_responses ar2
           WHERE  ar2.player_id = primary_id
           AND    ar2.week_id   = ar.week_id
         );
  DELETE FROM availability_responses WHERE player_id = duplicate_id;

  -- 2. Training attendance
  UPDATE training_attendance ta
  SET    player_id = primary_id
  WHERE  ta.player_id = duplicate_id
  AND    NOT EXISTS (
           SELECT 1 FROM training_attendance ta2
           WHERE  ta2.player_id  = primary_id
           AND    ta2.week_id    = ta.week_id
           AND    ta2.session_id = ta.session_id
         );
  DELETE FROM training_attendance WHERE player_id = duplicate_id;

  -- 3. Match events
  UPDATE match_events SET player_id = primary_id WHERE player_id = duplicate_id;

  -- 4. Archive game notes
  UPDATE archive_game_notes SET player_id = primary_id WHERE player_id = duplicate_id;

  -- 5. Team selection captain pointer
  UPDATE team_selections SET captain_id = primary_id WHERE captain_id = duplicate_id;

  -- 6. Replace duplicate UUID inside jsonb player_order arrays (team_selections)
  UPDATE team_selections
  SET    player_order = (
           SELECT jsonb_agg(
                    CASE WHEN elem = to_jsonb(duplicate_id::text)
                         THEN to_jsonb(primary_id::text)
                         ELSE elem
                    END
                  )
           FROM   jsonb_array_elements(player_order) AS elem
         )
  WHERE  player_order IS NOT NULL
  AND    player_order @> to_jsonb(duplicate_id::text);

  -- 7. Replace duplicate UUID inside jsonb player_order arrays (depth_chart_order)
  UPDATE depth_chart_order
  SET    player_order = (
           SELECT jsonb_agg(
                    CASE WHEN elem = to_jsonb(duplicate_id::text)
                         THEN to_jsonb(primary_id::text)
                         ELSE elem
                    END
                  )
           FROM   jsonb_array_elements(player_order) AS elem
         )
  WHERE  player_order IS NOT NULL
  AND    player_order @> to_jsonb(duplicate_id::text);

  -- 8. Delete the duplicate
  DELETE FROM players WHERE id = duplicate_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.merge_players(UUID, UUID) TO authenticated;

-- ============================================================
-- 2. get_rfc_player_pool — remove spoofable user_uuid param
-- ============================================================
DROP FUNCTION IF EXISTS get_rfc_player_pool(UUID);

CREATE OR REPLACE FUNCTION get_rfc_player_pool()
RETURNS TABLE (
  player_id            UUID,
  first_name           TEXT,
  last_name            TEXT,
  position_primary     TEXT,
  player_type          TEXT,
  status               TEXT,
  team_name            TEXT,
  club_id              UUID,
  current_availability TEXT
)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id                                                          AS player_id,
    split_part(p.name, ' ', 1)                                   AS first_name,
    TRIM(SUBSTRING(p.name FROM POSITION(' ' IN p.name)))         AS last_name,
    COALESCE(p.primary_position::TEXT, 'Unspecified')            AS position_primary,
    p.player_type                                                 AS player_type,
    p.status::TEXT                                               AS status,
    c.name                                                        AS team_name,
    p.club_id                                                     AS club_id,
    COALESCE(
      CASE ar.availability
        WHEN 'Available'   THEN 'Available'
        WHEN 'Unavailable' THEN 'Unavailable'
        WHEN 'TBC'         THEN 'Pending'
      END,
      'No Response'
    )                                                             AS current_availability
  FROM players p
  JOIN clubs c
    ON p.club_id = c.id
  JOIN rdo_club_access rca
    ON c.id = rca.club_id
   AND rca.user_id = auth.uid()
  LEFT JOIN weeks w
    ON c.id = w.club_id
   AND w.status = 'Open'
  LEFT JOIN availability_responses ar
    ON p.id = ar.player_id
   AND w.id = ar.week_id
  WHERE p.status != 'Archived'
  ORDER BY c.name, p.name;
END;
$$;

GRANT EXECUTE ON FUNCTION get_rfc_player_pool() TO authenticated;

-- ============================================================
-- 3. Fix anon insert policies — restrict to clubs with Open weeks
-- ============================================================
DROP POLICY IF EXISTS players_anon_insert ON players;
CREATE POLICY players_anon_insert ON players FOR INSERT TO anon
  WITH CHECK (club_id IN (SELECT club_id FROM weeks WHERE status = 'Open'));

DROP POLICY IF EXISTS availability_responses_anon_insert ON availability_responses;
CREATE POLICY availability_responses_anon_insert ON availability_responses FOR INSERT TO anon
  WITH CHECK (club_id IN (SELECT club_id FROM weeks WHERE status = 'Open'));

-- ============================================================
-- 4. UNIQUE constraint on club_settings.club_id
-- Required for safe upsert via onConflict: 'club_id'
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS club_settings_club_id_key ON club_settings(club_id);
