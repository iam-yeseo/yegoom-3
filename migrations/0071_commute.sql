-- Rebuild both CHECK constraints without turning off foreign keys. Copy the
-- child into a table referencing the new parent before removing either original.
CREATE TABLE game_rounds_next (
  game_id TEXT NOT NULL CHECK (game_id IN ('wake','offwork','luck','commute')),
  round_date TEXT NOT NULL,
  answer TEXT,
  hint TEXT NOT NULL DEFAULT '',
  reveal_at INTEGER,
  revealed_at INTEGER,
  updated_at INTEGER NOT NULL,
  settled_at INTEGER,
  settings_json TEXT,
  leave_at INTEGER CHECK (leave_at IS NULL OR (game_id <> 'wake' AND answer IS NULL AND reveal_at IS NULL AND revealed_at IS NULL)),
  arrival_method TEXT CHECK (arrival_method IS NULL OR (game_id = 'commute' AND arrival_method IN ('gps','manual') AND answer IS NOT NULL)),
  PRIMARY KEY (game_id, round_date)
);
INSERT INTO game_rounds_next (game_id, round_date, answer, hint, reveal_at, revealed_at, updated_at, settled_at, settings_json)
  SELECT game_id, round_date, answer, hint, reveal_at, revealed_at, updated_at, settled_at, settings_json FROM game_rounds;
CREATE TABLE predictions_next (
  game_id TEXT NOT NULL,
  round_date TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES users(id),
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, round_date, player_id),
  FOREIGN KEY (game_id, round_date) REFERENCES game_rounds_next(game_id, round_date)
);
INSERT INTO predictions_next SELECT game_id, round_date, player_id, value, updated_at FROM predictions;
DROP TABLE predictions;
DROP TABLE game_rounds;
ALTER TABLE game_rounds_next RENAME TO game_rounds;
ALTER TABLE predictions_next RENAME TO predictions;
CREATE INDEX predictions_player_idx ON predictions(player_id, game_id);
CREATE INDEX game_rounds_unsettled_idx ON game_rounds(round_date, game_id, reveal_at, revealed_at)
  WHERE settled_at IS NULL AND answer IS NOT NULL;
CREATE INDEX game_rounds_answered_date_idx ON game_rounds(round_date) WHERE answer IS NOT NULL;

CREATE TABLE game_settings_next (
  game_id TEXT NOT NULL CHECK (game_id IN ('wake','offwork','luck','commute')),
  effective_from TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (game_id, effective_from)
);
INSERT INTO game_settings_next SELECT game_id, effective_from, settings_json, created_at, created_by FROM game_settings;
DROP TABLE game_settings;
ALTER TABLE game_settings_next RENAME TO game_settings;

-- The administrator's office point only. Never keep players' locations.
CREATE TABLE commute_location (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  revision INTEGER NOT NULL DEFAULT 1
);
