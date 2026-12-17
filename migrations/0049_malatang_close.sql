-- 마라탕의 무게는? is removed: its screen, routes, 18:00 weigh-in, achievements
-- and wording are gone from the code, and this takes it out of the database.
-- What a player was still owed is paid first. The ledger keeps its rows (it is
-- append-only): the gold and points the game paid stay in every wallet. The
-- 민두래곤 articles its days wrote stay in the stock news as well.
--
-- Apply this after the deploy that removes the game, never before it: the old
-- Worker reads these tables on every home request.

-- Bowls of a day that was never weighed are paid the way a void day paid
-- them: every bowl earns its 50G, under the reference the weigh-in used.
INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
SELECT lower(hex(randomblob(16))), b.user_id, 'gold', 50, '마라탕의 무게는? · 그릇 담기',
  'malatang:' || b.round_date || ':' || b.user_id || ':join', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM malatang_bowls b
WHERE NOT EXISTS (SELECT 1 FROM malatang_rounds r WHERE r.round_date = b.round_date);

-- A hint bought for such a day never got its guess scored: the 50G comes back.
INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
SELECT lower(hex(randomblob(16))), h.guesser_id, 'gold', -l.amount, '마라탕의 무게는? · 힌트 환불',
  l.reference || ':refund', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM malatang_hints h
JOIN ledger l ON l.reference = 'malatang:' || h.round_date || ':' || h.guesser_id || ':hint:' || h.owner_id || ':' || h.hint
WHERE NOT EXISTS (SELECT 1 FROM malatang_rounds r WHERE r.round_date = h.round_date);

-- The eight 마라탕 achievements left the list. A reward that was earned but
-- not yet collected is paid now, with the reference a claim would have used,
-- and then the rows go.
INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
SELECT lower(hex(randomblob(16))), a.user_id, 'gold',
  CASE a.key WHEN 'malatang_join' THEN 50 WHEN 'malatang_exact' THEN 300 WHEN 'malatang_bluff' THEN 150 WHEN 'malatang_1kg' THEN 200
    WHEN 'malatang_udon' THEN 100 WHEN 'malatang_sukju' THEN 100 WHEN 'malatang_last' THEN 100 ELSE 300 END,
  '도전과제 · ' || CASE a.key WHEN 'malatang_join' THEN '맵기 0단계부터 시작합니다' WHEN 'malatang_exact' THEN '눈에 저울 달고 다니세요?'
    WHEN 'malatang_bluff' THEN '이건 마라탕이 아니라 마술입니다' WHEN 'malatang_1kg' THEN '1인분이라고 했잖아요'
    WHEN 'malatang_udon' THEN '바닥에 우동 깔아본 자' WHEN 'malatang_sukju' THEN '숙주는 부피로 승부한다'
    WHEN 'malatang_last' THEN '오늘 마라탕은 제가 쏩니다(강제)' ELSE '사장님 저울보다 정확한 손' END,
  'achievement:' || a.key || ':' || a.period_key || ':' || a.user_id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM achievements a
WHERE a.claimed_at IS NULL AND a.key IN ('malatang_join', 'malatang_exact', 'malatang_bluff', 'malatang_1kg',
  'malatang_udon', 'malatang_sukju', 'malatang_last', 'malatang_target');
DELETE FROM achievements WHERE key IN ('malatang_join', 'malatang_exact', 'malatang_bluff', 'malatang_1kg',
  'malatang_udon', 'malatang_sukju', 'malatang_last', 'malatang_target');

-- Notices of the game: its weigh-ins and its achievements.
DELETE FROM notifications WHERE json_extract(payload_json, '$.kind') = 'malatang'
  OR (json_extract(payload_json, '$.kind') = 'achievement' AND json_extract(payload_json, '$.key') IN ('malatang_join', 'malatang_exact',
    'malatang_bluff', 'malatang_1kg', 'malatang_udon', 'malatang_sukju', 'malatang_last', 'malatang_target'));

-- The operator's switch for the game.
DELETE FROM game_switches WHERE game_id = 'malatang';

-- The game's own tables (0045).
DROP TABLE malatang_results;
DROP TABLE malatang_rounds;
DROP TABLE malatang_hints;
DROP TABLE malatang_guesses;
DROP TABLE malatang_bowls;
