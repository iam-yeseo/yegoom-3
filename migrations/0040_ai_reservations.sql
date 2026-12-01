-- Hold the worst-case charge before contacting either AI provider. Old daily totals stay intact.
CREATE TABLE ai_reservations (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  estimate INTEGER NOT NULL CHECK (estimate > 0),
  actual INTEGER CHECK (actual >= 0),
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER ai_reservation_hold AFTER INSERT ON ai_reservations
BEGIN
  INSERT INTO ai_usage (date, calls, cost_micro_usd) VALUES (NEW.date, 1, NEW.estimate)
    ON CONFLICT(date) DO UPDATE SET calls = calls + 1, cost_micro_usd = cost_micro_usd + excluded.cost_micro_usd;
END;
CREATE TRIGGER ai_reservation_settle AFTER UPDATE OF actual ON ai_reservations
WHEN OLD.actual IS NULL AND NEW.actual IS NOT NULL
BEGIN
  UPDATE ai_usage SET cost_micro_usd = cost_micro_usd - NEW.estimate + NEW.actual,
    input_tokens = input_tokens + NEW.input_tokens, output_tokens = output_tokens + NEW.output_tokens,
    cache_write_tokens = cache_write_tokens + NEW.cache_write_tokens, cache_read_tokens = cache_read_tokens + NEW.cache_read_tokens
    WHERE date = NEW.date;
END;
ALTER TABLE bingo_state ADD COLUMN ai_claim TEXT;
ALTER TABLE bingo_state ADD COLUMN ai_request TEXT;
ALTER TABLE bingo_state ADD COLUMN ai_claim_until INTEGER;
