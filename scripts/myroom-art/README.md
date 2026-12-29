# 마이룸 그림

`public/myroom/*.webp`(그림마다 보통 크기와 `@2x`)와 `src/myroom/sprites.ts`(그림의 자리와 크기)는 이 폴더의 스크립트가 만듭니다. 손으로 고치지 않습니다.

- `clay.py` 점토 재질·조명·카메라, `room.py` 방(벽지·바닥·크기)과 처음부터 있던 물건 17개, `furniture.py` 두 번째 물건 18개, `themes.py` 체리 다방·한밤의 작업실·유리 온실(물건 18·벽지 6·바닥 6), `girl.py` 몸과 자세, `people.py` 캐릭터 8명의 머리·옷·모자, `parts.py` 갈아입는 머리 모양 4·옷 4·액세서리 3, `dome.py` 전설 유리 진열대, `final.py`·`app.py` 물건과 그림자를 따로 렌더하는 작업, `jobs.py` 그림 표와 작업 목록, `check_shell.py` 벽지·바닥 무늬가 8~12칸에서 넘치지 않는지 재기, `export.py` WebP와 `sprites.ts` 쓰기
- 물건의 자리와 차지하는 칸은 `shared/room-layout.ts`와 같은 좌표를 씁니다. 한쪽을 바꾸면 다른 쪽도 맞춥니다.
- 캐릭터·벽지·바닥의 이름(그림 파일 이름의 앞부분)은 `shared/room-looks.ts`의 열쇠와 같습니다. 하나를 늘리려면 두 곳에 함께 적습니다.
- 물건·벽지·바닥·의자·부품을 늘릴 때는 `jobs.py`의 표에만 적습니다. 렌더와 내보내기가 같은 표를 읽습니다. 이름은 방에 그대로 저장되므로 소문자와 숫자만 씁니다(`shared/myroom.ts`의 규칙. 어긋나면 `jobs.py`가 멈춥니다). 새 벽지·바닥은 `export.py`의 `SEAM`에 이음매 색도 적고 `check_shell.py`를 돌립니다.
- 갈아입는 부품은 64조합을 따로 그리지 않습니다. 머리 층(`head-bob-cherry`: 얼굴·머리 모양·액세서리, 16장)과 몸 층(`wear-sailor`: 옷·팔다리, 4장)을 같은 카메라와 기준점으로 그리고, 앱이 몸 위에 머리를 얹습니다. 방에는 조합 문자열이 아니라 `hair`·`wear`·`acc`를 따로 저장합니다. `bob+sailor+cherry`는 견본을 한 번에 그려 볼 때만 쓰는 이름입니다. 고르는 칸에 보이는 작은 그림은 `part:hair:bob`처럼 부품만 따로 렌더해 `part-hair-bob`으로 내보냅니다(64px 네모).
- 새 의자와, 갈아입는 부품으로 꾸민 캐릭터가 앉는 모든 의자에는 의자 없이 앉은 모습(`sit0`~`sit3`, 정면은 `sits`)을 앉힙니다. 몸 층, 앞으로 나온 의자 조각(`navysofa-0.over0`), 머리 층 순서로 얹습니다. 머리는 의자에 가려지는 데가 거의 없지만 `cat`의 긴 머리만은 등받이 안으로 들어가서, 머리 위에 `navysofa-0.over0-cat`을 한 번 더 얹습니다. 앉는 점은 `sprites.ts`의 `seatFronts`에 있습니다. 푸딩 소파는 딸기우유 소파와 모양이 같아 앉은 자세를 같이 쓰고, 앞으로 나온 조각만 제 색(`pudding-0.over0`)으로 따로 그립니다. 완성형 8종은 새 의자에 앉은 모습만 두 층(`head-mint`, `wear-mint`)이고, 딸기우유 소파와 스툴에 앉은 그림은 예전처럼 의자에 가려진 채로 그립니다.
- 유리 진열대(`dome`)는 받침(`dome-base-0`)과 유리(`dome-glass-0`)를 따로 렌더합니다. 앱이 받침, 인형, 유리의 순서로 얹습니다. 인형이 들어가는 네모는 `dome.py`의 `DOLL`이고 `sprites.ts`의 `domeSpot`으로 갑니다. 둥글어서 어느 쪽으로 돌려도 같은 그림을 씁니다. `dome-0`은 가구함에 보이는 빈 진열대입니다.
- 벽 장식의 자리는 그림의 가운데입니다. 그린 기준점이 가운데가 아닌 것(담쟁이)은 `export.py`의 `MID`가 옮겨 맞춥니다.
- 그림자는 캐릭터끼리 같이 쓰고(`girl.shadow`), 방 그림은 바닥과 벽을 크기 8~12칸마다 따로 만듭니다.
- 진열장 안의 인형은 `public/claw/dolls/`의 그림을 화면에서 겹쳐 그립니다. 여섯 자리의 위치는 `room.py`의 `doll_spots`가 재어 `sprites.ts`의 `dollSpots`로 갑니다(`d:0`·`d:1` 작업. 그림은 만들지 않습니다). 가구함에 보이는 `shelf-0`·`shelf-1`에는 인형이 그려져 있습니다. `tex/`는 창밖 풍경과 액자 기본 그림입니다.

```bash
pip install bpy==5.3.1 numpy pillow scikit-image
```

```bash
scripts/myroom-art/render.sh 3
```

작업 이름을 주면 그 그림만 다시 렌더합니다(`render.sh 1 f:sofa:0`, `render.sh 1 frog/g:stand:s`, `render.sh 1 head+bob+cherry/g:stand:s`, `render.sh 1 shell:walls:star:12`). #123에서 늘어난 그림만 렌더하려면 목록을 받아 넘깁니다.

```bash
python scripts/myroom-art/jobs.py new | tr '\n' '\0' | xargs -0 scripts/myroom-art/render.sh 3
```

그런 다음 `python scripts/myroom-art/export.py`로 내보냅니다. `raw/`에 원본이 있는 그림만 새로 만들고, 없는 그림은 `public/myroom/`의 파일과 `sprites.ts`의 줄을 그대로 둡니다. 자세를 한 줄로 붙인 사람 그림은 그 줄의 원본이 다 있을 때만 새로 만듭니다. 먼저 임시 폴더에 전부 만들어 빠진 그림·빈 파일이 없는지 확인한 뒤에만 옮깁니다. 표에 있는데 원본도 이전 그림도 없거나 그림이 비어 있으면 이름을 알려 주고 실패로 끝나며, `public/myroom/`과 `sprites.ts`는 하나도 바뀌지 않습니다. `OUT=`(그림 폴더)과 `TS=`(`sprites.ts`)로 다른 곳에 써 볼 수 있습니다.
