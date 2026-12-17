-- 마라탕의 무게는? (docs/plan-malatang.md): one round a day (KST). The day's
-- mode, event and sold-out list come from the date alone (shared/malatang.ts),
-- so a round row appears only when the day is weighed.

-- A player's bowl. The grams are rolled when the bowl is saved and are never
-- sent to anyone before the day's weigh-in.
CREATE TABLE malatang_bowls (
  round_date TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  -- Bottom first: [{ "id": ingredient, "count": taps }].
  layers_json TEXT NOT NULL,
  -- Every tap's grams before the day's event: [{ "id": ingredient, "grams": n }].
  units_json TEXT NOT NULL,
  -- What the day adds (the bowl itself, a free 꿔바로우).
  extra_grams INTEGER NOT NULL DEFAULT 0 CHECK (extra_grams >= 0),
  total_grams INTEGER NOT NULL CHECK (total_grams > 0),
  volume INTEGER NOT NULL CHECK (volume >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (round_date, user_id)
) WITHOUT ROWID;

-- A guess of someone else's bowl, while guessing is open.
CREATE TABLE malatang_guesses (
  round_date TEXT NOT NULL,
  guesser_id TEXT NOT NULL REFERENCES users(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  grams INTEGER NOT NULL CHECK (grams > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (round_date, guesser_id, owner_id),
  CHECK (guesser_id != owner_id)
) WITHOUT ROWID;

-- Hints bought for a bowl; each one was paid for in the ledger.
CREATE TABLE malatang_hints (
  round_date TEXT NOT NULL,
  guesser_id TEXT NOT NULL REFERENCES users(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  hint TEXT NOT NULL CHECK (hint IN ('side', 'bottom')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (round_date, guesser_id, owner_id, hint)
) WITHOUT ROWID;

-- A weighed day. Its payouts are written in the same batch, guarded by token.
CREATE TABLE malatang_rounds (
  round_date TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('guess', 'target')),
  status TEXT NOT NULL CHECK (status IN ('settled', 'void')),
  -- 꼴찌가 쏜다: { "payer", "winner", "amount" } as planned (the paid amount is in the ledger).
  bet_json TEXT,
  dumplings INTEGER NOT NULL DEFAULT 0,
  stock_bp INTEGER,
  token TEXT NOT NULL,
  settled_at TEXT NOT NULL
) WITHOUT ROWID;

-- Each player's line of a weighed day, for the results and the achievements.
CREATE TABLE malatang_results (
  round_date TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  sight INTEGER NOT NULL,
  bluff INTEGER NOT NULL,
  points INTEGER NOT NULL,
  best_bp INTEGER,
  guessed_by INTEGER NOT NULL,
  fooled INTEGER NOT NULL,
  bet INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (round_date, user_id)
) WITHOUT ROWID;
CREATE INDEX malatang_results_user_idx ON malatang_results(user_id, round_date);
CREATE INDEX malatang_bowls_user_idx ON malatang_bowls(user_id, round_date);
