-- A start request keeps its identity when another run replaces its original one.
CREATE TABLE mystery_start_receipts (
  user_id TEXT NOT NULL REFERENCES users(id),
  episode_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  PRIMARY KEY (user_id, episode_id, request_id)
);
INSERT INTO mystery_start_receipts (user_id, episode_id, request_id, run_id)
SELECT user_id, episode_id, start_request_id, run_id FROM mystery_runs;

-- A retried bookkeeping write returns the stored state without adding active play time twice.
ALTER TABLE mystery_runs ADD COLUMN last_keep_request_id TEXT;
