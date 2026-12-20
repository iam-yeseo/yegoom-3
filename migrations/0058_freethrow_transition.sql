-- Forward repair for databases that ran the original 0036. Keep the
-- :adjustment:0038 reference from the original fix to prevent a second payment.
CREATE TABLE IF NOT EXISTS freethrow_shots (
  id TEXT PRIMARY KEY,
  set_id TEXT NOT NULL REFERENCES freethrow_sets(id),
  shot_index INTEGER NOT NULL CHECK (shot_index BETWEEN 0 AND 9),
  power INTEGER NOT NULL CHECK (power BETWEEN 0 AND 100),
  aim INTEGER NOT NULL CHECK (aim BETWEEN -100 AND 100),
  made INTEGER NOT NULL CHECK (made IN (0, 1)),
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (set_id, shot_index)
);
-- Old readers need the ten balls. The shipped 0036 retained their results
-- and set completion time only. Never replace original or partial records.
INSERT INTO freethrow_shots (id, set_id, shot_index, power, aim, made, kind, created_at)
SELECT 'restored:' || s.id || ':' || j.key, s.id, j.key, json_extract(j.value, '$.power'),
  json_extract(j.value, '$.aim'), json_extract(j.value, '$.made'), json_extract(j.value, '$.kind'), s.finished_at
FROM freethrow_sets s, json_each(s.results_json) j
WHERE s.engine = 1 AND s.finished_at IS NOT NULL AND s.shots = 10
  AND NOT EXISTS (SELECT 1 FROM freethrow_shots WHERE set_id = s.id);
CREATE TRIGGER IF NOT EXISTS freethrow_reject_legacy_start BEFORE INSERT ON freethrow_sets
WHEN NEW.engine = 1 AND NEW.shots = 0 AND NEW.finished_at IS NULL
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS freethrow_reject_legacy_finish BEFORE INSERT ON freethrow_shots
WHEN EXISTS (SELECT 1 FROM freethrow_sets WHERE id = NEW.set_id AND NEW.shot_index >= shots)
BEGIN SELECT RAISE(IGNORE); END;

-- The release time differs across databases. A 3-goal unlock in the same
-- batch identifies an old grant, as does a qualifying engine-1 set before
-- unlock. The earliest Worker unlocked at each goal, even before the last
-- ball. Its unique per-ball gold references can prove the goal count then.
-- Don't infer a legacy grant if engine 2 already qualified that day.
WITH balls(shot_index) AS (VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9)),
rules(key, goals, reward, title) AS (VALUES
  ('freethrow_3', 3, 50, '이정도면 충분한가?'),
  ('freethrow_5', 5, 100, '절반의 성공, 절반의 실패'),
  ('freethrow_10', 10, 150, '조작하지 마세요')
), grants AS (
  SELECT a.*, r.reward, r.title, 'achievement:' || a.key || ':' || a.period_key || ':' || a.user_id AS ref
  FROM achievements a JOIN rules r ON r.key = a.key
  WHERE a.key = 'freethrow_3' OR (
    (EXISTS (SELECT 1 FROM achievements old WHERE old.user_id = a.user_id
        AND old.key = 'freethrow_3' AND old.period_key = a.period_key AND old.unlocked_at = a.unlocked_at)
      OR EXISTS (SELECT 1 FROM freethrow_sets s WHERE s.user_id = a.user_id AND s.date = a.period_key
        AND s.engine = 1 AND s.made >= r.goals AND julianday(s.created_at) <= julianday(a.unlocked_at)
        AND (julianday(s.finished_at) <= julianday(a.unlocked_at)
          OR (SELECT COUNT(*) FROM balls b JOIN ledger l
              ON l.reference = 'freethrow:goal:' || s.id || ':' || b.shot_index || ':gold'
            WHERE b.shot_index < s.shots AND l.user_id = s.user_id AND l.currency = 'gold' AND l.amount = 5
              AND julianday(l.created_at) BETWEEN julianday(s.created_at) AND julianday(a.unlocked_at)
          ) >= r.goals)))
    AND NOT EXISTS (SELECT 1 FROM freethrow_sets s WHERE s.user_id = a.user_id AND s.date = a.period_key
      AND s.engine >= 2 AND s.made >= r.goals AND julianday(s.finished_at) <= julianday(a.unlocked_at))
  )
)
INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
SELECT lower(hex(randomblob(16))), g.user_id, 'gold', g.reward - COALESCE(l.amount, 0),
  CASE WHEN l.id IS NULL THEN '도전과제 · ' ELSE '도전과제 차액 · ' END || g.title,
  CASE WHEN l.id IS NULL THEN g.ref ELSE g.ref || ':adjustment:0038' END,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM grants g LEFT JOIN ledger l ON l.reference = g.ref
WHERE (g.claimed_at IS NULL AND l.id IS NULL)
  OR (g.key IN ('freethrow_5', 'freethrow_10') AND g.claimed_at IS NOT NULL
    AND l.user_id = g.user_id AND l.currency = 'gold' AND l.amount = g.reward - 50
    AND julianday(l.created_at) = julianday(g.claimed_at) AND julianday(g.unlocked_at) <= julianday(g.claimed_at))
ON CONFLICT(reference) DO NOTHING;
UPDATE achievements AS a SET claimed_at = (
  SELECT l.created_at FROM ledger l WHERE l.user_id = a.user_id AND l.currency = 'gold'
    AND l.reference = 'achievement:' || a.key || ':' || a.period_key || ':' || a.user_id
    AND l.amount = CASE a.key WHEN 'freethrow_3' THEN 50 WHEN 'freethrow_5' THEN 100 ELSE 150 END
) WHERE a.key IN ('freethrow_3', 'freethrow_5', 'freethrow_10') AND a.claimed_at IS NULL;
