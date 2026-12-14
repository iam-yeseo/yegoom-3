-- 붕어빵 타이쿤 [실험실]. The shop's virtual funds and score never enter
-- ledger, user_balances, achievements or rankings. All times are epoch ms.
-- One row per account keeps the latest checkpoint and retry receipt together.
CREATE TABLE bungeo_shops (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  revision INTEGER NOT NULL CHECK (revision > 0),
  profile_json TEXT NOT NULL,
  run_json TEXT,
  started_at INTEGER,
  is_admin INTEGER NOT NULL CHECK (is_admin IN (0, 1)),
  action_count INTEGER NOT NULL DEFAULT 0 CHECK (action_count >= 0),
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((run_json IS NULL) = (started_at IS NULL))
) WITHOUT ROWID;

-- One immutable report per played slot. Only the live shop needs a full board.
CREATE TABLE bungeo_runs (
  user_id TEXT NOT NULL REFERENCES users(id),
  slot INTEGER NOT NULL,
  is_admin INTEGER NOT NULL CHECK (is_admin IN (0, 1)),
  started_at INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  expired INTEGER NOT NULL CHECK (expired IN (0, 1)),
  elapsed INTEGER NOT NULL CHECK (elapsed BETWEEN 0 AND 300000),
  action_count INTEGER NOT NULL CHECK (action_count >= 0),
  level INTEGER NOT NULL,
  heat INTEGER NOT NULL,
  mix INTEGER NOT NULL,
  molds INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  stats_json TEXT NOT NULL,
  PRIMARY KEY (user_id, slot)
) WITHOUT ROWID;
