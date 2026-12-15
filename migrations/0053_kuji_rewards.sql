-- Keep the prize table that players saw when this board opened. Existing
-- boards predate configurable rewards and retain the original payout table.
ALTER TABLE kuji_boards ADD COLUMN rewards_json TEXT;
