-- 제1회 예굼 올림픽 (docs/plan-olympics.md). Its games, medals and places live
-- apart from the ledger's scores, so nothing here reaches the weekly ranking,
-- the achievements or the stock market.
CREATE TABLE olympic_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  date TEXT NOT NULL,
  half TEXT NOT NULL CHECK (half IN ('am', 'pm')),
  sport TEXT NOT NULL,
  engine INTEGER NOT NULL,
  -- What the player did, in order. Written as the game goes on for the sports
  -- that can be resumed, and once at the end for the others.
  inputs_json TEXT NOT NULL DEFAULT '[]',
  detail_json TEXT,
  -- Both: more is better. NULL when the game ended without a record.
  score INTEGER,
  tie INTEGER,
  finish_token TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  UNIQUE (user_id, request_id),
  UNIQUE (user_id, date, sport, half)
);
CREATE INDEX olympic_attempts_day_idx ON olympic_attempts(date, sport, user_id);
-- One row per evening whose medals have been given: the claim that pays them once.
CREATE TABLE olympic_ceremonies (
  date TEXT PRIMARY KEY,
  settled_at TEXT NOT NULL
);
CREATE TABLE olympic_medals (
  date TEXT NOT NULL REFERENCES olympic_ceremonies(date),
  sport TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  place INTEGER NOT NULL CHECK (place > 0),
  points INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  half TEXT NOT NULL CHECK (half IN ('am', 'pm')),
  detail_json TEXT NOT NULL,
  PRIMARY KEY (date, sport, user_id)
);
CREATE TABLE olympic_finals (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  place INTEGER NOT NULL CHECK (place > 0),
  points INTEGER NOT NULL,
  golds INTEGER NOT NULL,
  silvers INTEGER NOT NULL,
  bronzes INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  tag TEXT,
  created_at TEXT NOT NULL
);
