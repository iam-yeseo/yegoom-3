-- One store for everything the operator can change (shared/console-fields.ts): a value of one key from one moment on.
-- The old settings tables stay as they are and are no longer read; what they hold is copied here.
ALTER TABLE admin_changes ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_changes ADD COLUMN canceled_at TEXT;

CREATE TABLE console_settings (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL,
  at INTEGER NOT NULL, -- epoch milliseconds
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  change_id TEXT REFERENCES admin_changes(id)
);
CREATE INDEX console_settings_change_idx ON console_settings(change_id);
-- Every signed-in request reads this number with its session, and reads the rows only when it has changed.
-- It is drawn anew each time, never counted up: a restored database must not repeat a number a Worker has loaded.
CREATE TABLE console_version (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL);
INSERT INTO console_version (id, version) VALUES (1, abs(random() % 9007199254740991));

INSERT INTO console_settings (key, at, value_json)
SELECT 'hours.' || s.target || '.' || k.value, unixepoch(s.effective_from || 'T00:00:00+09:00') * 1000, json_extract(s.settings_json, '$.' || k.value)
FROM operation_settings s, json_each('["startHour","intervalHours"]') k
WHERE s.target IN ('freethrow', 'curling', 'penalty', 'subway', 'bungeo') AND json_extract(s.settings_json, '$.' || k.value) IS NOT NULL;
INSERT INTO console_settings (key, at, value_json)
SELECT 'vault.' || k.value, unixepoch(s.effective_from || 'T00:00:00+09:00') * 1000, json_extract(s.settings_json, '$.' || k.value)
FROM operation_settings s, json_each('["firstHour","lastHour","rounds","gapHours"]') k
WHERE s.target = 'vault' AND json_extract(s.settings_json, '$.' || k.value) IS NOT NULL;
INSERT INTO console_settings (key, at, value_json)
SELECT 'vault.durationMs', unixepoch(effective_from || 'T00:00:00+09:00') * 1000, json_extract(settings_json, '$.durationMinutes') * 60000
FROM operation_settings WHERE target = 'vault' AND json_extract(settings_json, '$.durationMinutes') IS NOT NULL;
INSERT INTO console_settings (key, at, value_json)
SELECT 'free.' || k.value, unixepoch(s.effective_from || 'T00:00:00+09:00') * 1000, json_extract(s.settings_json, '$.' || k.value)
FROM operation_settings s, json_each('["lotto","speetto","slot","tag"]') k
WHERE s.target = 'dailyFree' AND json_extract(s.settings_json, '$.' || k.value) IS NOT NULL;
-- A kuji template counted from the board after it was saved, so its own time is kept.
INSERT INTO console_settings (key, at, value_json)
SELECT 'kuji.lastOneGold', unixepoch(updated_at) * 1000, json_extract(settings_json, '$.lastOneGold')
FROM operation_settings WHERE target = 'kuji' AND json_extract(settings_json, '$.lastOneGold') IS NOT NULL;
INSERT INTO console_settings (key, at, value_json)
SELECT 'kuji.grades', unixepoch(s.updated_at) * 1000, (
  SELECT json_group_array(json_set(g.value, '$.count', json_extract('{"A":1,"B":2,"C":3,"D":6,"E":10,"F":15,"G":25,"H":38}', '$.' || json_extract(g.value, '$.grade'))))
  FROM json_each(s.settings_json, '$.grades') g)
FROM operation_settings s WHERE s.target = 'kuji' AND json_type(s.settings_json, '$.grades') = 'array';

INSERT INTO console_settings (key, at, value_json)
SELECT s.game_id || '.' || k.value, unixepoch(s.effective_from || 'T00:00:00+09:00') * 1000, s.settings_json -> ('$.' || k.value)
FROM game_settings s, json_each('["scoreTable","participationGold","deadline","revealTime"]') k
WHERE s.settings_json -> ('$.' || k.value) IS NOT NULL;
INSERT INTO console_settings (key, at, value_json)
SELECT game_id || '.placeGold', unixepoch(effective_from || 'T00:00:00+09:00') * 1000, json_array(json_extract(settings_json, '$.firstGold'), 0, 0, 0)
FROM game_settings WHERE json_extract(settings_json, '$.firstGold') IS NOT NULL;
-- The prediction games had their on/off inside the dated rules; from now on it is the same switch as every other game's.
INSERT OR IGNORE INTO game_switches (game_id, enabled, updated_at, updated_by)
SELECT s.game_id, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), s.created_by FROM game_settings s
WHERE json_extract(s.settings_json, '$.enabled') = 0
  AND s.effective_from = (SELECT MAX(effective_from) FROM game_settings WHERE game_id = s.game_id AND effective_from <= date('now', '+9 hours'));

INSERT INTO console_settings (key, at, value_json) SELECT 'grip.payoutEvery', unixepoch(updated_at) * 1000, payout_every FROM claw_config WHERE id = 1 AND payout_every <> 10;
INSERT INTO console_settings (key, at, value_json) SELECT 'grip.weakPickup', unixepoch(updated_at) * 1000, weak_pickup / 100.0 FROM claw_config WHERE id = 1 AND weak_pickup <> 45;
INSERT INTO console_settings (key, at, value_json) SELECT 'grip.weakCarry', unixepoch(updated_at) * 1000, weak_carry / 100.0 FROM claw_config WHERE id = 1 AND weak_carry <> 30;
INSERT INTO console_settings (key, at, value_json) SELECT 'bingo.words', unixepoch('now') * 1000, word_count FROM bingo_state WHERE id = 1 AND word_count <> 50;
INSERT INTO console_settings (key, at, value_json) SELECT 'bingo.items', unixepoch('now') * 1000, item_count FROM bingo_state WHERE id = 1 AND item_count <> 2;

CREATE TRIGGER console_settings_added AFTER INSERT ON console_settings
BEGIN UPDATE console_version SET version = abs(random() % 9007199254740991) WHERE id = 1; END;
CREATE TRIGGER console_settings_removed AFTER DELETE ON console_settings
BEGIN UPDATE console_version SET version = abs(random() % 9007199254740991) WHERE id = 1; END;
