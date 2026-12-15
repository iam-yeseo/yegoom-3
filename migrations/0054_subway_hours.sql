-- Keep the route and deadline promised at departure, even when an operator
-- reschedules the following day. Legacy runs use the original hourly routes.
ALTER TABLE subway_runs ADD COLUMN line INTEGER CHECK (line BETWEEN 0 AND 5);
ALTER TABLE subway_runs ADD COLUMN deadline_ms INTEGER;
UPDATE subway_runs SET deadline_ms = (slot + 1) * 3600000 + 600000 WHERE finished_at IS NULL;
CREATE INDEX subway_pending_deadline ON subway_runs(user_id, deadline_ms) WHERE finished_at IS NULL;
