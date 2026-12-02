# 예굼방 캐릭터 8방향

[정면 Lottie 5종과 GIF 미리보기](lottie/) · [부위별 움직임 예시](rigged/yegoom-motion.gif)

![캐릭터 5종의 8방향 비교](turnarounds/all-angles.png)

[부위별 편집용 SVG 40개와 포즈 편집기](rigged/)에서 양팔과 양다리를 따로 움직일 수 있습니다. 아래의 `angles/`는 기존 정지 이미지입니다.

## 캐릭터별 파일

| 캐릭터 | 각도별 SVG | 왼쪽으로 도는 PNG | 오른쪽으로 도는 PNG |
| --- | --- | --- | --- |
| 흉폭한 곰돌이 | [bear](angles/bear/) | [왼쪽](turnarounds/yegoom-bear-left.png) | [오른쪽](turnarounds/yegoom-bear-right.png) |
| 여유 넘치는 핑크 토끼 | [rabbit](angles/rabbit/) | [왼쪽](turnarounds/yegoom-rabbit-left.png) | [오른쪽](turnarounds/yegoom-rabbit-right.png) |
| 바보 같은 여우 | [fox](angles/fox/) | [왼쪽](turnarounds/yegoom-fox-left.png) | [오른쪽](turnarounds/yegoom-fox-right.png) |
| 활발한 치즈냥이 | [cat](angles/cat/) | [왼쪽](turnarounds/yegoom-cat-left.png) | [오른쪽](turnarounds/yegoom-cat-right.png) |
| 졸린 강아지 | [puppy](angles/puppy/) | [왼쪽](turnarounds/yegoom-puppy-left.png) | [오른쪽](turnarounds/yegoom-puppy-right.png) |

## 방향과 파일명

좌우는 화면 기준입니다. 파일명 끝의 세 자리 숫자가 각도입니다.

| 화면 방향 | 정면 | 앞 사선 | 옆면 | 뒤 사선 | 뒷면 |
| --- | --- | --- | --- | --- | --- |
| 왼쪽 | 000 | 045 | 090 | 135 | 180 |
| 오른쪽 | 000 | 315 | 270 | 225 | 180 |

시트 두 장은 정면과 뒷면을 공유합니다. 한 바퀴 돌리려면 숫자가 작은 순서대로 표시한 뒤 315에서 000으로 돌아옵니다.

## 편집과 사용

- SVG 40개는 투명 배경의 512 × 512 정지 이미지입니다. viewBox는 모두 `0 0 400 400`이고 발끝 높이가 같습니다. `000`은 정면 원본의 도형을 그대로 사용합니다.
- 그룹 ID에는 캐릭터와 각도가 들어갑니다. 예를 들어 `bear-090-head`는 왼쪽 옆면의 머리입니다. 가려진 부위는 생략했으며 두 발은 몸통과 이어져 있습니다.
- 양방향 시트 10장은 SVG에서 흰 배경으로 렌더링한 3840 × 830 PNG입니다. 각도별 SVG를 디자인 기준으로 사용하세요.
- 곰돌이의 송곳니, 토끼의 접힌 귀, 강아지의 눈무늬는 캐릭터 자신의 왼쪽에 있습니다. 여우와 고양이의 꼬리도 한쪽으로 휘어 있어 315°에서는 몸에 가려집니다. 반대 방향에는 해당 각도의 파일을 쓰세요.

## 정면 원본

투명 배경의 512 × 512 SVG입니다. 다섯 캐릭터는 발끝 높이를 맞췄습니다. 머리와 팔은 별도 그룹이며 두 발은 몸통과 이어져 있습니다.

| 캐릭터 | 편집 파일 |
| --- | --- |
| 흉폭한 곰돌이 | [bear](front/yegoom-bear.svg) |
| 여유 넘치는 토끼 | [rabbit](front/yegoom-rabbit.svg) |
| 바보 같은 여우 | [fox](front/yegoom-fox.svg) |
| 활발한 치즈냥이 | [cat](front/yegoom-cat.svg) |
| 졸린 강아지 | [puppy](front/yegoom-puppy.svg) |

[기존 곰돌이 턴어라운드 시안](turnarounds/yegoom-bear.png)

## 시안

[첫 스케치](concepts/01-sketch.png) · [등신 조정](concepts/02-proportions.png) · [첫 채색](concepts/03-color-study.png) · [최종 배색과 대표 포즈](concepts/04-color-final.png)

정면의 정확한 색상과 윤곽은 SVG를 기준으로 합니다.

