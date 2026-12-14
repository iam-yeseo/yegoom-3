-- 금고 털기. KST YYYY-MM-DD:1 and :2 sort in play order. The two secret
-- times are drawn together. Opening freezes the carry, closing freezes the
-- valid sum and claims the token for the batch that pays and notifies.
CREATE TABLE vault_rounds (
  id TEXT PRIMARY KEY,
  opens_at TEXT NOT NULL,
  closes_at TEXT NOT NULL CHECK (closes_at > opens_at),
  base INTEGER NOT NULL CHECK (base BETWEEN 3000 AND 30000),
  carry INTEGER CHECK (carry BETWEEN 0 AND 30000),
  claimed INTEGER CHECK (claimed >= 0),
  token TEXT,
  CHECK ((claimed IS NULL AND token IS NULL) OR
         (claimed IS NOT NULL AND token IS NOT NULL AND carry IS NOT NULL))
) WITHOUT ROWID;
CREATE INDEX vault_pending ON vault_rounds(opens_at) WHERE claimed IS NULL;
CREATE INDEX vault_history ON vault_rounds(id DESC) WHERE claimed IS NOT NULL;

-- A zero is an intentional choice. Visiting the page creates no entry.
CREATE TABLE vault_entries (
  round_id TEXT NOT NULL REFERENCES vault_rounds(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 0 AND 999999999 AND typeof(amount) = 'integer'),
  entered_at TEXT NOT NULL,
  PRIMARY KEY (round_id, user_id)
) WITHOUT ROWID;
CREATE INDEX vault_player ON vault_entries(user_id, round_id);
