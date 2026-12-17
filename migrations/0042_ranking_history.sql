CREATE INDEX IF NOT EXISTS ledger_score_history_idx ON ledger (week_start, created_at DESC, id DESC) WHERE currency = 'score';
