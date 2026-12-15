-- Only new games read the setting. Once opened, each game keeps its starting
-- count in calls_json.plus (a plain list continues to mean no items).
ALTER TABLE bingo_state ADD COLUMN item_count INTEGER NOT NULL DEFAULT 2
  CHECK (typeof(item_count) = 'integer' AND item_count BETWEEN 0 AND 8);
