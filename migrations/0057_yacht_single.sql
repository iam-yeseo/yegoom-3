-- One private scorecard per player. A new game replaces the finished card,
-- keeping the player's all-time best and the KST date of the last gold award.
CREATE TABLE yacht_single_state (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  game_json TEXT NOT NULL,
  best INTEGER,
  reward_date TEXT,
  token TEXT NOT NULL
);
