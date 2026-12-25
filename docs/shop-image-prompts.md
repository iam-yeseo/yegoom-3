# 상점 아이콘 그림

2026-12-24에 ElevenLabs의 `gpt-image-2.5-sunburst`로 네 개를 한 장(2K, 1:1, 투명 배경, 품질 high)에 그려 나눴고, 색이 진해서 2026-12-25에 처음 그림을 참조로 걸어 파스텔톤으로 다시 생성했습니다. 모양은 그대로 두고 색만 바꿨습니다. 처음 그림은 재질과 얼굴을 게임 그림과 맞추려고 [벼락퀴즈대회 그림](quiz-image-prompts.md)의 원본을 스타일 참조로 걸었습니다. 40px까지 줄여 쓰므로 큰 덩어리 몇 개와 서로 다른 색으로 구분합니다.

| 파일 | 상품 | 생김새 | 바탕색 |
| --- | --- | --- | --- |
| `lotto.webp` | 데일리 로또 | 연한 색 공 다섯 개가 든 연한 라벤더 추첨기 | `#E3F1FC` |
| `speetto.webp` | 스피또 | 반쯤 긁힌 연한 민트 복권과 꿀빛 동전 | `#FFE6DF` |
| `slot.webp` | 슬롯머신 | 체리·별·포도가 보이는 연한 코랄 분홍 기계 | `#FFF4CC` |
| `tag.webp` | 별명 태그 | 라벤더 끈을 단 분홍·버터·민트 이름표 | `#EEE8FC` |

모두 210×210이고 `public/shop/`에 있습니다. 원본을 `python3 scripts/prepare-shop-art.py <원본 PNG>`로 나눕니다. 스크립트는 그림 사이의 빈 줄을 찾아 자르므로 그림이 정확히 절반에 있지 않아도 됩니다. 그림과 바탕색의 짝은 `src/shop-art.ts`에 있고, 상점 목록과 홈의 지금 할 일(로또 결과, 런칭 선물), 알림 목록(로또, 스피또 당첨)에서 씁니다. 생성 기록은 ElevenLabs의 흐름 `Ij95Co0GJuklYNndU44K`, 처음 결과 `ShhMzd2ThnFZ9lTzsv4B`, 지금 쓰는 파스텔 결과 `XjTXrNR263U5P49AvXV8`입니다. 피그마에는 같은 원본을 420×420으로 줄여 `그림/데일리 로또` 같은 컴포넌트 네 개에 넣었습니다.

## 첫 번째 생성 프롬프트 (모양)

> Four NEW app icon objects for the shop of a cozy mobile game, arranged in a clean 2x2 grid with wide empty gaps on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no confetti, no sparkles, no extra objects. Use the reference image only for material, lighting, face design and overall finish. Do not draw the lightning bolt, the cloud, the buzzer or the pouch.
>
> Style shared by all four, matching the reference: cute 3D clay toy render, very rounded chunky puffy shapes, smooth soft clay with a gentle glossy sheen, soft studio lighting from the upper left, warm pastel colors, no outlines. The same small face on each object: two big round dark brown eyes with one tiny white highlight, a tiny open happy smile, coral rosy cheeks. Each icon will be shown at only 40 to 56 pixels, so use ONE bold simple silhouette, few big parts, thick details and strong color separation. All four have the same visual size, are seen from the front with a very slight three-quarter turn, and fill a square well (about as wide as tall).
>
> Top-left, lottery: a chubby lotto drawing machine. A big round clear glass ball bowl with a soft white highlight, holding exactly five big plain clay balls with no markings on them (butter yellow, coral red, mint green, lavender, sky blue), sitting on a short wide lavender purple base. The face is on the front of the base. One plain butter yellow ball sits in a small round tray opening at the bottom of the base. No other parts.
>
> Top-right, scratch ticket: a thick puffy rounded-rectangle ticket in fresh mint green, slightly tilted, with small round scalloped notches on its left and right edges. On its upper half is one big smooth silver-grey scratch panel, and the right half of that panel has been scratched away with a wavy edge to reveal one big golden star on a cream background. The face is on the lower half of the ticket. One thick plain shiny gold coin leans against the lower right corner, touching the scratched edge. No other parts.
>
> Bottom-left, slot machine: a chubby coral red slot machine with a rounded top, a wide cream window with exactly three reels, each reel showing one big simple symbol: a red cherry pair, a golden star, a purple grape bunch. One short thick arm lever on the right side with a big butter yellow ball knob. The face is on the front of the body under the window. A small cream coin tray lip at the bottom. No other parts.
>
> Bottom-right, nickname tag: a thick puffy name tag shaped like a wide rounded pill, its clay surface blending smoothly from pastel pink through butter yellow to mint green, slightly tilted. The face is in the middle of the tag. At its upper left corner is one round hole with a cream ring, and a short thick lavender purple cord loops through the hole and ties into a small bow. The tag is plump and tall enough to fill a square nicely. No other parts.
>
> Each object is complete, fully visible and centered in its own cell with generous empty margin.

## 두 번째 생성 프롬프트 (파스텔톤, 지금 쓰는 그림)

> Repaint the four clay toy icons of the reference image in a soft PASTEL palette. Keep the same four objects, the same shapes, faces, poses, sizes, positions and camera, in the same clean 2x2 grid with wide empty gaps on a fully transparent background. Only the colors and the feeling of the material change.
>
> Color tone, the most important point: every large surface is a pale, milky, creamy pastel, as if a lot of white clay had been mixed into the color. High lightness, low to medium saturation, gentle and airy like macarons and sugar candy. No strong red, no deep purple, no vivid green, no saturated yellow, no dark grey, no dark heavy shadows. Shadows between the parts are only a slightly deeper tint of the same pastel, never brown or grey. The four icons must look like one family and sit softly next to each other.
>
> Top-left, lotto drawing machine: the base and the small tray are pale lavender (about #D3C4F6, shading no deeper than #B9A6EA). The clear glass bowl stays clear with a soft white highlight and a thin pale lavender-white rim. The five plain balls are pale butter yellow (#FFE6A0), pale coral pink (#FFB8AC), pale mint (#BDEBCF), pale lavender (#D3C4F6) and pale sky blue (#BFE0F8). The ball in the tray is pale butter yellow.
>
> Top-right, scratch ticket: the ticket body is pale mint green (about #BDEBCF, shading no deeper than #95D6B0). The scratch panel is a very light, warm silver (#DCDDE6), smooth. The scratched-away part is milk white cream (#FFF9F1) with one big pale honey yellow star (#FFD98A). The coin is pale honey yellow (#FFE09A, rim no deeper than #F3C46A) with a simple star.
>
> Bottom-left, slot machine: the body is pale coral pink (about #FFB8AC, shading no deeper than #F79C8E). The window frame, the reels and the coin tray are warm milk white (#FFF9F1). The symbols are soft pastels but still easy to tell apart: a rose pink cherry pair (#F58E8E) with a mint leaf, a pale honey yellow star (#FFD98A), a lavender grape bunch (#B9A6EA) with a mint leaf. The lever arm is pale lavender-white, its ball knob is pale butter yellow (#FFE6A0).
>
> Bottom-right, nickname tag: the tag blends very softly from pale baby pink (#FFD0DA) through pale butter yellow (#FFEDB5) to pale mint (#C6EFD6). The ring is milk white. The cord and its bow are pale lavender (#D3C4F6).
>
> On all four: big round dark brown eyes with one tiny white highlight, a tiny open happy smile in soft coral, light peach pink cheeks. Smooth soft clay with a gentle satin sheen, bright soft studio light from the upper left, very rounded chunky puffy shapes, no outlines, no ground shadow, no text, no letters, no numbers, no sparkles, no extra objects.
