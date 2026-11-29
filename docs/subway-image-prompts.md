# 초속 0cm (지하철 제동 게임) — 이미지 프롬프트

> 아직 받은 그림이 없습니다. 지금은 그림 자리가 모두 비어 있고(`src/subway/art.ts`의 값이 전부 `null`), 3D 장면은 코드로 칠한 단색 면이 대신 나옵니다.

지피티에 순서대로 붙여 넣으세요. **한 대화창에서 0번부터 차례로** 만들면 그림체가 맞춰집니다.

화면 흐름(그림이 쓰이는 곳): 운전실에서 본 터널을 달리다가 역이 보이면 제동 핸들(N·B1~B7·EB)로 열차를 세웁니다. 멈추면 화면이 열차 바깥으로 바뀌어 **열차 앞머리와 정지선**을 함께 보여 주고, 결과 창이 뜹니다. 터널·승강장·정지선·표지판은 판정 위치와 맞아야 해서 계속 코드로 그립니다.

## 먼저 할 일

1. 새 대화를 열고, 기존 자유투 타일 그림(`public/freethrow/tile.webp`, 농구공 캐릭터)을 첨부해서 "0. 그림체 맞추기"를 먼저 보냅니다.
2. 그다음 1번부터 하나씩 보냅니다. 마음에 안 들면 "같은 그림체로 다시"라고 하면 됩니다.
3. 받은 그림은 표의 파일 이름으로 저장해서 주세요. 여백 정리와 WebP 변환, 화면에 끼우는 일은 제가 합니다.

| 번호 | 파일 이름 | 쓰이는 곳 | 꼭 지킬 것 |
| --- | --- | --- | --- |
| 1 | `subway-tile.png` | 홈 **혼자 하기** 타일 아이콘, 게임 첫 화면의 큰 그림 | 정사각형, 캐릭터 하나, 작게(48px) 보여도 지하철로 보이게 |
| 2 | `subway-result-perfect.png` | 결과 창 · 정지선 10cm 이내 | 정사각형, 1번과 **같은 캐릭터** |
| 3 | `subway-result-good.png` | 결과 창 · 3m 이내 | 정사각형, 1번과 같은 캐릭터 |
| 4 | `subway-result-oops.png` | 결과 창 · 3m 넘게 어긋남, 무정차 통과 | 정사각형, 1번과 같은 캐릭터 |
| 5 | `subway-train-front.png` | 멈춘 뒤 바깥에서 본 **열차 앞면** (3D 열차에 그대로 붙임) | **정확히 정면**, 원근·기울기 없음, 열차 앞면이 그림을 **가득** 채움, 얼굴 없음 |
| 6 | `subway-train-side.png` | 멈춘 뒤 바깥에서 본 **열차 옆면** (한 칸, 3D 열차에 그대로 붙임) | **정확히 옆**, 원근 없음, 아주 가로로 긴 그림, 한 칸이 그림을 **가득** 채움 |
| 7 | `subway-cab.png` | 운전실 화면 아래쪽의 **운전대(계기판 받침)** | 가로로 긴 그림, 가운데 넓은 면은 **비워 둠**(숫자를 코드로 올림), 글자·눈금 없음 |
| 8~10 | `subway-ad-1.png` · `-2` · `-3` | 역 벽의 **광고판** 세 장 | 가로 2:1, 꽉 찬 그림(투명 없음), **글자 없음** |

1~4번은 **투명 배경**, 5~10번은 **꽉 찬 그림**(투명 없음)입니다. 모든 그림에 글자는 넣지 않습니다(역 이름·숫자는 코드로 씁니다). 1~4번은 **같은 캐릭터**, 5·6번은 **같은 열차**여야 하니 꼭 이어서 만들어 주세요.

열차 색: 흰색(크림) 차체에 **하늘색 띠**. 게임 안에서는 노선 색이 시간마다 바뀌지만, 그림은 하늘색 하나로 받습니다.

---

## 0. 그림체 맞추기

```
첨부한 농구공 캐릭터 그림의 그림체를 기억해 줘. 앞으로 "초속 0cm"라는 귀여운 지하철 정차 게임용 그림을 여러 장 부탁할 건데, 전부 이 그림체로 맞춰 줘.
- 귀여운 3D 클레이 장난감 렌더링, 둥글고 통통한 형태
- 부드럽고 살짝 광택 있는 재질, 은은한 스튜디오 조명
- 따뜻한 파스텔 색감 (빨강은 코랄빛, 초록은 민트빛, 파랑은 하늘빛)
- 지하철 열차는 크림색 차체에 파스텔 하늘색 띠를 두른 통통한 장난감 전동차
- 테두리 선 없음, 글자·숫자·로고 없음
- 별도 말이 없으면 투명 배경 PNG
이해했으면 "준비됐어"라고만 대답해 줘.
```

## 1. 홈 타일 — `subway-tile.png`

```
Cute 3D clay toy render of a chubby little subway train character seen from the front at a slight three-quarter angle: a rounded cream-white train car with a pastel sky blue stripe around its body, a big dark windshield, two round warm-yellow headlights, and a small happy face below the windshield with shiny dot eyes, a calm confident smile and rosy cheeks. It wears a tiny navy train driver's cap tilted on its roof. Very simple and bold shapes so it still reads at a tiny size. Same style and same composition feel as the basketball character icon I attached: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text, no numbers. Square image, 1024 x 1024.
```

## 2. 결과 — 정위치 — `subway-result-perfect.png`

1번 바로 다음에 보냅니다.

```
Cute 3D clay toy render of the SAME little subway train character (cream-white body, pastel sky blue stripe, navy driver's cap, same face). It has stopped perfectly: it stands proudly with its doors wide open, eyes closed in a satisfied smile, and a tiny white-gloved hand at the side of its windshield giving a neat salute. A short bright yellow line on the ground sits exactly under its front bumper. Little confetti pieces and a few sparkles around it. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text, no numbers. Square image, 1024 x 1024.
```

## 3. 결과 — 조금 어긋남 — `subway-result-good.png`

```
Cute 3D clay toy render of the SAME little subway train character (cream-white body, pastel sky blue stripe, navy driver's cap, same face). It stopped a little off: a short bright yellow line on the ground is a small step in front of its bumper, and the train is leaning forward and peeking down at the line with an awkward sheepish smile, one sweat drop on its forehead, rosy cheeks. Funny and gentle. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text, no numbers. Square image, 1024 x 1024.
```

## 4. 결과 — 많이 어긋남·통과 — `subway-result-oops.png`

```
Cute 3D clay toy render of the SAME little subway train character (cream-white body, pastel sky blue stripe, same face), now dizzy after braking far too late: swirly spiral eyes, a wobbly open mouth, its navy driver's cap flying off above it, two small puffs of dust behind its wheels and a few tiny stars circling over its roof. A short bright yellow line on the ground is far behind it at the edge of the image. Funny and silly, not sad. Same style as before: soft glossy clay, rounded chunky shapes, warm pastel colors, soft studio lighting. One character only, fully visible, centered, small empty margin. Transparent background, no text, no numbers. Square image, 1024 x 1024.
```

## 5. 열차 앞면 — `subway-train-front.png`

게임 안에서 3D 열차의 앞면(가로 2.9m × 세로 2.75m)에 그대로 붙입니다. **얼굴 없는 진짜 열차 앞면**이어야 하고, 네모난 면을 빈틈없이 채워야 합니다.

```
Cute 3D clay toy style texture of the FRONT FACE of a subway train car, seen from EXACTLY straight ahead: perfectly flat orthographic front view, no perspective, no tilt, no ground, no shadow, nothing around it. The front face is a rounded-corner rectangle that fills the WHOLE image from edge to edge. Cream-white body. Upper half: one wide dark navy windshield with softly rounded corners and a small dark destination display box above it with NOTHING written in it. Across the middle: a horizontal pastel sky blue stripe running the full width. Lower part: two round warm-yellow headlights near the left and right edges, and a small coral red tail light beside each one. A dark grey bumper strip along the very bottom. No face, no eyes, no mouth. Soft glossy clay material, evenly lit, calm and simple. Full image with no transparency, no text, no numbers, no logo. Nearly square image, 1024 x 1024.
```

## 6. 열차 옆면 — `subway-train-side.png`

5번 바로 다음에 보냅니다. 한 칸(길이 19.5m × 높이 2.75m)의 옆면에 그대로 붙이고, 세 칸에 같은 그림을 반복합니다.

```
Cute 3D clay toy style texture of the SIDE of ONE car of the SAME subway train as the previous image (cream-white body, pastel sky blue stripe), seen from EXACTLY the side: perfectly flat orthographic side view, no perspective, no tilt, no ground, no wheels, no shadow, nothing around it. The car side is one long rectangle that fills the WHOLE image from edge to edge. Four evenly spaced double sliding doors, each with two tall dark navy windows; between the doors, wide dark navy passenger windows with softly rounded corners. The pastel sky blue stripe runs the full length just below the windows. Empty inside the windows (no people). Soft glossy clay material, evenly lit, calm and simple. Full image with no transparency, no text, no numbers, no logo. Very wide image, 1792 x 512 (if that size is not possible, the widest size you can make, and keep the car filling it edge to edge).
```

## 7. 운전대 — `subway-cab.png`

운전실 화면 맨 아래에 가로로 깔리고, 그 위에 속도·남은 거리·제동 막대를 코드로 올립니다. 그래서 **가운데 넓은 면이 비어 있어야** 합니다.

```
Cute 3D clay toy style illustration of a subway train driver's desk seen from the driver's seat, used as the bottom strip of a game screen. A wide dark charcoal console with softly rounded edges that fills the WHOLE image from the left edge to the right edge and from the top edge to the bottom edge. The big central area of the console is a plain, smooth, EMPTY dark panel (numbers will be drawn on it later). Only at the far left corner: a chunky pastel sky blue brake handle lever. Only at the far right corner: two small round buttons, one coral red and one mint green. A thin lighter rim along the top edge of the console. Soft glossy clay material, soft studio lighting from above. Full image with no transparency, no text, no numbers, no gauges with markings. Wide image, 1536 x 512 (or the closest 3:1 size you can make).
```

## 8~10. 역 광고판 — `subway-ad-1.png` · `subway-ad-2.png` · `subway-ad-3.png`

역 벽의 조명 광고판(가로 3.9m × 세로 1.9m)에 붙습니다. 열차가 지나가며 스쳐 보이는 그림이라 **단순하고 큼직해야** 합니다. 글자는 넣지 않습니다.

```
Cute 3D clay toy style poster for a lit advertising panel in a subway station: a single chubby steamed dumpling character with a happy face and rosy cheeks, sitting on a small bamboo steamer, with three little steam curls above it, on a plain warm pastel yellow background. Big, simple and bold so it reads at a glance. Soft glossy clay, soft studio lighting. Full image with no transparency, NO text, NO letters, NO numbers, no logo. Wide image, 1536 x 768.
```

```
Same style and same size. A different poster: a tiny cream-colored toy airplane with a pastel sky blue tail flying up and to the right, leaving a soft white loop of cloud behind it, on a plain pastel sky blue background with two round fluffy clouds. Big, simple and bold. Full image with no transparency, NO text, NO letters, NO numbers, no logo. Wide image, 1536 x 768.
```

```
Same style and same size. A different poster: a chubby mint green folding phone character with a happy face, folded into a zigzag like a little accordion, with a few sparkles around it, on a plain pastel lavender background. Big, simple and bold. Full image with no transparency, NO text, NO letters, NO numbers, no logo. Wide image, 1536 x 768.
```

(광고 세 장은 주식 리스트의 민두래곤·소니항공·SW전자를 떠올리게 하는 그림입니다. 다른 그림으로 바꿔도 됩니다.)

---

## 받은 뒤 확인할 것

- 1번 아이콘이 작게 줄여도 **지하철로 보이는지**
- 1~4번이 **같은 캐릭터**인지 (차체 색, 띠 색, 모자, 얼굴)
- 5·6번에 **원근이 없는지** — 비스듬하면 3D 열차에 붙였을 때 찌그러집니다
- 5·6번이 그림을 **끝에서 끝까지 채우는지** — 둘레에 여백이나 배경이 있으면 제가 잘라 냅니다
- 7번의 **가운데가 비어 있는지** — 계기판 눈금이나 화면이 그려져 있으면 숫자와 겹칩니다
- 5~10번에 **글자가 없는지** (지피티가 광고판에 엉터리 글자를 넣는 일이 잦습니다)
- 투명 배경이어야 하는 1~4번에 체크무늬나 흰 배경이 **그려져** 있지 않은지
