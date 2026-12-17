-- The operator's on/off switch for each game (shared/game-switches.ts lists
-- them). A game with no row is on, so a new game needs no row here.
CREATE TABLE game_switches (
  game_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES users(id)
) WITHOUT ROWID;
