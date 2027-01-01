-- 이벤트: a reward paid while an event runs brings a second ledger row, '<name> 보너스' (shared/events.ts).
-- Which ledger references are rewards of a game. REWARD_SOURCES in shared/events.ts is the same list.
CREATE TABLE reward_sources (prefix TEXT PRIMARY KEY, target TEXT NOT NULL) WITHOUT ROWID;
INSERT INTO reward_sources (prefix, target) VALUES
  ('predict:wake:', 'wake'),
  ('score:wake:', 'wake'),
  ('first:wake:', 'wake'),
  ('predict:commute:', 'commute'),
  ('score:commute:', 'commute'),
  ('first:commute:', 'commute'),
  ('predict:offwork:', 'offwork'),
  ('score:offwork:', 'offwork'),
  ('first:offwork:', 'offwork'),
  ('predict:luck:', 'luck'),
  ('score:luck:', 'luck'),
  ('first:luck:', 'luck'),
  ('catchmind:', 'catchmind'),
  ('vault:', 'vault'),
  ('quiz:', 'quiz'),
  ('snack:', 'snack'),
  ('bingo:', 'bingo'),
  ('yacht:', 'yacht'),
  ('yacht-single:', 'yacht-single'),
  ('toilet:', 'toilet'),
  ('freethrow:', 'freethrow'),
  ('curling:', 'curling'),
  ('penalty:', 'penalty'),
  ('subway:', 'subway'),
  ('claw:', 'claw'),
  ('escape:', 'escape'),
  ('attendance:', 'attendance');

-- The gold and score events of the newest saved list, unpacked for the trigger below. Nothing else writes here.
CREATE TABLE event_bonuses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL,
  target TEXT NOT NULL,
  from_at INTEGER NOT NULL,
  until_at INTEGER NOT NULL,
  times REAL NOT NULL,
  cap REAL NOT NULL
) WITHOUT ROWID;
CREATE TRIGGER event_list_saved AFTER INSERT ON console_settings WHEN NEW.key = 'event.list'
BEGIN
  DELETE FROM event_bonuses;
  INSERT INTO event_bonuses (id, name, currency, target, from_at, until_at, times, cap)
  SELECT value ->> 'id', value ->> 'name', value ->> 'kind', value ->> 'target', value ->> 'from', value ->> 'until', value ->> 'amount', value ->> 'cap'
  FROM json_each(NEW.value_json) WHERE value ->> 'kind' IN ('gold', 'score');
END;
CREATE TRIGGER event_list_removed AFTER DELETE ON console_settings WHEN OLD.key = 'event.list'
BEGIN DELETE FROM event_bonuses; END;

-- What each person has been paid on top on a KST day, for the daily limit.
CREATE TABLE event_bonus_days (
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  date TEXT NOT NULL,
  amount REAL NOT NULL,
  PRIMARY KEY (event_id, user_id, date)
) WITHOUT ROWID;
CREATE TRIGGER ledger_event_bonus AFTER INSERT ON ledger
WHEN NEW.amount > 0 AND EXISTS (SELECT 1 FROM event_bonuses WHERE currency = NEW.currency
  AND from_at <= unixepoch(NEW.created_at) * 1000 AND until_at > unixepoch(NEW.created_at) * 1000)
BEGIN
  INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
  SELECT lower(hex(randomblob(16))), NEW.user_id, NEW.currency, amount, name || ' 보너스', 'bonus:' || id || ':' || NEW.reference, NEW.created_at, NEW.week_start
  FROM (
    SELECT e.id, e.name, MIN(
      -- Whole gold, score in halves. The small share keeps 1.1 - 1 from falling just below its tenth.
      CASE NEW.currency WHEN 'gold' THEN CAST(NEW.amount * (e.times - 1) + 0.000001 AS INTEGER) ELSE ROUND(NEW.amount * (e.times - 1) * 2) / 2 END,
      CASE WHEN e.cap > 0 THEN e.cap - COALESCE((SELECT d.amount FROM event_bonus_days d
        WHERE d.event_id = e.id AND d.user_id = NEW.user_id AND d.date = date(NEW.created_at, '+9 hours')), 0) ELSE 1000000000 END) AS amount
    FROM event_bonuses e JOIN reward_sources s ON e.target = s.target OR (e.target = 'all' AND s.target <> 'attendance')
    WHERE e.currency = NEW.currency AND e.from_at <= unixepoch(NEW.created_at) * 1000 AND e.until_at > unixepoch(NEW.created_at) * 1000
      AND substr(NEW.reference, 1, length(s.prefix)) = s.prefix
    LIMIT 1)
  WHERE amount > 0;
END;
CREATE TRIGGER ledger_event_bonus_day AFTER INSERT ON ledger WHEN NEW.reference >= 'bonus:' AND NEW.reference < 'bonus;'
BEGIN
  INSERT INTO event_bonus_days (event_id, user_id, date, amount)
  VALUES (substr(NEW.reference, 7, instr(substr(NEW.reference, 7), ':') - 1), NEW.user_id, date(NEW.created_at, '+9 hours'), NEW.amount)
  ON CONFLICT (event_id, user_id, date) DO UPDATE SET amount = event_bonus_days.amount + excluded.amount;
END;

-- 공지: posts an operator writes. The posts of a patch stay in shared/notices.ts; both are shown in one list.
CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  lines_json TEXT NOT NULL CHECK (json_valid(lines_json)),
  at INTEGER NOT NULL, -- epoch milliseconds, the moment it appears
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  push INTEGER NOT NULL DEFAULT 0 CHECK (push IN (0, 1)),
  created_by TEXT NOT NULL REFERENCES users(id),
  deleted_at TEXT
);
CREATE INDEX posts_shown ON posts(at DESC) WHERE deleted_at IS NULL;
