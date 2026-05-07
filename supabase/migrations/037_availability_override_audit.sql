-- Migration 037: Availability Override & Audit Trail (Phase 20.1.8)
--
-- 1. Add overridden_by, overridden_by_email, updated_at columns
-- 2. Deduplicate rows, then add UNIQUE (player_id, week_id) for UPSERT support
-- 3. Trigger to auto-bump updated_at on every UPDATE
-- 4. RLS policy granting authenticated coaches/RDOs full access for their clubs

-- ============================================================
-- 1. New columns
-- ============================================================
ALTER TABLE availability_responses
  ADD COLUMN IF NOT EXISTS overridden_by       UUID  REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS overridden_by_email TEXT,
  ADD COLUMN IF NOT EXISTS updated_at          TIMESTAMPTZ DEFAULT NOW();

-- Backfill updated_at for existing rows
UPDATE availability_responses
SET updated_at = created_at
WHERE updated_at IS NULL;

-- ============================================================
-- 2. Deduplicate, then add UNIQUE constraint
-- ============================================================
DELETE FROM availability_responses
WHERE id IN (
  SELECT id FROM (
    SELECT
      id,
      ROW_NUMBER() OVER (
        PARTITION BY player_id, week_id
        ORDER BY created_at DESC, id DESC
      ) AS rn
    FROM availability_responses
  ) ranked
  WHERE rn > 1
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'availability_responses_player_week_unique'
  ) THEN
    ALTER TABLE availability_responses
      ADD CONSTRAINT availability_responses_player_week_unique
      UNIQUE (player_id, week_id);
  END IF;
END $$;

-- ============================================================
-- 3. Auto-update updated_at trigger
-- ============================================================
CREATE OR REPLACE FUNCTION fn_availability_responses_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_availability_responses_updated_at ON availability_responses;
CREATE TRIGGER trg_availability_responses_updated_at
  BEFORE UPDATE ON availability_responses
  FOR EACH ROW EXECUTE FUNCTION fn_availability_responses_set_updated_at();

-- ============================================================
-- 4. RLS: coaches and RDOs can upsert any response for their clubs
-- ============================================================
DROP POLICY IF EXISTS "authenticated_can_manage_availability" ON availability_responses;

CREATE POLICY "authenticated_can_manage_availability"
  ON availability_responses
  FOR ALL
  TO authenticated
  USING (
    club_id IN (
      SELECT club_id FROM profiles WHERE id = auth.uid()
      UNION ALL
      SELECT club_id FROM rdo_club_access WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    club_id IN (
      SELECT club_id FROM profiles WHERE id = auth.uid()
      UNION ALL
      SELECT club_id FROM rdo_club_access WHERE user_id = auth.uid()
    )
  );
