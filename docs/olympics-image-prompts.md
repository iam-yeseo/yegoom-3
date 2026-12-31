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
