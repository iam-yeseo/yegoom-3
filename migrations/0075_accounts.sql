-- What the operator can set for one account (worker/accounts.ts). Suspending keeps using users.active.
ALTER TABLE users ADD COLUMN rank_hidden INTEGER NOT NULL DEFAULT 0 CHECK (rank_hidden IN (0, 1));
ALTER TABLE users ADD COLUMN chat_off INTEGER NOT NULL DEFAULT 0 CHECK (chat_off IN (0, 1));
-- Set while the password is a temporary one: the moment (epoch ms) it stops working. Choosing a new password clears it.
ALTER TABLE users ADD COLUMN temp_password_until INTEGER;
