-- 마이룸을 #123보다 앞선 버전으로 되돌리기 **직전에만** 운영자가 실행한다. 마이그레이션이 아니다.
--   npx wrangler d1 execute DB --remote --file scripts/myroom-hold.sql
-- #122의 앱은 캐릭터 파츠와 새 물건을 모른다. 그 앱에서 새 방을 다시 저장하면 그것들이 빠진 방이
-- 저장되는데 format은 2로 남아서 나중에 알아볼 수도 없다. 그동안 새 형식으로 저장한 방은 바뀌지 않게 막는다.
-- 막힌 저장은 앱에 “저장하지 못했어요”로 보인다. 예전 형식의 방은 평소처럼 저장된다.
-- #123 이후 버전을 다시 배포하고 확인한 **다음에** 푼다. 먼저 풀면 그사이 #122가 방을 덮어쓸 수 있다.
--   npx wrangler d1 execute DB --remote --command "DROP TRIGGER myroom_hold"
CREATE TRIGGER IF NOT EXISTS myroom_hold BEFORE UPDATE OF room_json ON myroom_rooms WHEN OLD.format > 1
BEGIN
  SELECT RAISE(ABORT, 'MYROOM_HOLD');
END;
