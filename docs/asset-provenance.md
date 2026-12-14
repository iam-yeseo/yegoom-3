# 캐릭터 뽑기 인형 이미지 출처

2026-11-24(KST)에 사용자가 제공한 흰 배경의 JPEG 사진 15장을 지인용 비공개 서비스의 캐릭터 뽑기에 사용한다. 배포 파일은 `public/claw/dolls/doll-{type}.webp`이며, 원본 JPEG는 저장소 밖에 보관한다. 원본 번호 02~16에 순서대로 게임 번호(type) 1~15를 배정했다.

15장 모두 원본 JPEG에서 흰 배경과 열쇠고리를 제거했다. 사진 가장자리 픽셀의 색상 중앙값을 구하고, 밝기와 색차가 그 값에 가까운 영역을 바깥에서 따라가며 투명하게 처리했다. 분홍색 고리(1~13번)와 하늘색 고리(14·15번)는 색으로 구분했다. 고리 꼭대기와 연결된 플라스틱을 따라가고, 배경색이나 고리색에 가까운 경계까지 1픽셀 넓혀 제거했다. 분홍색 고리는 접점에 남은 가느다란 JPEG 테두리도 정리했다. 인형 바깥의 큰 갈고리와 작은 연결 고리를 지운 자리에는 기계 배경이 비쳐 보인다.

아래의 `y`는 원본 사진의 위에서부터 센 픽셀 좌표다. `CLIP_LIMITS`는 고리 색을 찾을 범위를 제한해 모자 장식이나 머리까지 함께 지우는 일을 막는다. 연결 끈이 플라스틱과 다른 색으로 보이는 곳은 `CORD_SPANS`에 그 범위를 따로 기록했다.

| type | 고리 탐색 범위 | 사진별 처리 |
| ---: | --- | --- |
| 1 | `y < 390` | 흰 모자 위 분홍색 고리 제거 |
| 2 | `y < 389` | 흰 모자 위 분홍색 고리 제거 |
| 3 | `y < 390` | 흰 모자 위 분홍색 고리 제거 |
| 4 | 모자와 겹친 영역 별도 지정 | 뒤돌아 선 인형의 모자를 가린 분홍색 고리와 흰 끈을 제거한 뒤 가려진 천을 복원 |
| 5 | `y < 416` | 흰 모자 위 분홍색 고리 제거 |
| 6 | `y < 389` | 흰 모자 위 분홍색 고리 제거 |
| 7 | `y < 429` | 모자 위에 드러난 밝은 끈도 함께 제거 |
| 8 | `y < 376` | 흰 모자 위 분홍색 고리 제거 |
| 9 | `y < 378` | 고리에 이어진 분홍색만 따라가 모자 아래의 분홍 머리를 보존 |
| 10 | `y < 452` | 분홍색 고리와 연결부 제거 |
| 11 | `y < 347` | 흰 모자 위 분홍색 고리 제거 |
| 12 | `y < 302` | 빨강·초록 채널 차이 기준을 높여 분홍빛이 도는 흰 모자를 보존 |
| 13 | `y < 435` | 모자 위에 드러난 밝은 끈도 함께 제거 |
| 14 | 높이 제한 없음 | 하늘색 고리만 따라가 양쪽 토끼 귀와 분홍색 귀 안쪽을 보존 |
| 15 | `y < 440` | 이마 쪽에서 좁아지는 가는 실을 두 구간으로 나누어 제거 |

4번에서만 가려진 천을 복원했다. 끈 양옆에서 보이는 모자의 윗선을 이은 뒤, 가려진 영역을 바깥에서 안쪽으로 채웠다. 각 픽셀의 색은 주변 원본 천의 색을 가중 평균해 정했다. 원본 해상도에서 인형 몸 330,015픽셀 중 4,334픽셀(1.3133%)이며, 스크립트는 이 비율이 1.5%를 넘으면 중단한다. 축소할 때 분홍 테두리가 비치지 않도록 인접한 투명 영역 2픽셀까지 복원한 천 색을 연장했다.

인형과 떨어진 작은 조각을 제거하고 알파 경계를 부드럽게 했다. 알파가 24 이하인 픽셀과 투명 여백을 제거한 뒤 종횡비를 유지하면서 Lanczos로 긴 변을 320px로 줄였다. WebP 압축은 RGB 품질 85, `alpha_quality=100`, `method=6`, `exact=True`다. 저장한 파일을 다시 읽어 크기와 알파 채널을 대조하고 장당 40,000바이트 한도를 검사한다. 제작 환경은 Python 3.12.14, NumPy 2.3.5, Pillow 12.3.0, libwebp 1.6.0이다.

저장소 루트에서 아래 명령을 실행하면 인형 WebP 15장과 기계 배경색·어두운색·체크무늬 위에 놓은 모아보기 세 장을 생성한다.

```sh
python3 scripts/prepare-claw-dolls.py /tmp/claw-dolls-src --first-number 2 --preview /tmp/claw-rings-preview
```

| type | 원본 파일 | 원본 크기(px) | 원본(바이트) | WebP 크기(px) | WebP(바이트) | 반지름 | 상대 무게 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | `02_간호사_치이카와.jpg` | 1200×1200 | 52,848 | 279×320 | 12,012 | 32 | 1.00 |
| 2 | `03_간호사_하치와레.jpg` | 1200×1200 | 69,400 | 289×320 | 14,644 | 30 | 0.90 |
| 3 | `04_간호사_우사기.jpg` | 1200×1200 | 73,328 | 320×294 | 13,804 | 34 | 1.15 |
| 4 | `05_간호사_치이카와_뒷모습.jpg` | 1200×1200 | 40,943 | 274×320 | 9,250 | 29 | 0.85 |
| 5 | `06_간호사_모몽가.jpg` | 1200×1200 | 65,102 | 320×295 | 14,488 | 33 | 1.05 |
| 6 | `07_간호사_쿠리만쥬.jpg` | 1200×1200 | 83,881 | 301×320 | 16,470 | 31 | 0.95 |
| 7 | `08_간호사_시사.jpg` | 1200×1200 | 90,231 | 320×303 | 18,548 | 35 | 1.20 |
| 8 | `09_간호사_랏코.jpg` | 1200×1200 | 90,709 | 307×320 | 16,618 | 28 | 0.80 |
| 9 | `10_간호사_헌책방.jpg` | 1200×1200 | 74,074 | 302×320 | 14,770 | 33 | 1.10 |
| 10 | `11_간호사_풍뎅이.jpg` | 1200×1200 | 61,152 | 320×274 | 13,978 | 30 | 0.90 |
| 11 | `12_간호사_오데.jpg` | 1200×1200 | 73,632 | 243×320 | 13,772 | 32 | 1.00 |
| 12 | `13_간호사_포셰트_갑옷상.jpg` | 1200×1200 | 81,832 | 209×320 | 14,422 | 32 | 1.00 |
| 13 | `14_간호사_그_녀석.jpg` | 1200×1200 | 56,694 | 284×320 | 14,556 | 30 | 1.00 |
| 14 | `15_의사_우사기.jpg` | 1200×1200 | 76,602 | 205×320 | 13,070 | 34 | 1.00 |
| 15 | `16_의사_랏코.jpg` | 1200×1200 | 76,804 | 271×320 | 15,504 | 29 | 1.00 |
| **합계** | **15장** | | **1,067,232** | | **215,906** | | |

이전 인형 11종은 `iam-yeseo/yegoom`의 `public/assets/gatcha-1.png`~`gatcha-11.png`에서 변환했다. 해당 WebP 파일은 이 저장소의 커밋 이력에 남아 있다. [이전 원본 커밋 5a8017247c365b7233f4dfb2209a6bf27a30c678](https://github.com/iam-yeseo/yegoom/tree/5a8017247c365b7233f4dfb2209a6bf27a30c678/public/assets)

## 슬롯머신 그림 (개선 PR 7)

- `public/slot/banana.svg`, `apple.svg`, `strawberry.svg`, `grape.svg`, `watermelon.svg`, `chamoe.svg`, `seven.svg`는 이 작업에서 직접 작성한 원본 SVG다. 외부 이미지·이모지·폰트 글리프를 사용하지 않았다. 2026-11-05에 Claude Design `Yegoom Stock and Shop` 3j 시안의 과일 도형(테두리 없는 파스텔)으로 다시 그렸다. `seven.svg`는 시안의 글꼴 숫자 대신 같은 색(#F47C66)의 도형으로 그렸다.
- 80×80 공통 viewBox에 과일 6종과 숫자 7을 path·ellipse·circle로 그렸다. 진한 `#493f46` 2px 선, 둥근 선 끝·모서리, 앱의 노랑·코랄·민트·보라 파스텔 색을 사용한다.
- 별도 다운로드·변환·빌드 도구 없이 파일 자체가 원본이며 기기 글꼴에 영향을 받지 않는다. 기존 정적 자산 빌드와 서비스 워커 precache에 함께 포함된다.

## 자유투 대결 그림

- `public/freethrow/tile.webp`(홈 타일 아이콘, 농구공 캐릭터)와 `public/freethrow/ball.webp`(게임 속 농구공)는 사용자가 2026-11-07에 제공한 이미지다. 사용자가 [이미지 프롬프트](plan-freethrow.md)로 이미지 생성기에서 만들었다. 지인용 비공개 서비스 전용이다.
- `scripts/prepare-freethrow-art.py`로 투명 여백을 잘라 정사각형 가운데에 두고, 타일 210px·공 256px WebP(RGB quality 85, 알파 무손실)로 줄였다. 둘 다 서비스 워커 precache에 들어간다.

| 파일 | 원본 WebP (바이트) | 최적화 (바이트) | 크기 |
| --- | ---: | ---: | --- |
| tile | 167,718 | 13,172 | 210×210 |
| ball | 139,426 | 14,486 | 256×256 |

## 산타 선물 배달 그림

- `public/santa/*.webp` 13장은 사용자가 2026-11-10에 제공한 이미지다. 사용자가 [이미지 프롬프트](santa-image-prompts.md)로 이미지 생성기에서 만들었다. 지인용 비공개 서비스 전용이다.
- `scripts/prepare-santa-art.py`가 원본 PNG를 읽기만 하고 다듬는다. 알파 24 이하의 옅은 잡티를 투명으로 바꾸고 투명 여백을 자른 뒤 화면 크기의 약 2배로 줄여 WebP(RGB quality 85, 알파 무손실)로 저장한다. 밤하늘은 좌우를 뒤집고 달이 오른쪽 위에 오도록 화면 비율만큼 잘라 quality 82로 저장한다.
- 같은 스크립트가 그림에서 잰 크기와 집 지붕선, 굴뚝 입구 위치를 `src/santa/art.ts`로 쓴다. 그림을 바꾸면 스크립트를 다시 돌린다.
- 모두 서비스 워커 precache에 들어간다. 합계 약 236KB.

| 파일 | 원본 | 결과 (바이트) | 크기 |
| --- | --- | ---: | --- |
| sleigh | santa-sleigh.png 1536×1024 | 23,984 | 360×189 |
| gift-red · green · blue | 1254×1254 | 1,968 · 2,002 · 1,894 | 44×44 |
| house-1 ~ 4 | 1254×1254 | 27,894 · 29,802 · 34,416 · 20,118 | 높이 500 |
| chimney | 1024×1536 | 19,604 | 158×634 |
| sky | 1774×887 | 10,634 | 570×887 |
| tile | 1254×1254 | 15,864 | 210×210 |
| result · oops | santa-result · santa-oops 1254×1254 | 21,174 · 20,022 | 240×240 |

```sh
python3 scripts/prepare-santa-art.py /path/to/santa-images
```

## 별명 태그 진화 그림

- `public/tags/evolve-{working,success,fail,lost}.webp` 4장은 사용자가 2026-11-17에 제공한 이미지다. 사용자가 [이미지 프롬프트](tag-evolution-image-prompts.md)로 이미지 생성기에서 만들었다(원본 1254×1254 PNG).
- `scripts/prepare-tag-evolution-art.py`가 알파 24 이하의 옅은 잡티를 지우고 투명 여백을 자른 뒤 정사각형 가운데에 두어 360px WebP(quality 85, 알파 무손실)로 줄였다. 각 20~28KB.

## 컬링·승부차기·빙고 그림

- `public/curling/{tile,result,stone}.webp`, `public/penalty/{tile,result,ball,keeper-ready,keeper-dive,keeper-jump,stand}.webp`, `public/bingo/{tile,result}.webp` 12장은 사용자가 2026-11-20에 제공한 이미지다(먼저 7장, 이어서 골키퍼 점프·관중석·결과 그림 3장). 사용자가 [이미지 프롬프트](arcade-image-prompts.md)로 이미지 생성기에서 만들었다. 지인용 비공개 서비스 전용이다.
- 먼저 받은 7장의 원본 PNG(1024×1024, 골키퍼 다이빙만 1536×1024, 장당 0.7~1.7MB)는 커밋 `91a0e84`의 `public/arcade/`에 있다. 그대로 두면 서비스 워커가 미리 받아 두는 파일에 들어가므로 변환한 뒤 작업 트리에서는 지웠다. 나중에 받은 5장은 압축 파일로 받아 변환만 했고 원본은 저장소에 없다.
- `scripts/prepare-arcade-art.py`가 알파 24 이하의 옅은 잡티를 지우고 투명 여백을 자른 뒤 WebP(RGB quality 85, 알파 무손실)로 줄인다. 관중석은 불투명 배경이라 여백을 자르지 않고, 지붕 조금 위부터 무대 윗부분 모양(360:166)만큼 잘라 쓴다(맨 앞줄 아래는 코드로 그리는 광고판이 가린다). 골키퍼 세 장의 가로세로 비율은 `src/penalty/art.ts`로 쓴다. 그림을 바꾸면 스크립트를 다시 돌린다.

| 파일 | 원본 | WebP 바이트 | 크기 |
| --- | --- | ---: | --- |
| curling/tile | curling-tile.png 1024×1024 | 11,928 | 210×210 |
| penalty/tile | penalty-tile.png 1024×1024 | 13,072 | 210×210 |
| bingo/tile | bingo-tile.png 1024×1024 | 10,974 | 210×210 |
| curling/stone | curling-stone.png 1024×1024 | 3,362 | 96×96 |
| penalty/ball | penalty-ball.png 1024×1024 | 5,400 | 128×128 |
| penalty/keeper-ready | keeper-ready.png 1024×1024 | 16,346 | 252×256 |
| penalty/keeper-dive | keeper-dive.png 1536×1024 | 16,274 | 320×165 |
| penalty/keeper-jump | keeper-jump.png 1024×1536 | 18,780 | 236×320 |
| curling/result | curling-result.png 1254×1254 | 16,636 | 240×240 |
| penalty/result | penalty-result.png 1254×1254 | 18,996 | 240×240 |
| bingo/result | bingo-result.png 1254×1254 | 17,602 | 240×240 |
| penalty/stand | penalty-stand.png 1536×1024 | 43,080 | 720×332 |

```sh
git show 91a0e84 --stat   # 원본 PNG가 들어 있는 커밋
python3 scripts/prepare-arcade-art.py /path/to/arcade-images
```

## 변기 폭파 그림

- `public/toilet/{tile,calm,nervous,boom,poop,result-safe,result-lose}.webp` 7장은 사용자가 2026-11-23에 제공한 이미지다. 사용자가 [이미지 프롬프트](toilet-image-prompts.md)로 이미지 생성기에서 만들었다(압축 파일로 받음, 원본 PNG는 저장소에 없음). 지인용 비공개 서비스 전용이다.
- `scripts/prepare-toilet-art.py`가 알파 24 이하의 옅은 잡티를 지우고 WebP(RGB quality 85, 알파 무손실)로 줄인다. 아이콘·똥·결과 그림은 투명 여백을 자르고 정사각형 가운데에 둔다(홈 아이콘은 홈 줄에서 위아래가 잘리지 않게 18% 여백을 둔다).
- 게임 화면에서 바꿔 끼우는 변기 세 장(평소·불안·폭파)은 따로 자르지 않는다. 파란 시트의 폭을 평소 그림에 맞춰 크기를 맞추고(불안 1.008배, 폭파 1.019배), 시트 가운데와 받침 바닥을 기준으로 같은 폭의 틀로 자른다. 그래서 같은 폭으로 보여 주면 세 변기가 같은 자리에 겹친다. 폭파 그림은 위로 솟는 물줄기 때문에 세로로 길다.

| 파일 | 원본 | WebP 바이트 | 크기 |
| --- | --- | ---: | --- |
| toilet/tile | toilet-tile.png 1024×1024 | 9,020 | 210×210 |
| toilet/poop | poop.png 512×512 | 7,154 | 160×160 |
| toilet/result-safe | toilet-result-safe.png 1024×1024 | 18,852 | 240×240 |
| toilet/result-lose | toilet-result-lose.png 1024×1024 | 13,084 | 240×240 |
| toilet/calm | toilet-calm.png 1024×1024 | 13,706 | 360×360 |
| toilet/nervous | toilet-nervous.png 1024×1024 | 16,532 | 360×360 |
| toilet/boom | toilet-boom.png 1024×1536 | 58,356 | 360×540 |

```sh
python3 scripts/prepare-toilet-art.py /path/to/toilet-images
```

## 초속 0cm 그림

- `public/subway/{tile,result-perfect,result-good,result-oops,cab,train-front,train-side,ad-1,ad-2,ad-3}.webp` 10장은 사용자가 2026-11-30에 제공한 이미지다. 사용자가 [이미지 프롬프트](subway-image-prompts.md)로 이미지 생성기에서 만들었다(압축 파일로 받음, 원본 PNG는 저장소에 없음). 지인용 비공개 서비스 전용이다.
- `scripts/prepare-subway-art.py`가 원본 PNG를 읽기만 하고 다듬는다. 타일과 결과 그림 세 장은 알파 24 이하의 옅은 잡티를 지우고 투명 여백을 자른 뒤 정사각형 가운데에 둔다(RGB quality 85, 알파 무손실). 홈 타일은 아이콘을 상자보다 조금 크게 보여 주므로 모자와 바퀴가 잘리지 않게 12% 여백을 둔다.
- 열차 앞면·옆면과 광고판 세 장은 3D 장면에 붙이는 불투명 그림이라 크기만 줄인다(quality 82).
- 운전대는 검은 바탕 위에 그려져 왔다. 네 귀퉁이에서 이어진 검은색(밝기 26 이하)만 투명으로 바꿔 둥근 모서리 바깥으로 터널이 보이게 했다. 운전대 안쪽의 어두운 부분은 그대로다.

| 파일 | 원본 | WebP 바이트 | 크기 |
| --- | --- | ---: | --- |
| subway/tile | subway-tile.png 1024×1024 | 8,378 | 210×210 |
| subway/result-perfect | subway-result-perfect.png 1024×1024 | 17,632 | 240×240 |
| subway/result-good | subway-result-good.png 1024×1024 | 14,082 | 240×240 |
| subway/result-oops | subway-result-oops.png 1024×1024 | 16,848 | 240×240 |
| subway/train-front | subway-train-front.png 1024×1024 | 8,516 | 512×512 |
| subway/train-side | subway-train-side.png 1792×512 | 17,218 | 1344×384 |
| subway/ad-1 | subway-ad-1.png 1536×768 | 9,600 | 768×384 |
| subway/ad-2 | subway-ad-2.png 1536×768 | 11,114 | 768×384 |
| subway/ad-3 | subway-ad-3.png 1536×768 | 12,538 | 768×384 |
| subway/cab | subway-cab.png 1536×512 | 11,744 | 1080×360 |

```sh
python3 scripts/prepare-subway-art.py /path/to/subway-images
```

## 예굼탐정단 EP.01 그림

- `public/mystery/tile.webp`와 `public/mystery/ep01/` 아래 15장(방 네 방향, 표지, 엔딩 2장, 인물 3장, 아이템 5장)은 사용자가 2026-11-30에 제공한 이미지다. 사용자가 [이미지 프롬프트](mystery-image-prompts.md)로 이미지 생성기(ChatGPT)에서 만들어 `yegoom-mystery-ep01-images.zip`으로 전달했다.
- `scripts/prepare-mystery-art.py`가 원본 PNG를 읽기만 하고 다듬는다. 방 그림 네 장은 4:3 그대로 크기만 줄인다(quality 82). 핫스팟 좌표가 이 그림의 비율로 적혀 있어서 자르지 않는다.
- 표지와 엔딩 두 장은 가운데를 16:9로 잘라 줄인다(quality 82). 받은 그림이 거의 16:9라 잘리는 부분은 몇 픽셀이다.
- 타일·인물·아이템은 알파 24 이하의 옅은 잡티를 지우고 투명 여백을 자른 뒤 정사각형 가운데에 둔다(RGB quality 85, 알파 무손실에 가깝게).
- 그림에는 글자·숫자·시곗바늘이 없다. 북쪽 그림의 빈 시계 면 위에는 게임이 코드로 그린 눈금과 바늘을 겹쳐 올린다(`src/mystery/RoomScene.tsx`, 위치는 `ep01.public.ts`의 `clock`).

| 파일 | 원본 | WebP 바이트 | 크기 |
| --- | --- | ---: | --- |
| mystery/ep01/room-north | mystery-room-north.png 1448×1086 | 21,272 | 1200×900 |
| mystery/ep01/room-east | mystery-room-east.png 1448×1086 | 21,984 | 1200×900 |
| mystery/ep01/room-south | mystery-room-south.png 1448×1086 | 36,284 | 1200×900 |
| mystery/ep01/room-west | mystery-room-west.png 1448×1086 | 20,046 | 1200×900 |
| mystery/ep01/cover | mystery-cover.png 1664×936 | 29,092 | 960×540 |
| mystery/ep01/ending-normal | mystery-ending-normal.png 1672×941 | 27,196 | 960×540 |
| mystery/ep01/ending-true | mystery-ending-true.png 1672×941 | 34,472 | 960×540 |
| mystery/tile | mystery-tile.png 1254×1254 | 6,718 | 210×210 |
| mystery/ep01/suspect-momo | mystery-suspect-momo.png 724×724 | 9,424 | 192×192 |
| mystery/ep01/suspect-bori | mystery-suspect-bori.png 724×724 | 8,538 | 192×192 |
| mystery/ep01/suspect-dudu | mystery-suspect-dudu.png 724×724 | 9,308 | 192×192 |
| mystery/ep01/item-battery | mystery-item-battery.png 1254×1254 | 6,348 | 192×192 |
| mystery/ep01/item-uv-off | mystery-item-uv-off.png 1254×1254 | 6,036 | 192×192 |
| mystery/ep01/item-uv-on | mystery-item-uv-on.png 1254×1254 | 6,400 | 192×192 |
| mystery/ep01/item-key | mystery-item-key.png 1254×1254 | 9,956 | 192×192 |
| mystery/ep01/item-kuji | mystery-item-kuji.png 1254×1254 | 11,238 | 192×192 |

```sh
python3 scripts/prepare-mystery-art.py /path/to/mystery-images
```

## 예굼탐정단 EP.02~06 그림

- `public/mystery/ep02/` ~ `ep06/` 아래 편마다 7장(방 네 방향, 표지, 엔딩 2장)과 `public/mystery/people/` 아래 인물 6장, 모두 41장은 사용자가 2026-12-01에 제공한 이미지다. 사용자가 [이미지 프롬프트](mystery-season-image-prompts.md)로 만들어 `yegoom-mystery-ep02-06-images.zip`(A·B 폴더)으로 저장소에 올렸다. 원본 묶음은 변환한 뒤 저장소에서 지웠다(브랜치 이력에만 남아 있다).
- 처리는 EP.01과 같다: `python3 scripts/prepare-mystery-art.py --season <폴더>`. 방 그림은 모두 4:3이라 자르지 않고 줄이기만 했고, 표지와 엔딩은 16:9 그대로 줄였다. 인물은 투명 여백을 잘라 정사각형 가운데에 두었다.
- 그림에는 글자·숫자가 없다. 표·메모·화면·자물쇠의 내용은 게임이 코드로 그린다.
- 조사 지점 좌표는 그림 속 물건 위치를 재서 각 편의 `src/mystery/episodes/epNN.public.ts`의 `BOXES`에 적었다(그림 너비·높이에 대한 %).
- WebP 합계 1,010,130바이트.

| 파일 | 원본 | WebP 바이트 | 크기 |
| --- | --- | ---: | --- |
| mystery/ep02/room-north | mystery-ep02-room-north.png 1448×1086 | 35,876 | 1200×900 |
| mystery/ep02/room-east | mystery-ep02-room-east.png 1448×1086 | 32,842 | 1200×900 |
| mystery/ep02/room-south | mystery-ep02-room-south.png 1448×1086 | 42,330 | 1200×900 |
| mystery/ep02/room-west | mystery-ep02-room-west.png 1448×1086 | 35,118 | 1200×900 |
| mystery/ep03/room-north | mystery-ep03-room-north.png 1448×1086 | 23,704 | 1200×900 |
| mystery/ep03/room-east | mystery-ep03-room-east.png 1448×1086 | 24,460 | 1200×900 |
| mystery/ep03/room-south | mystery-ep03-room-south.png 1448×1086 | 25,234 | 1200×900 |
| mystery/ep03/room-west | mystery-ep03-room-west.png 1448×1086 | 20,594 | 1200×900 |
| mystery/ep04/room-north | mystery-ep04-room-north.png 1448×1086 | 19,446 | 1200×900 |
| mystery/ep04/room-east | mystery-ep04-room-east.png 1448×1086 | 21,298 | 1200×900 |
| mystery/ep04/room-south | mystery-ep04-room-south.png 1448×1086 | 26,210 | 1200×900 |
| mystery/ep04/room-west | mystery-ep04-room-west.png 1448×1086 | 24,488 | 1200×900 |
| mystery/ep05/room-north | mystery-ep05-room-north.png 1448×1086 | 18,172 | 1200×900 |
| mystery/ep05/room-east | mystery-ep05-room-east.png 1448×1086 | 23,006 | 1200×900 |
| mystery/ep05/room-south | mystery-ep05-room-south.png 1448×1086 | 30,150 | 1200×900 |
| mystery/ep05/room-west | mystery-ep05-room-west.png 1448×1086 | 16,586 | 1200×900 |
| mystery/ep06/room-north | mystery-ep06-room-north.png 1448×1086 | 17,002 | 1200×900 |
| mystery/ep06/room-east | mystery-ep06-room-east.png 1448×1086 | 21,682 | 1200×900 |
| mystery/ep06/room-south | mystery-ep06-room-south.png 1448×1086 | 25,124 | 1200×900 |
| mystery/ep06/room-west | mystery-ep06-room-west.png 1448×1086 | 26,328 | 1200×900 |
| mystery/ep02/cover | mystery-ep02-cover.png 1672×941 | 40,020 | 960×540 |
| mystery/ep02/ending-normal | mystery-ep02-ending-normal.png 1672×941 | 44,624 | 960×540 |
| mystery/ep02/ending-true | mystery-ep02-ending-true.png 1672×941 | 19,938 | 960×540 |
| mystery/ep03/cover | mystery-ep03-cover.png 1672×941 | 30,600 | 960×540 |
| mystery/ep03/ending-normal | mystery-ep03-ending-normal.png 1672×941 | 25,310 | 960×540 |
| mystery/ep03/ending-true | mystery-ep03-ending-true.png 1672×941 | 25,794 | 960×540 |
| mystery/ep04/cover | mystery-ep04-cover.png 1672×941 | 26,912 | 960×540 |
| mystery/ep04/ending-normal | mystery-ep04-ending-normal.png 1672×941 | 32,586 | 960×540 |
| mystery/ep04/ending-true | mystery-ep04-ending-true.png 1672×941 | 17,690 | 960×540 |
| mystery/ep05/cover | mystery-ep05-cover.png 1672×941 | 29,600 | 960×540 |
| mystery/ep05/ending-normal | mystery-ep05-ending-normal.png 1672×941 | 23,916 | 960×540 |
| mystery/ep05/ending-true | mystery-ep05-ending-true.png 1672×941 | 23,804 | 960×540 |
| mystery/ep06/cover | mystery-ep06-cover.png 1672×941 | 28,482 | 960×540 |
| mystery/ep06/ending-normal | mystery-ep06-ending-normal.png 1672×941 | 36,356 | 960×540 |
| mystery/ep06/ending-true | mystery-ep06-ending-true.png 1672×941 | 40,998 | 960×540 |
| mystery/people/naru | mystery-person-naru.png 1254×1254 | 7,748 | 192×192 |
| mystery/people/sora | mystery-person-sora.png 1254×1254 | 8,966 | 192×192 |
| mystery/people/santa | mystery-person-santa.png 1254×1254 | 9,250 | 192×192 |
| mystery/people/tori | mystery-person-tori.png 1254×1254 | 9,404 | 192×192 |
| mystery/people/yeoul | mystery-person-yeoul.png 1254×1254 | 9,268 | 192×192 |
| mystery/people/gaon | mystery-person-gaon.png 1254×1254 | 9,214 | 192×192 |

```sh
python3 scripts/prepare-mystery-art.py --season /path/to/season-images
```



## 예굼탐정단 EP.07~12 · 튜토리얼 그림

- `public/mystery/ep07/` ~ `ep12/` 아래 편마다 7장(방 네 방향, 표지, 엔딩 2장), `public/mystery/people/` 아래 시즌 2 인물 8장, `public/mystery/howto/` 아래 조사 방법 그림 5장, 모두 55장은 사용자가 2026-12-02에 제공한 이미지다. 사용자가 [그림 전체 정리](mystery-images-all.md)의 프롬프트로 이미지 생성기(ChatGPT)에서 만들어 저장소의 `incoming/mystery-season2/`, `incoming/mystery-howto/`에 올렸다(커밋 `d24678f`). 같은 묶음의 기준 그림 `mystery-s2-reference.png`는 그림체 맞추기용이라 게임에 넣지 않았다. 원본은 변환한 뒤 저장소에서 지웠다(이력에만 남아 있다).
- 처리: `python3 scripts/prepare-mystery-art.py --season2 <폴더>`와 `--howto <폴더>`. 방 그림은 4:3 그대로 줄였고, 표지와 엔딩은 16:9로 줄였다. 인물은 투명 여백을 잘라 정사각형 가운데에 두었다(파일 이름의 `-`는 `_`로 바꿨다). 조사 방법 그림은 4:3, 640×480으로 줄였다.
- 그림에는 표·메모·카드의 글자가 없다. 추리에 쓰는 생김새(바느질, 매듭, 달의 홈, 검표 구멍)는 그림이 아니라 조사 창의 글로 판독한다.
- 조사 지점 좌표는 그림 속 물건 위치를 재서 각 편의 `src/mystery/episodes/epNN.public.ts`의 `BOXES`에 적었다.
- WebP 합계 1,789,490바이트.

| 파일 | 원본 | WebP 바이트 | 크기 |
| --- | --- | ---: | --- |
| mystery/ep07/room-north | mystery-ep07-room-north.png 1448×1086 | 27,456 | 1200×900 |
| mystery/ep07/room-east | mystery-ep07-room-east.png 1448×1086 | 31,466 | 1200×900 |
| mystery/ep07/room-south | mystery-ep07-room-south.png 1448×1086 | 27,438 | 1200×900 |
| mystery/ep07/room-west | mystery-ep07-room-west.png 1448×1086 | 27,688 | 1200×900 |
| mystery/ep07/cover | mystery-ep07-cover.png 1672×941 | 37,268 | 960×540 |
| mystery/ep07/ending-normal | mystery-ep07-ending-normal.png 1672×941 | 45,092 | 960×540 |
| mystery/ep07/ending-true | mystery-ep07-ending-true.png 1672×941 | 50,650 | 960×540 |
| mystery/ep08/room-north | mystery-ep08-room-north.png 1448×1086 | 30,144 | 1200×900 |
| mystery/ep08/room-east | mystery-ep08-room-east.png 1448×1086 | 43,814 | 1200×900 |
| mystery/ep08/room-south | mystery-ep08-room-south.png 1448×1086 | 34,530 | 1200×900 |
| mystery/ep08/room-west | mystery-ep08-room-west.png 1448×1086 | 33,958 | 1200×900 |
| mystery/ep08/cover | mystery-ep08-cover.png 1672×941 | 31,022 | 960×540 |
| mystery/ep08/ending-normal | mystery-ep08-ending-normal.png 1672×941 | 34,030 | 960×540 |
| mystery/ep08/ending-true | mystery-ep08-ending-true.png 1672×941 | 32,078 | 960×540 |
| mystery/ep09/room-north | mystery-ep09-room-north.png 1448×1086 | 34,108 | 1200×900 |
| mystery/ep09/room-east | mystery-ep09-room-east.png 1448×1086 | 38,772 | 1200×900 |
| mystery/ep09/room-south | mystery-ep09-room-south.png 1448×1086 | 36,910 | 1200×900 |
| mystery/ep09/room-west | mystery-ep09-room-west.png 1448×1086 | 37,404 | 1200×900 |
| mystery/ep09/cover | mystery-ep09-cover.png 1672×941 | 31,974 | 960×540 |
| mystery/ep09/ending-normal | mystery-ep09-ending-normal.png 1671×941 | 32,850 | 960×540 |
| mystery/ep09/ending-true | mystery-ep09-ending-true.png 1671×941 | 39,840 | 960×540 |
| mystery/ep10/room-north | mystery-ep10-room-north.png 1448×1086 | 36,280 | 1200×900 |
| mystery/ep10/room-east | mystery-ep10-room-east.png 1448×1086 | 32,786 | 1200×900 |
| mystery/ep10/room-south | mystery-ep10-room-south.png 1448×1086 | 30,580 | 1200×900 |
| mystery/ep10/room-west | mystery-ep10-room-west.png 1448×1086 | 29,034 | 1200×900 |
| mystery/ep10/cover | mystery-ep10-cover.png 1672×941 | 42,336 | 960×540 |
| mystery/ep10/ending-normal | mystery-ep10-ending-normal.png 1672×941 | 41,246 | 960×540 |
| mystery/ep10/ending-true | mystery-ep10-ending-true.png 1671×941 | 43,014 | 960×540 |
| mystery/ep11/room-north | mystery-ep11-room-north.png 1448×1086 | 30,650 | 1200×900 |
| mystery/ep11/room-east | mystery-ep11-room-east.png 1448×1086 | 40,394 | 1200×900 |
| mystery/ep11/room-south | mystery-ep11-room-south.png 1448×1086 | 31,872 | 1200×900 |
| mystery/ep11/room-west | mystery-ep11-room-west.png 1448×1086 | 28,722 | 1200×900 |
| mystery/ep11/cover | mystery-ep11-cover.png 1672×941 | 29,820 | 960×540 |
| mystery/ep11/ending-normal | mystery-ep11-ending-normal.png 1672×941 | 61,040 | 960×540 |
| mystery/ep11/ending-true | mystery-ep11-ending-true.png 1672×941 | 48,998 | 960×540 |
| mystery/ep12/room-north | mystery-ep12-room-north.png 1448×1086 | 60,114 | 1200×900 |
| mystery/ep12/room-east | mystery-ep12-room-east.png 1448×1086 | 62,464 | 1200×900 |
| mystery/ep12/room-south | mystery-ep12-room-south.png 1448×1086 | 62,278 | 1200×900 |
| mystery/ep12/room-west | mystery-ep12-room-west.png 1448×1086 | 58,436 | 1200×900 |
| mystery/ep12/cover | mystery-ep12-cover.png 1672×941 | 54,410 | 960×540 |
| mystery/ep12/ending-normal | mystery-ep12-ending-normal.png 1672×941 | 65,038 | 960×540 |
| mystery/ep12/ending-true | mystery-ep12-ending-true.png 1672×941 | 45,546 | 960×540 |
| mystery/people/danchu | mystery-person-danchu.png 1254×1254 | 8,016 | 192×192 |
| mystery/people/guest | mystery-person-guest.png 1254×1254 | 8,346 | 192×192 |
| mystery/people/photo_owner | mystery-person-photo-owner.png 1254×1254 | 9,534 | 192×192 |
| mystery/people/bakery_owner | mystery-person-bakery-owner.png 1254×1254 | 9,640 | 192×192 |
| mystery/people/old_viewer | mystery-person-old-viewer.png 1254×1254 | 10,204 | 192×192 |
| mystery/people/stationer | mystery-person-stationer.png 1254×1254 | 9,420 | 192×192 |
| mystery/people/laundry_owner | mystery-person-laundry-owner.png 1254×1254 | 8,906 | 192×192 |
| mystery/people/laundry_daughter | mystery-person-laundry-daughter.png 1254×1254 | 9,068 | 192×192 |
| mystery/howto/step-1 | mystery-howto-1.png 1448×1086 | 9,832 | 640×480 |
| mystery/howto/step-2 | mystery-howto-2.png 1448×1086 | 10,898 | 640×480 |
| mystery/howto/step-3 | mystery-howto-3.png 1448×1086 | 9,050 | 640×480 |
| mystery/howto/step-4 | mystery-howto-4.png 1448×1086 | 7,568 | 640×480 |
| mystery/howto/step-5 | mystery-howto-5.png 1448×1086 | 5,458 | 640×480 |

## 마라탕의 무게는? 그림

- `public/malatang/` 75장은 사용자가 2026-12-04에 제공한 이미지다. 사용자가 [이미지 프롬프트](malatang-image-prompts.md)로 이미지 생성기에서 만들어 `incoming/malatang/`에 원본 PNG 23장과, 재료판·아이콘판을 게임 ID별로 자른 WebP를 올렸다. 지인용 비공개 서비스 전용이다.
- `scripts/prepare-malatang-art.py`가 자른 WebP를 읽어 알파 24 이하의 옅은 잡티를 지우고 WebP(RGB quality 85, 알파 무손실)로 줄인다. 그릇·뚜껑 덮은 그릇·저울은 화면에서 위치를 맞춰 재료와 숫자를 올리므로 원래 1024 틀 그대로 480으로만 줄이고, 나머지는 투명 여백을 자르고 정사각형 가운데에 둔다(홈 아이콘은 18% 여백).

| 묶음 | 장 수 | 원본(자른 WebP) 바이트 합 | 배포 바이트 합 | 크기 |
| --- | ---: | ---: | ---: | --- |
| tile | 1 | 70,334 | 9,478 | 210x210 |
| result-win | 1 | 120,608 | 21,744 | 240x240 |
| result-pay | 1 | 95,652 | 16,348 | 240x240 |
| void | 1 | 53,826 | 11,062 | 240x240 |
| ingredients | 53 | 1,305,724 | 333,168 | 128x128 |
| events | 5 | 86,668 | 28,726 | 128x128 |
| hints | 2 | 103,864 | 20,732 | 160x160 |
| eat | 8 | 643,568 | 114,532 | 240x240 |
| bowl | 1 | 85,686 | 27,446 | 480x480 |
| bowl-covered | 1 | 72,252 | 25,024 | 480x480 |
| scale | 1 | 83,722 | 29,080 | 480x480 |

```bash
python3 scripts/prepare-malatang-art.py incoming/malatang
```

## 예굼탐정단 시즌 3 (EP.13~18)

2026-12-14에 기존 두 시즌의 그림과 화면 구성을 참고해 내장 이미지 생성 도구로 새 원본 PNG 12장을 제작했다. [시즌 3 그림 프롬프트](mystery-season3-image-prompts.md)에 원본별 제작 지시와 장면 순서를 기록했다. 인물 초상과 조사 방법 그림은 앞 시즌 파일을 계속 쓴다.

| 원본 | 장면 순서 | 가장자리를 자른 한 장면 | 배포 크기 | 장수 | 배포 바이트 합 |
| --- | --- | --- | --- | ---: | ---: |
| `room13.png`~`room18.png` · 1448×1086 | 윗줄 북·동, 아랫줄 남·서 | 712×534 | 1200×900 | 24 | 1,789,992 |
| `wide13.png`~`wide18.png` · 965×1629 | 위부터 표지·일반 엔딩·트루 엔딩 | 944×531 | 960×540 | 18 | 1,024,066 |

`public/mystery/ep13/`부터 `ep18/`까지 편마다 WebP 7장, 총 42장(2,814,058바이트)이다. 원본 PNG에서 장면 사이의 경계를 잘라 낸 뒤 Lanczos 보간으로 앞 시즌과 같은 크기에 맞췄다. 원본 한 장면보다 크게 내보냈으므로 실제 묘사의 세밀함에는 원본 해상도의 한계가 있다. 조사 영역은 기존 구도에 맞춘 비율을 그대로 쓴다.

저장소 루트에서 FFmpeg의 `ffprobe`와 `ffmpeg`로 원본 크기를 확인하고 분할·확대한다. libwebp의 `cwebp`로 방은 품질 86, 표지와 엔딩은 품질 84로 한 번씩 인코딩한다.

```sh
sh scripts/prepare-mystery-s3.sh ../generated_images/mystery-s3
```

재생 버튼과 선택 듣기의 소리는 `public/mystery/audio/`의 ElevenLabs 효과음을 이어 붙여 들려준다. 출처와 변환 방법은 [게임 음원 출처](sound-sources.md)에 있다. 모든 조사에 글로 읽을 수 있는 설명이 함께 있다.

## 금고 털기 (2026-12-14)

`public/vault/`의 일반·황금·잠긴 금고와 너구리의 두 표정은 Codex 내장 이미지 생성 도구로 만든 투명 PNG를 WebP로 변환했다. 목록 아이콘은 웃는 너구리를 축소했다. [그림별 프롬프트와 해상도](vault-image-prompts.md)에 원본과 변환 내역을 기록했다.

배경음악 〈살금살금 예굼은행〉과 효과음 7개는 ElevenLabs로 생성했다. [게임 음원 출처](sound-sources.md)에 용도와 편집 방법을 기록했다.
