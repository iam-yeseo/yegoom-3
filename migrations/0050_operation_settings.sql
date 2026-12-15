-- Daily overrides start at KST midnight. Kuji snapshots the applicable
-- override when a new board opens. No row means the original game rules.
CREATE TABLE operation_settings (
  target TEXT NOT NULL CHECK (target IN ('vault','freethrow','curling','penalty','claw','subway','bungeo','kuji','dailyFree')),
  effective_from TEXT NOT NULL,
  settings_json TEXT NOT NULL CHECK (json_valid(settings_json)),
  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (target, effective_from)
) WITHOUT ROWID;
