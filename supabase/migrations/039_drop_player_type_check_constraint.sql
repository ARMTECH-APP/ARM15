-- Migration 039: Drop hardcoded player_type CHECK constraint
-- Allows dynamic player types defined per-club in club_settings.player_types
-- (Originally in migration 027 but was never applied to production)
ALTER TABLE public.players DROP CONSTRAINT IF EXISTS players_player_type_check;
