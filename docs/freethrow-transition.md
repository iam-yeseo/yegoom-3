# 자유투 10구에서 30초로 전환하기

## 적용 순서

1. 운영 D1 백업과 배포 시각을 확인한다. 이미 0036을 적용했다면 아래 조회 결과를 먼저 보관한다.
2. 새 Worker를 배포하기 전에 번호순으로 미적용 마이그레이션을 적용한다. Wrangler가 파일 하나를 한 번에 처리하도록 한다. **이미 적용한 0036은 다시 실행하지 않는다.**
3. 0058까지 적용한 뒤 표와 트리거, 보정 원장, 외래 키를 확인한다. 0060까지 적용해야 새 Worker가 도전과제 달성 금액을 저장하고 조회할 수 있다. 이전 Worker 요청이 남는 시간을 짧게 두고 배포한다.

0036은 예전 10구 세트의 결과를 `results_json`으로 옮긴 뒤 공별 기록 표를 삭제했다. 0036을 아직 실행하지 않은 DB라면 개별 슛 ID와 시각, 미완료 세트의 원본이 필요할 때를 대비해 먼저 백업한다.

0058은 호환 표를 복구하고 완료된 10구 세트의 JSON에서 공을 다시 만든다. 유실된 공별 ID와 시각은 복원할 수 없어 합성 ID와 세트 완료 시각을 쓴다. 미완료 세트에 남은 공 수·골 수·점수·골드는 유지한다. 이미 0036을 적용한 DB에서 미완료 세트의 공별 기록은 이전 백업을 확인한다.

30초 세트는 `freethrow_sets`에만 쓴다. 0060 이후 새 Worker가 달성 시점의 골드를 `achievements.reward_gold`에 저장한다. 예전 5·10골은 원장과 보정액으로 지급이 확인되면 받은 금액을 복원한다. 값이 없는 기존 행은 수령할 때 과제 정의를 사용한다.

## 구버전과 함께 서비스할 때

`freethrow_shots`는 10구 Worker의 조회를 위해 남겨 둔다. 구버전의 새 세트 시작과 미완료 세트 기록은 트리거가 삽입 전에 막는다. 구버전 Worker는 저장된 요청 번호나 슛 ID를 찾지 못해 409를 반환한다. 시작 실패 시 그 시간대의 새 기회는 그대로 남는다. 전환 전에 이미 시작한 10구 세트는 종전 방침대로 미완료로 끝난다.

새 Worker는 기기에서 보낸 엔진 또는 시간대가 다르면 시작 전에 거절한다. 움직이는 골대 규칙이 적용된 자유투에서 새 경기를 시작하려면 현재 엔진 번호가 필요하다. 전환 시 플레이어에게 화면을 새로고침하도록 안내한다.

코드만 10구 버전으로 되돌려도 10구 경기와 당시의 도전과제 정산이 재개되지는 않는다. 롤백할 때는 30초 규칙과 현재 원장을 지원하는 Worker를 사용한다. 구버전 요청과 롤백 가능성이 모두 사라진 뒤에 호환 표의 별도 보존·정리 여부를 결정한다.

## 기존 0036을 거친 DB의 보상 확인

0058은 같은 사람·같은 KST 과제 날짜에서 3골과 동시에 달성했거나 달성 시점까지 조건을 충족한 엔진 1 완료 세트가 있는 5·10골을 찾는다. 초기 버전은 슛마다 달성을 판정했다. 세트가 나중에 끝났거나 미완료여도 엔진 1 세트의 시작부터 달성 시각까지 같은 사용자·세트에서 공 번호별 5G 원장(`freethrow:goal:<세트 ID>:<공 번호>:gold`)과 저장된 골 수가 모두 기준을 충족하면 인정한다. 그때 이미 조건을 충족한 엔진 2 이상 세트가 있으면 제외한다. 사라진 3골 과제 자체는 항상 예전 규칙으로 본다.

- 미수령이고 원장이 비어 있으면 일반 수령과 같은 고유 참조로 예전 금액을 지급한다.
- 이미 수령했다면 참조, 사용자, 통화, 수령 시각이 일치하고 정확히 50G 적게 지급된 경우에만 50G를 별도로 추가한다. 원래 원장은 유지한다. 보정 참조 끝의 `:adjustment:0038`과 원장 고유 제약이 중복 지급을 막는다.
- 데이터가 부족하거나 모순되는 건은 자동 보정하지 않는다. 아래 조회에서 실제 30초 Worker 배포 시각 전후의 행을 백업과 대조한다. 시각은 UTC이며 Wrangler의 적용 시각과 Worker 교체 시각은 다를 수 있다. 마이그레이션과 배포 사이에 늦게 기록된 달성도 함께 확인한다.

```sql
SELECT name, applied_at FROM d1_migrations
WHERE name IN ('0036_freethrow_timed_notices.sql', '0058_freethrow_transition.sql');

-- 0036 이후 구버전이 시작만 기록했을 수 있는 세트.
-- 구버전 배포 기록과 비교한다. 정상 중도 이탈도 있으므로 자동 삭제하지 않는다.
SELECT s.user_id, s.id, s.request_id, s.slot, s.created_at
FROM freethrow_sets s JOIN d1_migrations m ON m.name = '0036_freethrow_timed_notices.sql'
WHERE s.engine = 1 AND s.shots = 0 AND s.finished_at IS NULL
  AND julianday(s.created_at) >= julianday(m.applied_at)
ORDER BY s.created_at;

-- 과거 규칙 기준으로 미수령 또는 부족할 수 있는 건. 새 규칙의 정상 지급도 포함된다.
SELECT a.user_id, a.key, a.period_key, a.unlocked_at, a.claimed_at,
       l.amount AS paid, c.amount AS adjustment
FROM achievements a
LEFT JOIN ledger l ON l.reference = 'achievement:' || a.key || ':' || a.period_key || ':' || a.user_id
LEFT JOIN ledger c ON c.reference = l.reference || ':adjustment:0038'
WHERE a.key IN ('freethrow_3', 'freethrow_5', 'freethrow_10')
  AND (a.claimed_at IS NULL OR COALESCE(l.amount, 0) + COALESCE(c.amount, 0)
    < CASE a.key WHEN 'freethrow_3' THEN 50 WHEN 'freethrow_5' THEN 100 ELSE 150 END)
ORDER BY a.unlocked_at;
```

## 적용 결과 확인

첫 조회에 표 하나와 트리거 둘이 나오고 외래 키 위반은 없어야 한다. 보정 원장에는 대상 과제마다 50G가 한 번씩만 있어야 한다.

**배포 후 구버전 Worker의 요청과 백그라운드 동기화가 모두 끝나면** 위의 보상 조회를 한 번 더 실행하고 아래 마지막 조회의 미수령 3골 건수가 0인지 확인한다. 남은 건이 있으면 해당 배포 구간의 늦은 동기화와 지급 원장을 대조한다. 지급이 누락된 경우 기존 수령 참조의 중복을 확인하고 별도 보정 마이그레이션으로 정산한다.

```sql
SELECT type, name FROM sqlite_master
WHERE name IN ('freethrow_shots', 'freethrow_reject_legacy_start', 'freethrow_reject_legacy_finish');
PRAGMA foreign_key_check;
SELECT user_id, reference, amount, created_at FROM ledger WHERE reference LIKE '%:adjustment:0038';
SELECT COUNT(*) AS unpaid_legacy_3 FROM achievements WHERE key = 'freethrow_3' AND claimed_at IS NULL;
```

로컬 검증은 `npx vitest run tests/freethrow-migration.test.ts tests/freethrow-integration.test.ts`로 실행한다. 테스트는 최초 배포한 0036과 이후 0057까지의 이력을 그대로 적용한 다음 0058~0060을 검증한다.
