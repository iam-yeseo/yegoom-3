# 캐릭터 그림

2026-12-24에 더한 네 마리(몽실·개굴·베리·삐약)의 그림입니다. ElevenLabs의 `gpt-image-2.5-sunburst`로 두 장(투명 배경, 품질 high)을 그렸습니다. 첫 장은 기존 캐릭터 셋(토끼·냥냥·우파)을 참조해 얼굴, 재질, 비율을 맞췄고, 둘째 장은 첫 장을 참조해 같은 네 마리의 동작만 바꿨습니다.

| 키 | 이름 | 생김새 | 바탕색 |
| --- | --- | --- | --- |
| `sheep` | 몽실 | 하늘색 구름 털, 크림색 얼굴, 보라 발 | `#E3F1FC` |
| `frog` | 개굴 | 민트색 몸, 머리 위 새싹, 노란 발 | `#E3F6EE` |
| `hedgehog` | 베리 | 딸기 모양 가시옷, 잎사귀 관 | `#FFE6DF` |
| `chick` | 삐약 | 노란 몸, 알껍데기 모자, 코랄색 발 | `#FFF4CC` |

두 원본으로 정지 그림과 동작 20개를 만듭니다. 작은 그림은 `scripts/prepare-character-thumbs.py`가 만듭니다.

```
python3 scripts/build-character-sprites.py <정지 그림 원본> <동작 그림 원본> <출력 폴더> --install
```

- 생성 기록: ElevenLabs 흐름 `XcLsLSit0ENKQVTYd5Fy`, 정지 그림 `iMwmuKu5JRLeRBR2zkDM`(2048×2048), 동작 그림 `FSslOCUfmDFClBJmpPIM`(3072×2304).
- 두 장 모두 개구리 얼굴에 눈이 한 쌍 더 그려져서 스크립트가 지웁니다. 그림을 다시 만들면 스크립트 위쪽의 눈·손 위치(`EYES`, `EXTRA_EYES`, `HANDS`)도 새 그림에 맞춥니다.

## 정지 그림 프롬프트

> Four NEW mascot characters for a cozy mobile game, joining the family of the three characters in the reference image. Arrange them in a clean 2x2 grid with wide empty gaps on a fully transparent background. No grid lines, no text, no letters, no numbers, no ground shadow, no sparkles, no props, no extra objects. Do not draw the rabbit, the cat or the axolotl from the reference; use them only for style, proportions, face design and material.
>
> Match the reference family exactly: seamless smooth matte clay with a gentle satin sheen, very plump gumdrop-shaped body with the head melting into the body, no neck, no outlines, soft studio light from the upper left, soft gradients only. Faces: two small glossy dark brown oval eyes set wide apart with one tiny white highlight, very large soft airbrushed coral blush patches on the cheeks, a tiny simple mouth in the middle. Short stubby rounded arms resting on the front of the body, two tiny rounded feet at the bottom, a cream belly patch. Pastel palette only: mint, coral, cream, lavender, sky blue, butter yellow. Each character has one playful twist and a silhouette clearly different from the others. Each stands facing the viewer with a very slight three-quarter turn, calm and friendly, both feet flat on the same invisible floor line.
>
> Top-left: a cloud sheep. Its fleece is one fluffy sky-blue cumulus cloud made of about seven big round smooth puffs, not wool texture. Cream face, two short floppy cream ears pointing sideways, one small curl of cloud on the forehead, two cream stubby arms held together on the belly, tiny lavender feet. Small content smile.
>
> Top-right: a sprout frog. Plump fresh mint green body, two big round eye bumps on top of the head with the small dark brown eyes sitting on the front of the bumps, big coral blush, wide tiny happy smile, cream belly. A little sprout with two rounded leaves in slightly deeper mint grows from the middle of the head between the eye bumps. Two stubby arms on the belly, butter yellow feet.
>
> Bottom-left: a strawberry hedgehog. The big rounded coat on its head and back is a plump coral-red strawberry with soft blunt rounded spikes along the outer edge and a few small cream seed dots, topped with a small crown of rounded mint green strawberry leaves. Cream face and cream belly, a tiny brown button nose with a tiny smile, two cream stubby paws held together in front, small cream feet.
>
> Bottom-right: an eggshell chick. Round butter yellow body, wearing the top half of a cream eggshell with a soft rounded zigzag edge as a tilted hat, a few pale lavender speckles on the shell, a tiny rounded coral beak, two stubby yellow wings resting on the belly, a cream belly patch, a small round yellow tail puff peeking out at one side, coral feet.
>
> All four have the same visual height and the same lighting. Each character is complete, fully visible and centered in its own cell with generous empty margin.

## 동작 그림 프롬프트

> Pose sheet of the exact four characters in the reference image, for a sprite animation in a cozy mobile game. Fully transparent background. A strict grid of 4 columns and 3 rows, twelve separate figures, each centered in its own cell with wide empty margins so that nothing touches a neighbour. No grid lines, no text, no letters, no numbers, no ground shadow, no motion lines, no sparkles, no props, no extra objects.
>
> Columns, left to right: the sky-blue cloud sheep, the mint sprout frog, the strawberry hedgehog, the yellow eggshell chick.
>
> Preserve exactly, for every figure: the design, body proportions, head shape, colors, matte clay material, soft light from the upper left, blush size and position, eye size and spacing, the sheep's cloud puffs and forehead curl, the frog's two-leaf sprout, the hedgehog's strawberry coat with cream seeds and leaf crown, the chick's tilted speckled eggshell hat and tail puff, the foot colors. Same camera, same front view with a very slight three-quarter turn, same scale in every cell.
>
> One correction for the frog in every row: it has exactly TWO eyes in total, the pair on the two round bumps on top of its head. There are NO eyes on its face below the bumps, only smooth mint and cream skin with the blush and the mouth.
>
> Change only the pose and expression:
>
> Row 1, waving hello: standing with both feet flat. The arm on the right side of the picture is lifted up and out beside the cheek in a friendly wave, its rounded paw or wing clearly visible outside the body silhouette. The other arm stays on the belly. Eyes open as in the reference, small open happy mouth. The body leans very slightly to the left.
>
> Row 2, cheering: both short arms are lifted up and out beside the cheeks, clearly visible. Eyes are closed into two happy curved arcs like upside-down U shapes, drawn as clean dark brown lines. Mouth open in a big laugh. Both feet are off the floor and hang with the toes turned slightly outward.
>
> Row 3, floating in mid-jump: both arms rest on the belly exactly as in the reference. Eyes open, mouth exactly as in the reference. The body is stretched very slightly taller, and both feet hang down relaxed under the body, toes pointing down.
