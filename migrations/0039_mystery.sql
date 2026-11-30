-- 예굼탐정단, the point-and-click mystery (docs/plan-mystery.md). The Worker
-- judges every action with the shared engine and keeps the run here, so a
-- player can stop anywhere and pick it up again on any device.

-- The one run a player has for an episode: in progress, or the last one finished.
-- Starting again replaces it. state_json is the engine's MysteryRun.
CREATE TABLE mystery_runs (
  user_id TEXT NOT NULL REFERENCES users(id),
  episode_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  content_version TEXT NOT NULL,
  state_json TEXT NOT NULL,
  -- Grows with every write; a request that carries an older one is refused.
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  -- A repeated start or action returns what the first one returned.
  start_request_id TEXT NOT NULL,
  last_request_id TEXT,
  last_outcome_json TEXT,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, episode_id)
);

-- A player's record for an episode. first_started_at is set by the very first
-- start and never moves. The clear columns are written once, by the first
-- clear: that one is put on the board and rewarded. Later play-throughs only
-- mark which endings have been seen.
CREATE TABLE mystery_progress (
  user_id TEXT NOT NULL REFERENCES users(id),
  episode_id TEXT NOT NULL,
  first_started_at TEXT NOT NULL,
  cleared_at TEXT,
  clear_run_id TEXT,
  ending TEXT CHECK (ending IN ('normal', 'true')),
  -- cleared_at minus first_started_at: time away from the game included.
  elapsed_ms INTEGER CHECK (elapsed_ms >= 0),
  active_ms INTEGER CHECK (active_ms >= 0),
  hint_steps INTEGER CHECK (hint_steps >= 0),
  wrong_attempts INTEGER CHECK (wrong_attempts >= 0),
  reward_gold INTEGER NOT NULL DEFAULT 0 CHECK (reward_gold >= 0),
  -- Set by the one request that recorded the first clear; its ledger row depends on it.
  clear_token TEXT,
  seen_normal_at TEXT,
  seen_true_at TEXT,
  PRIMARY KEY (user_id, episode_id)
);
CREATE INDEX mystery_progress_board ON mystery_progress (episode_id, elapsed_ms) WHERE cleared_at IS NOT NULL;
