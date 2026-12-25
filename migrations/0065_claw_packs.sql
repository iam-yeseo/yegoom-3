-- Claw plays are sold in packs of 3, 6 and 10 from 2026-12-25, instead of one
-- or five coins. The old CHECK allowed only 1 and 5, and SQLite cannot change a
-- CHECK in place, so copy the table. Which packs are on sale is a rule of the
-- server (CLAW_RULES.packs), not of this table. Coins already bought stay in
-- claw_accounts.purchased_coins: one coin is one play.
CREATE TABLE claw_coin_purchases_next (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  cost INTEGER NOT NULL CHECK (cost > 0),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, request_id)
);
INSERT INTO claw_coin_purchases_next (id, user_id, request_id, quantity, cost, created_at)
  SELECT id, user_id, request_id, quantity, cost, created_at FROM claw_coin_purchases;
DROP TABLE claw_coin_purchases;
ALTER TABLE claw_coin_purchases_next RENAME TO claw_coin_purchases;
