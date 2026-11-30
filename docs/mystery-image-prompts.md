# 예굼탐정단 EP.01 — 이미지 프롬프트

> 1~16번을 모두 2026-11-30에 받아서 반영했습니다([출처 기록](asset-provenance.md)).

> ⚠️ **뒤쪽 절반은 스포일러입니다.** 이 문서는 두 부분으로 나뉩니다.
>
> - **A 묶음 (0~9번)**: 게임을 켜면 바로 보이는 것만 그립니다(표지, 타일, 방 네 방향, 인물 세 명). 플레이 전에 만들어도 됩니다.
> - **B 묶음 (10~16번)**: 게임 중에 얻는 물건과 결말 그림입니다. **직접 플레이할 사람은 읽지도 만들지도 마세요.** 클리어한 뒤에 만들거나 다른 사람에게 맡깁니다.
>
> B 묶음 그림이 없어도 게임은 돌아갑니다. 빈 자리는 코드로 그린 임시 그림이 대신 나옵니다. A 묶음만 넣고 공개한 뒤 B 묶음을 나중에 채워도 됩니다.

지피티에 순서대로 붙여 넣으세요. **한 대화창에서 0번부터 차례로** 만들면 그림체와 방 모양이 맞춰집니다. 프롬프트는 영어로 적었습니다(코드 블록 안의 글만 복사).

## 먼저 할 일

1. 새 대화를 열고, 기존 타일 그림 한 장(`public/freethrow/tile.webp`, 농구공 캐릭터)을 첨부해서 "0. 그림체 맞추기"를 먼저 보냅니다.
2. 그다음 1번부터 하나씩 보냅니다. 마음에 안 들면 "같은 그림체로 다시"라고 하면 됩니다.
3. **3~6번(방 네 방향)은 반드시 같은 대화에서 연달아** 만듭니다. 같은 방의 네 벽이라 벽지·바닥·조명·카메라 높이가 같아야 합니다. 어긋나면 "3번 그림과 같은 방, 같은 카메라로 다시"라고 하세요.
4. 받은 그림은 표의 파일 이름으로 저장해서 주세요. 자르기, 투명 여백 정리, WebP 변환, 화면에 맞춰 끼우는 일은 제가 합니다.

| 번호 | 파일 이름 | 쓰이는 곳 | 모양 | 꼭 지킬 것 |
| --- | --- | --- | --- | --- |
| 1 | `mystery-cover.png` | 게임 첫 화면의 표지 | 가로로 긴 그림, 꽉 찬 배경 | 가운데에 주제를 둠(위아래를 조금 잘라 16:9로 씀) |
| 2 | `mystery-tile.png` | 홈 **혼자 하기** 타일 아이콘 | 정사각형, 투명 배경 | 48px로 줄여도 알아볼 수 있게 단순하게 |
| 3 | `mystery-room-north.png` | 방의 북쪽 벽 | 가로로 긴 그림, 꽉 찬 배경 | 아래 "방 그림 공통 규칙" 전부 |
| 4 | `mystery-room-east.png` | 방의 동쪽 벽 | 〃 | 〃, 3번과 같은 방 |
| 5 | `mystery-room-south.png` | 방의 남쪽 벽 | 〃 | 〃, 3번과 같은 방 |
| 6 | `mystery-room-west.png` | 방의 서쪽 벽 | 〃 | 〃, 3번과 같은 방 |
| 7 | `mystery-suspect-momo.png` | 인물 카드 · 모모 | 정사각형, 투명 배경 | 얼굴이 크게, 가슴 위까지만 |
| 8 | `mystery-suspect-bori.png` | 인물 카드 · 보리 | 〃 | 〃 |
| 9 | `mystery-suspect-dudu.png` | 인물 카드 · 두두 | 〃 | 〃 |
| 10~14 | `mystery-item-*.png` | 가방 속 아이템 아이콘 5개 (B 묶음) | 정사각형, 투명 배경 | 물건 하나만, 그림자 없음 |
| 15~16 | `mystery-ending-*.png` | 결말 그림 2장 (B 묶음) | 가로로 긴 그림, 꽉 찬 배경 | 3~6번과 같은 방 |

**모든 그림에 글자·숫자·기호를 넣지 않습니다.** 시계의 바늘과 숫자, 메모의 글, 책등의 표시, 금고와 자물쇠의 숫자는 게임이 코드로 정확하게 그려서 올립니다. 그림에 엉뚱한 시각이나 글자가 들어가면 문제를 푸는 사람이 헷갈리므로, 해당 면은 **비워 달라고** 프롬프트에 적어 두었습니다. 받은 그림에 글자나 시곗바늘이 들어가 있으면 "글자와 바늘을 지우고 다시"라고 하세요.

### 방 그림 공통 규칙 (3~6번)

- 가로로 긴 그림(3:2로 나와도 됩니다). 게임에서는 가운데를 4:3으로 잘라 쓰므로 **왼쪽·오른쪽 끝 6%에는 중요한 물건을 두지 않습니다.**
- 벽 하나를 정면에서 본 그림입니다. 카메라는 사람 눈높이, 기울이지 않고, 네 장 모두 같은 높이와 같은 거리.
- 화면 아래 4분의 1쯤이 바닥입니다.
- 물건은 프롬프트에 적은 것만, 적은 자리에 둡니다. 누를 수 있는 물건의 자리가 정해져 있어서, 물건이 겹치거나 빠지면 다시 받아야 합니다.
- 바닥이나 가구 위에 프롬프트에 없는 작은 소품(열쇠, 종이, 손전등, 상자 등)을 흩어 놓지 않습니다.

---

# A 묶음 — 플레이 전에 만들어도 되는 그림

## 0. 그림체 맞추기

```
첨부한 농구공 캐릭터 그림의 그림체를 기억해 줘. 앞으로 "예굼탐정단"이라는 귀엽고 포근한 추리 방탈출 게임용 그림을 여러 장 부탁할 건데, 전부 이 그림체로 맞춰 줘.
- 귀여운 3D 클레이 장난감 렌더링, 둥글고 통통한 형태
- 부드럽고 살짝 광택 있는 재질
- 따뜻한 호박색(앰버) 저녁 조명, 크림색 벽과 짙은 갈색 나무 가구
- 따뜻한 파스텔 색감 (빨강은 코랄빛, 초록은 민트빛, 보라는 라벤더빛, 금색은 부드러운 꿀빛)
- 무섭거나 어두운 분위기 없음. 피, 무기, 깨진 물건 없음. 포근한 "코지 미스터리" 느낌
- 테두리 선 없음, 글자·숫자·기호·로고 없음
- 별도 말이 없으면 투명 배경 PNG
이해했으면 "준비됐어"라고만 대답해 줘.
```

## 1. 표지 — `mystery-cover.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed background (no transparency). A cozy little club room at dusk in deep warm brown and amber tones. In the center, an empty glass display case on a small wooden pedestal glows softly; inside it there is only an empty velvet cushion where something precious used to sit. In front of it floats a chunky toy magnifying glass with a honey-gold rim, tilted, looking at the empty cushion. A few soft golden sparkles drift in the air. Around the edges, out of focus: the corner of a coral sofa, a wooden desk, warm lamp light. Mood: gentle, curious, a little mysterious, never scary. Keep the display case and magnifying glass in the middle of the frame with generous empty space above and below. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no logos.
```

## 2. 홈 타일 — `mystery-tile.png`

1번 다음에 보냅니다.

```
Cute 3D clay toy render, square image, transparent background PNG. A single chunky toy magnifying glass with a thick honey-gold rim and a short dark-brown wooden handle, tilted at a jaunty angle, wearing a tiny brown detective cap on top of its rim. The lens is a soft pale cream-blue with one small white highlight. Nothing else in the picture: no face, no hands, no background, no shadow on the ground. Simple bold shapes that stay readable when shrunk to a tiny icon. Same style as before: rounded, soft slightly glossy clay, warm pastel colors, no outlines, no text, no letters, no numbers.
```

## 3. 방 북쪽 — `mystery-room-north.png`

여기서부터 6번까지는 같은 방입니다. 연달아 보내세요.

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). ONE WALL of a cozy little club room seen perfectly straight-on from eye level, like a toy diorama: one-point perspective, camera not tilted, the wall fills the frame, a strip of floor fills the bottom quarter of the image.

The room (keep this identical in every picture of this room): smooth warm cream walls, a low honey-wood baseboard, honey-colored wooden floor planks running left to right, dark chocolate-brown wooden furniture, warm amber evening lamp light coming from the upper left, soft shadows.

This is the NORTH wall. Place exactly these three things and nothing else:
1. Upper left (about one fifth in from the left edge, in the top third): a round wall clock with a dark brown rim and a completely BLANK cream face. No hands, no numbers, no tick marks at all, just a plain disc.
2. Center: a closed dark wooden door with two simple recessed panels and a small round honey-gold doorknob on its right side. Immediately to the right of the door, at doorknob height, a small grey metal control box with a closed hinged cover and a tiny keyhole on the cover. The cover is closed and plain: no buttons, no screen, no digits.
3. Right (about one fifth in from the right edge): a glass display case sitting on a dark wooden pedestal. The case is EMPTY: inside is only a small empty cream velvet cushion.

Keep clear empty wall between the three things so none of them overlap. Leave the outer 6% on the left and right edges free of anything important. No rugs, no boxes, no papers, no extra props. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## 4. 방 동쪽 — `mystery-room-east.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The SAME cozy club room as the previous picture, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter. Same smooth warm cream walls, same low honey-wood baseboard, same honey wooden floor planks, same dark chocolate-brown furniture, same warm amber evening light from the upper left.

This is the EAST wall. Place exactly these things and nothing else:
1. Upper right: a square window with a dark wooden frame divided into four panes, showing a soft dusky blue-violet evening sky. No curtains.
2. Center, spanning the middle 70% of the width: a long sturdy dark wooden writing desk with a thick top and one leg at each end. The space UNDER THE LEFT HALF of the desk is open and empty all the way to the floor, clearly visible and softly shadowed.
3. Under the RIGHT half of the desktop: one wide closed drawer with a small chunky four-wheel combination padlock on its front. The lock wheels are plain blank metal: no digits, no marks.
4. On the desktop, left of center: one sheet of cream note paper propped up at a slight angle so its face is visible. The paper is completely BLANK: no writing, no lines.
5. On the desktop at the far left: a small honey-yellow desk lamp, switched on, glowing softly.

Nothing on the floor. Nothing else on the desk. Leave the outer 6% on the left and right edges free of anything important. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## 5. 방 남쪽 — `mystery-room-south.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The SAME cozy club room as the previous pictures, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter. Same smooth warm cream walls, same low honey-wood baseboard, same honey wooden floor planks, same dark chocolate-brown furniture, same warm amber evening light from the upper left.

This is the SOUTH wall. Place exactly these things and nothing else:
1. Lower left, taking up a little under half of the width: a plump coral-colored two-seat sofa with rounded arms and two soft seat cushions, standing on short dark wooden feet.
2. Upper left, above the sofa: a framed photo in a dark wooden frame. The photo shows three tiny simple round mascot friends side by side, one peach-colored, one lavender-colored, one mint-colored, as small cute blobs with dot eyes. Directly under the frame, a small rectangular slip of cream paper is pinned to the wall. The slip is completely BLANK.
3. Upper right: a cork notice board with a dark wooden frame. Pinned on it in a neat row are three small portrait cards. Each card shows only a plain colored circle (peach, lavender, mint, in that order from left to right) on a cream card. No faces, no writing.
4. Lower right: one leafy green potted plant in a dark brown pot.

Nothing on the sofa, nothing on the floor. Leave clear wall between the things so none of them overlap. Leave the outer 6% on the left and right edges free of anything important. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## 6. 방 서쪽 — `mystery-room-west.png`

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The SAME cozy club room as the previous pictures, same camera: one wall seen perfectly straight-on from eye level, same camera height and distance, floor filling the bottom quarter. Same smooth warm cream walls, same low honey-wood baseboard, same honey wooden floor planks, same dark chocolate-brown furniture, same warm amber evening light from the upper left.

This is the WEST wall. Place exactly these things and nothing else:
1. Left third: a tall dark wooden bookshelf with three shelves, standing on the floor. On the TOP shelf stand exactly three thick books side by side with a little space between them: one honey-yellow, one lavender, one coral. Their spines are plain and BLANK: no titles, no symbols, no labels. The two lower shelves hold a few thinner pastel books and nothing else.
2. Upper center: one sheet of cream paper pinned to the wall with a single coral pushpin. The paper is completely BLANK.
3. Lower right: a heavy chunky toy safe in soft slate grey, standing on the floor, closed. Its door has one large round dial and a short handle. The dial and the door are plain: no digits, no marks, no stickers, no symbols.

Nothing on the floor in front of the safe or the bookshelf. Leave clear wall between the three things so none of them overlap. Leave the outer 6% on the left and right edges free of anything important. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols, no logos.
```

## 7. 인물 — 모모 — `mystery-suspect-momo.png`

7~9번은 세 명이 한 무리로 보여야 합니다. 연달아 보내세요. **세 명 모두 똑같이 밝고 친근한 표정**이어야 합니다. 누가 수상해 보이면 추리가 그림에서 풀려 버리니, 한 명만 눈을 피하거나 땀을 흘리게 나오면 다시 받으세요.

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait of a small round mascot character: a chubby PEACH-colored hamster with soft round cheeks, tiny round ears, shiny dot eyes and a bright, earnest, friendly smile. It wears a small coral neckerchief and holds a tiny blank cream clipboard against its chest with one paw (the clipboard is blank: no writing). Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

## 8. 인물 — 보리 — `mystery-suspect-bori.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait in exactly the same style, size and framing as the peach hamster: a chubby LAVENDER-colored puppy with soft floppy ears, shiny dot eyes and a cheerful, friendly open smile. It wears a small cream work apron and holds a roll of plain masking tape in one paw. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

## 9. 인물 — 두두 — `mystery-suspect-dudu.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A head-and-shoulders portrait in exactly the same style, size and framing as the peach hamster and the lavender puppy: a chubby MINT-colored bear cub with small round ears, shiny dot eyes and a proud, relaxed grin, with a few cookie crumbs on its cheek. It hugs one round chocolate-chip cookie against its chest with both paws. Facing the viewer, centered, the face fills most of the frame. Rounded chubby shapes, soft slightly glossy clay material, warm amber light, no outlines, no text, no letters, no numbers, no background, no ground shadow.
```

---

# B 묶음 — 스포일러 (플레이할 사람은 여기서 멈추세요)

<br><br><br><br><br><br><br><br><br><br><br><br>

아래는 게임 중에 얻는 물건 다섯 개와 결말 그림 두 장입니다. 파일 이름만 봐도 내용이 드러나므로, 직접 플레이할 사람은 클리어한 뒤에 만드세요.

| 번호 | 파일 이름 | 쓰이는 곳 |
| --- | --- | --- |
| 10 | `mystery-item-battery.png` | 가방 · 배터리 |
| 11 | `mystery-item-uv-off.png` | 가방 · UV 손전등 (꺼짐) |
| 12 | `mystery-item-uv-on.png` | 가방 · UV 손전등 (켜짐) |
| 13 | `mystery-item-key.png` | 가방 · 비상키 |
| 14 | `mystery-item-kuji.png` | 가방 · 황금 쿠지 |
| 15 | `mystery-ending-normal.png` | 일반 탈출 결말 |
| 16 | `mystery-ending-true.png` | 트루 탈출 결말 |

10~14번은 **같은 크기, 같은 각도**로 보이도록 연달아 만듭니다. 11번과 12번은 **같은 손전등**이어야 합니다.

## 10. 아이템 — 배터리 — `mystery-item-battery.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A single chunky toy AA battery lying at a slight diagonal: mint-green body with a cream band around the middle and a small honey-gold cap at one end. Nothing printed on it: no plus or minus signs, no letters, no numbers. One object only, centered, filling about 70% of the frame, no hands, no background, no ground shadow. Rounded chubby shapes, soft slightly glossy clay material, warm light, no outlines, no text.
```

## 11. 아이템 — UV 손전등 (꺼짐) — `mystery-item-uv-off.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A single chunky toy flashlight lying at a slight diagonal, pointing to the upper right: short fat lavender-purple body, a wider dark grey head, a dull dark lens that is clearly switched OFF, and one small round grey button on the body. One object only, centered, filling about 70% of the frame, no light beam, no hands, no background, no ground shadow. Rounded chubby shapes, soft slightly glossy clay material, warm light, no outlines, no text, no letters, no numbers, no symbols.
```

## 12. 아이템 — UV 손전등 (켜짐) — `mystery-item-uv-on.png`

11번 바로 다음에 보냅니다.

```
Cute 3D clay toy render, square image, transparent background PNG. The SAME chunky toy flashlight as the previous picture, same angle and same size (short fat lavender-purple body, wider dark grey head), but now switched ON: the lens glows bright violet, a short soft violet cone of light spreads from it toward the upper right corner, and the small round button glows mint green. One object only, centered, no hands, no background, no ground shadow. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols.
```

## 13. 아이템 — 비상키 — `mystery-item-key.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A single small chunky toy key lying at a slight diagonal: honey-gold, with a round ring-shaped head and two simple square teeth. A short loop of coral string ties a small rounded cream paper tag to the key. The tag is completely BLANK. One object only, centered, filling about 70% of the frame, no hands, no background, no ground shadow. Rounded chubby shapes, soft slightly glossy clay material, warm light, no outlines, no text, no letters, no numbers, no symbols.
```

## 14. 아이템 — 황금 쿠지 — `mystery-item-kuji.png`

```
Cute 3D clay toy render, square image, transparent background PNG. A single thick, slightly puffy golden lottery ticket tilted a little, like a chunky toy card: warm honey-gold with softly rounded corners, a row of tiny perforation dots along one short edge, and one raised cream five-pointed star in the middle. A few tiny golden sparkles around it. Nothing written on it: no letters, no numbers. One object only, centered, filling about 70% of the frame, no hands, no background, no ground shadow. Rounded chubby shapes, soft slightly glossy clay material, warm light, no outlines, no text.
```

## 15. 결말 — 일반 탈출 — `mystery-ending-normal.png`

3~6번 방 그림을 만든 대화에서 이어서 보내면 방 모양이 맞습니다. 다른 대화라면 3번 그림을 첨부하세요.

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same cozy club room as the room pictures: warm cream walls, honey wooden floor, dark chocolate-brown furniture, warm amber evening light. The dark wooden door in the middle of the wall now stands OPEN, with bright warm light pouring in through the doorway. In the foreground, slightly left of center, the thick honey-gold lottery ticket with a cream star (the same one as the item picture) rests safely on a small cream velvet cushion, sparkling. On the right, near the door, the chubby lavender puppy mascot from the portrait (cream work apron) stands half turned away, looking up at the ceiling and whistling innocently, with a short coral ribbon trailing from behind its back. Mood: relieved and cozy, with one small unanswered question. Keep the ticket and the puppy in the middle band of the image with empty space above and below. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols.
```

## 16. 결말 — 트루 탈출 — `mystery-ending-true.png`

15번 바로 다음에 보냅니다.

```
Cute 3D clay toy render, wide landscape illustration, full-bleed (no transparency). The same cozy club room and the same open door with warm light as the previous picture, now a happy surprise party. In the center, a chunky cream gift box tied with a big coral ribbon bow stands open, and the thick honey-gold lottery ticket with a cream star peeks out of it, sparkling. Around the box the three mascot friends from the portraits celebrate: the peach hamster cheering with both paws up, the mint bear cub happily holding a cookie, and the lavender puppy in front, blushing with a shy, sheepish smile and one paw behind its head. Soft pastel confetti and a short string of pastel paper bunting in the air. Mood: warm, funny, everyone delighted. Keep the gift box and the three friends in the middle band of the image with empty space above and below. Rounded chubby shapes, soft slightly glossy clay material, no outlines, no text, no letters, no numbers, no symbols.
```

---

## 그림을 받은 뒤 할 일 (개발 메모)

2026-11-30에 받은 16장은 아래대로 처리했다. 그림을 다시 받으면 같은 순서로 한다.

- `python3 scripts/prepare-mystery-art.py <폴더>`로 WebP를 만든다. 방 그림은 4:3이어야 하고(받은 그림이 4:3이라 자르지 않았다), 표지와 엔딩은 16:9로 자른다.
- 방 그림이 바뀌면 실제 물건 위치에 맞춰 `src/mystery/episodes/ep01.public.ts`의 핫스팟 좌표 12개와 시계 위치(`clock`의 `cx`·`cy`·`r`)를 다시 잰다. 북쪽 그림의 빈 시계 면 위에 코드로 그린 눈금과 바늘이 겹쳐진다.
- 경로는 `src/mystery/art.tsx`의 `MYSTERY_ART`에 있다. 홈 타일은 `/mystery/tile.webp`.
- 출처는 `docs/asset-provenance.md`에 기록한다.
- 기획안(§7)의 확대 이미지 4종(`detail-*`)은 이번 목록에서 뺐다. 조사 창의 내용은 전부 코드로 그리고 있어서 지금은 쓸 자리가 없다.
- 인물 세 명의 생김새(복숭아색 햄스터, 라벤더색 강아지, 민트색 곰)는 이 문서에서 새로 정한 임시안이다. 기존 캐릭터 8종과는 연결하지 않았다.
