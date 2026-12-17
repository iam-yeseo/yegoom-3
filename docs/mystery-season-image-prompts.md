# 예굼탐정단 EP.02~06 — 이미지 프롬프트

> 41장을 모두 2026-12-01에 받아서 반영했습니다([출처 기록](asset-provenance.md)).

> ⚠️ **뒤쪽은 스포일러입니다.** 이 문서도 [EP.01 프롬프트](mystery-image-prompts.md)처럼 두 부분으로 나뉩니다.
>
> - **A 묶음**: 게임을 켜면 바로 보이는 것만 그립니다(새 인물 여섯 명, 편마다 표지 1장과 방 네 방향). 플레이 전에 만들어도 됩니다.
> - **B 묶음**: 편마다 결말 그림 2장입니다. **직접 플레이할 사람은 읽지도 만들지도 마세요.** 클리어한 뒤에 만들거나 다른 사람에게 맡깁니다.
>
> 그림이 없어도 게임은 돌아갑니다. 방은 이름표가 붙은 상자로, 표지와 결말은 코드로 그린 임시 그림으로 나옵니다. 다만 **EP.02~06은 그 편의 A 묶음(표지 + 방 4장)이 들어온 뒤에 공개**하도록 잠가 두었습니다. B 묶음은 나중에 채워도 됩니다.

EP.01 때와 같은 방법입니다. **EP.01 그림을 만든 대화창에서 이어서** 보내면 그림체가 맞습니다. 새 대화라면 EP.01의 방 그림 한 장(`public/mystery/ep01/room-north.webp`)을 첨부하고 EP.01 문서의 "0. 그림체 맞추기"를 먼저 보내세요. 프롬프트는 영어입니다(코드 블록 안의 글만 복사).

## 받을 그림

| 묶음 | 파일 이름 | 장수 | 모양 |
| --- | --- | --- | --- |
| A · 인물 | `mystery-person-naru.png` 등 6장 | 6 | 정사각형, 투명 배경, 가슴 위까지 |
| A · 표지 | `mystery-epNN-cover.png` | 편마다 1 | 가로로 긴 그림, 꽉 찬 배경 (가운데를 16:9로 잘라 씀) |
| A · 방 | `mystery-epNN-room-north.png`, `-east`, `-south`, `-west` | 편마다 4 | **4:3** 가로 그림, 꽉 찬 배경 |
| B · 결말 | `mystery-epNN-ending-normal.png`, `mystery-epNN-ending-true.png` | 편마다 2 | 가로로 긴 그림, 꽉 찬 배경 |

`NN`은 02~06입니다. 모두 합쳐 인물 6 + 편마다 7장 × 5편 = **41장**입니다. 가방 아이콘과 확대 그림은 받지 않습니다(코드로 그립니다).

### 꼭 지킬 것

- **모든 그림에 글자·숫자·기호를 넣지 않습니다.** 시계, 화면, 표, 메모, 라벨, 자물쇠의 내용은 게임이 코드로 정확하게 그려서 올립니다. 그림에 엉뚱한 시각이나 글자가 들어가면 문제를 푸는 사람이 헷갈리므로, 해당 면은 전부 **빈칸**으로 받습니다.
- **방 그림은 벽마다 물건이 정확히 세 개**입니다(왼쪽·가운데·오른쪽). 누를 수 있는 자리가 그 셋이라, 물건이 겹치거나 빠지거나 더 그려지면 다시 받아야 합니다.
- 한 편의 방 네 장은 **같은 대화에서 연달아** 만듭니다. 벽·바닥·조명·카메라 높이가 같아야 합니다.
- **인물은 여섯 명 모두 똑같이 밝고 친근한 표정**이어야 합니다. 한 명만 눈을 피하거나 땀을 흘리게 나오면 다시 받으세요.
- 받은 그림은 표의 파일 이름으로 저장해서 주세요. 자르기, 변환, 화면에 맞춰 끼우는 일은 제가 합니다.

---

# A 묶음 — 플레이 전에 만들어도 되는 그림

## 인물 여섯 명

EP.01의 세 명(복숭아색 햄스터, 라벤더색 강아지, 민트색 곰)과 한 무리로 보여야 합니다. 여섯 장을 연달아 보내세요.

### 나루 — `mystery-person-naru.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby SKY-BLUE penguin with a round white belly, shiny dot eyes and a calm, friendly smile. It wears a small navy station cap (plain, no badge) and holds a tiny blank cream clipboard against its chest with one flipper. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 소라 — `mystery-person-sora.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby CREAM-YELLOW cat with small pointed ears, shiny dot eyes and a relaxed, friendly smile. It wears a mint store apron (plain, no logo) and holds a small paper cup with a little steam in one paw. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 산타 — `mystery-person-santa.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby CORAL fox with a fluffy cream muzzle, small pointed ears, shiny dot eyes and a cheerful, friendly open smile. It wears a small cream workshop cap and has a short pencil tucked behind one ear. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 토리 — `mystery-person-tori.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby HONEY-BROWN squirrel with round cheeks, a big fluffy tail peeking behind, shiny dot eyes and a bright, friendly smile. It hugs a roll of plain coral ribbon against its chest with both paws. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 여울 — `mystery-person-yeoul.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby PALE-PINK rabbit with long soft ears, small round glasses, shiny dot eyes and a gentle, friendly smile. It holds a small closed cream notebook against its chest with one paw. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

### 가온 — `mystery-person-gaon.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character, in exactly the same style, size and framing as the earlier peach hamster, lavender puppy and mint bear cub portraits: a chubby GREY-BLUE owl with big round eyes, small ear tufts and a warm, friendly smile. It wears a plain cream lanyard with a blank badge around its neck. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

## EP.02 마지막 지하철

### 표지 — `mystery-ep02-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). The inside of a small cozy subway car late at night, in deep navy and warm amber tones. Through the windows: a dark blue night with soft blurred lights. In the center, one empty coral seat glows softly under a warm ceiling lamp, and a small plain cream parcel tag hangs from the handrail beside it. A chunky toy magnifying glass with a honey-gold rim floats in front, tilted, looking at the empty seat. A few soft golden sparkles drift in the air. Mood: gentle, curious, cozy mystery, nothing scary. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep02-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of the inside of a small cozy subway car parked at a station late at night, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): warm cream wall panels, a row of dark navy night windows near the top showing only soft blurred station lights, a honey-colored floor with a dark rubber strip along the wall, coral seat cushions, brushed pale-grey metal handrails, warm amber ceiling light, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a closed double sliding train door in pale grey metal with two tall rounded windows showing the dark navy night; just to its right, a small grey control box with a closed plain cover.
2. Center: a wall-mounted information screen in a dark rounded frame, switched on and softly glowing pale cream, completely BLANK.
3. Right third: a small clear wall holder with one upright cream card in it; the card is completely BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep02-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream wall panels, a row of dark navy night windows near the top showing only soft blurred station lights, a honey-colored floor with a dark rubber strip along the wall, coral seat cushions, brushed pale-grey metal handrails, warm amber ceiling light, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a wall-mounted digital clock: a wide dark rounded box whose display is a plain softly glowing pale cream rectangle, completely BLANK (no digits).
2. Center: a clipboard hanging from a hook with one sheet of cream paper on it; the paper is completely BLANK.
3. Right third: a chunky wall terminal in soft slate grey with a BLANK pale screen on top and a plain recessed tray below it (no keys, no digits).

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep02-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream wall panels, a row of dark navy night windows near the top showing only soft blurred station lights, a honey-colored floor with a dark rubber strip along the wall, coral seat cushions, brushed pale-grey metal handrails, warm amber ceiling light, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: one empty coral train seat with a pale-grey handrail beside it; a small plain cream loop tag hangs from the handrail, BLANK.
2. Center: a cork notice board in a dark frame with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (sky blue, lavender, peach, from left to right) on cream; no faces, no writing.
3. Right third: a coral two-seat train bench with a clearly visible narrow dark gap between its two seat cushions; nothing on the seat.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep02-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream wall panels, a row of dark navy night windows near the top showing only soft blurred station lights, a honey-colored floor with a dark rubber strip along the wall, coral seat cushions, brushed pale-grey metal handrails, warm amber ceiling light, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a tall crew storage cabinet in soft slate grey with six small closed doors in two columns, each with a tiny round knob; the doors are plain (no labels, no digits).
2. Center: one sheet of cream paper stuck to the wall with a strip of coral tape; the paper is completely BLANK.
3. Right third: a small dark wooden wall shelf holding one cream paper slip propped upright; the slip is completely BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.03 새벽 3시의 편의점

### 표지 — `mystery-ep03-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A tiny cozy convenience store at night seen from inside, in cream and soft mint tones, with the dark blue night outside the glass. In the center, on a pale wooden counter, a single cup of soup steams gently next to a small plain cream parcel box with a BLANK label. A chunky toy magnifying glass with a honey-gold rim floats in front, tilted, looking at the blank label. One empty round stool stands nearby. Mood: gentle, curious, cozy mystery, nothing scary. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep03-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a tiny cozy convenience store in the quiet hours before dawn, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): smooth cream walls, a pale mint stripe running along the top of the wall, a honey-cream tiled floor, pale wooden shelves and counters, soft creamy ceiling light, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a glass entrance door with a pale wooden frame showing the dark blue night outside; just to its right, a small grey control box with a closed plain cover.
2. Center: a chunky parcel locker in soft slate grey standing on the floor, its single door standing open, completely EMPTY inside.
3. Right third: a round wall clock with a dark brown rim and a completely BLANK cream face (no hands, no numbers, no marks); under it a plain BLANK cream sign plate.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep03-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: smooth cream walls, a pale mint stripe running along the top of the wall, a honey-cream tiled floor, pale wooden shelves and counters, soft creamy ceiling light, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a pale wooden checkout counter; on its top one long narrow cream receipt slip lying flat, completely BLANK.
2. Center: a pale wooden display shelf holding exactly four things in a row: a small milk carton, a wrapped triangle sandwich, a cup of instant soup and a bottle of water; under each one a small BLANK cream price tag.
3. Right third: a low pale wooden counter with one wide closed drawer; on the drawer front a small chunky four-wheel combination padlock whose wheels are plain blank metal.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep03-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: smooth cream walls, a pale mint stripe running along the top of the wall, a honey-cream tiled floor, pale wooden shelves and counters, soft creamy ceiling light, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a narrow pale wooden eating counter fixed to the wall with one round stool; on the counter one cup of soup with a little steam.
2. Center: a cork notice board in a dark frame with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (cream yellow, mint, sky blue, from left to right) on cream; no faces, no writing.
3. Right third: a small pale wooden box with a row of narrow slots on top, standing on a little shelf; the slots are empty.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep03-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: smooth cream walls, a pale mint stripe running along the top of the wall, a honey-cream tiled floor, pale wooden shelves and counters, soft creamy ceiling light, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a tall staff cabinet in soft slate grey with one closed door and a small round handle; plain, no labels.
2. Center: a small pale wooden table with a flat cream board lying on it, framed by a thin dark rim; the board is EMPTY and BLANK.
3. Right third: a chunky counter terminal in soft slate grey with a BLANK pale screen and a small flat tray in front of it (no keys, no digits).

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.04 산타의 비밀 작업실

### 표지 — `mystery-ep04-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy gift-wrapping workshop in golden afternoon light. In the center, on a pale wooden sorting table, six small pastel gift boxes with ribbon bows stand in a row, each with a small BLANK cream label tag. A chunky toy magnifying glass with a honey-gold rim floats in front, tilted, looking at one of the blank tags. Ribbon rolls and paper in the soft-focus background. Mood: gentle, curious, cozy mystery, nothing scary. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep04-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a cozy little gift-wrapping workshop in the early afternoon, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): warm cream walls with a honey-wood rail at shoulder height, honey wooden floor planks, pale wooden worktables, rolls of coral and mint ribbon as small accents, golden daylight coming from the upper left, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a closed pale wooden door with a small round honey-gold doorknob; just to its right, a small grey control box with a closed plain cover.
2. Center: one large sheet of cream paper pinned to the wall with two coral pushpins; the paper is completely BLANK.
3. Right third: a pale wooden sorting table with exactly three small gift boxes standing in a row with space between them: one honey-yellow, one lavender, one coral, each tied with a cream ribbon; the boxes are plain (no tags, no marks).

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep04-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls with a honey-wood rail at shoulder height, honey wooden floor planks, pale wooden worktables, rolls of coral and mint ribbon as small accents, golden daylight coming from the upper left, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a chunky label printer in soft slate grey on a small table, with a closed hinged cover on top and a tiny keyhole on the cover; no screen, no buttons.
2. Center: one sheet of cream paper stuck to the wall with a strip of mint tape; the paper is completely BLANK.
3. Right third: a chunky coral toolbox standing on a low stool, closed, with a small three-wheel combination padlock on its front whose wheels are plain blank metal; one small BLANK cream note stuck on the lid.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep04-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls with a honey-wood rail at shoulder height, honey wooden floor planks, pale wooden worktables, rolls of coral and mint ribbon as small accents, golden daylight coming from the upper left, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a cork notice board in a dark frame with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (coral, honey brown, lavender, from left to right) on cream; no faces, no writing.
2. Center: a small wooden stand holding one plain cream name tag with a coral cord; the name tag is completely BLANK.
3. Right third: a pale wooden craft workbench with a clean empty top and one small desk lamp at its left end.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep04-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls with a honey-wood rail at shoulder height, honey wooden floor planks, pale wooden worktables, rolls of coral and mint ribbon as small accents, golden daylight coming from the upper left, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a wooden peg rail on the wall with exactly three things hanging from pegs: a round metal ring hook, a small golden bell and a coral sock; under each peg a small BLANK cream label.
2. Center: a pale wooden storage shelf with a few pastel folders standing upright and one cream folder lying flat on top; all plain, no labels.
3. Right third: a small cork board with one cream card pinned to it; the card is completely BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.05 404호의 비밀

### 표지 — `mystery-ep05-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A small quiet records room in late-afternoon golden light with soft floating dust sparkles. In the center, a dark wooden desk with an open register book whose pages are BLANK, and beside it one empty wooden chair turned slightly toward the viewer. A chunky toy magnifying glass with a honey-gold rim floats in front, tilted, looking at the blank page. A few plain archive boxes in the soft-focus background. Calm, gentle, not spooky. Mood: gentle, curious, cozy mystery, nothing scary. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep05-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small quiet records room that is no longer in use, in the late afternoon, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): warm cream walls slightly faded, a honey-wood baseboard, honey wooden floor planks, dark chocolate-brown wooden furniture, late-afternoon golden light slanting in from the upper left with a few soft floating dust sparkles, soft shadows, calm and peaceful (not spooky).

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a closed dark wooden door with a small round honey-gold doorknob; just to its right, a small grey control box with a closed plain cover that has one narrow horizontal slot in it.
2. Center: a plain cream sign plate hanging on the wall from a short cord; the sign is completely BLANK.
3. Right third: a dark wooden board on the wall with exactly three empty card slots side by side, like small shallow pockets; the slots are empty and unmarked.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep05-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls slightly faded, a honey-wood baseboard, honey wooden floor planks, dark chocolate-brown wooden furniture, late-afternoon golden light slanting in from the upper left with a few soft floating dust sparkles, soft shadows, calm and peaceful (not spooky).

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a dark wooden desk with an open register book lying on it; both pages are completely BLANK.
2. Center: a cream file folder standing upright in a small wooden holder on a low shelf, with one cream card clipped to its front; the card is completely BLANK.
3. Right third: a small dark wooden cabinet with one closed drawer and a small round keyhole; one BLANK cream tag hangs from the handle.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep05-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls slightly faded, a honey-wood baseboard, honey wooden floor planks, dark chocolate-brown wooden furniture, late-afternoon golden light slanting in from the upper left with a few soft floating dust sparkles, soft shadows, calm and peaceful (not spooky).

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a framed photo in a dark wooden frame showing a few tiny simple round mascot friends side by side as small pastel blobs with dot eyes; along the bottom of the photo a plain cream strip covers one line, BLANK.
2. Center: a cork notice board in a dark frame with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (pale pink, grey blue, peach, from left to right) on cream; no faces, no writing.
3. Right third: one empty dark wooden chair standing by itself under a square window with soft golden light; nothing on the chair.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep05-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: warm cream walls slightly faded, a honey-wood baseboard, honey wooden floor planks, dark chocolate-brown wooden furniture, late-afternoon golden light slanting in from the upper left with a few soft floating dust sparkles, soft shadows, calm and peaceful (not spooky).

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a low dark wooden shelf with exactly three plain cardboard archive boxes with lids standing side by side with space between them, one cream, one pale mint, one pale coral; each has a small BLANK label holder on its front.
2. Center: a small clear wall holder with one upright cream card in it; the card is completely BLANK.
3. Right third: a small dark wooden wall shelf with a plain BLANK cream sign plate standing on it.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.06 예굼증권 대소동

### 표지 — `mystery-ep06-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A small cozy event preparation room early in the morning. In the center, a big rounded display board glows soft pale blue and is completely BLANK. In front of it, a pale wooden desk with an open ledger book with BLANK pages. A chunky toy magnifying glass with a honey-gold rim floats in front, tilted, looking at the blank board. Warm morning light is just beginning to come in from one side. Mood: gentle, curious, cozy mystery, nothing scary. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

방 네 장은 연달아 보내세요.

### 방 북쪽 — `mystery-ep06-room-north.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). ONE WALL of a small cozy event preparation room with a big display board, early in the morning, seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image. 4:3 landscape.

The room (keep this identical in every picture of this room): smooth cream walls, a pale lavender stripe running along the top of the wall, a honey-cream floor, pale wooden desks, soft blue glow from screens mixed with warm morning light from the upper left, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a big wall-mounted display board in a dark rounded frame, switched on and softly glowing pale blue, completely BLANK.
2. Center: a chunky control panel in soft slate grey on a short stand, with exactly three large round plain buttons in a vertical column (cream colored, unlit, no marks).
3. Right third: a plain cream sign plate on a small stand; the sign is completely BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 동쪽 — `mystery-ep06-room-east.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: smooth cream walls, a pale lavender stripe running along the top of the wall, a honey-cream floor, pale wooden desks, soft blue glow from screens mixed with warm morning light from the upper left, soft shadows.

This is the EAST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a clipboard standing upright on a small easel with one sheet of cream paper on it; the paper is completely BLANK.
2. Center: a pale wooden desk with a large open ledger book lying on it; both pages are completely BLANK.
3. Right third: a chunky desktop terminal in soft slate grey on a small table, with a BLANK softly glowing pale screen and a plain flat base (no keys, no digits).

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 남쪽 — `mystery-ep06-room-south.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: smooth cream walls, a pale lavender stripe running along the top of the wall, a honey-cream floor, pale wooden desks, soft blue glow from screens mixed with warm morning light from the upper left, soft shadows.

This is the SOUTH wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a cork notice board in a dark frame with three small portrait cards pinned in a neat row; each card shows only a plain colored circle (grey blue, pale pink, honey brown, from left to right) on cream; no faces, no writing.
2. Center: an open-top cream archive file box on a low table with a few plain pastel folders standing in it; no labels.
3. Right third: a chunky toy cassette-style player in soft coral on a small table, with two big round plain buttons and a small BLANK display window.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 방 서쪽 — `mystery-ep06-room-west.png`

```
Cute 3D clay toy render, landscape illustration, full-bleed (no transparency). The SAME room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter, 4:3 landscape. Same room details: smooth cream walls, a pale lavender stripe running along the top of the wall, a honey-cream floor, pale wooden desks, soft blue glow from screens mixed with warm morning light from the upper left, soft shadows.

This is the WEST wall. Place exactly these three things and nothing else, side by side at about the same height in the middle band of the picture, evenly spaced with clear empty wall between them:
1. Left third: a cork board in a dark frame with exactly three cream cards pinned in a row; the cards are completely BLANK.
2. Center: one sheet of cream paper stuck to the wall with a strip of lavender tape; the paper is completely BLANK.
3. Right third: a pale wooden display shelf showing exactly six small plain things in two rows of three: a ticket, a small card, a coupon, a name tag on a cord, a little notebook and an envelope; all plain and BLANK.

None of the three things may overlap or touch. Leave the outer 6% on the left and right edges free of anything important. Nothing on the floor, no extra props, no people. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

---

# B 묶음 — 스포일러 (플레이할 사람은 여기서 멈추세요)

<br><br><br><br><br><br><br><br><br><br><br><br>

편마다 결말 그림 두 장입니다. 그 편의 방 그림을 만든 대화에서 이어서 보내면 방 모양이 맞습니다. 다른 대화라면 그 편의 방 그림 한 장을 첨부하세요.

## EP.02 마지막 지하철 — 결말

### 엔딩 1 — `mystery-ep02-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same subway car as the room pictures, the sliding door now OPEN with warm platform light pouring in. In the foreground a small plain cream parcel box tied with coral string rests on a cream cushion on the seat, a blank tag attached. Near the door, a chubby sky-blue penguin mascot in a small navy station cap (the same as the portrait) holds a blank clipboard and salutes with a friendly smile. Calm, tidy, "handed over safely" mood. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep02-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same subway car at night, quiet and warm. One empty coral seat in the center is lit by a soft golden pool of light from the ceiling lamp, as if kept for someone; an opened cream envelope and a small unfolded BLANK letter rest on it. Through the windows the navy night has a few gentle warm lights. Tender, welcoming mood, nobody in the picture. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.03 새벽 3시의 편의점 — 결말

### 엔딩 1 — `mystery-ep03-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same convenience store as the room pictures. On the counter in the foreground, the small cream parcel box now sits neatly on a tray with its blank tag, ready to be picked up. Behind the counter, a chubby cream-yellow cat mascot in a mint store apron (the same as the portrait) holds a blank clipboard and smiles warmly. The night outside the glass door is starting to turn pale blue. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep03-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same convenience store, very quiet. At the little eating counter, one cup of soup steams gently in front of one empty stool that has been pulled out slightly, as if waiting for a guest. A small torn coupon half lies beside the cup, BLANK. Outside the glass the first pale light of dawn. Tender, welcoming mood, nobody in the picture. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.04 산타의 비밀 작업실 — 결말

### 엔딩 1 — `mystery-ep04-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same workshop as the room pictures, the door now OPEN with bright daylight coming in. In the foreground six small pastel gift boxes stand in a tidy row on the sorting table, each with a neat BLANK cream label. A chubby coral fox mascot in a small workshop cap and a honey-brown squirrel mascot with a ribbon roll (the same as the portraits) give each other a relieved thumbs-up. Tidy, "all sorted" mood. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep04-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same workshop in soft golden light. In the center, two small mascot paws gently hold out a plain cream name tag on a coral cord toward the viewer; the name tag is completely BLANK, waiting to be filled in. Behind it, softly out of focus, the craft workbench and ribbon rolls. Tender, welcoming mood. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.05 404호의 비밀 — 결말

### 엔딩 1 — `mystery-ep05-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same records room as the room pictures, the door now OPEN with warm light coming in. In the foreground a sealed cream document envelope with a strip of coral tape across its flap rests on the desk next to the open blank register book. A chubby pale-pink rabbit mascot with round glasses (the same as the portrait) holds a notebook and nods with a gentle smile. Calm, "kept safe" mood. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep05-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same records room in soft golden late-afternoon light. In the center, the empty wooden chair now faces the OPEN door, through which warm light pours in, as if the seat is being kept for someone who may come back. An opened envelope and an unfolded BLANK letter rest on the chair. Tender, hopeful mood, nobody in the picture. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## EP.06 예굼증권 대소동 — 결말

### 엔딩 1 — `mystery-ep06-ending-normal.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same event preparation room as the room pictures, now in bright warm morning light. The big display board glows a happy warm cream with a row of six small plain golden dots on it (no digits, no text). In front of it a chubby grey-blue owl mascot with a lanyard and a pale-pink rabbit mascot with round glasses (the same as the portraits) look up at the board, relieved and smiling. Soft pastel confetti drifts down. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

### 엔딩 2 — `mystery-ep06-ending-true.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same event preparation room in warm morning light, the big display board softly glowing cream behind. In the foreground several mascot friends from the portraits stand in a loose, friendly half-circle, and one of them pulls out an empty chair with a plain BLANK name tag on a coral cord resting on its seat, offering it toward the viewer. Warm, welcoming, "there is a place for you" mood. Keep the main subject in the middle of the picture. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

---

## 그림을 받은 뒤 할 일 (개발 메모)

2026-12-01에 받은 41장은 아래대로 처리했다. 그림을 다시 받으면 같은 순서로 한다.

- `python3 scripts/prepare-mystery-art.py --season <폴더>`로 `public/mystery/epNN/`(방 `room-*.webp`, 표지 `cover.webp`, 결말 `ending-*.webp`)와 `public/mystery/people/`(새 인물)로 변환한다. 하위 폴더(A·B)에 나뉘어 있어도 된다. 방 그림은 4:3이 아니면 거부한다.
- 경로는 `src/mystery/art.tsx`의 `MYSTERY_ART`에 있다(편 폴더와 인물 `naru`·`sora`·`santa`·`tori`·`yeoul`·`gaon`).
- 그림이 바뀌면 `src/mystery/episodes/epNN.public.ts`의 `BOXES`(조사 지점 좌표, 그림에 대한 %)를 실제 물건 위치로 다시 잰다. 벽마다 물건 순서는 이 문서의 1·2·3번 순서와 같다.
- 공개 여부는 `MYSTERY_RULES.released`(여섯 편 모두 켬). 출처는 `docs/asset-provenance.md`.
- 새 인물 여섯 명의 생김새(하늘색 펭귄, 크림색 고양이, 코랄색 여우, 꿀색 다람쥐, 연분홍 토끼, 회청색 부엉이)는 이 문서에서 새로 정한 임시안이다. 기존 캐릭터 8종과는 연결하지 않았다.
