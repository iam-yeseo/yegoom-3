# 벼락퀴즈대회 그림

2026-12-24에 ElevenLabs의 `gpt-image-2.5-sunburst`로 네 장면을 한 장(2K, 투명 배경)에 그려 나눈 것입니다. 한 번에 그려서 네 장면의 마스코트가 같습니다. 다른 캐릭터나 사진은 참조하지 않았습니다.

| 파일 | 용도 | 크기 |
| --- | --- | --- |
| `open.webp` | 문제가 열렸을 때 | 360×360 |
| `sleep.webp` | 닫혀 있거나 결과를 기다릴 때 | 360×360 |
| `win.webp` | 정답 결과 창 | 360×360 |
| `carry.webp` | 틀렸거나 상금이 이월됐을 때 | 360×360 |
| `tile.webp` | 홈과 게임 목록 | 210×210 |

`tile.webp`는 `open.webp`와 같은 장면을 줄인 것입니다. 게임에서는 `public/quiz/`의 WebP만 씁니다. 생성 기록은 ElevenLabs의 흐름 `oRquopT8Dkmp5uxTZQb2`, 결과 `x7xT2QbMw16Pbfldkj6U`입니다.

## 생성 프롬프트

> Four separate cute 3D clay toy renders of THE SAME mascot character arranged in a clean 2x2 grid with wide empty gaps, on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow.
>
> The mascot: a chubby rounded little lightning bolt, warm sunny pastel yellow, soft slightly glossy clay, one simple bold zigzag bolt silhouette with very rounded corners, small stubby arms and feet, big round dark brown eyes, tiny smile, rosy cheeks.
> Style: cute 3D clay toy render, rounded chunky shapes, soft slightly glossy material, soft studio lighting from the upper left, warm pastel colors, no outlines.
>
> Top-left: the mascot leaning forward and slapping a big round coral-red quiz buzzer button on a cream base with one hand, excited open smile. Very simple and bold so it still reads as a tiny app icon.
> Top-right: the mascot asleep, sitting and leaning on a small fluffy lavender clay cloud, eyes closed in happy curves, calm.
> Bottom-left: the mascot jumping with both arms up, holding one shiny gold coin over its head, a few small coral, mint, sky-blue confetti pieces floating around it, big happy open smile.
> Bottom-right: the mascot sheepish, slightly drooping, worried eyebrows, wobbly smile and one sky-blue sweat drop, hugging a closed round mint-green drawstring money pouch tightly.
>
> Each character fully visible and centered in its own cell with generous empty margin.
