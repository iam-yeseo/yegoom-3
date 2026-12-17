-- 초속 0cm, the subway braking game (docs/plan-subway.md). One run per player
-- per hour. A run is driven on the device and recorded once: inputs_json holds
-- the exact brake handle moves the server simulated again, kind and error_cm
-- where the train came to rest.
CREATE TABLE subway_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK (slot >= 0),
  -- KST date of the slot start, for the daily board.
  date TEXT NOT NULL,
  engine INTEGER NOT NULL CHECK (engine >= 1),
  inputs_json TEXT,
  -- How the run ended; null until it is recorded.
  kind TEXT CHECK (kind IN ('stop', 'late', 'pass')),
  -- Whole centimetres from the stop mark: positive past it, negative short of it.
  error_cm INTEGER,
  ticks INTEGER,
  gold INTEGER NOT NULL DEFAULT 0 CHECK (gold >= 0),
  -- Set by the one request that recorded the run; its ledger row depends on it.
  finish_token TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  UNIQUE (user_id, slot),
  UNIQUE (user_id, request_id)
);
CREATE INDEX subway_runs_date ON subway_runs (date);
