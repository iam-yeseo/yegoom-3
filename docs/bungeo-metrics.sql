-- 붕어빵 타이쿤 실험실 | 한국 날짜별 영업 결과 (읽기 전용, 운영자 테스트 제외)
-- 실제 골드 지급은 없습니다. simulated_profit은 모의 매출에서 모의 재료비와
-- 가스비를 뺀 값입니다. completed는 정상 종료, expired는 중단 후 시간대가
-- 지난 영업입니다. 진행 중인 판은 제외하고 재방문하지 않은 가게도 포함합니다.
-- 화력·반죽·틀 개수별 비교가 필요하면 SELECT와 GROUP BY에 heat, mix, molds를
-- 추가합니다. heat, mix는 shared/bungeo.ts의 0부터 시작하는 번호입니다.
WITH reports AS (
  SELECT user_id, slot, elapsed, action_count, heat, mix, molds, visitors, stats_json AS stats, expired
  FROM bungeo_runs
  WHERE is_admin = 0
  UNION ALL
  SELECT user_id, run_json->>'slot', run_json->>'elapsed', action_count,
         run_json->>'heat', run_json->>'mix', json_array_length(run_json, '$.molds'),
         run_json->>'total', run_json->'stats', 1
  FROM bungeo_shops
  WHERE is_admin = 0 AND run_json->>'finished' = 0
    -- 시간표 설정 도입 전 영업 기록에만 기존 두 시간 간격을 적용합니다.
    AND unixepoch('now') * 1000 >= COALESCE(run_json->>'endsAt', (run_json->>'slot') +
        CASE WHEN strftime('%H', (run_json->>'slot') / 1000, 'unixepoch', '+9 hours') = '22'
             THEN 110 ELSE 120 END * 60000)
)
SELECT date(slot / 1000, 'unixepoch', '+9 hours') AS day_kst,
       COUNT(DISTINCT user_id) AS players,
       COUNT(*) AS waves, SUM(1 - expired) AS completed, SUM(expired) AS expired,
       ROUND(AVG(elapsed) / 1000.0, 1) AS mean_play_seconds,
       ROUND(AVG(CASE WHEN expired = 0 THEN elapsed END) / 1000.0, 1) AS mean_completed_seconds,
       ROUND(AVG(action_count), 1) AS mean_actions,
       SUM(visitors) AS expected_visits,
       SUM(stats->>'served') AS served, SUM(stats->>'lost') AS lost,
       SUM(stats->>'sold') AS sold, SUM(stats->>'extra') AS extra,
       SUM(stats->>'extraLost') AS lost_extra_orders,
       ROUND(SUM(stats->>'waitMs') / 1000.0 / NULLIF(SUM(stats->>'sold'), 0), 1) AS mean_wait_seconds,
       ROUND(100.0 * SUM(stats->>'overcooked') / NULLIF(SUM(stats->>'sides'), 0), 1) AS overcooked_side_pct,
       ROUND(1.0 * SUM(stats->>'lateMs') / NULLIF(SUM(stats->>'overcooked'), 0)) AS mean_lateness_ms,
       SUM(stats->>'baked') AS baked, SUM(stats->>'burnt') AS burnt,
       SUM(stats->>'cold') AS cold, SUM(stats->>'discarded') AS discarded,
       SUM(stats->>'$.grades.S') AS grade_s, SUM(stats->>'$.grades.A') AS grade_a,
       SUM(stats->>'$.grades.B') AS grade_b, SUM(stats->>'$.grades.C') AS grade_c,
       ROUND(AVG(stats->>'revenue'), 1) AS mean_simulated_revenue,
       ROUND(AVG(stats->>'materials'), 1) AS mean_material_cost,
       ROUND(AVG(stats->>'gas'), 1) AS mean_gas_cost,
       ROUND(AVG(stats->>'profit'), 1) AS mean_simulated_profit,
       ROUND(AVG(stats->>'score'), 1) AS mean_simulated_score,
       ROUND(AVG(stats->>'xp'), 1) AS mean_reputation
FROM reports
GROUP BY day_kst
ORDER BY day_kst DESC;
