# CLAUDE.md

## 게임 운영 데이터 — 구글 스프레드시트

게임 운영과 관련된 데이터(문구·제시어·종목 등)는 앞으로 아래 구글 스프레드시트에서 관리합니다.
운영 데이터를 바꾸거나 확인할 때는 코드보다 **이 시트를 원본으로** 보고, 코드에 반영할 때 시트 내용과 맞춥니다.

- 시트: [[YEGOOM] Text Database](https://docs.google.com/spreadsheets/d/17-qv3w_IR3qAKVFadRZhuKenMq0AecKKpRBF5n1EFzA/edit)
- 스프레드시트 ID: `17-qv3w_IR3qAKVFadRZhuKenMq0AecKKpRBF5n1EFzA`
- 읽기·쓰기는 Google Sheets 커넥터(`mcp__Google_Sheets__*`)를 사용합니다.
- 게임 방법, 쉬는 날, 꺼졌을 때 글은 시트와 `shared/guides.ts`가 **원래 글**입니다. 운영 화면의 **설명 글**에서 운영자가 고친 글이 있으면 플레이어에게는 그 글이 먼저 보입니다. 원래 글을 바꿔도 고친 글은 그대로 남습니다.
- 보상·가격·시각 같은 숫자는 `shared/balance.ts` 등의 값이 기본이고, 운영 화면에서 바꾼 값(`console_settings`)이 먼저입니다. 글에는 숫자를 직접 적지 말고 `{마감 시각}`처럼 이름을 넣습니다.

| 탭 | 내용 | 코드에서 쓰는 곳 |
| --- | --- | --- |
| 별명 태그 | 등급(S·A·B·C)별 확률·모양·문구 | `shared/nickname-tags.ts` (진화 확률·비용은 시트에 없고 `shared/balance.ts`의 `TAG_EVOLUTION_RULES`) |
| 설명 글 | 유형(게임 방법·쉬는 날·꺼졌을 때·상점·주식·이벤트·계정)·게임이나 대상·상황·제목·내용 (2행이 헤더, 유형과 게임은 묶음의 첫 행에만. `{마감 시각}` 같은 이름은 설정한 숫자로 바뀌고, 괄호가 붙은 상황은 그 설정일 때 같은 번호의 줄 대신 나온다) | `shared/guides.ts`(게임 방법·쉬는 날·꺼졌을 때), `shared/game-switches.ts`(그래도 눌렀을 때의 한 줄), `shared/shop-rules.ts`의 `limitText`·`outsideHours`(상점), `shared/stocks.ts`의 `tradingStopped`(주식), `shared/events.ts`·`shared/notifications.ts`(이벤트·계정 알림), `worker/accounts.ts`(임시 비밀번호) |
| 캐치마인드 제시어 | 번호·제시어·글자 수·단어 수 (4행이 헤더) | `shared/catchmind-words.ts` (출제자 정답 칸 아래 추천 제시어) |
| 주식 리스트 | 종목명·티커·상장가·기업규모·업종·연동 게임·회사 소개 (2행이 헤더) | `shared/stocks.ts`, `shared/stock-news-templates.ts`, `migrations/0015_stock_market.sql` |
| 주식 뉴스 | 유형(뉴스·해프닝·상한가·하한가·찌라시·게임 결과·모기 사냥·큰손·공시)·종목·방향·제목·내용 (2행이 헤더, 유형과 종목은 묶음의 첫 행에만) | `shared/stock-news-templates.ts`, `shared/stock-lifecycle.ts`의 `FEATURES`, `shared/stock-games.ts`의 `GAME_LINES`·`OTHER_LINES`(다른 종목에 연동했을 때)·`MOSQUITO` (AI가 기사를 못 쓴 날과 장중 게임 결과에 쓰고, `worker/stock-ai.ts`가 예시로도 씀) |
| 도전과제 | 유형·제목·달성조건·보상(골드)·반복 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/achievements.ts`(문구·보상·반복), `worker/achievements.ts`(달성 판정) |
| 금고 털기 | 유형(칭호·사건 보고서·알림·홈)·달성조건/상황·제목·내용 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/vault.ts`의 `VAULT_TITLES`·`vaultStory`, `shared/notifications.ts`, `src/screens/GameLists.tsx`의 `vaultRow`와 `src/home-status.ts`(홈과 게임 탭의 짧은 문구) (게임 규칙·숫자는 `shared/balance.ts`의 `VAULT_RULES`) |
| 벼락퀴즈대회 | 유형(분야·난이도·첫 화면·결과·결과 창·게임 방법·알림·홈·게임 탭)·상황·제목·내용 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/quiz.ts`의 `QUIZ_CATEGORIES`·`QUIZ_LEVELS`, `src/quiz/`(화면), `shared/guides.ts`의 `quiz`(게임 방법. 이 탭의 게임 방법은 처음 정한 숫자로 쓴 글이고, 숫자에 이름을 넣은 원래 글은 설명 글 탭에 있다), `shared/notifications.ts`, `src/screens/GameLists.tsx`의 `quizRow`와 `src/home-status.ts` (게임 규칙·숫자는 `shared/balance.ts`의 `QUIZ_RULES`) |
| 벼락퀴즈 기록 | 그동안 낸 문제·보기·정답·해설·상금·점수·정답자 수 (2행이 헤더. 3행부터는 A3의 `IMPORTDATA`가 채우므로 손으로 적지 않는다) | `worker/quiz.ts`의 `quizArchive`(`/api/quiz/archive.csv`). 열 순서를 바꾸면 시트의 헤더도 함께 바꾼다 |
| 수다방 | 유형(대화·적는 칸·메뉴·반응·사진·안내·알리기)·상황·제목·내용 (2행이 헤더, 유형은 묶음의 첫 행에만) | `src/screens/Chat.tsx`, `src/chat/room.ts`, `src/image-processing.ts`의 사진 오류, `shared/chat.ts`의 `CHAT_REACTIONS`(반응 이름), `shared/reports.ts`(알리기와 가린 글) (글자 수·사진 크기·보관 기간 같은 숫자는 `shared/chat.ts`의 `CHAT_RULES`) |
| 붕어빵 타이쿤 | 유형(소·반죽·화력·단골·단골 선물·장비·꾸미기·칭호)·이름·ID·해금 레벨·가격(모의 골드)·수치·설명 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/bungeo.ts`의 `FLAVORS`·`MIXES`·`HEATS`·`REGULARS`·`ITEMS`·`titleAt` (경험치·판매가·품질 같은 규칙·숫자도 같은 파일) |
| 방탈출 | 편·유형(시즌·편 소개·프롤로그·살펴보기·상황·대화·수첩·장치·사건·보여 주기·틀렸을 때·힌트·결말. 2·3편에는 틀린 시각·반출증 칸·반려 사유·사진 견주기·볼 맞히기·별점·방송 채팅도 있다)·상황·말하는 이·내용 (2행이 헤더, 편과 유형은 묶음의 첫 행에만. `{si}`·`{min}`·`{ye}`는 경로마다 다른 세 이름, ` / `는 줄바꿈) | `shared/season.ts`(제목·소개·문에 뜨는 시각과 장소), 편마다 `src/escape/house/ep01.ts`~`ep10.ts`(대사·수첩), `worker/cases/101.ts`~`110.ts`(고백·힌트·보여 주기 반응·틀렸을 때. 정답이 드러나는 글은 서버에만 둔다), `src/escape/house/Episode1.tsx`~`Episode10.tsx`(결말 화면·목표·가방 물건 이름), 장치에 적힌 글은 `shared/case.ts`의 `form`(2편)과 `shared/puzzles/`(4~10편) |
| 마이룸 | 유형(캐릭터·벽지·바닥·방 크기·가구·러그·소품·벽 장식)·이름·ID·가격(골드)·처음 상태·설명 (2행이 헤더, 유형은 묶음의 첫 행에만. 가격이 '미정'이면 아직 열리지 않은 것. #123에서 더한 머리·옷·액세서리와 새 물건·벽지·바닥은 아직 시트에 없고 `docs/myroom-sheet-draft.md`에서, 유리 진열대는 `docs/dolls-sheet-draft.md`에서 검토를 기다린다) | `shared/room-looks.ts`(캐릭터·머리·옷·액세서리·벽지·바닥), `shared/room-layout.ts`의 `catalogue`(물건), `src/myroom/Cabinet.tsx`의 `themes`(테마), `shared/balance.ts`의 `ROOM_RULES`(방 크기와 유리 진열대의 가격. `null`이 미정) |
| 캐릭터 뽑기 인형 | 번호·이름·무게·등급·등장 (2행이 헤더. **아직 시트에 없는 탭**이고 `docs/dolls-sheet-draft.md`에서 시트 반영 승인을 기다린다. 15종의 이름과 등급은 2026년 12월 29일에 정해 코드에 넣었다) | `shared/doll-list.json`(`scripts/add-dolls.mjs`로 등록하고 `--sheet`로 시트와 견준다), `shared/dolls.ts` (등급 이름·확률은 `shared/balance.ts`의 `DOLL_GRADES`) |

운영 문구(도전과제 제목 등)는 주식 리스트의 회사 소개 말투를 따릅니다: 태연하게 황당한 설정, 살짝 비튼 패러디 이름, 끝에서 한 번 비틀기, 요즘 유행어를 섞은 가벼운 농담.

새 운영 데이터(탭)가 생기면 이 표에 추가합니다.

## 작업 로그 — 노션 개발 노트

모든 작업자는 노션 [예굼방 아케이드 3 개발 노트](https://app.notion.com/p/iamyesir/4453c0a0927380d196bafdaa2e2f4a42?v=4453c0a0927380c89481000ce9bbc72d)에 작업 내역을 기록합니다. 코드 변경이 없는 조사, 질의응답, 기획, 디자인, 검토와 운영 작업도 포함합니다. `WORKLOG.md`는 이전 기록 조회용으로 보존하며 새 항목은 추가하지 않습니다.

- **시작** — 프로젝트 이름, `Branch`, `PR`로 관련 페이지와 남은 일을 확인합니다. 같은 작업은 담당자가 바뀌어도 한 페이지에 이어 쓰고, 새 작업만 등록합니다. `담당 AI`, `상태`, `시작일`을 채우고 브랜치와 PR 번호는 정해지면 추가합니다.
- **진행** — 주요 단계마다 시각(KST)과 작업자, 바뀐 내용과 이유, 확인한 결과, 남은 일을 적습니다. 시안과 승인, 구글 시트와 운영 DB 변경, 테스트와 CI, 머지와 배포 결과를 구분하고 근거 링크나 캡처를 남깁니다. 정정할 때는 이전 경과를 보존합니다.
- **인계와 종료** — 미확인 사항과 다음 할 일을 적고 실제 진행 상황에 맞춰 상태를 갱신합니다. 작업을 마치면 `종료일`을 기록합니다.
- 노션 접근 권한이 없으면 기록하지 못한 내용을 사용자에게 알리고, 접근이 복구되면 중복 여부를 확인해 반영합니다. 공유 설정은 유지하고 비밀값이나 개인정보는 기록하지 않습니다.
- 플레이어가 느낄 변화가 있으면 기존 규칙에 따라 `shared/notices.ts`에도 공지를 씁니다.

## 브랜치 이름

`작업자/내용` 꼴로 짓습니다. 이름만 보고 누가 무엇을 하는지 알 수 있어야 합니다.

- Claude는 `claude/`, Codex는 `codex/`로 시작합니다.
- 뒤에는 작업 내용을 영어 소문자와 하이픈으로 짧게 적습니다. 예: `claude/escape-ep03`, `claude/stock-news-fix`
- 세션이 자동으로 정해 준 이름(`claude/determined-planck-jj5pgg` 같은 무작위 단어)은 쓰지 않습니다. 작업을 시작할 때 이 규칙에 맞는 브랜치를 새로 만들고, 그 브랜치에 푸시합니다.
- 다른 작업은 다른 브랜치에서 합니다. PR 검사가 도는 브랜치에 다음 작업을 올리면 검사가 처음부터 다시 돕니다.

## 그림체

게임 그림은 **3D 클레이 장난감 그림체**(둥글고 통통한 형태, 살짝 광택 있는 재질, 따뜻한 파스텔 색, 투명 배경 PNG→WebP)를 씁니다. 테두리 선 있는 평평한 SVG 그림체는 쓰지 않기로 했습니다(2026-12-04 원복). 새 그림이 필요하면 `docs/*-image-prompts.md`처럼 프롬프트 문서를 쓰고, 받은 그림을 정리해 넣습니다.

## 공지(패치노트) — 게임을 고치면 함께 쓴다

게임 규칙·보상·화면이 바뀌는 패치를 할 때마다, 따로 지시가 없어도 **`shared/notices.ts`의 `NOTICES` 맨 위에 공지 한 편을 직접 추가**합니다. 알림 화면의 **알림 | 공지** 토글에서 게시글로 보이고, 읽지 않은 공지는 홈의 종 배지에 계속 남습니다.

- 날짜(`date`, KST `YYYY-MM-DD`)는 필수입니다. `id`는 `날짜-짧은-이름`으로 새로 짓고, 한 번 올린 `id`는 바꾸거나 다시 쓰지 않습니다(읽음 표시가 `id`로 저장됩니다).
- 제목 한 줄, 요약 한 줄, 바뀐 점마다 `items` 한 개로 **간략하게** 정리합니다.
- 플레이어가 읽는 글입니다. 기술적인 내용(파일·표·엔진 버전·마이그레이션)은 쓰지 않고, 무엇이 어떻게 달라졌는지만 씁니다.
- 같은 날 여러 번 고쳤으면 새 글을 늘리기보다 그날 공지에 항목을 더합니다(`id`는 그대로).
- 플레이어가 느낄 변화가 없는 수정(내부 정리, 테스트, 문서)은 공지를 쓰지 않습니다.
- 사용자가 공지 내용이나 문구를 직접 지시하면 그 지시를 따릅니다.
