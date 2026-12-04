# 마라탕의 무게는? — 이미지 프롬프트

> 아직 받지 않았습니다. 받기 전까지는 재료를 이모지로, 홈 아이콘을 임시 그림으로 보여 줍니다.

지피티에 순서대로 붙여 넣으세요. **한 대화창에서 0번부터 차례로** 만들면 그림체가 맞춰집니다.

화면 흐름(그림이 쓰이는 곳): 재료 칸을 눌러 빨간 국물 그릇에 재료를 쌓습니다. 13시부터는 남의 그릇 위쪽만 보고 무게를 맞히고, 18시에 모든 그릇을 저울에 올려 숫자가 올라가는 걸 봅니다. 결과에서는 1등과 꼴찌(꼴찌가 1등에게 마라탕값을 냄)가 나옵니다.

## 먼저 할 일

1. 새 대화를 열고, 기존 자유투 타일 그림(`public/freethrow/tile.webp`, 농구공 캐릭터)을 첨부해서 "0. 그림체 맞추기"를 먼저 보냅니다.
2. 그다음 1번부터 하나씩 보냅니다. 마음에 안 들면 "같은 그림체로 다시"라고 하면 됩니다.
3. 받은 그림은 표의 파일 이름으로 저장해서 주세요. 여백 정리, 재료판 자르기, WebP 변환은 제가 합니다.

| 번호 | 파일 이름 | 쓰이는 곳 | 꼭 지킬 것 |
| --- | --- | --- | --- |
| 1 | `malatang-tile.png` | 홈 **오늘의 게임** 줄 아이콘 | 정사각형, 아주 작게(48px) 보여도 마라탕 그릇으로 보이게 |
| 2 | `malatang-bowl.png` | 그릇 담기·맞히기 화면의 빈 그릇 | **정면에서 살짝 위**, 국물과 그릇 안쪽이 넓게 보이게, 재료 없음 |
| 3 | `malatang-bowl-covered.png` | 담기 시간에 남의 그릇(뚜껑 덮음) | 2번과 **같은 그릇·같은 구도·같은 크기** |
| 4 | `malatang-scale.png` | 18시 계량 화면 | 저울 위에 2번 그릇, **숫자 창은 비워 둠** |
| 5 | `malatang-result-win.png` | 결과 — 1등 | 정사각형, 캐릭터 하나 |
| 6 | `malatang-result-pay.png` | 결과 — 꼴찌가 쏜다 | 정사각형, 캐릭터 하나 |
| 7~12 | `malatang-ingredients-1.png` ~ `-6.png` | 재료 칸·그릇 속 재료·도감 | **3×3 칸**에 재료 하나씩, 칸 사이 넉넉한 빈 공간 |
| 13 | `malatang-events.png` | 오늘 카드의 가게 사정 5종 | **3×2 칸**, 아이콘 하나씩(마지막 칸 비움) |
| 14 | `malatang-hints.png` | 힌트 버튼 2종 | **2×1 칸**, 아이콘 하나씩 |
| 15 | `malatang-void.png` | 그릇이 모자라 무효인 날 | 정사각형, 2번 그릇 |
| 16 | `malatang-eat-<캐릭터>.png` | 결과 화면에서 내 캐릭터가 마라탕 먹는 모습 | 정사각형, **캐릭터 그림 첨부**, 캐릭터마다 한 장 |

**1~12번이 먼저**, 13~16번은 나중에 받아도 됩니다. 그릇 속 재료가 층층이 쌓이는 그림은 따로 만들 필요 없이 2번 그릇 위에 7~12번 재료를 제가 쌓아서 만듭니다.

모든 그림: **투명 배경**, 글자 없음, 바닥 그림자 없음. 마라탕은 빨갛지만 맵고 무섭지 않게, 귀엽고 먹음직스럽게.

재료판(7~12번)은 제가 칸마다 잘라 아이콘 53개로 씁니다. 게임에서 **비슷한 재료를 구별하는 게 핵심**이라, 프롬프트에 적은 생김새 차이(색·모양)가 잘 보여야 합니다. 재료에는 얼굴을 넣지 않습니다.

---

## 0. 그림체 맞추기

```
첨부한 농구공 캐릭터 그림의 그림체를 기억해 줘. 앞으로 "마라탕의 무게는?"이라는 귀여운 파티 게임용 그림을 여러 장 부탁할 건데, 전부 이 그림체로 맞춰 줘.
- 귀여운 3D 클레이 장난감 렌더링, 둥글고 통통한 형태
- 부드럽고 살짝 광택 있는 재질, 은은한 스튜디오 조명
- 따뜻한 파스텔 색감 (마라탕 국물은 코랄빛 빨강, 채소는 민트빛 초록)
- 음식은 장난감 음식처럼 귀엽고 먹음직스럽게, 사실적이거나 징그럽지 않게
- 테두리 선 없음, 글자 없음
- 별도 말이 없으면 투명 배경 PNG
이해했으면 "준비됐어"라고만 대답해 줘.
```

## 1. 홈 아이콘 — `malatang-tile.png`

```
Cute 3D clay toy render of a chubby round malatang bowl character: a creamy white ceramic bowl filled to the top with coral red spicy broth, piled with a few clearly readable ingredients sticking out (a mint green bok choy leaf, a bundle of white enoki mushrooms, a yellow fish ball and a fat white udon noodle loop). A small cute face on the front of the bowl: shiny dot eyes, a happy open smile, rosy cheeks, one tiny sweat drop because it is spicy. The bowl sits on a small pastel mint kitchen scale. Very simple and bold shapes so it still reads at a tiny size. Same style and same composition feel as the basketball character icon I attached: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text. Square image, 1024 x 1024.
```

## 2. 빈 그릇 — `malatang-bowl.png`

그릇 담기 화면에서 크게 놓이고, 재료 그림을 그 위에 쌓습니다. **국물 윗면이 넓게 보여야** 재료를 올릴 자리가 생깁니다.

```
Cute 3D clay toy render of a big empty malatang bowl, seen from the FRONT and slightly from above, so the wide surface of the coral red spicy broth inside is clearly visible. Creamy white ceramic bowl with a simple pastel coral stripe around the rim, a few tiny chili oil dots and two small sesame seeds floating on the broth, gentle steam curls rising. No ingredients in the bowl. No face. Symmetrical, standing on a flat bottom edge. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. The bowl fills most of the width, fully visible, centered, small empty margin, base touching near the bottom of the image. Transparent background, NO shadow on the ground, no text. Square image, 1024 x 1024.
```

## 3. 뚜껑 덮은 그릇 — `malatang-bowl-covered.png`

2번 바로 다음에 보냅니다. 2번과 바꿔 끼우므로 **그릇 크기와 위치가 똑같아야** 합니다.

```
The SAME bowl as the previous image, with EXACTLY the same camera angle, size, position and framing, so the two images can be swapped without moving. Now a rounded pastel coral dome lid with a small round knob covers the bowl, so nothing inside can be seen. A little steam escapes from the gap under the lid. A small paper tag hangs from the knob, blank with no text. No face. Same 3D clay toy style, soft studio lighting. Transparent background, NO shadow, no text. Square image, 1024 x 1024.
```

## 4. 저울 — `malatang-scale.png`

계량 화면에 크게 놓입니다. **숫자 창은 비어 있어야** 제가 그 위에 무게 숫자를 올립니다.

```
Cute 3D clay toy render of a chubby pastel mint kitchen scale seen from the FRONT and slightly from above, with the SAME malatang bowl from before sitting on top of it, now piled high with colorful ingredients (bok choy, enoki mushrooms, glass noodles, fish balls, tofu skin) in the coral red broth. On the front of the scale there is a wide rectangular digital display window that is completely BLANK and plain dark charcoal gray, with no numbers and no marks, so a number can be added later. A small round button under the display. The scale has a tiny happy face on its side, below the display. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. Fully visible, centered, small empty margin, base touching near the bottom of the image. Transparent background, NO shadow on the ground, no text. Square image, 1024 x 1024.
```

## 5. 결과 — 1등 — `malatang-result-win.png`

```
Cute 3D clay toy render of the same malatang bowl character from the home icon, now celebrating: jumping with joy, a tiny gold crown on top of the piled ingredients, holding a pair of chopsticks up high with a fish ball on them like a trophy, little confetti pieces and sparkles around it. Happy face with closed smiling eyes and rosy cheeks. Front view. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text. Square image, 1024 x 1024.
```

## 6. 결과 — 꼴찌가 쏜다 — `malatang-result-pay.png`

```
Cute 3D clay toy render of the same malatang bowl character, now the loser who has to pay for everyone's malatang: teary eyes and a wobbly brave smile, holding out a long paper receipt that unrolls all the way to the ground (blank receipt, no text), a small empty coin purse turned upside down in its other hand with one last gold coin falling out. A tiny sweat drop. Funny and sympathetic, not sad. Front view. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text. Square image, 1024 x 1024.
```

---

## 7~12. 재료판

여섯 장 모두 같은 틀입니다. **아래 공통 지시문 다음 줄에 그 판의 재료 목록**을 붙여서 보내세요. 순서는 왼쪽 위부터 오른쪽으로, 한 줄씩 아래로입니다.

공통 지시문:

```
Make a sprite sheet of raw malatang buffet ingredients as cute 3D clay toy food, in the same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. Arrange them in an evenly spaced 3 x 3 grid, one ingredient per cell, each centered in its cell and about the same size, with wide EMPTY space between cells so they can be cut apart cleanly. Nothing touches or overlaps another cell. Show each one as a single tong-sized portion (or a single piece) as it would be picked from a malatang buffet, seen from the front and slightly above. Make similar ingredients clearly different from each other by the shapes and colors I describe. No bowl, no plate, no broth, no faces, no labels. Transparent background, NO shadow, no text. Square image, 1536 x 1536.
Cells, left to right, top to bottom:
```

### 7. `malatang-ingredients-1.png` — 채소 1

```
1. napa cabbage: a few long pale yellow-white leaves with ruffled light green tips, thick white ribs
2. bok choy: one small whole head with spoon-shaped dark green leaves and thick pale mint green stems
3. mung bean sprouts: a loose fluffy pile of thin white sprouts with tiny pale yellow tips, no beans
4. soybean sprouts: a bundle of white sprouts with big round bright yellow bean heads
5. cabbage: a few thick round pale green chunks of round cabbage, smooth and crunchy looking
6. baby napa cabbage: one small cabbage head cut in half lengthwise, showing yellow inner leaves
7. spinach: a small bunch of flat dark green leaves with thin pink-red root ends
8. potato: a few thick pale yellow potato slices, round and flat
9. sweet potato: a few thick round slices with purple-red skin edges and orange-yellow flesh
```

### 8. `malatang-ingredients-2.png` — 채소 2·버섯 1

```
1. lotus root: one round slice of lotus root, cream white with a ring of round holes
2. bamboo shoot: a few pale yellow triangular bamboo shoot slices with comb-like inner ridges
3. cilantro: a small sprig of bright green cilantro with tiny lacy round leaves and thin stems
4. crown daisy greens: a small bunch of deeply notched feathery dark green leaves on thick stems
5. broccoli: a single small broccoli floret, bright green
6. enoki mushrooms: a tight bundle of long thin white stems with tiny round caps, joined at the base
7. king oyster mushroom: thick cream-white stem slices cut lengthwise, with a small brown cap edge
8. oyster mushroom: a cluster of soft gray-brown fan-shaped caps with ruffled edges
9. shiitake mushroom: one round dark brown cap with a white cross cut on top
```

### 9. `malatang-ingredients-3.png` — 버섯 2·면 1

```
1. black wood ear mushroom: a few wavy, glossy, very dark brown-black ear-shaped pieces
2. white snow fungus: a fluffy round frilly cluster, pale cream white and translucent, like a coral
3. thin glass noodles: a loose bundle of thin, round, clear grayish translucent noodles
4. fenmozi: a few fat round chewy sweet-potato noodle balls, dark brown-gray and glossy, like big marbles
5. wide glass noodles: a few very wide, flat, ribbon-like clear translucent noodles, folded over
6. flat glass noodles: a bundle of flat medium-width clear noodles, narrower than the wide ones
7. corn noodles: a bundle of thin, round, bright yellow noodles
8. rice noodles: a bundle of flat, thin, opaque white rice noodles
9. ramen: one square block of dried wavy curly instant noodles, golden beige
```

### 10. `malatang-ingredients-4.png` — 면 2·두부

```
1. udon noodles: one fat bundle of very thick, round, soft white udon noodles, the heaviest-looking item
2. potato glass noodles: a bundle of thick, round, slightly gray translucent chewy noodles
3. fuzhu: a few long wrinkled dried tofu skin sticks, pale golden yellow, rolled and knotty
4. dried tofu: a few long thin strips of pale beige pressed tofu, like flat noodles
5. tofu skin: a few soft folded thin sheets of pale yellow tofu skin, gently wrinkled
6. pressed tofu sheet: a neat stack of a few thin smooth square cream-white tofu sheets
7. frozen tofu: a few spongy tofu cubes with many tiny holes, pale beige-yellow
8. fried tofu puff: a small square puffy golden brown deep-fried tofu, light and airy
9. tofu ball: one round smooth white-beige tofu ball, slightly golden
```

### 11. `malatang-ingredients-5.png` — 고기·토핑 1

```
1. beef: a few thin rolled slices of red beef with thin white fat lines
2. lamb: a few thin rolled curls of lamb, pink-red with white fat swirls, rounder than the beef
3. beef brisket (chadol): a few very thin flat slices of beef brisket, more white fat marbling than red
4. beef short plate (usamgyeop): a few wavy thin slices with clear alternating red and white stripes
5. pork: a few thin flat slices of pale pink pork with a white fat edge
6. quail egg: one small peeled quail egg, white and smooth
7. vienna sausage: one small plump pink-orange sausage with little scored cuts
8. cheese rice cake: one short fat white rice cake cylinder with yellow melted cheese peeking from the cut end
9. rice cake: a few short smooth white cylinder rice cakes
```

### 12. `malatang-ingredients-6.png` — 토핑 2

여덟 개뿐이라 마지막 칸(9번)은 비워 둡니다.

```
1. fish ball: one round smooth off-white fish ball
2. shrimp ball: one round ball with pink-orange shrimp bits showing on its surface
3. cheese ball: one round golden fried ball with a small crack showing yellow cheese inside
4. crab stick: one crab stick with a red-orange stripe on top and white body
5. fish cake: one wavy folded rectangular fish cake sheet, light golden beige
6. shrimp: one peeled curled pink-orange shrimp with a red tail
7. dumpling: one plump white boiled dumpling with pleated edges
8. spam: one thick rectangular slice of pink canned ham, slightly browned on the edges
9. leave this cell EMPTY
```

---

## 나중에 해도 되는 것

### 13. 가게 사정 — `malatang-events.png`

```
Make a sprite sheet of five small icons in the same 3D clay toy style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. Arrange them in an evenly spaced 3 x 2 grid (3 across, 2 down), one icon per cell, each centered and about the same size, with wide EMPTY space between cells so they can be cut apart cleanly. Leave the last cell (bottom right) EMPTY. Simple bold shapes that read at a small size. No faces unless described, no text, no numbers. Transparent background, NO shadow. Image 1536 x 1024.
Cells, left to right, top to bottom:
1. ordinary day: a round red Chinese paper lantern with a gold tassel, glowing softly
2. scale forgot to zero: a small pastel mint kitchen scale with an empty white bowl on it and a confused little face, a tiny question mark bubble above it (bubble with no text inside except the question mark shape)
3. free service: one piece of golden crispy sweet and sour pork (guobaorou) on a tiny pastel coral gift ribbon
4. extra wet vegetables: a mint green bok choy leaf covered in big shiny water droplets, with one drop falling
5. sold out: an empty small metal buffet tray with a pastel coral round "no" sign shape leaning on it (just the circle-slash shape, no letters)
6. leave this cell EMPTY
```

### 14. 힌트 — `malatang-hints.png`

```
Make a sprite sheet of two small icons in the same 3D clay toy style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. Place them side by side in a 2 x 1 grid, each centered in its half with wide EMPTY space between them. Simple bold shapes that read at a small size. No text. Transparent background, NO shadow. Image 1536 x 768.
1. look from the side: the same malatang bowl seen exactly from the side, with a round pastel mint magnifying glass held in front of it, showing colorful ingredient layers stacked inside through the glass
2. peek at the bottom: the same malatang bowl with a pair of light wooden chopsticks lifting the top ingredients up, revealing one thick white udon noodle hidden at the bottom
```

### 15. 무효인 날 — `malatang-void.png`

```
Cute 3D clay toy render of the SAME empty malatang bowl from image 2, alone on the counter at the end of the day: the broth has gone calm with no steam, a single bok choy leaf floating, a tiny pastel coral "closed" style hanging sign on the rim with no text, and a small sleepy face on the front of the bowl yawning with one tear of boredom. Quiet and a little funny, not sad. Front view. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. Fully visible, centered, small empty margin. Transparent background, NO shadow, no text. Square image, 1024 x 1024.
```

### 16. 캐릭터가 마라탕 먹는 모습 — `malatang-eat-<캐릭터>.png`

예굼방 캐릭터 8종(axolotl, drop, cat, bunny, bread, manta, moon, monkey)마다 한 장씩입니다. **그 캐릭터 그림(`public/characters/<캐릭터>.png`)을 첨부해서** 보내고, 파일 이름의 `<캐릭터>` 자리에 캐릭터 이름을 넣어 주세요(예: `malatang-eat-cat.png`). 한 대화창에서 이어서 만들면 그릇이 같게 나옵니다.

```
Cute 3D clay toy render of the character in the attached image, keeping its exact look, colors and proportions, sitting and happily eating malatang from the SAME bowl as image 2, now full of colorful ingredients in coral red broth. It holds light wooden chopsticks and slurps one long glass noodle, cheeks puffed, rosy and a little sweaty from the spice, with small steam curls rising. Front view, the bowl in front of the character. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, NO shadow, no text. Square image, 1024 x 1024.
```

---

## 받은 뒤 확인할 것

- 1번 아이콘이 작게 줄여도 **마라탕 그릇으로 보이는지**
- 2번에서 **국물 윗면이 넓게** 보이는지 — 좁으면 재료를 올릴 자리가 없음
- 2·3·4번이 **같은 그릇**인지 (그릇 색·테두리 무늬)
- 4번 저울의 **숫자 창이 비어 있는지** (숫자나 눈금이 그려져 있으면 다시)
- 재료판이 **3×3으로 고르게** 놓였는지, 칸끼리 겹치지 않는지
- 비슷한 재료가 **구별되는지**: 배추·알배추·양배추, 숙주·콩나물, 당면 다섯 가지, 버섯 여섯 가지, 건두부·두부피·포두부, 소고기·양고기·차돌박이·우삼겹
- 13·14번 아이콘판이 칸대로 고르게 놓였는지, 13번 재료 대란 표지에 **글자가 없는지**
- 16번이 첨부한 캐릭터와 **같은 생김새**인지
- 배경이 투명이어야 하는 그림에 체크무늬나 흰 배경이 **그려져** 있지 않은지
