# 작업 로그

이 저장소에서 일하는 모든 작업자(Claude, Codex, 사람)가 함께 쓰는 기록입니다. 번갈아 작업해도 빠지는 부분이 없도록, **무엇을 언제 바꿨는지**를 여기에 남깁니다. 규칙의 원본은 `CLAUDE.md`의 "작업 로그" 절입니다.

## 쓰는 법

- **작업을 시작하기 전에** 맨 위 항목 몇 개를 읽습니다. 앞 작업자가 남긴 "남은 일·주의"를 먼저 확인합니다.
- **커밋하기 전에** 맨 위(이 안내 바로 아래)에 항목을 하나 더하고, 그 커밋에 함께 넣습니다. 최신 항목이 위입니다.
- 제목은 `## YYYY-MM-DD HH:MM KST · 작업자 · 브랜치` 형식입니다. 시간은 한국 시간으로, 로그를 쓰는 시점을 적습니다. PR이 있으면 번호도 적습니다.
- 본문은 세 묶음입니다.
  - **바뀐 것**: 무엇을 왜 바꿨는지, 어느 파일·화면·표인지. 저장소 밖에서 바꾼 것(구글 시트, 원격 DB, Cloudflare 설정)도 적습니다.
  - **확인**: 돌린 테스트와 결과. 돌리지 않은 것은 돌리지 않았다고 적습니다.
  - **남은 일·주의**: 다음 작업자가 이어서 해야 하거나 조심할 것. 없으면 "없음".
- 지난 항목은 고치지 않습니다. 틀린 내용은 새 항목에서 바로잡습니다.
- 코드나 운영 데이터를 바꾸지 않은 작업(질문 답변, 조사만 한 경우)은 적지 않습니다.
- 플레이어에게 보이는 공지(`shared/notices.ts`)나 README의 업데이트 기록과는 다른 글입니다. 여기는 작업자가 읽으니 기술적인 내용을 그대로 적습니다.

---

## 2026-12-16 17:33 KST · Claude · claude/wizardly-planck-lt3c8u

**바뀐 것**

- `codex/yacht-dice-bingo-random`(`551bf9b`)을 리뷰하고 그 위에 수정 한 건을 올렸다. 〈야추다이스〉에서 대신 플레이한 사람이 바로 다음 차례이면 자기 자신에게 "내 차례예요" 알림이 가던 것을 막았다(`worker/yacht.ts`의 `save`, 빙고·변기 폭파와 같은 조건). 플레이어 공지는 그대로다.
- 2026-12-16 17:32 KST에 `npm run db:migrate:remote`로 운영 D1 `yegoom-db`에 `0055_yacht.sql`을 적용했다. 적용 직전의 D1 Time Travel 북마크는 `00001938-00000000-00005143-2ddebb8a002711078b28386db30e43f4`다. 이 시점으로 복원하면 이후에 쓴 데이터도 사라진다.

**확인**

- `npm run typecheck` 통과. 야추 테스트 21건 통과(`tests/yacht-integration.test.ts`에 대리 기록 뒤 알림 검사 1건 추가, 수정 전 코드에서는 실패함을 확인). 전체 테스트 모음, 빌드, 브라우저 테스트는 돌리지 않았다.
- 적용 전 원격 이력은 54건이었고 대기 목록에는 0055만 있었다. `yacht`로 시작하는 테이블·트리거와 `game_switches`의 yacht 행은 없었다. 적용 후 이력은 중복 없이 55건, 대기 0건이다. `yacht_state` 한 행(판 없음, 버전 0)과 트리거 6개를 확인했다. 배포된 사이트 동작은 따로 확인하지 않았다.

**남은 일·주의**

- 리뷰에서 나온 다른 한 건은 고치지 않았다. 밤 11시 50분~자정 마감 구간이 대신 플레이 대기 10분에 포함되어, 마감 직전에 굴린 사람은 자정에 바로 차례를 빼앗길 수 있다(`worker/yacht.ts`의 `load`는 운영 스위치를 다시 켠 경우에만 10분을 새로 센다). 빙고 넘기기도 같은 방식이라 의도한 동작인지 정한 뒤 고친다.
- 0055는 운영 DB에 이미 적용했으니 머지할 때 다시 적용하지 않는다. 이 브랜치는 Codex 브랜치에 커밋 하나를 더한 것이다.

## 2026-12-16 17:11 KST · Codex · codex/yacht-dice-bingo-random

**바뀐 것**

- 〈야추다이스〉를 오늘의 게임에 추가했다. 활성 플레이어가 2명 이상일 때 전원이 참가하고, 한 차례마다 주사위 5개를 최대 3번 굴려 12칸 중 하나에 기록한다. 족보와 예상 점수는 주사위 아래에 계속 보인다. 마지막 조작 후 10분이 지나면 다른 참가자가 고정한 주사위와 남은 횟수를 이어받고 원래 주인의 족보에 대신 기록할 수 있다.
- `shared/yacht.ts`, `worker/yacht.ts`, `migrations/0055_yacht.sql`에서 차례·채점·알림·랭킹 지급을 처리한다. 게임 탭 공통 운영 스위치에 연결했다. 끄면 진행 중인 족보는 읽을 수 있고 플레이는 중단된다. 다시 켜면 기존 턴제 게임처럼 대기 시간 10분을 새로 센다.
- 〈빙고 플러스〉 준비 단계의 수동 배치를 없앴다. 시작 전까지 몇 번이든 섞고 다시 제출할 수 있다. 서버가 저장한 단어 목록과 게임·계정·섞기 ID로 배치를 재현하고, 직접 지정한 칸은 거부한다. 아이템만 다시 제출하면 저장된 판을 유지한다. 시작 후 단어 지우기와 아이템 사용은 그대로다.
- 플레이어 공지와 미리보기, 문서, 홈 아이콘을 갱신했다. 운영 DB와 외부 시트는 변경하지 않았다.

**확인**

- `npm run typecheck`, `npm run build`, `wrangler deploy --dry-run` 통과. 야추·빙고·공통 스위치·랭킹·도전과제·초기화 테스트 139건과 로그인·홈 조회·운영 전환 등 Worker 통합 테스트 7건 통과.
- Chromium 테스트 8건 통과. 로컬 테스트 계정과 미리보기에서 빙고판 연속 섞기와 재제출, 시작 아이템 유지, 야추 화면 크기 6종, 대리 플레이와 운영 중단·재개를 확인했다. 전체 테스트 모음과 모바일 실기기 검사는 로컬에서 돌리지 않았다.

**남은 일·주의**

- 브랜치에서만 작업했다. main 자동 배포 전에 운영 D1에 `0055_yacht.sql`을 적용해야 한다. 업데이트 전 빙고 화면에서 판 제출이 거절되면 새로고침 후 다시 섞어 제출한다.

## 2026-12-16 08:42 KST · Codex · codex/subway-ui

**바뀐 것**

- 앞 작업의 [#73](https://github.com/iam-yeseo/yegoom-3/pull/73)은 CI 통과 후 `f7d855f`로 머지했고 Cloudflare 자동 배포와 [main 검사](https://github.com/iam-yeseo/yegoom-3/actions/runs/49584984050)도 통과했다. 운영 D1의 0050~0054는 머지 전에 적용했다.
- 〈초속 0cm〉 로비·운전실·결과창과 3D 역명판·전동차·거리 표지에 앱 공통 글꼴을 썼다. 선로를 가리지 않도록 속도·거리·제동압을 흰 카드로 옮기고 제동과 풀기에 공통 버튼 스타일을 적용했다. 가로로 돌린 휴대폰에서는 선로 오른쪽에 계기판과 버튼이 놓인다.
- `6d5817d`의 기관사 모자 열차 아이콘과 정차 결과별 그림 세 장을 복원했다. 공지, 그림 출처, 화면 설명과 캡처 세 장을 갱신했다. 운행 규칙·보상·3D 풍경·효과음과 운영 데이터는 그대로다.

**확인**

- `npm run build`, `npm run typecheck`, `wrangler deploy --dry-run` 통과. 복원한 네 파일이 리마스터 전 원본 및 빌드 산출물과 바이트 단위로 일치했다.
- 초속 0cm 엔진·통합·소리 테스트 35건과 Chromium 초속 0cm·알림 테스트 7건이 통과했다. 공통 글꼴, 좁은 화면의 긴 역명, 아이콘과 결과 그림 검사를 추가했다.
- 로컬 Chromium에서 화면 크기 10종과 글자 크기 2종으로 주간과 자정 전후의 시간표·미리보기, 운전실과 결과창을 120번 점검했다. 큰 글씨로 320px에서 잘리던 을지로삼가요역을 고친 뒤 모두 통과했다. 전체 테스트 모음과 실기기 검사는 로컬에서 돌리지 않았다.

**남은 일·주의**

- UI 변경분은 별도 PR에서 CI를 확인한다. 추가 D1 마이그레이션은 없다.

## 2026-12-16 00:24 KST · Codex · codex/subway-remaster · PR #73

**바뀐 것**

- 2026-12-16 00:02:52~53 KST에 `npm run db:migrate:remote`로 0050~0054를 적용했다. 적용 직전의 D1 Time Travel 북마크는 `000018c0-00000016-00005142-0b3533d4f68cd0a77e35be353a41005f`다. 이 시점으로 복원하면 이후에 쓴 데이터도 사라진다.
- `tests/e2e/nickname-tags-pr9.spec.ts`에서 총 보유량을 확인하는 두 곳을 고쳤다. 무료분 안내에도 ‘오늘’이 들어가므로 뽑기 전 ‘오늘 0/5회’와 네 번 뽑은 뒤 ‘오늘 4/5회’로 보유량 줄을 찾는다. 게임 코드와 운영 설정값은 바꾸지 않았다.

**확인**

- [PR #72](https://github.com/iam-yeseo/yegoom-3/pull/72)의 [PR 검사](https://github.com/iam-yeseo/yegoom-3/actions/runs/49469785802)와 [main 검사](https://github.com/iam-yeseo/yegoom-3/actions/runs/49475172812)가 모두 통과했다. main은 #72의 머지 커밋 `6d5817d`였다.
- PR #73의 `333c404`에서 Wrangler 4.169.1로 원격 D1 `yegoom-db`를 확인했다. 기존 이력 49개가 저장소와 일치했고 대기 목록에는 0050~0054만 있었다. 운영 DB에 새 스키마와 충돌하는 테이블·열·인덱스가 없었다. 닉네임 사전 검사도 통과했다.
- Wrangler로 남은 마이그레이션이 0건임을 확인했다. 원격 이력은 중복 없이 54건이었다. 새 설정 테이블과 마감 조회용 인덱스 3개를 확인했다. 운영 설정은 0건, 빙고 시작 아이템은 기본 2개였으며 기존 쿠지판의 보상은 그대로였다.
- 미완료 자유투 4건, 컬링·승부차기 3건, 초속 0cm 1건의 마감 시각이 모두 기존 공식과 일치했다. 완료된 판에 마감 시각이 새로 들어간 경우는 없었다. 로컬 SQLite에서도 임시 데이터로 기존 판 보존과 외래 키·무결성을 확인했다.
- `333c404`의 [브랜치 검사](https://github.com/iam-yeseo/yegoom-3/actions/runs/49567391664)에서 브라우저 테스트 201건 중 위 한 건만 두 문단을 동시에 선택해 실패했다. 로컬에서 빌드와 Worker 배포 모의 검사, 수정한 별명 태그 Chromium 테스트 3건이 통과했다. 무료 3장과 보유 1장이 차감되고 골드가 유지되는 것을 확인했다. 로컬에서 전체 브라우저 테스트는 다시 돌리지 않았다.

**남은 일·주의**

- 수정 커밋의 전체 CI를 확인한 뒤 #73을 머지하고 Cloudflare 자동 배포 결과를 확인한다. 0050~0054는 이미 운영 DB에 적용했다.

## 2026-12-15 23:47 KST · Codex · codex/subway-remaster

**바뀐 것**

- 12월 15일 23:14~23:47 KST에 PR #73의 〈초속 0cm〉 리마스터 위에 운영 설정을 추가했다. #72는 이미 main에 머지된 상태였다. `src/screens/Admin.tsx`와 `AdminOperations.tsx`에서 오늘 값, 예약값, 시간표 미리 보기, 기본값과 예약 취소, 변경 전후 기록을 볼 수 있다. 미리보기는 서버에 쓰지 않는다.
- 〈금고 털기〉는 시작 가능 시각·하루 횟수·최소 간격·개방 시간, 〈빙고 플러스〉는 시작 아이템 0~8개, 〈예굼쿠지〉는 A~H 등급별 점수·골드·로또·스피또 이용권과 마지막 추가 골드를 변경할 수 있다. 진행 중인 빙고와 쿠지판은 그대로 유지한다.
- 자유투·컬링·승부차기·캐릭터 뽑기·초속 0cm·붕어빵 타이쿤은 매일 첫 시각과 반복 간격을 각각 지정한다. 뽑기는 무료 코인을 채우고, 초속 0cm는 실제 열차 순서로 여섯 구간을 번갈아 운행한다. 데일리 로또·스피또·슬롯머신·별명 태그는 1인당 무료분을 조정한다. 금고·시간표·무료 지급은 KST 다음 날 0시부터 적용한다.
- `worker/operation-settings.ts` 등에서 운영자 권한·세션, 날짜, 이전 값과 허용 범위를 검사하고 변경과 감사를 한꺼번에 기록한다. 기존 세트 마감과 영수증, 구매 이용권을 보존했다. 별명 태그의 마지막 보유권이 다른 탭에서 소진돼도 골드로 대신 결제하지 않는다.
- D1 마이그레이션 0050~0054, `docs/admin-operations.md`와 화면 예시 5장, 게임별 기획 문서, README와 12월 15일 공지를 갱신했다. 시트·운영값·원격 DB는 이 커밋을 작성할 때까지 변경하지 않았다.

**확인**

- Vitest의 설정 검증·빙고 통합 40건, 배포 경계 2건, 태그 이용권 경합과 관련 게임별 통합 검사 통과. 전체 Vitest는 커밋 시점에 실행 중이다. 운영자와 일반 계정의 권한 차이, 새 판·자정 경계, 0개·최대치, 보상 재시도, 정산, D1 요청 비용, 기존 일정과 배포 중 시작한 세트의 마감을 확인했다.
- Chromium Playwright 관련 10개 사양 파일 44건 통과. 마지막 보완 뒤 운영자 저장·예약 취소·동시 편집을 다시 실행해 통과했다. 320·390px 설정 화면에서 가로 넘침이 없었다. 전체 브라우저 검사는 GitHub CI에서 확인한다. 실제 휴대폰은 확인하지 않았다.
- `npm run build`, `wrangler deploy --dry-run`, `git diff --cached --check` 통과. 기존 500kB 초과 청크 경고가 있다. 로컬 D1에서 처음 발견한 홈 조회 오류(복합 SELECT 한도), 복원 시 남던 예약 표시, 뽑기 중복 조회를 수정하고 재검증했다.

**남은 일·주의**

- main 머지 시 자동으로 배포된다. PR #73의 최신 CI를 확인하고 **머지 전에** Wrangler로 대상 DB와 대기 목록을 확인한 뒤 `npm run db:migrate:remote`로 0050~0054를 적용할 것. 초기 Cloud 환경에 인증이 없어 사용자에게 연결을 요청했다. 실제 적용·머지 결과는 PR #73에서 확인한다.

## 2026-12-15 17:55 KST · Codex · codex/subway-remaster

**바뀐 것**

- 17:38~17:55 KST에 〈초속 0cm〉를 리마스터했다. `shared/subway-engine.ts`에서 기존 역 이름 중 여섯 개를 골라 한강 철교·도심 환승선·해안 절벽·아치 터널·야간 고가선·구도심 지하선과 짝지었다. KST 짝수 시각은 지상, 홀수 시각은 지하다. 하루에 네 번씩 나오고 자정에는 순서가 두 칸 이동한다. 예전 노선 색을 뽑던 난수를 계속 소비해 물리와 정산은 유지했다.
- `src/subway/`에 입체 전동차와 승강장, 선로, 철교와 해안·고층 건물, 노선별 터널, 광원과 안개를 넣었다. 반복 구조물을 96m씩 묶어 멀리 있는 부분은 건너뛴다. `src/screens/Subway.tsx`와 CSS에서 운전대, 시간표 미리 보기, 결과 화면을 바꾸고 소리 버튼을 누른 뒤에도 스페이스 바 비상제동이 동작하도록 했다.
- 사용자 요청에 맞춰 이 게임에는 실사풍 이미지를 썼다. OpenAI 이미지 생성 도구로 시간표·운전대·원경·재질 등 WebP 17장을 제작했다. ElevenLabs Sound Effects v2로 만든 후보 40개에서 지상·지하 주행과 제동 마찰을 포함한 효과음 10종을 골라 가공했다. 생성 결과 기준 약 167크레딧을 사용했다. 게임은 저장소 안의 음원을 재생한다. 기존 배경음악과 음소거 설정은 유지했다.
- 이전 그림·효과음과 덮어쓰기 위험이 있는 기존 변환 절차를 정리했다. 12월 15일 공지, `docs/plan-subway.md`, 이미지·음원 출처와 실제 화면을 갱신했다. 시트, 원격 DB, 운영 설정은 변경하지 않았다.

**확인**

- `npm run build`, `wrangler deploy --dry-run`, `git diff --cached --check` 통과. 배포 산출물의 그림·음원 28개와 원본 파일이 모두 일치한다. Vite는 500kB 초과 청크 경고를 표시한다.
- 엔진·음향·정산·게임 스위치·출발 복구 관련 Vitest 5개 파일 39건과 `tests/e2e/subway.spec.ts` Playwright 4건 통과. 서버의 골드·도전과제 반영, 렌더링 실패 시 기회 보존, 자정 전후 미리 보기, 키보드·터치, 화면 크기 변경을 확인했다.
- 변경 전 `6d5817d`와 8,784개 시간대의 진입 조건과 같은 조작 기록의 정차 결과를 비교해 전부 일치했다. Chromium WebGL로 여섯 노선의 주행·승강장·정차 화면을 확인했다. 화면에 겹치던 레일 반사선과 선로 바닥을 수정했다. Web Audio에서 지상·지하 음원 선택, 반복 구간, 제동과 음소거 동작을 확인했다.

**남은 일·주의**

- 로컬에서는 관련 테스트만 돌렸다. 전체 검사는 GitHub Actions에서 진행한다. 실제 휴대폰의 프레임 속도와 스피커 청감은 미확인이다. 운영 배포와 DB 작업은 하지 않았다.

## 2026-12-15 14:15 KST · Claude · claude/eager-thompson-5ozi18

바로 아래 항목(14:03)의 "남은 일"에 적은 리뷰 ③·④를 고쳤다. 사용자가 "남은 두 건 고치기"를 요청했다. 이로써 #66~#71 리뷰에서 찾은 다섯 건이 모두 정리됐다.

**바뀐 것**

- **③ 빙고 단어 수를 저장해도 진행 중인 판의 버전은 건드리지 않는다(`worker/bingo.ts`의 `saveAdminBingoConfig`).** 전에는 항상 `bingo_state.version`을 올려서, 판이 진행 중일 때 운영자가 단어 수를 바꾸면 그 직전에 읽은 버전으로 보낸 아이템 사용·차례 넘기기가 "판이 바뀌었어요"로 거절됐다. 이제 판이 채우는 중·진행 중이거나 AI가 단어를 만드는 중(`ai_claim`이 살아 있음)이면 버전을 그대로 두고 `word_count`만 바꾼다. 단어 수는 새 판을 여는 화면에만 보이고, 그 화면이 나오기 전에 판이 끝나거나 열리면서 버전이 올라가므로 열린 화면은 그때 새 수를 읽는다. 진행 중인 판이 없으면 전처럼 버전을 올려 다음 폴링에 반영한다.
- **④ 도전과제의 "자유투 대결"을 원본에서 "자유투 익스트림"으로 바꿨다.** `shared/achievements.ts`의 조건 다섯 줄과 **구글 시트 `도전과제!B26:B30`**(저장소 밖)을 고치고, `src/screens/Achievements.tsx`에서 렌더링할 때만 바꾸던 정규식을 뺐다. 제목·보상·반복은 그대로다. 11:14 Codex 항목은 시트를 조회만 했다고 적었는데, 이번에 시트도 맞췄다.
- 공지는 쓰지 않았다. 도전과제 화면은 이미 새 이름으로 보였고, 빙고는 잘못 거절되던 경우가 없어진 것뿐이다.

**확인**

- `npm run build`(타입 검사 포함) 통과.
- `npx vitest run`: `tests/integration.test.ts`를 뺀 59개 파일 1,070개 통과. 새 테스트 2개는 `tests/bingo-integration.test.ts`(진행 중인 판에서 버전 유지 + 이전 버전으로 보낸 넘기기 성공, AI 단어 생성 중 버전 유지·만료 뒤 증가).
- `tests/integration.test.ts`는 빙고·도전과제 3개만 다시 돌렸다(통과). **350개 전체는 이번 변경 뒤에 다시 돌리지 않았다**(14:03 커밋 시점에는 350개 통과).
- Playwright: `achievements.spec.ts` 2개와 `admin-console.spec.ts` 10개 통과. **E2E 전체는 돌리지 않았다.**
- 원격 DB·배포 환경은 건드리지 않았다. 마이그레이션 없음.

**남은 일·주의**

- 원장 사유 `'자유투 대결 골'`(`worker/freethrow.ts`의 고정 골대 엔진 세트)과 지난 공지·문서(`docs/plan-freethrow.md` 등)의 "자유투 대결"은 그때의 기록이라 그대로 두었다.
- AI 단어 생성이 실패로 끝난 직후에는 버전이 오르지 않아, 열려 있던 "새 빙고 열기" 화면이 다음 변화 전까지 옛 단어 수를 보여 줄 수 있다. 그 수로 직접 적어 열면 서버가 새 수를 알려 주며 거절한다.

## 2026-12-15 14:03 KST · Claude · claude/eager-thompson-5ozi18

바로 아래 항목(13:40)의 "남은 일" ①·②를 고쳤다. 사용자가 "끄기 문제 고치기"를 요청했다.

**바로잡음:** 13:40 항목의 ① "게임을 끄면 60초 안에 플레이 중인 화면이 `GameOff`로 바뀌어 하던 세트를 잃는다"는 과장이었다. 풀스크린 플레이(`PlayShell`) 중에는 `App`이 bootstrap을 다시 읽지 않아서 세트 도중에 화면이 바뀌지는 않는다. 실제 증상은 이렇다. 혼자 하는 게임은 세트를 마치면 `onRevealed → refresh()`가 돌면서 **결과 화면**이 `GameOff`로 덮였다. 풀스크린이 아닌 화면(캐치마인드·빙고·변기 폭파·쿠지·금고)은 60초 폴링에 바뀌었다(그리던 캐치마인드 캔버스가 사라짐).

**바뀐 것**

- **열려 있던 화면은 꺼져도 그대로 둔다(`src/App.tsx`).** `stay` ref가 "이번에 이 게임 화면에 머무는 동안"을 기억한다(`{ key: 사용자:게임, seenOn, refused }`). 켜져 있는 것을 한 번 본 화면은 `gamesOff`에 들어가도 `GameOff`로 바꾸지 않고, 서버가 플레이를 거절해 `GAME_PAUSED_EVENT`가 오면(`refused`) 그때 바꾼다. 화면을 나갔다 다시 들어오면 키가 바뀌어 바로 `GameOff`다. 게임별 예외는 없다.
- **차례 넘기기 10분을 다시 켠 시각부터 센다.** `worker/game-switches.ts`에 `resumedAtSql(game)`(그 게임의 `game_switches.updated_at`, `enabled = 1`일 때만)과 `sinceResume(start, resumedAt)`(둘 중 늦은 시각)을 더했다. 꺼 둔 동안 판이 멈추는 동작은 그대로다.
  - 빙고(`worker/bingo.ts`): `load()`의 상태 조회에 열을 붙이고 `after(iso, loaded)`가 시작 대기·차례 넘기기·리더 넘기기 세 곳에 모두 적용한다.
  - 변기 폭파(`worker/toilet.ts`): `load()`의 사람 조회에 열을 붙이고(`PEOPLE` → `PEOPLE_COLUMNS`), `roundOf`의 `turnStartedAt`을 보정한다. 화면에 내려가는 `turnStartedAt`도 보정된 값이다.
  - 캐치마인드(`worker/catchmind.ts`): `board()` 조회에 열을 붙이고, 넘기기 시각 계산 두 곳과 `UPDATE`의 SQL 가드(`MAX(종료 시각, 다시 켠 시각) + 10분`)에 적용했다. `ended_at`은 고치지 않는다.
  - 조회 수는 늘지 않는다(기존 조회에 스칼라 서브쿼리 하나).
- 운영 화면 스위치 안내문에 "다시 켜면 차례 넘기기 10분을 그때부터 다시 세요"를 더했다(`src/screens/Admin.tsx`).
- 공지: 12월 15일 글(`2026-12-15-bungeo`)에 "쉬던 게임이 다시 열리면" 항목을 더했다.
- `docs/decisions.md`에 "게임을 껐다 켤 때" 절을 썼다.

**확인**

- `npm run build`(타입 검사 포함) 통과.
- `npx vitest run`: `tests/integration.test.ts` 350개(요청 예산 테스트 포함), 나머지 59개 파일 1,068개 통과. 새 테스트: `tests/game-switches.test.ts`(`sinceResume`), `tests/bingo-integration.test.ts`·`tests/toilet-integration.test.ts`(다시 켠 뒤 10분), `tests/integration.test.ts`의 캐치마인드 넘기기 테스트에 다시 켠 경우를 더함.
- Playwright: `admin-console.spec.ts`의 스위치 테스트 3개 통과(새 테스트 "a game switched off under an open screen keeps that screen until the next play is refused" 포함). **E2E 전체는 돌리지 않았다.**
- 실제 배포 환경·원격 DB는 건드리지 않았다. 마이그레이션 없음.

**남은 일·주의**

- 리뷰에서 남은 것: ③ `saveAdminBingoConfig`가 `bingo_state.version`을 올린다 ④ 도전과제 화면이 "자유투 대결"을 렌더링할 때만 "자유투 익스트림"으로 바꾼다(`src/screens/Achievements.tsx`).
- 캐치마인드 넘기기의 SQL 가드는 실제 시계(`unixepoch('now')`)를 써서 테스트 시계로는 경계를 재지 못한다. 다시 켠 경우의 경계는 TS 쪽 검사로만 테스트했고, SQL 쪽은 행이 있는 상태로 실행되는 것만 확인했다.
- 변기 폭파는 꺼 둔 사이 시간대(오전·오후)가 끝나면 그 판이 무효로 끝난다. 그대로 두었다.
- 꺼진 게임 화면을 열어 둔 플레이어는 멈춘 판을 그대로 본다. 무엇이든 누르면 "쉬는 중" 안내로 바뀐다. 화면에 "꺼졌다"는 표시를 따로 넣지는 않았다.

## 2026-12-15 13:40 KST · Claude · claude/eager-thompson-5ozi18

PR #71까지 머지된 `main`(`2c4bb9d`)에서 시작했다. 사용자가 #66~#71 코드 리뷰와 운영자 화면 재구성("운영 탭을 따로 두지 말고 게임 탭에서 게임을, 상점에서 상점을 관리")을 요청했다.

**바뀐 것**

- **운영 탭을 없앴다.** 하단 탭은 운영자도 5개다(`src/components/UI.tsx`, `src/screens.css`의 `tabbar-admin` 삭제). `#/admin`과 `#/preview/admin`은 게임 탭으로 보낸다(`src/App.tsx`의 `adminMoved`). 플레이어의 `#/admin`은 전처럼 홈으로 간다.
- **게임 탭(운영자):** `src/screens/Admin.tsx`의 `AdminGames`. 플레이어와 같은 목록(`gameRows` + `Home.tsx`에 새로 뺀 `useSoloRows`)을 한 줄에 하나씩 보여 주고, 줄마다 열기·켜고 끄는 스위치·설정 펼침을 붙였다. 설정은 예측 게임 규칙, 빙고 단어 수, 캐릭터 뽑기 집게 힘과 운영자 기계, 주식 시장 줄 아래의 휴장일·AI 뉴스다. 맨 위에 운영 중/쉬는 중/내일 변경 개수, 맨 아래에 최근 변경 기록. 예전 `게임 켜기·끄기` 카드와 카드별 머리글은 없어졌다.
- **상점 탭(운영자):** `AdminShop`. 상품별 판매 스위치. **새 기능이다**(사용자 요청의 "상점에서 관리"에 넣을 것이 없어 내 판단으로 추가). `shared/game-switches.ts`에 `SWITCH_SHOP`(`lotto`·`speetto`·`slot`·`tag`)·`SWITCHES`·`SwitchId`·`isSwitchId`·`switchShopForPath`·`SHOP_OFF_MESSAGE`를 더했고 `isSwitchGame`은 게임만 뜻하도록 그대로 뒀다. 같은 표(`game_switches`, 마이그레이션 없음)와 같은 API(`PUT /api/admin/game-switches/:id`)를 쓴다. 끄면 플레이어의 새 구매(`POST /api/shop/<상품>`)만 409 `GAME_PAUSED`로 막고, 스피또 긁기(`/api/shop/speetto/reveal`)·로또 추첨·태그 착용/버리기/진화는 그대로다. 꺼 둔 상품은 `gamesOff`에 실려 상점 카드와 구매 화면(`Home.tsx`의 `ShopCards`, `Shop.tsx`, `Slot.tsx`, `NicknameTagShop.tsx`, `src/shop.tsx`의 `off`)에 "쉬는 중"으로 보이고 구매 버튼이 잠긴다.
- **알림 화면(운영자):** 전체 공지 보내기(`AdminNotice`)를 알림 목록 위 접힌 카드로 옮겼다.
- 운영 정보(`/api/admin`)는 운영자가 게임·상점 탭에 올 때마다 다시 읽고, 탭을 옮겨도 읽어 둔 값을 지우지 않는다.
- 운영 화면의 "인형뽑기" 표기를 "캐릭터 뽑기"로 맞췄다(리뷰 5번). 스위치 안내문에서 "이미 시작한 판은 끝까지 마칠 수 있어요"를 빼고, 함께 하는 게임은 켤 때까지 멈춘다고 실제 동작대로 적었다(동작 자체는 그대로다. 리뷰 2번).
- `src/admin.css`를 새 구성에 맞게 정리했다. `docs/decisions.md`에 결정을 적고, E2E가 다시 찍은 `docs/screenshots/admin-pr2-*`(탭바·예측 설정·집게 설정)와 `update-pr2-preview-admin-*`을 새 화면으로 바꿨다.
- 공지(`shared/notices.ts`)는 쓰지 않았다. 운영자만 달라지고, 플레이어는 운영자가 상품을 꺼야만 "쉬는 중"을 본다.

**확인**

- `npm run build`(타입 검사 포함) 통과.
- `npx vitest run`: `tests/integration.test.ts` 350개와 나머지 59개 파일 1,065개 통과. 처음에는 슬롯 요청 예산 테스트가 실패했다(상점 구매에도 스위치 조회가 한 번 붙어 `bindingCalls` 11 > 10). 게임에 이미 쓰던 `switchAllowance`를 그 테스트에도 적용했다. 상점 구매마다 D1 조회 1건(최대 1행)이 늘어난다.
- Playwright: `admin-console.spec.ts` 9개(상점 스위치·공지 자리 2개 추가)와 `stock-pr12`·`catchmind-pr4`·`claw-pr5`·`free-plan`의 운영/미리보기 테스트 4개 통과. **E2E 전체는 돌리지 않았다.**
- 미리보기(`#/preview/admin`)에서 390px 화면을 직접 캡처해 확인했다. 실제 배포 환경·원격 DB는 건드리지 않았다.

**남은 일·주의**

- 코드 리뷰(#66~#71)에서 찾은 것 중 고치지 않은 것: ① 게임을 끄면 60초 안에 플레이 중인 화면이 `GameOff`로 바뀌어 하던 세트를 잃는다(`src/App.tsx`의 `pausedGame`) ② 함께 하는 게임은 꺼 둔 동안 모든 쓰기가 막혀 멈추고, 다시 켜면 `turn_started_at`이 낡아 바로 넘기기가 된다 ③ `saveAdminBingoConfig`가 `bingo_state.version`을 올려 진행 중인 판의 요청이 한 번 어긋난다 ④ `Achievements.tsx`가 "자유투 대결"을 화면에서만 "자유투 익스트림"으로 바꾼다(시트·`shared/achievements.ts`는 옛 이름).
- 상품을 꺼 둔 사이에 결제 응답만 놓친 구매는 다시 켜기 전까지 재확인이 막힌다(같은 요청도 구매 경로라 409). 켜면 풀린다.
- 꺼 둔 날의 무료 이용권은 쓰지 못하고 자정에 사라진다(운영 화면 안내문에 적어 둠).
- 산타 선물 배달 줄은 이벤트가 끝나면 목록에서 빠지고, 결산 기간에는 스위치만 있고 열 수 없다(운영자에게 보여 줄 결산이 없어서).

## 2026-12-15 11:14 KST · Codex · codex/freethrow-bingo

10:56 KST에 PR #70까지 머지된 `main`(`e1da180`)에서 시작했다. 자유투와 빙고를 한 브랜치에 묶고, 빙고는 사용자가 시작 아이템 2개 직접 선택과 연속 공격 방지를 확정한 뒤 구현했다.

**바뀐 것**

- 〈자유투 익스트림〉은 첫 공을 잡고 5초 뒤부터 골대가 좌우로 움직인다. `shared/freethrow-physics.ts`, `worker/freethrow.ts`, `src/freethrow/`, `src/screens/FreeThrow.tsx`에서 같은 시간대의 경로, 공이 날아가는 중의 충돌과 종료 직전 슛을 같은 기준으로 계산한다. 연습은 30초마다 반복한다. 3시간 주기, 1골당 0.5점·5G는 유지했다.
- 〈빙고 플러스〉는 5×5, 3줄·5줄과 5·3·1점을 유지한다. `shared/bingo-plus.ts`, `shared/bingo.ts`, `worker/bingo.ts`에서 시작 아이템 2개, 한 차례 1개 사용, 한 줄당 1개 획득과 최대 3개 보관, 완성 줄·등수·피격 후 보호, 개인 도장과 엿보기, 아이템으로 완성할 때 즉시 정산을 처리한다. 아이템·판·등수·지급은 한 번에 반영하고 오래된 요청과 다른 계정으로의 제출을 막는다.
- `src/screens/Bingo*.tsx`, `src/bingo-preview.ts`, `src/bingo.css`에 아이템 선택·사용·기록·안내와 미리보기 상대를 연결했다. OpenAI 이미지 생성으로 3D 클레이 아이템 8종을 만들고 `public/bingo/items/`에 160×160 투명 WebP로 저장했다. 두 게임 기획서, 그림 제작 기록과 화면 예시를 `docs/`에 추가·갱신했다.
- 홈·운영·순위·알림 표시와 `shared/notices.ts`의 12/15 공지에 반영했다. 운영 시트 도전과제 B26:E30은 조회만 하고 자유투의 기존 조건·보상은 유지했다. `src/screens/Achievements.tsx`에서 기존 명칭을 새 이름으로 표시한다.

**확인**

- 두 게임과 운영 스위치·순위 분류 Vitest 9개 파일 97개 통과. 미리보기에서 시작 아이템 순서까지 포함한 56개 조합을 3줄·5줄로 각각 진행해 112판 모두 종료했다.
- 자유투 4가지 경로에서 같은 세기 55로 0.5초마다 정면 슛 60개를 모의 실행했다. 고정 골대는 60골, 이동 골대는 38골, 도착 위치를 예상해 방향을 조절하면 60골이었다. 반복 슛을 비교한 시뮬레이션 결과다.
- Playwright 게임 10개와 관리자 스위치 1개 통과. 첫 실행의 자유투 연습에서 렌더링 지연으로 입력 속도가 달라져 실패한 뒤 테스트의 포인터 표본 간격을 16ms로 고정하고 게임 10개를 다시 검증했다. 모바일 320·390px에서 아이템 그림과 글자를 확인했다.
- `npm run build`(타입 검사 포함), `wrangler deploy --dry-run`, `git diff --cached --check` 통과. 전체 검사는 로컬에서 중복 실행하지 않고 합친 PR의 Check에서 확인한다.

**남은 일·주의**

- 운영 스위치·원격 DB·시트 값은 변경하지 않았다. 빙고는 운영자가 다시 열 때까지 중지 상태를 유지한다. DB 마이그레이션은 없다.
- `bingo_games.calls_json`은 기존 판의 배열을 유지하고 새 판에만 버전 1 객체를 쓴다. 새 판 생성 후 이전 코드로 되돌릴 때는 해당 형식 호환을 먼저 확인한다. 기존 자유투 버전 2 세트는 고정 골대로 마치고, 새 세트는 버전 3을 확인한 뒤 시작한다. 업데이트 전부터 열려 있던 화면은 새로고침이 필요하다.

## 2026-12-15 10:13 KST · Codex · codex/santa-recap

09:57 KST에 시작. PR #69까지 반영된 `main`(`8255385`)에서 산타 선물 배달의 2026년 개인 결산을 구현했다.

**바뀐 것**

- `shared/balance.ts`, `worker/santa.ts`, `shared/santa-recap.ts`, `shared/types.ts`에 공개 시간과 개인 통계를 추가했다. 12/25 23:50에 새 출발을 닫고, 마지막 제출 유예가 끝난 12/26 00:10부터 12/29 00:10 직전까지 한국 시간으로 72시간 공개한다.
- 결산을 열 때만 로그인한 플레이어의 배달 기록과 지급 내역을 읽는다. 초기 버전에서 저장한 일부 집과 집별 지급도 포함한다. 전체 참가자에 대해서는 성공 합계만 제공한다. 점수·골드 추가 지급, 신규 테이블, 운영 DB·시트·설정 변경은 없다.
- `src/App.tsx`, `src/api.ts`, `src/screens/Home.tsx`, `src/screens/Santa.tsx`, `src/santa/`에 홈·게임 탭 전환과 개인 결산 카드를 연결했다. 방문·성공·완주, 최장 연속 성공, 시간대와 실패 유형, 최고의 날, 전체 성공 중 내 비중, 받은 점수·골드, 결산용 별명을 보여 준다. 미참여자는 기록 없음으로 안내한다.
- `shared/notices.ts`에 12/15 공지 항목을 추가했다. `docs/plan-santa.md`에 집계 기준과 예시 화면을 남겼다.

**확인**

- 산타 엔진·결산·D1 통합 테스트 24개와 산타 Playwright 4개 통과. 모바일 320·390px, 데스크톱 1280px에서 확인했다. `npm run build`(타입 검사 포함), `wrangler deploy --dry-run`, `git diff --cached --check` 통과.
- 추가로 같은 로컬 D1에 연결한 시각별 Worker 4개에서 직접 확인했다. 12/25 23:49 출발, 12/26 00:09에 10곳 성공 제출, 00:10에 25일 오후 기록과 0점·100G 표시, 다른 계정 요청 거절, 12/29 00:10 화면과 API 공개 종료까지 통과했다.
- 이 항목을 쓸 때 전체 Vitest는 실행 중이다. 로컬 브라우저 테스트는 산타 범위만 실행했다.

**남은 일·주의**

- PR 검사 후 머지·배포하면 별도 운영 작업 없이 시간에 맞춰 전환된다. 운영 배포는 하지 않았다. 산타 운영 스위치를 끄면 결산 화면에도 들어갈 수 없으므로 자동 종료에 맡긴다.

## 2026-12-15 09:53 KST · Claude · claude/malatang-migration-log-179729529622796

PR #68 머지 뒤 운영 DB에 `0049_malatang_close.sql`을 적용했다. 코드 변경은 없고 이 기록만 더한다.

**바뀐 것**

- PR #68을 스쿼시 머지했다(`4ac4093`, 09:39 KST). Cloudflare 자동 배포가 09:40 KST에 새 버전(`ce5a1982`)을 100%로 올린 것을 확인한 뒤에 마이그레이션을 돌렸다.
- 저장소 밖: 원격 D1 `yegoom-db`에 `npm run db:migrate:remote`로 `0049_malatang_close.sql`을 적용했다(09:52 KST). 닉네임 사전 검사는 통과했다(활성 사용자 4명, 중복 없음).
  - 미계량 그릇과 그 힌트는 0건이라 그릇 값·힌트 환불은 나간 것이 없다.
  - 받지 않은 마라탕 도전과제 보상 1건(`malatang_last`, 100G)을 지급했다. 원장 7,140 → 7,141행, 전체 골드 198,544 → 198,644G.
  - 마라탕 도전과제 행 5개, 마라탕 알림 16개(게임 11, 도전과제 5), 운영 스위치 1줄을 지웠고 `malatang_*` 테이블 5개를 DROP했다.
  - 주식 뉴스의 마라탕 기사 6건은 그대로 있다(사용자 요청).

**확인**

- 적용 뒤 원격 DB를 읽어 확인했다: `malatang%` 테이블·인덱스 0개, 마라탕 도전과제 행 0, 마라탕 알림 0, 스위치 0, 새 원장 행은 `achievement:malatang_last::…` +100G 하나, `d1_migrations`의 마지막 줄은 `0049_malatang_close.sql`.
- PR #68의 Check(타입 검사, 전체 vitest, 빌드, 전체 e2e, 배포 dry-run)는 머지 전 `90adbc9`에서 통과했다.
- 운영 화면에 직접 로그인해 보지는 않았다.

**남은 일·주의**

- 첫 시도 두 번은 Cloudflare API 요청 한도(code 971)에 걸려 사전 검사에서 멈췄다. 사전 검사 스크립트는 실패 이유를 숨기므로, "Wrangler 인증·연결을 확인" 문구가 나오면 `wrangler d1 execute … --json`을 한 번 직접 돌려 한도인지 확인하고 `Retry-After`만큼 기다린다. 한도 중에 다시 요청했더니 대기 시간이 새로 잡혔다(원인이 내 재시도인지는 확인하지 못했다).
- 적용 직전 D1 Time Travel 북마크: `00001867-00000004-00005142-8bf72a6414cb090398ba56b2a0aaa34f`. 되돌려야 하면 `wrangler d1 time-travel restore yegoom-db --bookmark=…`(그 뒤의 모든 쓰기도 같이 사라지니 주의).
- `claude/adoring-darwin-qsmef7` 브랜치는 머지 전 상태(`90adbc9`) 그대로 원격에 남아 있다. 이 항목은 main에서 새로 딴 브랜치에 올렸고 아직 main에 들어가지 않았다.

## 2026-12-15 09:00 KST · Claude · claude/adoring-darwin-qsmef7 · PR #68

마라탕 흔적까지 전부 삭제(사용자 요청). 바로 아래 08:50 항목의 "일부러 남긴 것"은 이 항목으로 바뀐다.

**바뀐 것**

- 아래 항목에서 남겨 뒀던 것을 지웠다: `shared/ranking-periods.ts`의 점수 분류 `malatang`(지난 마라탕 점수는 이제 "기타"로 묶이고 원장에 적힌 사유가 그대로 보인다), `src/components/HistoryRow.tsx`의 아이콘, `shared/notifications.ts`의 `malatang` 알림 종류, `shared/achievements.ts`의 `RETIRED_ACHIEVEMENT_TITLES`, `shared/notices.ts`의 옛 공지 `2026-12-04-malatang`.
- `shared/notifications.ts`의 `notificationText`에 모르는 알림 종류를 위한 기본 문구("지난 알림이에요")를 넣었다. 배포와 마이그레이션 사이에 옛 마라탕 알림이 목록을 깨뜨리지 않게 하기 위해서다.
- `migrations/0049_malatang_close.sql`을 다시 썼다(아직 어디에도 적용하지 않은 파일이라 고쳐 썼다). 미계량 그릇 50G 지급, 힌트 환불, 미수령 도전과제 보상 지급까지는 같고, 그 뒤에 마라탕 도전과제 행, 마라탕 알림, 운영 스위치 줄을 지우고 테이블 `malatang_bowls`·`malatang_guesses`·`malatang_hints`·`malatang_rounds`·`malatang_results`를 DROP한다.
- `tests/launch-reset.test.ts`에서 마라탕 테이블을 뺐다.
- 저장소 밖: 구글 시트의 **마라탕 재료** 탭을 지웠다.

**남긴 것(지울 수 없거나 지우지 않기로 한 것)**

- 원장(`ledger`)의 마라탕 행. 추가만 되는 표이고 지우면 지갑과 점수가 달라진다. 내역 화면에는 "마라탕의 무게는? · …" 사유가 계속 보인다.
- 주식 뉴스의 마라탕 기사와 `stock_events`의 `malatang:*` 줄. 사용자가 그대로 두라고 했다.
- `migrations/0045_malatang.sql`. 이미 적용한 마이그레이션 파일은 지우지 않는다.
- 오늘 공지의 "〈마라탕의 무게는?〉은 문을 닫았어요" 항목. 게임이 없어진 이유와 지급 내용을 알리는 글이다.
- README 업데이트 기록의 #60 줄. 머지 기록이다.
- 시트 **캐치마인드 제시어** 탭의 낱말 하나에 "마라탕"이 들어 있다. 게임과 무관한 제시어라 그대로 뒀다.

**확인**

- 08:50 항목 커밋(`3164ca5`) 기준 전체 `npx vitest run`: 58개 파일, 1,386개 테스트 통과.
- 이 항목의 변경 뒤: `npx tsc --noEmit` 통과. `tests/malatang-close-migration.test.ts`(6개), `tests/launch-reset.test.ts`, `tests/ranking-periods.test.ts`, `tests/achievement-scopes.test.ts` 통과.
- 전체 `vitest`와 e2e는 PR #68의 Check에서 다시 돈다.

**남은 일·주의**

- 원격 DB 적용은 **머지로 새 Worker가 배포된 뒤에** 한다. 옛 Worker는 홈 요청마다 마라탕 테이블을 읽기 때문에, 먼저 적용하면 홈이 열리지 않는다. 적용 결과는 다음 항목에 적는다.

## 2026-12-15 08:50 KST · Claude · claude/adoring-darwin-qsmef7 · PR #68

〈마라탕의 무게는?〉 삭제, 작업 로그 규칙 추가.

**바뀐 것**

- 작업 로그: 이 파일(`WORKLOG.md`)을 만들고, 규칙을 `CLAUDE.md` "작업 로그" 절에 적었다. Codex가 같은 규칙을 읽도록 `AGENTS.md`를 만들어 `CLAUDE.md`를 가리키게 했다.
- 마라탕 게임 삭제
  - 지운 파일: `shared/malatang.ts`, `worker/malatang.ts`, `src/screens/Malatang.tsx`, `src/malatang-preview.ts`, `src/malatang.css`, `tests/malatang*.test.ts`, `public/malatang/`(그림 75장), `incoming/malatang/`(원본 그림), `scripts/prepare-malatang-art.py`, `docs/plan-malatang.md`, `docs/malatang-image-prompts.md`. 필요하면 git 기록(`5a8e491` 이전)에서 되살릴 수 있다.
  - 걷어낸 연결: `shared/balance.ts`의 `MALATANG_RULES`, `shared/types.ts`의 마라탕 타입과 `BootstrapSummary.malatang`, `src/api.ts`, `src/App.tsx`(화면·미리보기 상태), `src/screens/Home.tsx`(홈 줄, `gameRows`의 인자 순서가 하나 당겨짐), `worker/index.ts`(`/api/malatang` 경로, 홈 요약, 10분 크론의 18시 계량), `shared/game-switches.ts`(운영 화면 스위치).
  - 도전과제 8개(`malatang_*`)를 `shared/achievements.ts`와 `worker/achievements.ts`에서 뺐다. 이미 받은 기록은 DB에 남고, `readAchievements`는 목록에 없는 키를 화면과 개수에서 뺀다.
  - 일부러 남긴 것: `shared/ranking-periods.ts`의 점수 분류 `malatang`와 `src/components/HistoryRow.tsx`의 아이콘(지난 점수·내역이 제 이름으로 보이게), `shared/notifications.ts`의 `malatang` 알림(이미 보낸 알림이 읽히게, 링크만 없앰), `shared/achievements.ts`의 `RETIRED_ACHIEVEMENT_TITLES`(옛 도전과제 알림 제목), DB 테이블 `malatang_*`(마이그레이션 0045)과 원장 기록.
  - 마이그레이션 `0049_malatang_close.sql`: 계량하지 못한 날의 그릇마다 50G 지급, 그날 산 힌트 50G 환불, 그날을 `void`로 마감, 받지 않은 마라탕 도전과제 보상 지급, `game_switches`의 `malatang` 줄 삭제. 테이블은 지우지 않는다.
  - 공지: `shared/notices.ts`의 `2026-12-15-bungeo`에 "〈마라탕의 무게는?〉은 문을 닫았어요" 항목 추가.
  - 문서: `CLAUDE.md` 운영 데이터 표에서 "마라탕 재료" 줄 삭제, `README.md` 파일 표와 `docs/asset-provenance.md`에서 마라탕 절 삭제.
- 저장소 밖: 구글 시트 "[YEGOOM] Text Database"의 **도전과제** 탭에서 마라탕 8줄(36~43행)을 지웠다.

**확인**

- `npx tsc --noEmit` 통과.
- `tests/malatang-close-migration.test.ts`(새 테스트 6개) 통과: 미계량 그릇 지급, 힌트 환불, 도전과제 지급, 지갑 합계, 옛 알림 문구.
- `tests/game-switches.test.ts`, `tests/achievement-scopes.test.ts`, `tests/launch-reset.test.ts` 통과. `vite build`와 서비스 워커 빌드 통과.
- 전체 `vitest`와 e2e는 이 커밋을 올린 PR(#68)의 Check(CI)에서 돌린다. 초록불일 때만 머지한다. 로컬에서 e2e는 돌리지 않았다.

**남은 일·주의**

- **원격 DB에 `0049_malatang_close.sql`을 아직 적용하지 않았다.** 평소 규칙(README: 머지 전에 적용)과 달리 이 마이그레이션은 **머지로 새 Worker가 배포된 뒤에** `npm run db:migrate:remote`로 적용한다. 먼저 적용하면 배포 전까지 옛 Worker가 마감된 날에 그릇을 더 받을 수 있고, 그 그릇은 지급되지 않는다. 적용하지 않아도 게임은 정상 동작하고, 미계량 그릇·힌트·미수령 보상 지급만 미뤄진다.
- 구글 시트의 **마라탕 재료** 탭은 지우지 않고 그대로 뒀다. 코드에서는 더 쓰지 않는다. 지울지는 사용자가 정한다.
- 민두래곤(MDRG) 주가는 이제 마라탕과 이어지지 않는다. 종목과 뉴스 문구는 그대로다.

## 2026-12-15 07:24 KST · Claude · claude/adoring-darwin-qsmef7

붕어빵 타이쿤 코드 리뷰(PR #67)에서 나온 문제 수정. 커밋 `7aead9d`. (로그 규칙이 생기기 전 작업이라 나중에 옮겨 적었다.)

**바뀐 것**

- `src/bungeo/session.ts`: 저널에 탭 식별자(`sessionStorage`의 `yegoom.bungeo.tab`)를 넣었다. 다른 탭이 남긴 저널은 이미 보낸 묶음(`batch`)만 같은 요청 ID로 다시 보내고, 아직 안 보낸 조작(`tail`)은 건드리지 않는다. 화면 상태에 `pending`(카운터를 떠났지만 서버에 닿지 않은 판)을 더했다.
- `src/bungeo/Lobby.tsx`, `src/bungeo/BungeoGame.tsx`: 저장하지 못한 판이 있으면 가게 화면에 경고와 "다시 저장하기" 버튼을 보여 준다. 성장 막대는 이번 레벨에서 모은 경험치만큼만 찬다.
- `shared/bungeo.ts`: 추가 주문이 왔는데 재료비가 모자라면 바로 마감한다(`serve()`에서 `checkFunds`).
- `shared/notices.ts`: `2026-12-15-bungeo`에 "장부를 다시 맞췄어요" 항목 추가.
- `CLAUDE.md`: 운영 데이터 표에 "붕어빵 타이쿤" 탭 추가. `docs/plan-bungeo.md`: 탭별 저널과, 정식 보상 전에 정할 것(조작 시각을 클라이언트가 정함)을 적었다.
- 저장소 밖: 구글 시트에 **붕어빵 타이쿤** 탭을 새로 만들어 `shared/bungeo.ts`의 소·반죽·화력·단골·장비·꾸미기·칭호를 옮겨 적었다.

**확인**

- `npx vitest run` 전체 59개 파일, 1,396개 테스트 통과. `npx tsc --noEmit`, `vite build` 통과.
- `tests/e2e/bungeo.spec.ts` 통과. 다른 e2e는 돌리지 않았다.
- 로컬 서버에서 저장 실패 → "다시 저장하기" 흐름을 브라우저로 직접 확인했다.

**남은 일·주의**

- 리뷰 3번(조작 시각을 클라이언트가 정하고, 시작할 때 손님 목록 전체를 보냄)은 고치지 않았다. 지금은 모의 골드라 영향이 없다. **실제 골드·점수 보상을 붙이기 전에** 정해야 한다(`docs/plan-bungeo.md`).
- 탭을 "복제"하면 `sessionStorage`가 같이 복사돼 탭 식별자가 같아진다. 이 경우는 예전처럼 두 탭이 같은 저널을 쓸 수 있다.
