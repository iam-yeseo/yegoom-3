-- How many words a new bingo game's pool has. Administrators change it on the
-- admin screen; games already opened keep the pool they were made with.
ALTER TABLE bingo_state ADD COLUMN word_count INTEGER NOT NULL DEFAULT 50 CHECK (word_count BETWEEN 25 AND 100);
