# 기상시간·퇴근시간·행운점수 아이콘 그림

2026-12-25에 ElevenLabs의 `gpt-image-2.5-sunburst`로 세 개를 한 장(2K, 3:2, 투명 배경, 품질 high)에 그린 뒤, 색이 진해서 파스텔톤으로 한 번 더 생성해 나눈 것입니다. 처음 그림은 재질과 얼굴을 다른 게임과 맞추려고 [상점 아이콘](shop-image-prompts.md)의 원본을 스타일 참조로 걸었고, 두 번째는 처음 그림을 참조로 걸어 모양은 그대로 두고 색만 바꿨습니다. **게임 아이콘을 새로 만들 때는 아래 두 번째 프롬프트의 색(우윳빛이 도는 파스텔)을 기준으로 합니다.**

| 파일 | 게임 | 생김새 | 바탕색 |
| --- | --- | --- | --- |
| `wake.webp` | 기상시간 | 한쪽 눈만 뜬 연한 코랄 분홍 자명종 | `#E3F1FC` |
| `offwork.webp` | 퇴근시간 | 집으로 달려가는 연한 라벤더 서류가방 | `#FFF4CC` |
| `luck.webp` | 행운점수 | 연한 민트 네잎클로버 | `#EEE8FC` |

모두 210×210이고 `public/prediction/`에 있습니다. 원본을 `python3 scripts/prepare-prediction-art.py <원본 PNG>`로 나눕니다. 그림과 바탕색의 짝은 `src/prediction-art.ts`에 있고, 홈과 게임 탭의 목록, 알림, 지난 기록에서 씁니다. 생성 기록은 ElevenLabs의 흐름 `8NPCAU3iBLt8U0pjNP5j`, 처음 결과 `aG3ELnO9LWg9hEp7ARzU`, 지금 쓰는 파스텔 결과 `yppcskg0tzsmNJc4ASkw`입니다. 피그마에는 같은 원본을 420×420으로 줄여 컴포넌트에 넣었습니다.

## 첫 번째 생성 프롬프트 (모양)

> Three NEW app icon objects for a cozy mobile game, arranged side by side in one single row of three equal columns with wide empty gaps, on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no confetti, no sparkles, no extra objects. Use the reference image only for material, lighting, face design and overall finish. Do not draw the lottery machine, the ticket, the slot machine or the name tag.
>
> Style shared by all three, matching the reference: cute 3D clay toy render, very rounded chunky puffy shapes, smooth soft clay with a gentle glossy sheen, soft studio lighting from the upper left, warm pastel colors, no outlines. The same small face on each object: two big round dark brown eyes with one tiny white highlight, a tiny open happy smile, coral rosy cheeks. Each icon will be shown at only 52 pixels, so use ONE bold simple silhouette, few big parts, thick details and strong color separation. All three have the same visual size, are seen from the front with a very slight three-quarter turn, and fill a square well (about as wide as tall).
>
> Left, wake-up time: a chubby round alarm clock. The thick outer ring and body are coral red, the round clock dial is plain cream white with no numbers and no marks. Two big butter yellow bells sit on top with one small thick hammer between them, and two short stubby feet at the bottom. On the dial, the face looks freshly woken up and cheerful: one eye open and one eye winking shut as a bold curved line, a small happy yawn-like open mouth. Above the face, two very short thick dark brown clock hands meet at the top center of the dial. No other parts.
>
> Middle, leaving work: a chubby lavender purple briefcase that is happily running home. A plump rounded briefcase body with one thick rounded handle on top and one big butter yellow clasp at the upper center, the face in the middle of the front, and two short thick legs with round coral red shoes in a lively mid-stride running pose, one foot forward and one kicked back. No arms. No other parts.
>
> Right, luck score: a big plump four-leaf clover with exactly four thick puffy heart-shaped leaves in fresh mint green, slightly lighter toward the edges, with a round soft center where the face sits, and one short thick curved stem at the lower right. No other parts.
>
> Each object is complete, fully visible and centered in its own column with generous empty margin.

## 두 번째 생성 프롬프트 (파스텔톤, 지금 쓰는 그림)

> Repaint the three clay toy icons of the reference image in a soft PASTEL palette. Keep the same three objects, the same shapes, faces, poses, sizes, positions and camera, side by side in one row with wide empty gaps on a fully transparent background. Only the colors and the feeling of the material change.
>
> Color tone, the most important point: every large surface is a pale, milky, creamy pastel, as if a lot of white clay had been mixed into the color. High lightness, low to medium saturation, gentle and airy like macarons and sugar candy. No strong red, no deep purple, no vivid green, no saturated yellow, no dark heavy shadows. Shadows between the parts are only a slightly deeper tint of the same pastel, never brown or grey. The three icons must look like one family and sit softly next to each other.
>
> Left, alarm clock: the thick outer ring, body, hammer and feet are pale coral pink (about #FFB8AC, shading no deeper than #F79C8E). The two bells are pale butter yellow (about #FFE6A0). The round dial is warm milk white (#FFF9F1). The two short clock hands are soft cocoa brown (#8A6A60), with a small butter yellow center.
>
> Middle, running briefcase: the body and handle are pale lavender (about #D3C4F6, shading no deeper than #B9A6EA). The clasp is pale butter yellow (#FFE6A0). The two round shoes are pale coral pink (#FFB8AC).
>
> Right, four-leaf clover: all four heart-shaped leaves and the stem are pale mint green (about #BDEBCF, shading no deeper than #95D6B0), a little lighter toward the edges.
>
> On all three: big round dark brown eyes with one tiny white highlight, a tiny open happy smile in soft coral, light peach pink cheeks. The left clock keeps its wink. Smooth soft clay with a gentle satin sheen, bright soft studio light from the upper left, very rounded chunky puffy shapes, no outlines, no ground shadow, no text, no letters, no numbers, no sparkles, no extra objects.
