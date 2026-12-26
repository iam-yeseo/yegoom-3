-- 예기요. Menus are frozen in descending point order, including days when
-- someone changes the menu pool before the 21:00 KST cutoff.
CREATE TABLE snack_rounds (
  round_date TEXT PRIMARY KEY,
  closes_at TEXT NOT NULL,
  menus_json TEXT NOT NULL CHECK (json_array_length(menus_json) = 5),
  -- NULL until settled, 0 or 1 for a cancelled round (never in history).
  players INTEGER CHECK (players >= 0),
  token TEXT,
  CHECK ((players IS NULL) = (token IS NULL))
) WITHOUT ROWID;
CREATE INDEX snack_due ON snack_rounds(closes_at) WHERE players IS NULL;
CREATE INDEX snack_history ON snack_rounds(round_date DESC) WHERE players >= 2;

-- One receipt per account and game day. An edit keeps the receipt number.
CREATE TABLE snack_orders (
  order_no INTEGER PRIMARY KEY,
  round_date TEXT NOT NULL REFERENCES snack_rounds(round_date),
  user_id TEXT NOT NULL REFERENCES users(id),
  cards_json TEXT NOT NULL CHECK (json_array_length(cards_json) = 5),
  request INTEGER NOT NULL CHECK (request BETWEEN 0 AND 5),
  ordered_at TEXT NOT NULL,
  UNIQUE (round_date, user_id)
);
