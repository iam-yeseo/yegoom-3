# 예굼방 아케이드 3

## 개요

예굼방 친구들이 함께 하는 미니게임 아케이드입니다. 매일 예측 게임·출석·캐치마인드를 하고, 골드로 상점·주식·별명 태그를 즐기며, 주간·월간 랭킹을 겨룹니다. React 화면과 API를 Cloudflare Workers가 제공하고 기록은 D1에 저장합니다. main에 머지하면 Cloudflare가 자동으로 배포합니다.

| 날짜 | 내용 |
| --- | --- |
| 2026-10-30 | 프로젝트 시작 |
| 2026-11-02 | 정식 런칭 |
| 2026-12-15 | 최근 업데이트 〈붕어빵 타이쿤〉 실험실 |

## 업데이트 기록

날짜는 main에 머지된 날(KST)입니다. 최신 순으로 적습니다.

### 2026-12-15
- 〈마라탕의 무게는?〉 삭제, 〈붕어빵 타이쿤〉 저장·마감 문제 수정, 공통 작업 로그(`WORKLOG.md`) 추가 (#68)
- 〈붕어빵 타이쿤〉 실험실과 영업 기록 추가 (#67)

### 2026-12-14
- 새 게임 〈금고 털기〉, 운영 화면에서 게임별 켜기·끄기 (#66)
- 〈예굼탐정단〉 시즌 3(EP.13~18), 세 시즌 배경음악·효과음 (#65)

### 2026-12-12
- 게임별 배경음악 추가(자유투·승부차기·컬링·산타 선물 배달·초속 0cm) (#64)

### 2026-12-11
- 미니게임 효과음 볼륨 30% 줄이기 (#63)
- 미니게임 효과음을 실제 녹음 소리로 교체(자유투·승부차기·컬링·캐릭터 뽑기·산타 선물 배달·초속 0cm), 캐릭터 뽑기 배경음악 편곡 (#61)

### 2026-12-04
- 새 게임 〈마라탕의 무게는?〉 (#60)
- 새 캐릭터 5종·평평한 화면 개편을 되돌림 (#59)

### 2026-12-03
- 새 캐릭터 5종과 평평한 화면으로 전체 디자인 개편 (#58)

### 2026-12-02
- 〈예굼탐정단〉 시즌 2(EP.07~12), 튜토리얼 그림, 상단 제목 줄 고정 (#55)
- 구매 확인 창이 하얀 네모로 보이던 문제 수정 (#56)
- 빙고 단어 생성 개수를 운영 화면에서 조정(25~100개) (#57)

### 2026-12-01
- 〈예굼탐정단〉 시즌 1 여섯 편(EP.01~06) 공개 (#54)
- 전체 점검과 게임 성능 개선

### 2026-11-30
- 새 혼자 하기 게임 〈초속 0cm〉(지하철 제동) (#52)
- 새 혼자 하기 게임 〈예굼탐정단〉 EP.01(추리 방탈출) (#53)

### 2026-11-25
- 빙고 제시어 30개 → 50개 (#51)

### 2026-11-24
- 캐릭터 뽑기 인형 15종 교체, 게임 남은 시간이 멈춰 있던 버그 수정 (#50)

### 2026-11-23
- 화면 다듬기: 터치 영역·줄바꿈·눌림·시트 닫힘 모션 (#49)
- 새 게임 〈변기 폭파〉(한 사람당 10칸)

### 2026-11-21
- 공지 게시판, 고정 상단 바, 자유투 30초·컬링 자리별 점수·승부차기 10구 (#48)

### 2026-11-20
- 새 게임 컬링·승부차기·빙고, 컬링 스위핑, 빙고 AI 진행 막대

### 2026-11-18
- 리뷰 수정 9건(버그 6건, 서버 읽기 비용 3건)

### 2026-11-17
- 주말 휴무, 상점 사용 개선, 별명 태그 인벤토리·진화 (#47)

### 2026-11-16
- 주식 뉴스를 15분마다(하루 36개), 주가를 움직이는 뉴스 두 배

### 2026-11-13
- 자유투에서 공이 공중에 멈추던 문제 수정 (#45)
- 캐치마인드: 출제자가 정답을 직접 적고 그림과 함께 올리기 (#46)

### 2026-11-12
- 전체 최적화: 도전과제 일괄 수령, 게임 렌더링·스크롤 잠금, 버그·디자인 수정 (#44)

### 2026-11-10
- 랭킹 정산 보강·23:50 마감·집계 완료 모달 (#40)
- 크리스마스 한정 이벤트 〈산타 선물 배달〉 (#41)
- 산타 선물 배달·자유투 대결 전체 화면 플레이 (#42, #43)

### 2026-11-08
- 새 게임 〈자유투 대결〉, 상점 이용권 통합 (#39)

### 2026-11-07
- 출석 이용권 종료, 매일 무료 아이템(로또·스피또·슬롯·별명 뽑기 3회씩)
- 주식 내 보유 보기·주식 도전과제, 상점 구매 확인, 별명 버리기

### 2026-11-06
- 도전과제 추가
- 주식 5종목 추가(15종목), 종목 로고, 행운 점수 배점 변경

### 2026-11-05
- 랭킹 일간·주간·월간 토글, 프로필 사진, 점수 획득 기록 (#30)
- 별명 태그: 상점에서 뽑아 닉네임 앞에 달기 (#31)
- 글자 크기 설정 (#32)
- 주식 시장 열기: 가격 엔진·매매·상장폐지, 게임 결과 연동, AI 뉴스·찌라시·큰손, AI 엔진 선택, 숨겨진 회사 생애주기 (#33~#36, #38)
- 슬롯머신·별명 태그 다시 그리기 (#37)
- 주간·월간 랭킹 보상, 홈 알림 종과 알림센터, 운영자 전체 공지

### 2026-11-04
- 이름·날짜 표기 통일, 모달 스크롤 안정화 (#22)
- 무료 플랜에 맞춘 조회·폴링 최적화 (#24)
- 홈 프로필·주간 점수·동점 순위 (#25)
- 캐치마인드 순환·제시어 중복 방지 (#26)
- 캐릭터 뽑기 화면·재생 최적화 (#27)
- 로또 17시 30분 추첨·결과 안내 (#28)
- 슬롯머신 (#29)

### 2026-11-03
- 예측 게임 시간 차이를 시/분/초로 표시 (#20)
- 캐치마인드 처리 결과 배너 정리 (#21)

### 2026-11-02 — 정식 런칭
- 닉네임·프로필 사진, 당첨 소식, 행운 점수 증거 사진 (#15)
- 쿠지 카드 수정 (#16)
- 비밀번호 변경 (#17)
- 출석 이용권, 캐치마인드 갤러리 (#18)
- 운영 탭과 게임 설정 (#19)

### 2026-11-01
- 최종 캐릭터, 데스크톱 560px 화면 (#5, #6)
- 예측 게임(기상·퇴근·행운 점수)과 보상 (#7)
- 출석 보상과 캐릭터 선택 (#8)
- 상점과 이용권 (#9)
- 캐치마인드 (#10)
- 터치 효과, 캐치마인드 그림 캐시 (#11, #12)
- 캐릭터 뽑기 (#13)
- 런칭 준비: 주식 진입 안내·런칭 선물·기록 초기화 도구 (#14)

### 2026-10-31
- Claude Design 시안·모션 반영, 티머니 둥근바람체, 휴대전화 전체 폭, 상태바 색 (#1~#4)

### 2026-10-30
- 프로젝트 시작: 화면, 로그인·서버 세션, PWA

## 로컬 시작

Node.js 22.12 이상을 권장합니다.

```sh
npm ci
npm run build
npm run db:migrate
npm run user:create -- --username min --display-name min
npm run user:create -- --username siwon --display-name siwon
npm run user:create -- --username yeseo --display-name yeseo
npm run user:create -- --username admin --display-name 운영자 --role admin
npm run dev
```

각 계정의 비밀번호를 터미널에서 입력합니다(12–128자, 화면에 표시되지 않음). 기본 비밀번호는 없습니다. `http://localhost:5173`에서 사용합니다. 계정 생성 없이 로그인 화면의 **먼저 체험해 보기**로 디자인을 확인할 수도 있습니다.

- **제1회 예굼 올림픽**은 2027년 1월 1일 0시부터 10일 22시까지(한국 시간) 날마다 여덟 종목을 겨루는 대회입니다. 개막 전에는 누구나 기록이 남지 않는 훈련을 할 수 있습니다. 홈 맨 위 카드에서 열고, `#/preview/olympics`의 `미리보기 시간`으로 시작 전, 경기 중, 22시 시상, 끝난 뒤를 볼 수 있습니다.
- **예기요**는 평일 0시부터 밤 9시까지 주문하는 야식 카드 게임입니다. `#/preview/play/snack`에서 네 명의 주문과 식품주 네 종목의 변화를 볼 수 있습니다. 주말에는 **월요일 영업 미리보기**를 누릅니다.
- **예굼쿠지**는 상점 맨 아래, 별명 태그 다음에 있습니다. `#/preview/shop/kuji`에서 남은 칸과 다음 한 장 가격을 볼 수 있습니다.
- **상점 이용권**은 오늘 받은 몫부터 쓰고 쿠지 등에서 모은 이용권을 이어서 씁니다. 로또와 스피또는 한 번에 최대 50장, 별명 뽑기권은 오늘 남은 횟수까지 선택할 수 있습니다. 여러 장을 쓸 때는 골드가 들지 않습니다. 로또는 첫 장의 빈칸과 나머지 장을 자동으로 채우고, 스피또는 구매와 동시에 긁거나 오늘 산 표 중 아직 긁지 않은 표를 한꺼번에 긁을 수 있습니다. 뽑은 별명은 모두 보관되고 결과 화면에서 바로 달 수 있습니다.
- **야추다이스 싱글**은 혼자 하기에서 엽니다. 미리보기 경로는 `#/preview/play/yacht-single`입니다. 게임 시작과 동시에 주사위 5개를 굴리고, 기존 야추와 같은 규칙으로 혼자 족보 12칸을 채웁니다. 한국 시간 기준 하루 첫 굴림에만 100G를 받습니다. 전날 하던 판에서 다시 굴려도 받을 수 있습니다. 계정별 진행 상황과 최고점을 저장합니다. 횟수 제한 없이 다시 도전할 수 있고, 진행 중인 판은 확인을 거쳐 처음부터 다시 할 수 있습니다(`POST /api/yacht-single/restart`, 버린 판은 최고점에 들어가지 않고 첫 굴림 보상은 하루 한 번 그대로). 싱글 리더보드에는 활성 플레이어별 완주 최고점만 올라가며 동점은 공동 순위입니다. 전체 랭킹 점수에는 반영되지 않습니다. [게임 화면](docs/screenshots/yacht-single-320.png) · [리더보드](docs/screenshots/yacht-leaders-320.png)
- **야추다이스** 미리보기는 `#/preview/play/yacht`에서 엽니다. 첫 상대의 첫 차례에 10분이 지난 상황을 바로 체험할 수 있습니다. 실제 게임은 2명 이상일 때 활성 플레이어 전원이 참가합니다. 주사위 5개를 최대 3번 굴리고 12개 족보 중 빈칸 하나에 기록합니다. 10분간 조작이 없으면 다른 참가자가 주사위와 남은 기회를 이어받아 원래 차례인 사람의 족보에 기록할 수 있습니다. 운영 화면의 스위치로 일시 정지하고 다시 켜면 10분을 새로 셉니다. [게임 화면](docs/screenshots/yacht-play-390.png) · [운영 스위치](docs/screenshots/yacht-admin-390.png)
- **빙고 플러스** 미리보기는 `#/preview/play/bingo`에서 엽니다. 단어가 준비되면 **랜덤 채우기**로 25칸을 채웁니다. 시작 전까지 횟수 제한 없이 다시 섞을 수 있습니다. [판 채우기 화면](docs/screenshots/bingo-plus-items-390.png) · [빙고 규칙](docs/plan-bingo.md)
- **예굼방탈출**은 로그인 후 혼자 하기(`/#/play/escape`)에서 엽니다. 공개 페이지 `/escape/`는 닉네임만 입력하면 시작할 수 있습니다. 새 시즌 1 〈모루 씨, 사망하셨습니다〉는 1편 〈고인 오셨어요?〉부터 10편 〈발인〉까지 모두 열 편입니다([기획서](docs/plan-escape-season1.md)). 방이 이어진 지도를 걸어 다니며 물건을 살펴보고, 세 친구에게 묻고, 찾은 물건을 보여 줍니다. PC에서는 WASD와 클릭, 모바일에서는 조이스틱과 터치로 플레이합니다. 등장하는 세 이름은 경로에 따라 달라집니다. 아케이드는 계정별로, 공개판은 브라우저 쿠키별로 진행 상황과 최고 기록을 따로 저장합니다. 시작한 편의 시계는 나가 있어도 계속 갑니다. 새 힌트 한 단계에 30초를 더해 순위를 매기고, 운영자의 기록은 순위에 올리지 않습니다. 두 경로 모두 서버 연결이 필요합니다. 새 편을 더하는 방법은 기획서의 '새 편을 더할 때'에 있습니다.

`npm run dev`는 Vite와 로컬 Worker를 함께 실행합니다. 처음에는 정적 파일을 빌드한 뒤 시작합니다. 프런트엔드 변경은 Vite가 바로 반영하고 Worker 변경은 Wrangler가 반영합니다. 로컬 D1은 `.wrangler/state`에 보존되며 Git에서 제외됩니다.

빌드 결과와 서비스 워커를 확인하려면:

```sh
npm run build
npm run preview
# http://localhost:8787
```

서비스 워커는 빌드 결과에서만 등록됩니다. 개발 서버에서는 등록하지 않습니다. PWA 설치에는 HTTPS 또는 localhost가 필요합니다. iOS에서는 Safari의 공유 → 홈 화면에 추가를 사용합니다. 로그인·상태 조회·게임 저장은 오프라인에서 이용할 수 없으며, 제출을 나중에 자동 전송하지 않습니다. 오프라인에서는 저장된 화면과 미리보기를 이용할 수 있습니다. 서비스 워커는 캐치마인드 이미지를 포함한 모든 `/api` 경로를 캐시하지 않습니다.

PWA 푸시는 **내 정보 → 알림 설정**에서 기기별로 켭니다. 게임과 알림 종류, 방해 금지 시간은 계정에 저장됩니다. 서버에서 사용하려면 D1 마이그레이션 `0056_web_push.sql`과 VAPID 키 설정이 필요합니다. [설정 및 발송 절차](docs/plan-web-push.md)를 참고하세요.

## 계정 관리

같은 사용자명으로 `user:create`를 실행하면 비밀번호와 표시 이름을 갱신하고 기존 세션을 모두 해제합니다. 새 사용자명으로 실행하면 플레이어를 추가합니다. `--gold 10000`을 붙이면 정착금을 한 번만 줍니다(같은 명령을 다시 실행해도 더 주지 않습니다). 운영자 비밀번호를 초기화할 때도 `--role admin`을 반드시 함께 지정합니다. 기존 기록을 보존하면서 계정을 중지하려면:

```sh
npm run user:create -- --username siwon --deactivate
```

운영자 계정은 예측·출제·출석·런칭 선물 수령·상점 구매·캐치마인드·코인 구매에 참여하지 않습니다. 인형뽑기는 운영자 전용 기계에서 코인 없이 테스트하며 골드·점수·당첨 소식이 생기지 않습니다. 로그인하면 홈 대신 운영 화면이 열리고, 게임·상점·이벤트·계정·공지를 그곳에서 관리합니다. [운영 설정과 적용 시점](docs/admin-operations.md)을 참고하세요. 플레이어 계정은 운영 화면의 계정 운영에서, 운영자 계정은 CLI에서 만들고 중지합니다. 초기 예측 출제자는 `min`, `siwon`, `yeseo`로 지정되어 있습니다. 원격 DB 계정을 만들거나 중지하려면 별도로 `--remote`를 지정해야 합니다. 비밀번호를 CLI 인수나 저장소에 기록하지 마세요. 자동화에서는 `YEGOOM_PASSWORD` 환경변수를 사용할 수 있습니다.

## Cloudflare 연결 후 배포

원격 D1은 `yegoom-db`(`088d5d45-6dea-43c1-b9b2-a972aa5a01d0`)이며 `wrangler.jsonc`에 연결되어 있습니다. 기존 yegoom의 DB와 기록은 연결하지 않습니다. Cloudflare 대시보드의 Git 연결 빌드는 main에 푸시될 때 이 설정으로 배포합니다. 다른 DB로 바꿀 때는 `database_name`과 `database_id`를 함께 바꿉니다. 존재하지 않는 ID면 배포가 `D1 binding 'DB' references database … which was not found [code: 10181]` 오류로 실패합니다.

배포는 테이블을 만들지 않습니다. 처음 한 번, 그리고 `migrations/`가 바뀔 때마다 원격 마이그레이션을 실행하고 계정을 만듭니다.

```sh
npx wrangler login
npm run db:migrate:remote
npm run user:create -- --username min --display-name min --remote
npm run user:create -- --username siwon --display-name siwon --remote
npm run user:create -- --username yeseo --display-name yeseo --remote
npm run user:create -- --username admin --display-name 운영자 --role admin --remote
npm run deploy:check
npm run deploy
```

Worker 비밀값은 `npx wrangler secret put <이름> --name yegoom-3`로 넣습니다.

- `STOCK_SEED_SECRET`(필수): 주가 난수 시드, 32자 이상 무작위. 공개판 방탈출의 게스트 쿠키 서명에도 씁니다(메시지를 구분해 서로 대신할 수 없음). 바꿔도 이미 시작한 게스트는 이어서 할 수 있습니다.
- `OPENAI_API_KEY`(선택): 주식 AI 뉴스(기본 엔진)와 빙고 단어 생성
- `ANTHROPIC_API_KEY`(선택): 주식 AI 뉴스를 Claude로 고를 때

키가 없으면 AI 없이 템플릿으로 동작합니다.

`migrations/`가 바뀐 PR은 머지 전에 `npm run db:migrate:remote`로 원격 DB에 먼저 적용합니다.

이 버전의 Worker에는 0062까지 필요합니다. D1 복구 지점을 확보하고 [자유투 전환 점검](docs/freethrow-transition.md)을 확인한 뒤 미적용 파일만 순서대로 적용합니다. 이미 적용된 0036과 0040을 다시 실행하지 않습니다.

- 0058은 완료된 10구 자유투 기록을 복원하고, 과거 3·5·10골 보상 중 지급 근거가 있는 건을 정산합니다.
- 0059는 일봉에 실제 기준가를 저장하고 상장·재상장 첫날의 주가 제한 과제를 다시 확인할 수 있게 합니다.
- 0060은 과제 달성 당시의 보상액을 기록합니다. 빙고와 주식의 공동 AI 예산은 기존 0040의 예약·정산 방식을 유지합니다.
- 0061과 0062는 방탈출의 진행 상황과 최고 기록을 저장합니다. 새 시즌은 0062의 `escape_episode_runs`·`escape_episode_bests`에 101번(1편)부터 저장합니다. 지난 시즌(1~10번)의 기록은 지우지 않았고 화면에는 나오지 않습니다. `escape_runs`·`escape_bests`는 지난 시즌 1편의 표라 이제 새로 쓰지 않습니다.

배포 후에는 기존 탭을 새로고침합니다. 새 화면이 보낸 계정, 도전 시간대, 엔진 번호와 승인한 골드 한도를 서버에서 검증합니다.

## 검증

```sh
npm run check                    # TypeScript + 단위/Worker·D1 통합 테스트 + 빌드
npx playwright install chromium
npm run test:e2e                 # build 이후 실행: 실제 브라우저·D1·PWA 검증
npm run deploy:check             # 원격 배포 없이 Worker 패키징 검사
```

브라우저 테스트는 실행마다 별도의 `.test-build/e2e-*` D1을 쓰며 개발 DB를 수정하지 않습니다. 시스템 Chromium을 쓰려면 `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e`로 실행합니다. GitHub Actions에서도 타입·API·브라우저·빌드를 확인합니다.

## 코드 안내

| 경로 | 역할 |
| --- | --- |
| `src/components/PredictionGame.tsx` | 세 예측 게임의 입력·출제·결과 화면 |
| `src/screens/Claw.tsx`, `src/claw/*` | 물리 뽑기 화면·조작·캔버스·소리·결과 |
| `src/claw-state.tsx`, `src/claw-preview.ts` | 뽑기 상태·응답 유실 복구·서버 없는 미리보기 |
| `src/screens/Catchmind.tsx`, `src/catchmind.tsx`, `src/catchmind-preview.ts` | 캐치마인드 화면·서버 상태·서버 없는 미리보기 |
| `src/screens/Curling.tsx`, `src/curling/*`, `shared/curling-physics.ts` | 컬링 화면·탑뷰 캔버스·조작, 결정적 스톤 물리 |
| `src/screens/Penalty.tsx`, `src/penalty/*`, `shared/penalty-engine.ts` | 승부차기 화면·골대 캔버스·조작, 골키퍼와 킥 판정 |
| `src/arcade/*`, `worker/arcade.ts`, `shared/arcade-judge.ts` | 컬링·승부차기 공용: 대기 화면·기록 전송·미리보기, 세트 시작·기록·재판정 |
| [붕어빵 타이쿤 실험실](docs/plan-bungeo.md) · `src/bungeo/`, `shared/bungeo.ts`, `worker/bungeo.ts` | 보상 없는 시범 영업, 매장 성장과 [영업 통계](docs/bungeo-metrics.sql) |
| [수다방](docs/plan-chat.md) · `src/screens/Chat.tsx`, `src/chat/`, `shared/chat.ts`, `worker/chat.ts`, `migrations/0066_chat.sql` | 모두가 함께 쓰는 단체방 하나: 글·사진·답장·반응. 사진은 7일 뒤 지운다. 배포 전 운영 D1에 0066 적용 필요 |
| [마이룸](docs/plan-myroom.md) · `src/myroom/`, `src/stock-portfolio.ts`, `scripts/myroom-art/` | 내 방 꾸미기와 인형·액자·주식 전시. 방은 계정에 저장하고 서로 구경할 수 있다. 상점은 열지 않았다. 배포 전 운영 D1에 0069 적용 필요. 그림과 `sprites.ts`는 스크립트가 만든다 |
| [예기요](docs/plan-snack.md) · `src/screens/Snack.tsx`, `src/snack/`, `shared/snack.ts`, `worker/snack.ts`, `migrations/0067_snack.sql` | 평일 무작위 야식 주문과 카드 대결, 다음 거래일 식품주 연동 |
| [벼락퀴즈대회](docs/plan-quiz.md) · `src/screens/Quiz.tsx`, `src/quiz/`, `shared/quiz.ts`, `worker/quiz.ts`, `worker/quiz-ai.ts`, `migrations/0063_quiz.sql` | 하루 10~20번 예고 없이 열리는 20초 퀴즈, AI 출제·검수와 상금 이월. 배포 전 운영 D1에 0063 적용 필요 |
| [금고 털기](docs/plan-vault.md) · `src/screens/Vault.tsx`, `src/vault/`, `shared/vault.ts`, `worker/vault.ts` | 하루 두 번 비밀 선택, 금고 잔액 이월과 사건 보고서 |
| [제1회 예굼 올림픽](docs/plan-olympics.md) · `src/olympics/`, `shared/olympics/`, `worker/olympics.ts`, `migrations/0072_olympics.sql` | 여덟 종목 경기, 오전·오후 기록, 22시 시상과 최종 순위. 배포 전 운영 D1에 0072 적용 필요 |
| [운영 화면](docs/admin-operations.md) · `src/admin/`, `shared/console*.ts`, `shared/live.ts`, `worker/console.ts`, `migrations/0073~0077` | 운영자 전용 화면과 설정 저장소. 숫자와 글은 `shared/console-*.ts`에 칸을 하나 적으면 화면·검사·기록이 함께 생긴다. 배포 전 운영 D1에 0073~0077 적용 필요 |
| `shared/guides.ts`, `src/components/Guide.tsx` | 게임 방법과 쉬는 날 글의 원래 글, 운영자가 고친 글과 지금 숫자 채우기 |
| `shared/game-switches.ts`, `worker/game-switches.ts`, `migrations/0047_game_switches.sql` | 운영 화면의 게임별 켜기·끄기: 꺼 둔 게임은 홈에 ‘쉬는 중’으로 보이고 새 판을 받지 않음 |
| `src/screens/Bingo.tsx`, `src/bingo-preview.ts`, `shared/bingo.ts` | 빙고 화면·서버 없는 미리보기, 줄 계산·차례·등수 정산 |
| `worker/bingo.ts`, `worker/bingo-ai.ts` | 빙고판 무작위 배치 검증·상태 변경, OpenAI 단어 25~100개 생성 |
| `src/screens/Yacht.tsx`, `src/yacht-preview.ts`, `shared/yacht.ts` | 야추다이스 화면·미리보기, 족보 점수와 차례 계산 |
| `worker/yacht-single.ts`, `src/yacht-single-preview.ts`, `migrations/0057_yacht_single.sql` | 싱글 진행 상황·최고점·하루 첫 굴림 보상. 배포 전 운영 D1에 0057 적용 필요 |
| `worker/yacht.ts`, `migrations/0055_yacht.sql` | 주사위·대신 플레이·순위 정산과 판 저장. 배포 전 운영 D1에 0055 적용 필요 |
| `src/screens/Toilet.tsx`, `src/toilet-preview.ts`, `shared/toilet.ts` | 변기 폭파 화면·서버 없는 미리보기, 판 시간대·순서·확률 |
| `worker/toilet.ts` | 변기 폭파 판 상태·누르기(누른 횟수 검사)·정산 |
| `src/components/DrawingCanvas.tsx`, `src/components/ColorPicker.tsx` | 그리기 도구·컬러 피커 |
| `src/drawing.ts`, `src/color.ts` | 영역 채우기·HSV/HEX 변환 |
| `src/screens/Kuji.tsx`, `src/screens/Shop.tsx` | 쿠지·데일리 로또·스피또·이용권 화면 |
| `src/shop.tsx`, `src/shop-preview.ts` | 서버 구매·재시도 상태와 서버 없는 미리보기 상점 |
| `src/screens/` | 홈·랭킹·출석·내 정보·주식·상점 화면 |
| `src/sample.ts` | 후속 게임의 잠정값(`BALANCE`)과 공통 규칙을 참조하는 미리보기 데이터 |
| `src/motion.ts` | 모션 토큰·캐릭터 동작·컨페티·토스트 (Claude Design 모션 스펙) |
| `scripts/prepare-characters.py` | 최종 캐릭터 시트를 프레임·정지 PNG·웹 스프라이트·QA 자료로 분리 |
| `scripts/prepare-character-thumbs.py` | 정지 PNG를 목록·프로필용 작은 WebP로 축소 |
| `scripts/cutout-characters.py` | 캐릭터 원본의 크림색 배경 제거 (이전 임시 아트용) |
| `src/styles.css`, `src/screens.css`, `src/pages.css` | 시안에서 옮긴 디자인 값과 화면이 함께 쓰는 모양(`docs/design.md` 참고) |
| `shared/types.ts` | 프런트엔드/Worker API 계약 |
| `shared/balance.ts` | 예측·출석·상점·캐치마인드·뽑기 공개 경제 규칙과 보상 단일 소스 |
| `shared/claw-physics.ts` | 원본과 계산이 같은 결정적 뽑기 물리 엔진 |
| `shared/catchmind-words.ts` | 기존 yegoom에서 가져온 제시어 400개(출제자 추천용)와 원본 blob 식별자 |
| `shared/catchmind.ts` | 정답 비교(띄어쓰기 무시)·정답 입력 검사·추천 제시어 뽑기 |
| `shared/characters.ts` | 캐릭터 12종과 기본 매핑 |
| `src/attendance.ts` | 서버 출석 상태와 서버 없이 동작하는 미리보기 출석 |
| `worker/index.ts` | 인증, 권한 검사, D1 저장·조회·예측 보상 정산 |
| `worker/shop.ts` | 원자적 구매·이용권·쿠지판·로또 정산·스피또 결과 |
| `worker/catchmind.ts` | 캐치마인드 차례·정답·그림 검증·답변·원자적 정산 |
| `worker/profile.ts`, `worker/photos.ts`, `worker/luck-photos.ts` | 닉네임·사진 검증·버전·공개 권한·이미지 응답 |
| `worker/announcements.ts`, `src/AnnouncementBanner.tsx` | 원자적 당첨 알림과 사용자별 배너 |
| `src/components/PhotoPicker.tsx`, `src/image-processing.ts` | EXIF 방향·정사각형 자르기·사진 축소 |
| `worker/launch-gift.ts` | 당일 출석 확인·런칭 이용권 원자 지급·수령 상태 |
| `scripts/launch-reset.sql`, `scripts/launch-reset.mjs` | 운영자 확인 후 기록 초기화와 검증 출력 |
| `worker/claw.ts` | 개인 기계·구매한 횟수·비공개 확률기·물리 플레이·원자적 보상 |
| `scripts/prepare-claw-dolls.py` | 원본 인형 PNG 11장의 투명 WebP 최적화·검증 |
| `worker/rules.ts` | 초 단위 입력 검증·차이 계산·KST 날짜 정책 |
| `migrations/` | 명시적인 D1 스키마 변경 |
| `scripts/build-sw.mjs` | 파일 내용에 따라 버전이 바뀌는 정적 캐시 |

설계 기준과 변경 예정 항목은 [docs/decisions.md](docs/decisions.md), 디자인 출처는 [docs/design.md](docs/design.md)에 정리했습니다. 첨부 기획안 원문은 [docs/planning-reference.md](docs/planning-reference.md)에 별도로 보존했습니다.
