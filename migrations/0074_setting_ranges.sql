-- The pot, its rollovers and the quiz prizes can be changed by the operator (0073), so these tables only keep
-- the limits nothing may ever pass. shared/console-games.ts has the narrower ones an operator can choose from.
CREATE TABLE vault_rounds_next (
  id TEXT PRIMARY KEY,
  opens_at TEXT NOT NULL,
  closes_at TEXT NOT NULL CHECK (closes_at > opens_at),
  base INTEGER NOT NULL CHECK (base BETWEEN 1 AND 1000000),
  carry INTEGER CHECK (carry BETWEEN 0 AND 10000000),
  carries INTEGER NOT NULL DEFAULT 0 CHECK (carries BETWEEN 0 AND 10),
  claimed INTEGER CHECK (claimed >= 0),
  token TEXT,
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
  CHECK ((claimed IS NULL AND token IS NULL) OR
         (claimed IS NOT NULL AND token IS NOT NULL AND carry IS NOT NULL))
) WITHOUT ROWID;
INSERT INTO vault_rounds_next (id, opens_at, closes_at, base, carry, carries, claimed, token, skipped)
SELECT id, opens_at, closes_at, base, carry, carries, claimed, token, skipped FROM vault_rounds;
CREATE TABLE vault_entries_next (
  round_id TEXT NOT NULL REFERENCES vault_rounds_next(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 0 AND 999999999 AND typeof(amount) = 'integer'),
  entered_at TEXT NOT NULL,
  PRIMARY KEY (round_id, user_id)
) WITHOUT ROWID;
INSERT INTO vault_entries_next (round_id, user_id, amount, entered_at) SELECT round_id, user_id, amount, entered_at FROM vault_entries;
DROP TABLE vault_entries;
DROP TABLE vault_rounds;
ALTER TABLE vault_rounds_next RENAME TO vault_rounds;
ALTER TABLE vault_entries_next RENAME TO vault_entries;
CREATE INDEX vault_pending ON vault_rounds(opens_at) WHERE claimed IS NULL;
CREATE INDEX vault_history ON vault_rounds(id DESC) WHERE claimed IS NOT NULL AND skipped = 0;
CREATE INDEX vault_player ON vault_entries(user_id, round_id);

CREATE TABLE quiz_rounds_next (
  id TEXT PRIMARY KEY,
  opens_at TEXT NOT NULL,
  closes_at TEXT NOT NULL CHECK (closes_at > opens_at),
  prize INTEGER NOT NULL CHECK (prize BETWEEN 0 AND 100000 AND prize % 6 = 0),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 60 AND score % 6 = 0),
  carry INTEGER CHECK (carry >= 0),
  question_id INTEGER UNIQUE REFERENCES quiz_questions(id),
  winners INTEGER CHECK (winners >= 0),
  token TEXT,
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
  CHECK ((winners IS NULL AND token IS NULL) OR (winners IS NOT NULL AND token IS NOT NULL AND carry IS NOT NULL)),
  CHECK (skipped = 1 OR carry IS NULL OR question_id IS NOT NULL)
) WITHOUT ROWID;
INSERT INTO quiz_rounds_next (id, opens_at, closes_at, prize, score, carry, question_id, winners, token, skipped)
SELECT id, opens_at, closes_at, prize, score, carry, question_id, winners, token, skipped FROM quiz_rounds;
CREATE TABLE quiz_entries_next (
  round_id TEXT NOT NULL REFERENCES quiz_rounds_next(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL,
  answer INTEGER CHECK (answer BETWEEN 0 AND 4),
  answered_at TEXT,
  PRIMARY KEY (round_id, user_id),
  CHECK ((answer IS NULL) = (answered_at IS NULL))
) WITHOUT ROWID;
INSERT INTO quiz_entries_next (round_id, user_id, started_at, answer, answered_at) SELECT round_id, user_id, started_at, answer, answered_at FROM quiz_entries;
DROP TABLE quiz_entries;
DROP TABLE quiz_rounds;
ALTER TABLE quiz_rounds_next RENAME TO quiz_rounds;
ALTER TABLE quiz_entries_next RENAME TO quiz_entries;
CREATE INDEX quiz_pending ON quiz_rounds(opens_at) WHERE winners IS NULL;
CREATE INDEX quiz_history ON quiz_rounds(id DESC) WHERE winners IS NOT NULL AND skipped = 0;
-- How many shares one person may hold is a setting too (500 until now).
CREATE TABLE stock_holdings_next (
  user_id TEXT NOT NULL REFERENCES users(id),
  ticker TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  cost_basis INTEGER NOT NULL CHECK (cost_basis >= 0),
  PRIMARY KEY (user_id, ticker)
) WITHOUT ROWID;
INSERT INTO stock_holdings_next (user_id, ticker, quantity, cost_basis) SELECT user_id, ticker, quantity, cost_basis FROM stock_holdings;
DROP TABLE stock_holdings;
ALTER TABLE stock_holdings_next RENAME TO stock_holdings;
