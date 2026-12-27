# 마이룸 그림

`public/myroom/*.webp`(그림마다 보통 크기와 `@2x`)와 `src/myroom/sprites.ts`(그림의 자리와 크기)는 이 폴더의 스크립트가 만듭니다. 손으로 고치지 않습니다.

- `clay.py` 점토 재질·조명·카메라, `room.py` 방과 가구 17종, `girl.py` 사람과 자세, `final.py`·`app.py` 물건과 그림자를 따로 렌더하는 작업, `jobs.py` 작업 목록, `export.py` WebP와 `sprites.ts` 쓰기
- 물건의 자리와 차지하는 칸은 `src/myroom/layout.ts`와 같은 좌표를 씁니다. 한쪽을 바꾸면 다른 쪽도 맞춥니다.
- 진열장 안의 인형은 `public/claw/dolls/`의 그림을 그대로 씁니다. `tex/`는 창밖 풍경과 액자 기본 그림입니다.

```bash
pip install bpy==5.3.1 numpy pillow scikit-image
```

```bash
scripts/myroom-art/render.sh 3
```

작업 이름을 주면 그 그림만 다시 렌더합니다(`render.sh 1 f:sofa:0`). 그런 다음 `python scripts/myroom-art/export.py`로 내보냅니다. 내보내기는 `raw/`에 모든 그림의 원본이 있어야 합니다.
