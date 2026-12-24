# 수다방 이모지 그림

2026-12-24에 ElevenLabs의 `gpt-image-2.5-sunburst`로 여섯 개를 한 장(2K, 3:2, 투명 배경, 품질 high)에 그려 나눈 것입니다. 한 번에 그려서 얼굴 셋과 나머지의 빛과 재질이 같습니다. 다른 캐릭터나 사진은 참조하지 않았습니다. 반응 칩에서 18px로 보이므로 작게 줄여도 구분되는 단순한 모양과 서로 다른 색으로 골랐습니다.

| 파일 | 반응 | 색 |
| --- | --- | --- |
| `heart.webp` | 하트 | 코랄 |
| `thumb.webp` | 엄지 | 크림 노랑, 보라 소매 |
| `laugh.webp` | 웃음 | 노랑 |
| `wow.webp` | 놀람 | 보라 |
| `sad.webp` | 눈물 | 하늘 |
| `check.webp` | 확인 | 민트 |

모두 120×120이고 `public/chat/`에 있습니다. 원본을 `python3 scripts/prepare-chat-art.py <원본 PNG>`로 나눕니다. 생성 기록은 ElevenLabs의 흐름 `ewr2FbuqHRLCgGny0DFe`, 결과 `5hzkKwN2n2eAPzQ4RJJg`입니다. 피그마에는 같은 원본을 192×192로 줄여 `이모지/…` 컴포넌트 여섯 개로 넣었습니다.

## 생성 프롬프트

> A set of six separate chat reaction emoji for a cozy mobile game app, arranged in a clean 3 columns by 2 rows grid with wide empty gaps, on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no sparkles, no extra objects.
>
> Style shared by all six: cute 3D clay toy render, very round chubby puffy shapes, smooth soft matte clay with a gentle satin sheen, soft studio lighting from the upper left, warm pastel colors, no outlines. The faces belong to one family: small glossy dark brown oval eyes, soft blurry coral blush circles on both cheeks, tiny simple mouths. Each emoji must still be instantly readable at 16 pixels, so use one bold simple silhouette, big clear facial features and strong color separation. All six have the same visual size and are seen straight from the front.
>
> Top-left: a plump puffy heart in warm coral red, with a tiny content smile, small dark eyes and blush cheeks.
> Top-center: a chubby mitten-like clay hand giving a thumbs up, creamy butter yellow, thick rounded thumb pointing up, fingers simplified into soft folds, with a short lavender knitted cuff at the wrist. No face.
> Top-right: a round sunny pastel yellow face laughing out loud, eyes squeezed shut into two bold dark brown curved arcs, very wide open mouth with a soft coral tongue, blush cheeks.
> Bottom-left: a round lavender purple face, surprised, big wide round dark brown eyes with one white highlight each, small raised eyebrows, a bold round open O-shaped mouth, blush cheeks.
> Bottom-center: a round pastel sky blue face, sad, big watery dark brown eyes, eyebrows tilted up in the middle, small wobbly downturned mouth, one large glossy light blue teardrop on one cheek, blush cheeks.
> Bottom-right: a puffy rounded square in fresh mint green with one thick chunky cream white check mark raised on its front. No face.
>
> Each emoji fully visible and centered in its own cell with generous empty margin.
