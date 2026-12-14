# CLAUDE.md

## 게임 운영 데이터 — 구글 스프레드시트

게임 운영과 관련된 데이터(문구·제시어·종목 등)는 앞으로 아래 구글 스프레드시트에서 관리합니다.
운영 데이터를 바꾸거나 확인할 때는 코드보다 **이 시트를 원본으로** 보고, 코드에 반영할 때 시트 내용과 맞춥니다.

- 시트: [[YEGOOM] Text Database](https://docs.google.com/spreadsheets/d/17-qv3w_IR3qAKVFadRZhuKenMq0AecKKpRBF5n1EFzA/edit)
- 스프레드시트 ID: `17-qv3w_IR3qAKVFadRZhuKenMq0AecKKpRBF5n1EFzA`
- 읽기·쓰기는 Google Sheets 커넥터(`mcp__Google_Sheets__*`)를 사용합니다.

| 탭 | 내용 | 코드에서 쓰는 곳 |
| --- | --- | --- |
| 별명 태그 | 등급(S·A·B·C)별 확률·모양·문구 | `shared/nickname-tags.ts` (진화 확률·비용은 시트에 없고 `shared/balance.ts`의 `TAG_EVOLUTION_RULES`) |
| 캐치마인드 제시어 | 번호·제시어·글자 수·단어 수 (4행이 헤더) | `shared/catchmind-words.ts` (출제자 정답 칸 아래 추천 제시어) |
| 주식 리스트 | 종목명·티커·상장가·기업규모·업종·연동 게임·회사 소개 (2행이 헤더) | `shared/stocks.ts`, `shared/stock-news-templates.ts`, `migrations/0015_stock_market.sql` |
| 도전과제 | 유형·제목·달성조건·보상(골드)·반복 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/achievements.ts`(문구·보상·반복), `worker/achievements.ts`(달성 판정) |
| 마라탕 재료 | 종류·재료·단위·한 번 무게(최소·최대 g)·부피·이모지 (2행이 헤더) | `shared/malatang.ts`의 `MALATANG_INGREDIENTS` (게임 규칙·숫자는 `shared/balance.ts`의 `MALATANG_RULES`) |
| 금고 털기 | 유형(칭호·사건 보고서·알림·홈)·달성조건/상황·제목·내용 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/vault.ts`의 `VAULT_TITLES`·`vaultStory`, `shared/notifications.ts`, `src/screens/Home.tsx`의 `vaultRow` (게임 규칙·숫자는 `shared/balance.ts`의 `VAULT_RULES`) |
| 붕어빵 타이쿤 | 유형(소·반죽·화력·단골·단골 선물·장비·꾸미기·칭호)·이름·ID·해금 레벨·가격(모의 골드)·수치·설명 (2행이 헤더, 유형은 묶음의 첫 행에만) | `shared/bungeo.ts`의 `FLAVORS`·`MIXES`·`HEATS`·`REGULARS`·`ITEMS`·`titleAt` (경험치·판매가·품질 같은 규칙·숫자도 같은 파일) |

운영 문구(도전과제 제목 등)는 주식 리스트의 회사 소개 말투를 따릅니다: 태연하게 황당한 설정, 살짝 비튼 패러디 이름, 끝에서 한 번 비틀기, 요즘 유행어를 섞은 가벼운 농담.

새 운영 데이터(탭)가 생기면 이 표에 추가합니다.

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
