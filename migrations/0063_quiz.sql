-- 벼락퀴즈대회. The bank holds questions written and checked ahead of time; a
-- round takes the oldest unused one the moment it opens, so a slow or failed
-- AI call never delays a round.
CREATE TABLE quiz_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  level TEXT NOT NULL,
  question TEXT NOT NULL,
  -- The question's letters and digits: the same one is never asked twice.
  question_key TEXT NOT NULL UNIQUE,
  options_json TEXT NOT NULL CHECK (json_array_length(options_json) = 5),
  answer INTEGER NOT NULL CHECK (answer BETWEEN 0 AND 4),
  explanation TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- The round that asked it.
  round_id TEXT UNIQUE
);
CREATE INDEX quiz_bank ON quiz_questions(id) WHERE round_id IS NULL;

-- KST YYYY-MM-DD:HHMM sorts in play order. A day's secret times, prizes and
-- points are drawn together. Opening freezes the carry and the question,
-- closing freezes the number of winners and claims the token for the batch
-- that pays and notifies. A round that came due while the game was switched
-- off, after its time, or with an empty bank is skipped: it neither shows
-- anywhere nor touches the carry.
CREATE TABLE quiz_rounds (
  id TEXT PRIMARY KEY,
  opens_at TEXT NOT NULL,
  closes_at TEXT NOT NULL CHECK (closes_at > opens_at),
  prize INTEGER NOT NULL CHECK (prize BETWEEN 60 AND 1200 AND prize % 6 = 0),
  score INTEGER NOT NULL CHECK (score BETWEEN 3 AND 18 AND score % 6 = 0),
  carry INTEGER CHECK (carry >= 0),
  question_id INTEGER UNIQUE REFERENCES quiz_questions(id),
  winners INTEGER CHECK (winners >= 0),
  token TEXT,
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
  CHECK ((winners IS NULL AND token IS NULL) OR (winners IS NOT NULL AND token IS NOT NULL AND carry IS NOT NULL)),
  CHECK (skipped = 1 OR carry IS NULL OR question_id IS NOT NULL)
) WITHOUT ROWID;
CREATE INDEX quiz_pending ON quiz_rounds(opens_at) WHERE winners IS NULL;
CREATE INDEX quiz_history ON quiz_rounds(id DESC) WHERE winners IS NOT NULL AND skipped = 0;

-- A row means the player's seconds started. No answer means they ran out.
CREATE TABLE quiz_entries (
  round_id TEXT NOT NULL REFERENCES quiz_rounds(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL,
  answer INTEGER CHECK (answer BETWEEN 0 AND 4),
  answered_at TEXT,
  PRIMARY KEY (round_id, user_id),
  CHECK ((answer IS NULL) = (answered_at IS NULL))
) WITHOUT ROWID;

-- 벼락퀴즈 is a new kind of push, on from the start like the other games. Saved
-- settings name every kind, so the ones already saved need it too.
UPDATE push_preferences SET preferences_json = json_set(preferences_json, '$.categories.quiz', json('true'));
UPDATE push_queue SET preferences_json = json_set(preferences_json, '$.categories.quiz', json('true'));
