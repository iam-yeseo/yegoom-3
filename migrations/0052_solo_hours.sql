-- An operator can move the next opening after a player has started.
-- Keep that set's own deadline for replay, retries and the grace period.
-- Only legacy sets that are still unfinished need active-window lookups.
ALTER TABLE freethrow_sets ADD COLUMN deadline_ms INTEGER;
UPDATE freethrow_sets SET deadline_ms = (slot + 1) * 10800000 + 600000 WHERE finished_at IS NULL;
CREATE INDEX freethrow_pending_deadline ON freethrow_sets(user_id, deadline_ms) WHERE finished_at IS NULL;
ALTER TABLE arcade_sets ADD COLUMN deadline_ms INTEGER;
UPDATE arcade_sets SET deadline_ms = (slot + 1) * 10800000 + CASE game WHEN 'curling' THEN 3600000 ELSE 7200000 END + 600000 WHERE tries = 0;
CREATE INDEX arcade_pending_deadline ON arcade_sets(user_id, game, deadline_ms) WHERE tries = 0;
