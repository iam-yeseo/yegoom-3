# 금고 털기 그림

2026-12-14에 Codex 내장 이미지 생성 도구로 만든 투명 PNG 5장입니다. 예굼방의 자유투와 빙고 타일을 보고 둥근 클레이 질감과 색감을 맞췄습니다. 첫 그림을 나머지 네 장의 참조 이미지로 썼고, 외부 캐릭터나 사진은 합성하지 않았습니다.

| 파일 | 용도 | 크기 |
| --- | --- | --- |
| `open.webp` | 일반 금고 모집 | 882×588 |
| `closed.webp` | 잠긴 금고와 잠든 너구리 | 882×588 |
| `gold.webp` | 세 번째 이월을 받은 황금 금고 | 882×588 |
| `happy.webp` | 금액 확인과 성공 | 480×480 |
| `busted.webp` | 체포 경고와 실패 | 480×480 |
| `tile.webp` | 홈과 게임 목록 | 210×210 |

원본(1536×1024, 1254×1254)은 저장소 옆 `generated_images/vault/`에 보관합니다. 게임에서는 `public/vault/`의 WebP만 씁니다. 금고 장면은 화면에 최대 294px 너비로, 너구리는 138px 이하로 보이므로 그 세 배쯤인 882×588과 480×480으로 줄여 품질 90으로 저장했습니다(다섯 장 합계 약 1.2MB → 0.3MB). 홈 아이콘은 happy.png를 210×210으로 줄인 것입니다.

## 생성 프롬프트

### open.png

Use case: stylized-concept. An original premium 3D toy game asset for YEGOOM Arcade, transparent PNG. A single cute chunky lilac pastel bank safe, its massive round door wide open on the viewer's left, stuffed to the brim with shiny warm yellow blank gold coins and a few little gold bars that spill out onto the ground. At right, nestled against it, a tiny chubby round baby raccoon in a little black knit beanie, mischievous dark chocolate eye mask markings, dot eyes, happy open smile, rosy round pink cheeks, cream belly and stubby paws hugging a big gold coin. Its short striped tail curls up. A tiny coral red dome beacon centered on top of the safe. Large simple shapes, recognizable at mobile sizes. Smooth beautifully shaded softly glossy tactile 3D clay figurines, soft warm studio lighting from upper left, candy pastels, cozy Korean casual game aesthetic, super crisp high quality. Near frontal camera from very slightly above, an intimate single cohesive centered diorama, fills frame with small margin on all sides, proportions of the assembled object slightly wider than tall. All edges clean and fully visible with nothing cut off. Minimal soft contact shadow only. Isolated on true transparent alpha background. No stage, no background, no white outline, no words, no letters, no numbers, no symbols, no watermark. High definition 1536 x 1024.

### closed.png

Make the matching CLOSED state of this mobile game asset. Keep the exact same adorable clay beanie raccoon, rounded proportions, lilac safe body, gold details, tiny unlit coral beacon, lighting and slightly elevated near-front camera angle. Now the circular safe door is shut with the chunky golden hand wheel visible on its front. The raccoon is sweetly asleep sitting on the right leaning its head on the side of the safe, paws folded, eyes curved closed. No coins or gold bars visible anywhere. Wide cohesive composition, entire scene fully visible with a small transparent margin. Same high-end clay material and warm pastel colors. No symbols or text, not even Zzz. Transparent alpha cutout, no glow or background. 1536x1024.

### happy.png

Create a square standalone sprite of ONLY the exact same sweet chubby baby raccoon in the black beanie from the reference. It hugs a single round shiny blank gold coin, tilts its head and winks with a big happy open smile, rosy cheeks and its striped tail curled up. One expressive original character full body, with the same proportions, softly glossy clay figurine material and warm studio light. Centered, fills square frame with a small even margin on all sides, looks legible at tiny sizes. Remove the safe and all other objects. No floor, no shadows outside the figure, no glow, no words or symbols. Transparent alpha. High resolution 1024 x 1024.

### busted.png

Create a square standalone sprite of ONLY the exact same plump baby raccoon in the black beanie from the reference. It sits facing forward, raises its two completely empty paws near its cheeks in surprised surrender, mouth in a little O, wide eyes, two worried raised eyebrows, rosy cheeks. A tiny single dramatic sky blue toy sweat bead just above its head. No coins. Curled striped tail, same proportions, warm lighting and 3D clay figurine material, funny and adorable, no distress. One complete character centered, fills frame with small margins. Remove safe and all other objects. No text, no symbols, no floor, no background, no outline, PNG real transparent alpha cutout. High resolution 1024x1024.

### gold.png

Edit ONLY the paint color on the body, edges and door of the exact bank safe in this reference, changing the lilac paint into rich honey-gold glossy yellow enamel with slightly deeper amber-gold edges for a special jackpot version. Keep the adorable baby raccoon with the black beanie in the exact same pose, coin, gold contents, placement, size, shapes, small red alarm light and composition unchanged. Add two tiny twinkling four point white-gold highlights on the gold safe. Same smooth 3D clay figurine game icon, entire scene fully visible with small transparent margins. No text. No backdrop. PNG cutout on real transparent alpha, high definition 1536 x 1024.
