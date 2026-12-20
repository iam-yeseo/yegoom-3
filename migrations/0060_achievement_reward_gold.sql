-- Reserve a snapshot for the amount earned. Existing Workers can still
-- insert achievements without a snapshot and use the current definition.
ALTER TABLE achievements ADD COLUMN reward_gold INTEGER;

-- The 5- and 10-goal keys changed value. The claimed badge should still show
-- the full amount when switching rules on the same KST day. Accept only a
-- matching original receipt or a reduced receipt plus the 0058 adjustment (:adjustment:0038).
WITH legacy(key, reward) AS (VALUES ('freethrow_5', 100), ('freethrow_10', 150))
UPDATE achievements AS a SET reward_gold = legacy.reward FROM legacy
WHERE a.key = legacy.key AND a.claimed_at IS NOT NULL AND EXISTS (
  SELECT 1 FROM ledger l LEFT JOIN ledger c ON c.reference = l.reference || ':adjustment:0038'
  WHERE l.reference = 'achievement:' || a.key || ':' || a.period_key || ':' || a.user_id
    AND l.user_id = a.user_id AND l.currency = 'gold' AND julianday(l.created_at) = julianday(a.claimed_at)
    AND ((l.amount = legacy.reward AND c.id IS NULL)
      OR (l.amount = legacy.reward - 50 AND c.user_id = a.user_id AND c.currency = 'gold' AND c.amount = 50))
);
