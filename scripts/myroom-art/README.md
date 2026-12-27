# 마이룸 그림

`public/myroom/*.webp`(그림마다 보통 크기와 `@2x`)와 `src/myroom/sprites.ts`(그림의 자리와 크기)는 이 폴더의 스크립트가 만듭니다. 손으로 고치지 않습니다.

- `clay.py` 점토 재질·조명·카메라, `room.py` 방(벽지·바닥·크기)과 처음부터 있던 물건 17개, `furniture.py` 새 물건 18개, `girl.py` 몸과 자세, `people.py` 캐릭터 8명의 머리·옷·모자, `final.py`·`app.py` 물건과 그림자를 따로 렌더하는 작업, `jobs.py` 작업 목록, `export.py` WebP와 `sprites.ts` 쓰기
- 물건의 자리와 차지하는 칸은 `src/myroom/layout.ts`와 같은 좌표를 씁니다. 한쪽을 바꾸면 다른 쪽도 맞춥니다.
- 캐릭터·벽지·바닥의 이름(그림 파일 이름의 앞부분)은 `src/myroom/looks.ts`의 열쇠와 같습니다. 하나를 늘리려면 두 곳에 함께 적습니다.
- 그림자는 캐릭터끼리 같이 쓰고(`girl.shadow`), 방 그림은 바닥과 벽을 크기 8~12칸마다 따로 만듭니다.
- 진열장 안의 인형은 `public/claw/dolls/`의 그림을 화면에서 겹쳐 그립니다. 여섯 자리의 위치는 `room.py`의 `doll_spots`가 재어 `sprites.ts`의 `dollSpots`로 갑니다(`d:0`·`d:1` 작업. 그림은 만들지 않습니다). 가구함에 보이는 `shelf-0`·`shelf-1`에는 인형이 그려져 있습니다. `tex/`는 창밖 풍경과 액자 기본 그림입니다.

```bash
pip install bpy==5.3.1 numpy pillow scikit-image
```

```bash
scripts/myroom-art/render.sh 3
```

작업 이름을 주면 그 그림만 다시 렌더합니다(`render.sh 1 f:sofa:0`, `render.sh 1 frog/g:stand:s`, `render.sh 1 shell:walls:star:12`). 그런 다음 `python scripts/myroom-art/export.py`로 내보냅니다. 내보내기는 `raw/`에 모든 그림의 원본이 있어야 합니다.
