-- The opening price can include overnight news. Keep the actual reference
-- price used by the engine for the day's upper and lower limits separately.
-- Existing Workers still write candles without this column. A NULL value
-- means that a future reader must use the legacy calculation.
ALTER TABLE stock_daily ADD COLUMN prev_close INTEGER CHECK (prev_close >= 1);

-- Recheck history once for missed first-day and relisting limits. During
-- rollout an older Worker can still advance stock_limit_date with the old
-- rules. Give the corrected check an independent cursor starting from day one.
ALTER TABLE achievement_scans ADD COLUMN stock_limit_date_v2 TEXT NOT NULL DEFAULT '';
