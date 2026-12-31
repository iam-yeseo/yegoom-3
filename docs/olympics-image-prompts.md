# 제1회 예굼 올림픽 이미지 제작 기록

2026-12-31에 ElevenLabs의 이미지 생성(`gpt-image-2.5-sunburst`, 품질 high, 2K, 투명 배경)으로 만들었다. 예측 게임 아이콘 그림(시계, 서류 가방, 네잎클로버)을 스타일 참고 이미지로 함께 넣어 재질, 빛, 파스텔 색, 표정을 맞췄다.
플로는 `TNFP5diY729V6GFbliTK`이다. 오륜기나 실제 대회의 로고는 쓰지 않는다.

자유투, 컬링, 승부차기 그림과 관중석, 골키퍼는 기존 게임의 그림을 그대로 쓴다.

## 게임 파일

세 장에서 그림을 하나씩 오려 낸 PNG를 한 폴더에 모은 뒤 `python3 scripts/prepare-olympics-art.py <폴더>`를 실행하면 `public/olympics/`의 WebP를 다시 만든다. 투명 여백을 자르고, 휴대폰의 3배 화면에서도 선명한 크기로 줄여 품질 92로 저장한다.

| 원본 | generation_id | 크기 | 파일 |
| --- | --- | --- | --- |
| 종목 마스코트와 성화 | `T4apenv1aqBfNuKCHzLR` | 2048×1360 | `bowling` `archery` `shooting` `golf` `sprint` `torch` |
| 메달과 우승컵 | `VkvBm7sChMhupdQmb8sH` | 2048×2048 | `gold` `silver` `bronze` `cup` |
| 경기 화면 소품 | `NePIo2rKUubzt5HrWDpO` | 2048×1360 | `ball` `pin` `doll` `bow` `tree` `horn` |

사격은 종이 표적을 쏘는 3D 게임으로 바뀌어 `doll.webp`를 쓰지 않는다. 표적지는 `src/olympics/play/shooting-scene.ts`가 직접 그리고, 권총과 사격장은 블렌더로 만든 `public/olympics/shooting.glb`에 있다.

## 프롬프트

### 양궁 야외 경기장

내장 이미지 생성 도구로 경기장 배경을 만들고 `public/olympics/range.webp`(1006×1564)로 저장했다. 과녁, 바람자루, 조준선과 활은 게임에서 별도로 그린다.

```text
Use case: stylized-concept. A production-ready vertical background plate for an original charming small 3D clay sports video game. Full bleed portrait aspect 9:14 portrait, straight-on single centered perspective from a standing archer's eye looking down an EMPTY outdoor archery tournament lane. Spectacular cheerful sunny field day in a little mountain valley. Beautifully art directed, playful premium 3D clay toy diorama, softly rounded sculpted forms, warm sunlight from upper left, soft dimensional shadows, gentle pastel colors, detailed but calm, inviting and joyful.
COMPOSITION: upper third is a rich gradient sky-blue sky with a couple of pillowy white clay clouds drifting in from the corners, tiny distant colorful hot-air balloon well to the upper right. A few tiers of rolling soft blue-green hills and cute stylized topiary trees at the horizon 43% of frame height. Under the horizon, a tiny distant mint-green picket fence surrounding a lush neatly mown grass playing field. At far left and far right edges in the middle distance are small lively low spectator bleachers with a few tiny cute clay toy fans in pastel jerseys under striped shade awnings, red and yellow bunting, angled towards center. Keep stands to the outermost 22% left and right. Small pennants and flowers along edges, quiet unobtrusive center. Grass field covers lower 54% of image all the way to bottom, sunlit light grassy lime & mint green, gentle alternating mown stripes receding to the vanishing point in middle. Two slender white lane boundary lines in strong perspective start near left and right lower corners, recede toward a spot near the central vanishing point at the horizon. Perspective emphasizes depth into distance. Some subtle molded tufts in corners. Foreground entirely open playable space.
Critical: leave the entire CENTRAL playing lane EMPTY, clear, visually simple, evenly lit. The game will draw its own archery target centered at 50% across and 35% down, plus its own bow at bottom center. Do not paint ANY targets, bows, arrows, athletes, bullseyes, round boards, stands for targets, signs, scoreboards, buildings in the middle, HUD, text, symbols, numbers, logos, rings or watermarks. Background ONLY. No object in the middle of the field. Keep the lower center all green. No vignette, no border.
```

### 100m 달리기 출발 자세

내장 이미지 생성 도구로 `runner.webp`의 선수를 참고해 세 가지 출발 자세를 그렸다. 왼쪽부터 레디, 셋, 고 순서다. 투명 배경과 원본 크기(2172×724)를 유지해 `public/olympics/runner-start.webp`에 저장했다.

```text
Use case: stylized-concept. Edit the reference character sheet into one transparent sprite strip for the start of the race. Render exactly THREE separate poses on ONE SINGLE ROW, landscape 3:1 format, in three equally wide invisible columns. Each full figure is isolated with plenty of clear alpha on all sides and a transparent gap between columns. The reference is for identity, sculpt, outfit and light. Precisely the same original little 3D clay adult track athlete as in the reference. Short dark brown sculpted hair swept back, sunshine yellow headband, small black bead eye, rosy cheek, warm skin, determined expression, coral sleeveless singlet with a single white side stripe, navy shorts, white ankle socks and yellow running shoes. Each has exactly two arms and two legs. Strict side view parallel to the track, always facing RIGHT. Same camera, proportions, head size and ground baseline across the three. Soft studio illumination, premium clay toy.
From left to right, show these three genuinely different phases of an explosive crouch start:
1) ON YOUR MARKS / READY. Like the first crouch in the reference. Rear knee planted down on the track, other knee bent in front against chest. Both hands touching the ground at front on fingertips, looking forward, chest up, hips low.
2) SET. True track sprinter four-point high crouch. Hips lifted HIGHER than head, back slanting down towards the head, rear knee now OFF the ground, both legs coiled, arms straight down, fingertips planted on the track beneath shoulders, head tucked DOWN looking at the ground. Both heels raised. Silhouette clearly rises at the hips.
3) GO. Dynamic explosive first stride. Torso and head driving to the RIGHT with steep 45 degree forward lean, BOTH HANDS OFF GROUND. One thigh punches forward, the other leg fully extended pushing off behind. Opposite arm action, pumping bent arms, leading fist up and trailing arm stretched back behind, fierce expression looking right. Show the full shoe tips and whole hair. All three athletes should fit inside their own third with empty space between them.
No letters or captions, no separators, no track, no objects, no blocks, no other characters, no background, no floor or ground shadows.
```

### 100m 달리기 선수 (2:1)

내장 이미지 생성 도구로 투명 배경의 선수 동작 8개를 한 장에 그렸다. 원본 크기(1774×887)를 유지한 채 WebP로 변환해 `public/olympics/runner.webp`에 저장했다. 준비, 정지, 달리기 6동작의 영역과 발 위치는 `src/olympics/play/sprint-game.ts`에서 지정한다.

```text
Use case: stylized-concept. Asset: transparent game animation sprite atlas. Draw ONE polished professional character sheet, landscape ratio 2:1, EXACTLY EIGHT distinct isolated full-body poses, arranged as TWO perfectly straight rows, FOUR equally spaced square cells each row. No visible grid. Every pose fits well INSIDE its own cell, with clear transparent space all around it. The same original human short-distance track athlete, running to the RIGHT in strict side profile. Cute stylized 3D clay collectible toy with a large rounded head, chubby short proportions (about 3 heads tall), warm peach skin, short dark brown sculpted hair, sunny yellow sports headband, tiny black bead eye with blush cheeks, determined face. Coral-red sleeveless track top, little ivory side stripe, deep navy shorts, white socks and lemon-yellow running shoes. No logos, text, digits, captions, floor, ground shadows, extra objects or track. Premium gentle studio lighting, soft warm colors, slight satin sheen, rounded limbs, deliciously tactile sculpted clay, sharp silhouette. Transparent alpha background.
Strictly the same young adult athlete, outfit, skin, camera, size and direction across all 8 frames. Four figures on top and four on bottom. Show deliberate different leg and arm positions as a real animation, natural sprint mechanics, no extra limbs. Top row, left to right: 1. deeply crouched on the track ready to start, one knee bent behind, fingertips on ground, looking right. 2. Standing upright in a relaxed ready stance looking right. 3. A long dynamic running stride with the nearest thigh reaching forward, opposite elbow forward, far leg well extended back. 4. Mid-run support stance with foot planted beneath hips and trailing heel kicking up to butt. Bottom row, left to right: 5. Sprint drive with one thigh high, knee forward bent, back leg pushing off behind. 6. Opposite long aerial stride, near leg stretching back, near fist forward, far knee in front. 7. Opposite support stance with near heel tucked up high and far foot planted beneath hips. 8. Opposite sprint drive, near knee high in front, far leg pushing off behind. Show full body including shoes and hair in every pose. Eyes strictly to the RIGHT.
```

### 종목 마스코트와 성화 (3:2)

```text
Six NEW sports mascot icons for a cozy mobile game, arranged in a clean grid of exactly three equal columns and two equal rows with wide empty gaps on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no confetti, no sparkles, no extra objects, no interlocking rings, no logos. Use the reference image only for material, lighting, pastel color tone, face design and overall finish. Do not draw the clock, the briefcase or the clover.

Style shared by all six, matching the reference: cute 3D clay toy render, very rounded chunky puffy shapes, smooth soft clay with a gentle satin sheen, bright soft studio light from the upper left, no outlines. Every large surface is a pale, milky, creamy pastel, as if a lot of white clay had been mixed in: high lightness, low to medium saturation. No strong red, no deep purple, no vivid green, no dark heavy shadows. The same small face on each: two big round dark brown eyes with one tiny white highlight, short thick determined eyebrows like a cheerful athlete, a tiny open happy smile in soft coral, light coral pink cheeks. Each mascot is a small athlete with two short stubby arms and two short round feet. Each icon will be shown at only 52 pixels, so use ONE bold simple silhouette, few big parts and strong color separation. All six have the same visual size, are seen from the front with a very slight three-quarter turn, and fill a square well (about as wide as tall).

Top-left, bowling: a chubby milk white bowling pin with two pale coral pink stripes around its neck, face on its belly, hugging a round pale sky blue bowling ball with three small finger holes at its side.

Top-middle, archery: a chubby round archery target seen from the front, with four thick concentric bands from outside to inside: milk white, pale sky blue, pale coral pink, pale butter yellow center. The face sits in the middle. One short thick arrow with a rounded lavender feather end is stuck in the upper right part of the target.

Top-right, shooting range: a chubby pale lavender toy pop-up practice target shaped like a rounded bell on a short stand, wearing big round pale butter yellow ear muffs like a sport shooter. On its tummy is one simple round bullseye of milk white and pale coral pink. Friendly toy, no weapon anywhere.

Bottom-left, golf: a chubby milk white golf ball with soft round dimples, face in the front, proudly holding a short pole with a pale coral pink triangular flag, standing on a small puffy pale mint green grass mound.

Bottom-middle, 100 meter sprint: a chubby pale coral pink running shoe seen from the side, toe pointing right, with a thick milk white sole, pale butter yellow laces, a small pale butter yellow wing on the heel, face on the side of the shoe, two short legs in a lively running pose.

Bottom-right, the festival mascot: a chubby torch. A pale lavender rounded cone handle with a thick pale butter yellow rim, and on top a big soft puffy flame in pale butter yellow blending to pale coral pink. The face is on the flame. Two short arms raised in a cheer.

Each object is complete, fully visible and centered in its own cell with generous empty margin.
```

### 메달과 우승컵 (1:1)

```text
Four NEW award icons for a cozy mobile game, arranged in a clean 2x2 grid with wide empty gaps on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no confetti, no sparkles, no extra objects, no interlocking rings, no logos. Use the reference image only for material, lighting, pastel color tone and overall finish. Do not draw the clock, the briefcase or the clover. No faces on any of the four objects.

Style shared by all four, matching the reference: cute 3D clay toy render, very rounded chunky puffy shapes, smooth soft clay with a gentle satin sheen, bright soft studio light from the upper left, no outlines. High lightness, soft pastel colors like macarons and sugar candy, shadows only a slightly deeper tint of the same color. Each icon will be shown at only 24 to 56 pixels, so use ONE bold simple silhouette, few big parts and strong color separation. The three medals have exactly the same shape, size and pose; only their colors differ. All four are seen from the front and fill a square well.

Top-left, gold medal: a thick round medal disc in warm honey gold (about #FFD45E, rim #F2B84B) with a raised rim and one big simple puffy star in the center, hanging from a short wide V-shaped ribbon in pale coral pink (#FFB8AC) with one milk white stripe.

Top-right, silver medal: the same medal in soft cool silver (about #DDE2EC, rim #BAC3D3) with the same star, ribbon in pale lavender (#CFC0F5) with one milk white stripe.

Bottom-left, bronze medal: the same medal in soft warm bronze (about #EDB48A, rim #D2905F) with the same star, ribbon in pale mint green (#B5E6CB) with one milk white stripe.

Bottom-right, champion cup: a chubby wide trophy cup with two thick round handles in warm honey gold (about #FFD45E), one big puffy milk white star on the front, on a short thick pale lavender base (#CFC0F5), with a small pale mint laurel branch curling on each side of the base.

Each object is complete, fully visible and centered in its own cell with generous empty margin.
```

### 경기 화면 소품 (3:2)

```text
Six NEW game props for cozy mobile sports mini games, arranged in a clean grid of exactly three equal columns and two equal rows with wide empty gaps on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no confetti, no sparkles, no extra objects, no logos. Use the reference image only for material, lighting, pastel color tone and overall finish. Do not draw the clock, the briefcase or the clover.

Style shared by all six, matching the reference: cute 3D clay toy render, very rounded chunky puffy shapes, smooth soft clay with a gentle satin sheen, bright soft studio light from the upper left, no outlines, soft creamy pastel colors, shadows only a slightly deeper tint of the same color. Simple and clean so each one reads at 40 to 120 pixels.

Top-left: one bowling ball seen from behind and slightly above, a perfect sphere in soft sky blue (#8CC8F2 to #BFE0F8) with a gentle marble swirl and three finger holes near the top. No face.

Top-middle: one single bowling pin standing upright, seen exactly from the front, milk white with two coral pink (#F79C8E) stripes around the neck. No face.

Top-right: one toy pop-up practice target standing upright, seen exactly from the front: a flat chunky board cut in the shape of a round head on wide rounded shoulders and chest, like a bowling-pin shaped wooden doll, pale lavender (#D3C4F6) with a thick milk white border. The round head has a small mischievous smiling face with coral cheeks and one small butter yellow ring around the whole face. The middle of the chest has one round bullseye of coral pink and milk white. It stands on a short pale wooden stick base. Friendly toy, no weapon.

Bottom-left: one toy bow for archery held upright, seen from behind the archer: a thick curved bow limb in pale coral pink with a butter yellow grip in the middle and a thin cream string, and one arrow with lavender feathers laid across the center pointing straight up. No hands, no face.

Bottom-middle: one small round fluffy tree seen exactly from straight above, a puffy cloud-like crown in pale mint green (#BDEBCF, shading no deeper than #8FD9C0). No trunk visible, no face.

Bottom-right: one toy starting horn for a race: a chubby pale butter yellow megaphone tilted up to the right, with a coral pink rim and a short lavender handle, and three short thick cream sound puffs coming out. No face.

Each object is complete, fully visible and centered in its own cell with generous empty margin.
```
