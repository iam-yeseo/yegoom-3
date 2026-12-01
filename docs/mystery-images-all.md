# 예굼탐정단 — 필요한 그림 전체 정리 (튜토리얼 · EP.01~12)

> **2026-12-02: 시즌 2·튜토리얼 56장을 모두 받아 반영했다**(기준 그림은 참고용이라 게임에 넣지 않았다). 출처는 [asset-provenance.md](asset-provenance.md).

> 2026-12-01 정리. 이 문서 하나로 지금까지 받은 그림과 앞으로 받을 그림을 모두 확인한다. EP.01·EP.02~06의 원래 프롬프트는 [EP.01](mystery-image-prompts.md) · [EP.02~06](mystery-season-image-prompts.md)에 그대로 있다.

> ⚠️ **맨 아래 D 묶음(시즌 2 결말 그림)은 스포일러**다. 직접 플레이할 사람은 읽지도 만들지도 않는다.

## 한눈에 보기

| 묶음 | 내용 | 장수 | 상태 |
| --- | --- | --- | --- |
| 시즌 1 (EP.01~06) | 표지·방·결말·인물·아이템·홈 타일 | 57 | **모두 받음** (2026-11-30, 2026-12-01) |
| 튜토리얼 (조사 방법) | 처음 하는 사람에게 보여 줄 그림 5장 | 5 | **받음** (2026-12-02) |
| 시즌 2 인물 | 단추·손님 등 새 인물 8명 | 8 | **받음** (2026-12-02) |
| 시즌 2 표지·방 (EP.07~12) | 편마다 표지 1 + 방 4 | 30 | **받음** (2026-12-02) · 여섯 편 공개 |
| 시즌 2 결말 (EP.07~12) | 편마다 결말 2 | 12 | **받음** (2026-12-02) · 스포일러 |
| 시즌 2 기준 그림 | 토끼 인형·수레 모양 맞추기용 | 1 | 받음 · 게임에는 안 들어감 |

**새로 받을 그림은 필수 50장(인물 8 + 표지·방 30 + 결말 12), 선택 6장(튜토리얼 5 + 기준 그림 1)**이다.

그림이 없어도 게임은 돌아간다. 방은 이름표가 붙은 상자로, 표지·결말·인물은 코드로 그린 임시 그림으로 나온다. 편은 시즌 1 때처럼 **그 편의 표지 + 방 4장이 들어온 뒤에 공개**한다(시즌 2는 2026-12-02에 모두 들어와 공개).

### 꼭 지킬 것 (시즌 1과 같음)

- **모든 그림에 글자·숫자·기호를 넣지 않는다.** 사진 속 장면, 표, 포스터, 카드, 라벨의 내용은 게임이 글로 보여 준다. 해당 면은 **빈칸**으로 받는다. 특히 바느질 자국, 매듭 수, 달의 홈, 검표 구멍 모양처럼 **추리에 쓰는 생김새는 그림에 그리지 않는다**(그림과 글이 어긋나면 문제가 틀어진다).
- **방 그림은 벽마다 물건이 정확히 세 개**(왼쪽·가운데·오른쪽)다. 순서는 아래 프롬프트의 1·2·3번과 같다. 겹치거나 빠지거나 더 그려지면 다시 받는다.
- 한 편의 방 네 장은 **같은 대화에서 연달아** 만든다. 벽·바닥·조명·카메라 높이가 같아야 한다.
- 그림체는 시즌 1과 같다. **EP.01~06 그림을 만든 대화창에서 이어서** 보내거나, 새 대화라면 `public/mystery/ep01/room-north.webp` 한 장을 첨부하고 [EP.01 문서](mystery-image-prompts.md)의 “0. 그림체 맞추기”를 먼저 보낸다. 프롬프트는 영어다(코드 블록 안의 글만 복사).
- 받은 그림은 표의 파일 이름(PNG)으로 저장해서 준다. 자르기·변환·좌표 맞추기는 개발 쪽에서 한다.

---

# A. 시즌 1 (EP.01~06) — 받은 그림 현황

새로 받을 것은 없다. 다시 그리고 싶을 때만 원래 문서의 프롬프트를 쓴다(파일 이름·조건이 같아야 좌표가 맞는다).

| 편 | 들어간 그림 | 위치 | 원래 프롬프트 |
| --- | --- | --- | --- |
| 공통 | 홈 **혼자 하기** 타일 1 | `public/mystery/tile.webp` | [EP.01 문서](mystery-image-prompts.md) 2번 |
| EP.01 사라진 황금 쿠지 | 표지 1 · 방 4 · 결말 2 · 인물 3(모모·보리·두두) · 가방 아이템 5 | `public/mystery/ep01/` | [EP.01 문서](mystery-image-prompts.md) 1~16번 |
| EP.02~06 | 편마다 표지 1 · 방 4 · 결말 2 (35장) | `public/mystery/ep02/` ~ `ep06/` | [EP.02~06 문서](mystery-season-image-prompts.md) |
| 시즌 1 새 인물 | 나루·소라·산타·토리·여울·가온 6 | `public/mystery/people/` | [EP.02~06 문서](mystery-season-image-prompts.md) 인물 절 |

합계 57장(EP.01 16장은 타일 포함, EP.02~06 41장). 기획서에 있던 확대 그림(`detail-*`)·새 아이템 아이콘 11종·하루 프로필은 **받지 않기로 했다**(조사 창의 표·메모와 가방 아이콘은 코드로 그린다). 시즌 1 갤러리 ‘함께 찍은 사진’도 지금은 코드로 그린 카드다.

---

# B. 튜토리얼 — 조사 방법 그림 5장 (선택)

EP.01을 처음 시작할 때 나오는 **‘조사 방법’ 안내**와 시즌 목록 아래 **‘게임 방법’**의 각 줄 옆에 작은 그림으로 붙어 있다(`HOW_TO_ART`, `src/mystery/art.tsx`). 스포일러 없음.

| 번호 | 파일 이름 | 붙일 안내 문장 | 모양 |
| --- | --- | --- | --- |
| T1 | `mystery-howto-1.png` | 화면 속 물건을 누르면 조사해요. | 4:3 가로, 꽉 찬 크림색 배경 |
| T2 | `mystery-howto-2.png` | 좌우 버튼으로 방의 네 방향을 둘러봐요. | 4:3 가로, 꽉 찬 크림색 배경 |
| T3 | `mystery-howto-3.png` | 가방에서 아이템을 골라 쓰고 싶은 대상을 눌러요. | 4:3 가로, 꽉 찬 크림색 배경 |
| T4 | `mystery-howto-4.png` | 모은 기록과 진술은 수첩에서 다시 읽어요. | 4:3 가로, 꽉 찬 크림색 배경 |
| T5 | `mystery-howto-5.png` | 막히면 힌트를 열어요. 세 단계로 조금씩 알려 줘요. | 4:3 가로, 꽉 찬 크림색 배경 |

작게(640×480) 줄여 쓰므로 물건 하나만 크고 단순하게 그린다. 손가락 모양은 사람 손 대신 둥근 코랄색 점토 포인터로 통일한다.

### T1 누르면 조사 — `mystery-howto-1.png`

```
Cute 3D clay toy render, 4:3 landscape illustration, full-bleed soft cream background (no transparency), like a small instruction card. A small cozy toy room wall with three objects (a little clock, a drawer, a plant); the middle drawer has a soft glowing outline, and a chunky round coral clay fingertip-shaped pointer touches it, with three small golden sparkles. Simple, clear, centered. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### T2 네 방향 둘러보기 — `mystery-howto-2.png`

```
Cute 3D clay toy render, 4:3 landscape illustration, full-bleed soft cream background (no transparency), like a small instruction card. A tiny square toy room seen from above at an angle, with four different colored walls, and two soft coral curved arrow shapes circling around it (left and right). Simple, clear, centered. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### T3 가방에서 꺼내 쓰기 — `mystery-howto-3.png`

```
Cute 3D clay toy render, 4:3 landscape illustration, full-bleed soft cream background (no transparency), like a small instruction card. An open small coral satchel bag with a little golden key floating out of it toward a small closed wooden box with a keyhole, connected by a soft dotted sparkle trail. Simple, clear, centered. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### T4 수첩 다시 읽기 — `mystery-howto-4.png`

```
Cute 3D clay toy render, 4:3 landscape illustration, full-bleed soft cream background (no transparency), like a small instruction card. An open cream notebook with plain BLANK pages, two small BLANK paper slips clipped to it and three tiny colored circle stickers on the cover edge. Simple, clear, centered. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### T5 막히면 힌트 — `mystery-howto-5.png`

```
Cute 3D clay toy render, 4:3 landscape illustration, full-bleed soft cream background (no transparency), like a small instruction card. A chunky round clay light bulb glowing warm yellow, with three small round steps below it lighting up one after another from left to right. Simple, clear, centered. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

---

# C. 시즌 2 (EP.07~12) — 플레이 전에 만들어도 되는 그림

## 받을 그림

| 묶음 | 파일 이름 | 장수 | 모양 |
| --- | --- | --- | --- |
| 인물 | `mystery-person-danchu.png` 등 8장 | 8 | 정사각형, 투명 배경, 가슴 위까지 |
| 표지 | `mystery-epNN-cover.png` | 편마다 1 | 가로로 긴 그림, 꽉 찬 배경 (가운데를 16:9로 잘라 씀) |
| 방 | `mystery-epNN-room-north.png`, `-east`, `-south`, `-west` | 편마다 4 | **4:3** 가로 그림, 꽉 찬 배경 |
| 기준 그림 (선택) | `mystery-s2-reference.png` | 1 | 가로 그림. 게임에는 쓰지 않고 그림체 맞추기에만 씀 |

`NN`은 07~12다.

## 인물 여덟 명

기존 캐릭터(햄스터·강아지·곰·펭귄·고양이·여우·다람쥐·토끼·부엉이)와 같은 무리로 보여야 한다. 동물은 겹치지 않게 새로 정한 **임시안**이니 바꾸고 싶으면 바꿔도 된다. 모두 똑같이 밝고 친근한 표정이어야 하고, 소매 자수·바느질처럼 추리에 쓰는 무늬는 넣지 않는다.

| 인물 | 파일 이름 | 나오는 편 | 임시 생김새 |
| --- | --- | --- | --- |
| 단추 | `mystery-person-danchu.png` | 시장 인형극 단장. EP.07~12 전부 | BUTTER-YELLOW duckling with a small navy beret |
| 손님 | `mystery-person-guest.png` | EP.06 끝에서 처음 온 손님. EP.07·12 | SAGE-GREEN frog with a small cream knit cap |
| 사진관 주인 | `mystery-person-photo-owner.png` | EP.07·11 | CARAMEL otter with round cheeks |
| 빵집 주인 | `mystery-person-bakery-owner.png` | EP.08·11·12 | CREAM-WHITE sheep with a fluffy woolly head |
| 옛 관객 | `mystery-person-old-viewer.png` | EP.08 | DOVE-GREY koala with tiny round reading glasses |
| 문방구 주인 | `mystery-person-stationer.png` | EP.09 | BLUSH-PINK piglet with round glasses |
| 세탁소 주인(어머니) | `mystery-person-laundry-owner.png` | EP.10·11 | WARM-BEIGE alpaca with a fluffy topknot |
| 세탁소 딸 | `mystery-person-laundry-daughter.png` | EP.10 | a smaller chubby LIGHT-CREAM alpaca (clearly the daughter of a beige alpaca) with a fluffy topknot and one small coral hair clip |

### 단추 — `mystery-person-danchu.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby BUTTER-YELLOW duckling with a small navy beret, a soft coral scarf, shiny dot eyes and a bright, eager smile. It holds a plain closed cream script folder against its chest with one wing. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 손님 — `mystery-person-guest.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby SAGE-GREEN frog with a small cream knit cap, shiny dot eyes and a shy but friendly smile. It holds a small plain cream paper strip (BLANK) in both hands. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 사진관 주인 — `mystery-person-photo-owner.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby CARAMEL otter with round cheeks, shiny dot eyes and a calm, friendly smile, wearing a plain dark work apron. It holds a small boxy cream toy camera (no logo) against its chest. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 빵집 주인 — `mystery-person-bakery-owner.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby CREAM-WHITE sheep with a fluffy woolly head, a small white baker's hat, shiny dot eyes and a warm, friendly smile. It hugs one round golden loaf of bread. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 옛 관객 — `mystery-person-old-viewer.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby DOVE-GREY koala with tiny round reading glasses, shiny dot eyes and a gentle, nostalgic, friendly smile. It wears a soft knitted cardigan. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 문방구 주인 — `mystery-person-stationer.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby BLUSH-PINK piglet with round glasses, shiny dot eyes and a cheerful, friendly smile. It wears a plain mint sleeve cover on one arm and holds a small stack of BLANK cream paper slips. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 세탁소 주인(어머니) — `mystery-person-laundry-owner.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby WARM-BEIGE alpaca with a fluffy topknot, shiny dot eyes and a kind, friendly smile, wearing a plain sky-blue apron. It holds a neatly folded plain towel. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 세탁소 딸 — `mystery-person-laundry-daughter.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a smaller chubby LIGHT-CREAM alpaca (clearly the daughter of a beige alpaca) with a fluffy topknot and one small coral hair clip, shiny dot eyes and a lively, friendly smile. It holds a small plain sketchbook, closed. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

## 기준 그림 (선택) — `mystery-s2-reference.png`

시즌 2 내내 나오는 **흰 토끼 손인형**과 **작은 수레 무대**의 모양을 먼저 정해 두는 그림이다. 표지·결말을 만들 때 이 그림을 같이 첨부하면 모양이 덜 흔들린다.

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A simple character reference sheet on a plain cream background, two subjects side by side. Left: a small white rabbit glove puppet with long soft ears and a tiny navy vest, shown from the front and from the side. Right: a small wooden puppet cart stage with two wheels with black rubber tires, a little striped curtain and a folded paper roof with one round window, shown from the front and from the side. No labels. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.07 네 번째 컷의 손님

### 표지 — `mystery-ep07-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy little market photo studio in warm afternoon light. In the center a long vertical four-frame photo strip lies on a small round table; all four frames are plain softly glowing cream, BLANK, and only the bottom frame has a tiny golden sparkle at its middle. A chunky toy magnifying glass with a honey-gold rim leans over that last frame. Behind, out of focus, a window shows a market alley. Mood: curious, warm, cozy mystery, nothing scary. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep07-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small cozy market photo studio in the afternoon, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): soft cream walls with a thin wooden wainscot, a honey-colored wooden floor, two round softbox lamps glowing warm white near the ceiling corners, a small potted plant here and there, warm afternoon light, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a tall vertical four-frame photo strip in a thin wooden frame on a small easel; all four frames are plain cream, completely BLANK.
2. Center: a boxy vintage studio camera on a wooden tripod, facing the viewer, with a round dark lens and a small round shutter button on top.
3. Right third: a small wooden print counter with a chunky cream photo printer and two plain cream paper envelopes lying beside it.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep07-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: soft cream walls with a thin wooden wainscot, a honey-colored wooden floor, two round softbox lamps glowing warm white near the ceiling corners, a small potted plant here and there, warm afternoon light, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a window with a wooden frame; through it, across a narrow market alley, a small puppet-theater window with a little striped curtain, a small BLANK stand-up sign board on its left and an empty wooden ledge on its right.
2. Center: a cork board with three small cream cards pinned in a row, each card with a tiny plain fabric swatch clipped to it (no stitches visible); the cards are BLANK.
3. Right third: a small light table glowing pale cream, with one sheet of plain translucent tracing paper on it, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep07-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: soft cream walls with a thin wooden wainscot, a honey-colored wooden floor, two round softbox lamps glowing warm white near the ceiling corners, a small potted plant here and there, warm afternoon light, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: two small round wooden photo stools side by side with a little gap between them, in front of a plain warm-grey backdrop.
2. Center: a tall three-panel folding wooden screen standing open, with three small brass latches on its edge; its panels are plain honey wood, no reflections shown.
3. Right third: a plain dark work apron hanging from a wooden wall hook.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep07-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: soft cream walls with a thin wooden wainscot, a honey-colored wooden floor, two round softbox lamps glowing warm white near the ceiling corners, a small potted plant here and there, warm afternoon light, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a cork notice board with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (sage green, mint, caramel, from left to right) on cream; no faces, no writing.
2. Center: a small wooden lectern with a closed plain cream notebook on it.
3. Right third: a small square pass-through hatch in the wall with a wooden sill, and beside it a little wall rack holding three plain cream envelopes, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.08 달이 뜨지 않는 무대

### 표지 — `mystery-ep08-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy puppet-theater workshop. On a wooden workbench stands a small toy stage with three layered paper-forest cut-outs (a tree, a curling vine, a fern), each with a round hole; above the forest hangs an empty little hook with no moon on it. A small white rabbit glove puppet peeks from the side, looking up at the empty hook. A chunky toy magnifying glass with a honey-gold rim floats in front. Mood: playful, curious, cozy mystery. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep08-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small cozy puppet-theater workshop, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): warm butter-cream walls, a long low wooden workbench running along every wall, a honey-colored wooden floor, strings of tiny warm bulbs near the ceiling, paper offcuts in pastel colors, soft daylight, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: an old framed theater poster with softly faded edges; its picture area is a plain faded cream, completely BLANK.
2. Center: a small wooden rack holding three flat paper cut-out boards upright: a tree silhouette, a curling vine silhouette and a fern silhouette, each with one round hole near its top; plain pastel colors.
3. Right third: a small wooden stand holding one upright cream card, completely BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep08-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm butter-cream walls, a long low wooden workbench running along every wall, a honey-colored wooden floor, strings of tiny warm bulbs near the ceiling, paper offcuts in pastel colors, soft daylight, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a wide window; through it, a market alley with three different round things far away: a scalloped round flower-shop awning ornament, a round wall clock on a theater wall, and a round bakery sign with a plain cream face.
2. Center: a toy brass binocular on a small tripod, pointing at the window.
3. Right third: a small light box glowing pale cream with one plain translucent circle sheet lying on it, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep08-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm butter-cream walls, a long low wooden workbench running along every wall, a honey-colored wooden floor, strings of tiny warm bulbs near the ceiling, paper offcuts in pastel colors, soft daylight, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: the front of a small wooden peep-show stage box with one low round viewing hole near the bottom and a thin painted guide line higher up.
2. Center: a round wooden turntable base on the bench with three small notch stops around its rim.
3. Right third: a cork notice board with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (butter yellow, cream white, dove grey, from left to right) on cream; no faces, no writing.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep08-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm butter-cream walls, a long low wooden workbench running along every wall, a honey-colored wooden floor, strings of tiny warm bulbs near the ceiling, paper offcuts in pastel colors, soft daylight, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: an open wooden prop box with three shaped slots inside, a small rabbit pouch and a folded paper roof; nothing that looks like a moon.
2. Center: a small folding wooden step stool, closed.
3. Right third: an open sketchbook on a small stand; both pages plain cream, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.09 표 한 장으로 세 번 입장

### 표지 — `mystery-ep09-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy market stationery shop counter. Three small cream paper ticket pieces lie side by side on a wooden cutting mat, their torn edges almost touching, each piece plain and BLANK, a pencil resting next to them. A flat paper envelope lies open behind them. A chunky toy magnifying glass with a honey-gold rim hovers over the gap between the pieces. Mood: curious, gentle, cozy mystery. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep09-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small cozy market stationery shop, seen behind its cutting counter, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): mint-green walls with wooden shelves of colorful paper rolls, a honey-colored wooden floor, a warm pendant lamp, small jars of pencils, soft afternoon light, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a flat plain cream paper envelope lying on the counter, BLANK.
2. Center: a small wooden tray holding three small cream paper pieces side by side, plain and BLANK, with torn edges.
3. Right third: a flat light box glowing soft cream.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep09-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: mint-green walls with wooden shelves of colorful paper rolls, a honey-colored wooden floor, a warm pendant lamp, small jars of pencils, soft afternoon light, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a small glass display case holding one long folded cream sample ticket, BLANK.
2. Center: a plain cream chart card on the wall with three chunky hole punchers hanging on hooks below it; the card is BLANK.
3. Right third: a small desk magnifier lamp with a round lens over an empty mat.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep09-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: mint-green walls with wooden shelves of colorful paper rolls, a honey-colored wooden floor, a warm pendant lamp, small jars of pencils, soft afternoon light, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a cork notice board with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (blush pink, lavender, butter yellow, from left to right) on cream; no faces, no writing.
2. Center: an opened paper envelope standing on the counter with a small inner pocket visible, empty-looking.
3. Right third: a small round desk lamp glowing warm white.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep09-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: mint-green walls with wooden shelves of colorful paper rolls, a honey-colored wooden floor, a warm pendant lamp, small jars of pencils, soft afternoon light, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a small spinning postcard rack holding three plain cream postcards, BLANK.
2. Center: a small toy letterpress printing machine in soft coral with a round handle.
3. Right third: a small framed sign on the wall with a plain cream face, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.10 커튼 세 벌을 빤 날

### 표지 — `mystery-ep10-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy market laundry shop. Three long folded cloths hang on a wooden rail: a deep navy one, a soft blue-green one and a brick-red one, plain. Beside them a small old window with a low line and three wooden clothes pegs. A chunky toy magnifying glass with a honey-gold rim floats near the window. Gentle steam, warm light. Mood: tender, curious, cozy mystery. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep10-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small cozy market laundry shop, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): pale sky-blue walls, a white tiled lower wall, a honey-colored wooden floor, a warm ceiling lamp, neat stacks of folded towels on shelves, gentle steam, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a small old wooden window with a low cord stretched across its lower part and three wooden clothes pegs on the cord; outside, a soft blurred alley.
2. Center: a small wooden frame stand on a table with a little crank handle at its side, empty.
3. Right third: a small cork board with one plain cream card pinned to it, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep10-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: pale sky-blue walls, a white tiled lower wall, a honey-colored wooden floor, a warm ceiling lamp, neat stacks of folded towels on shelves, gentle steam, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a wooden rail with three folded cloths hanging: deep navy with tiny star dots, soft blue-green with simple reed stripes, and brick red with a simple brick pattern.
2. Center: a cream tag board with three small plain tags hanging on it, BLANK.
3. Right third: a laundry sorting table with three empty wicker baskets in a row.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep10-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: pale sky-blue walls, a white tiled lower wall, a honey-colored wooden floor, a warm ceiling lamp, neat stacks of folded towels on shelves, gentle steam, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a cork notice board with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (warm beige, light cream, butter yellow, from left to right) on cream; no faces, no writing.
2. Center: a small framed old photograph whose picture is a plain softly faded cream, BLANK.
3. Right third: a small framed child's drawing paper, plain cream, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep10-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: pale sky-blue walls, a white tiled lower wall, a honey-colored wooden floor, a warm ceiling lamp, neat stacks of folded towels on shelves, gentle steam, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a photo print hanging from a small drying line with a wooden peg, plain and BLANK.
2. Center: a small board with three plain fabric sleeve cuffs pinned in a row (cream, pale yellow, pale green), no embroidery.
3. Right third: a soft blue-green cloth pouch hanging on a hook with three tiny embroidered fish silhouettes in a row on its front.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.11 한쪽 바퀴의 서명

### 표지 — `mystery-ep11-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy photo studio work table at dusk. Three square photographs lie side by side, each plain softly glowing cream, BLANK, and below them a toy wooden cart wheel with a rubber tire rests on the table. A chunky toy magnifying glass with a honey-gold rim hovers over the wheel. Soft amber and gentle red safelight. Mood: curious, nostalgic, cozy mystery. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep11-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of the darkroom work corner of a small cozy market photo studio at dusk, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): warm cream walls with a thin wooden wainscot, a honey-colored wooden floor, a soft red safelight glow mixed with warm amber lamp light, film strips drying on a line near the ceiling, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: an old framed theater poster with softly faded edges; its picture area is plain faded cream, completely BLANK.
2. Center: a small folding wooden A-frame sign standing closed, its faces plain cream, BLANK.
3. Right third: a small easel holding one photograph turned face down, showing only its plain cream back.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep11-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls with a thin wooden wainscot, a honey-colored wooden floor, a soft red safelight glow mixed with warm amber lamp light, film strips drying on a line near the ceiling, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: three square photographs pinned in a row on a cork strip, each plain softly glowing cream, BLANK.
2. Center: a big round magnifying lamp on an arm, bent over a small toy wooden cart wheel with a black rubber tire.
3. Right third: a small swatch board with three tiny awning samples: one with stripes, one with waves, one with round scallops.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep11-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls with a thin wooden wainscot, a honey-colored wooden floor, a soft red safelight glow mixed with warm amber lamp light, film strips drying on a line near the ceiling, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a shallow tray holding a loose pile of plain cream photo prints, BLANK.
2. Center: a long light table with an empty film strip holder of five frames, glowing cream.
3. Right third: a small wooden stand holding three plain cream postcards, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep11-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls with a thin wooden wainscot, a honey-colored wooden floor, a soft red safelight glow mixed with warm amber lamp light, film strips drying on a line near the ceiling, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a small photo propped against a tiny low wooden step stool; the photo is plain cream, BLANK.
2. Center: a folded sheet of wrapping paper lying on a small table.
3. Right third: a small wooden lectern with a closed plain cream notebook on it.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.12 달토끼가 집에 가는 길

### 표지 — `mystery-ep12-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A small market yard at golden hour. A little puppet cart stage with a paper roof and a round window stands in the middle; in front of it a row of tiny empty low stools for children. Far behind, across the alley, a round bakery sign glows softly. A small white rabbit puppet peeks from the stage. A chunky toy magnifying glass with a honey-gold rim floats near the front stools. Mood: hopeful, warm, cozy. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep12-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small open market yard set up for an evening puppet show, seen from inside the yard, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): low warm brick walls with ivy, a packed-earth ground with a few flat stepping stones, strings of warm bulbs overhead, an orange late-afternoon sky above the wall, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a big standing wooden poster board with a plain cream paper face, BLANK.
2. Center: a board on an easel with a plain cream map sheet showing only three soft pastel blocks, no lines of writing.
3. Right third: a big wooden lever on a short post, painted coral, with a round knob.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep12-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: low warm brick walls with ivy, a packed-earth ground with a few flat stepping stones, strings of warm bulbs overhead, an orange late-afternoon sky above the wall, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a toy viewfinder on a stand with two height marks (a tall post and a short post side by side).
2. Center: a small low table holding a tiny tabletop model of a cart and three tiny plain cream cards, BLANK.
3. Right third: a rope stretched low between two short stakes in front of a row of little stools, with one plain cream tag hanging from it, BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep12-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: low warm brick walls with ivy, a packed-earth ground with a few flat stepping stones, strings of warm bulbs overhead, an orange late-afternoon sky above the wall, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a small paper roof model with one round window, sitting on a round turntable base.
2. Center: a small poster on a little easel with a plain faded cream picture area, BLANK.
3. Right third: a cork notice board with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (butter yellow, sage green, cream white, from left to right) on cream; no faces, no writing.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep12-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: low warm brick walls with ivy, a packed-earth ground with a few flat stepping stones, strings of warm bulbs overhead, an orange late-afternoon sky above the wall, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a tiny paper house with a low window and a small wooden rabbit figure standing beside it, next to a tiny toy lamp.
2. Center: a small standing card on a stand, plain cream on both sides, BLANK.
3. Right third: a small wooden lectern with a closed plain cream notebook on it.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

---

# D. 시즌 2 결말 — 스포일러 (플레이할 사람은 여기서 멈추세요)

편마다 2장(엔딩 1·엔딩 2). 같은 편의 방 그림을 만든 대화에서 이어서 만든다. 가로로 긴 그림, 꽉 찬 배경.

## EP.07 네 번째 컷의 손님 — 결말

### 엔딩 1 — `mystery-ep07-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The same photo studio, warm late-afternoon light. A sage-green frog mascot holds two vertical four-frame photo strips overlapped against the window light so that the bottom frames line up, smiling, and waves toward the puppet-theater window across the alley, where a small rabbit glove puppet waves back. A mint bear cub mascot stands beside, holding a steamed bun in each paw. All photo frames are softly glowing cream, BLANK. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep07-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A narrow market alley outside a small puppet-theater window with a little striped curtain. A sage-green frog mascot slides a plain cream envelope under the window ledge; a small rabbit glove puppet hand reaches down to take it. Behind, a mint bear cub mascot has put down its steamed bun and is making a slightly late peace sign. Warm golden light, friendly, gentle. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.08 달이 뜨지 않는 무대 — 결말

### 엔딩 1 — `mystery-ep08-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The same puppet workshop. Seen from a low peephole, a round window formed by three layered paper-forest boards frames a glowing round bakery sign far behind, exactly like a full moon over the forest, and a small white rabbit puppet walks under it. A butter-yellow duckling mascot with a beret works the rabbit from behind, delighted. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep08-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The same puppet workshop. An open sketchbook rests beside the low peephole; a sage-green frog mascot sits low drawing in it, while a lavender puppy mascot stands tall behind and looks down at the drawing with a soft smile. The drawing pages show only a simple round pale moon shape, no writing. Warm, tender mood. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.09 표 한 장으로 세 번 입장 — 결말

### 엔딩 1 — `mystery-ep09-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The same stationery shop. On the counter a long folded paper ticket is opened panel by panel into a short path, its panels softly glowing cream and BLANK. A butter-yellow duckling mascot with a beret holds one end, delighted, and a blush-pink piglet mascot leans in to look. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep09-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The same stationery shop. An old postcard lies beside a new folded ticket. A sage-green frog mascot draws a little round bun on the back of the new ticket with a pencil, while a mint bear cub mascot presses the paper's corner down with one paw. All paper surfaces are plain cream with only a simple round bun doodle. Warm, playful. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.10 커튼 세 벌을 빤 날 — 결말

### 엔딩 1 — `mystery-ep10-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The laundry shop window seen from inside. A warm-beige alpaca mascot in a sky-blue apron pulls a loop at the side of a blue-green reed cloth hanging low across the window, and soft waves rise across the cloth like a stream; outside, a small white rabbit puppet steps across it, and a light-cream alpaca daughter claps from the other side of the window. Warm, joyful. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep10-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). Close-up of the blue-green stream cloth lifted slightly at the window, revealing a small embroidered fish in the middle. A warm-beige alpaca mother points at the fish and waves happily, and a light-cream alpaca daughter looks at it with surprised delight. Soft golden light. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.11 한쪽 바퀴의 서명 — 결말

### 엔딩 1 — `mystery-ep11-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy market alley at dusk. A single small wooden puppet cart with one stage on top stands in front of three shops in a row (striped awning, wavy awning, scalloped awning); a dotted path of soft golden light runs along the alley from the first shop to the last, and a few small mascot audience members walk after the cart. A butter-yellow duckling mascot with a beret unfolds a long paper path map, smiling. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep11-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). Inside the photo studio. A butter-yellow duckling mascot with a beret sits on a small low wooden step stool, holding a paper map and looking up toward the window, where a round bakery sign glows far away. A caramel otter mascot stands behind the counter smiling. Warm, gentle. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.12 달토끼가 집에 가는 길 — 결말

### 엔딩 1 — `mystery-ep12-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). An evening market yard full of friendly mascots. A little puppet cart stage with a paper roof window shows a glowing round bakery sign like a full moon, a white rabbit puppet stepping home beneath it. Everyone gathers for a group photo: a sage-green frog mascot holds a boxy camera, a mint bear cub mascot hands one steamed bun to a neighbor and makes a peace sign with its free paw, a small rabbit glove puppet makes a peace sign from the corner. Warm string lights, joyful. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep12-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The same market yard late at night, empty. The little puppet cart stage with its paper roof stands alone; a butter-yellow duckling mascot gently lays a small rabbit puppet down inside a tiny paper house. Across the alley, the round bakery sign is just being switched off, its glow fading. Quiet, tender, peaceful mood, no text. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

---

## 그림을 받은 뒤 할 일 (개발 메모)

- 시즌 2: `python3 scripts/prepare-mystery-art.py --season2 <폴더>` → `public/mystery/ep07/`~`ep12/`(방·표지·결말)와 `public/mystery/people/`(새 인물, 파일 이름의 `-`는 `_`로 바뀜: `photo_owner.webp` 등).
- 튜토리얼: `python3 scripts/prepare-mystery-art.py --howto <폴더>` → `public/mystery/howto/step-1.webp`~`step-5.webp`. 
- 경로는 `src/mystery/art.tsx`의 `MYSTERY_ART`(편 폴더 `ep07`~`ep12`, 새 인물 여덟 명)와 `HOW_TO_ART`에 있다. 파일 이름이 같으면 다시 받아도 고칠 것이 없다.
- 방 그림이 바뀌면 `src/mystery/episodes/epNN.public.ts`의 `BOXES`(벽마다 왼쪽·가운데·오른쪽 물건의 위치, 그림에 대한 %)를 다시 잰다.
- 그 편의 표지 + 방 4장이 들어오면 `shared/balance.ts`의 `MYSTERY_RULES.released`에서 그 편을 `true`로 바꾸고, 공지에 한 줄 더한다. 출처는 `docs/asset-provenance.md`에 적는다.
