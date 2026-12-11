# 효과음 출처

게임 효과음은 [Freesound](https://freesound.org)에서 받은 소리를 다듬어 씁니다.
가능하면 **CC0**(출처 표기 의무 없음) 소리를 고르고, 소리마다 아래 표에 링크·작성자·라이선스를 남깁니다.
CC BY·CC BY-NC 소리를 쓰게 되면 출처 표기 의무가 생기므로 게임 안 크레딧도 함께 챙깁니다.

받는 파일은 로그인 없이 받을 수 있는 고음질 미리듣기(`-hq.mp3`, 128kbps)입니다.
잘라내고, 끝을 부드럽게 줄이고, 최대 음량을 -1 dBFS에 맞춘 뒤 44.1kHz 모노 96kbps MP3로 저장합니다.
소리마다 체감 음량이 달라서 최종 음량은 코드의 `GAIN`에서 맞춥니다.

## 자유투 (`public/freethrow/sfx/`, 2026-12-11)

`scripts/prepare-freethrow-sounds.sh`를 실행하면 다시 만들 수 있습니다. 음량은 `src/freethrow/sound.ts`의 `GAIN`에서 맞춥니다.

| 파일 | 쓰는 곳 | 원본 | 작성자 | 라이선스 | 자른 구간 |
| --- | --- | --- | --- | --- | --- |
| `grab.mp3` | 공 잡기 | [basketball grab 2versions](https://freesound.org/s/450725/) | kyles | CC0 | 0–0.32초 (첫 번째 버전) |
| `throw.mp3` | 던지기 | [Whoosh](https://freesound.org/s/60013/) | qubodup | CC0 | 전체 0.43초 |
| `rim.mp3` | 림에 맞음 | [hit - metallic - basketball hoop pipe 01](https://freesound.org/s/406490/) | Anthousai | CC0 | 0–0.9초 |
| `board.mp3` | 백보드에 맞음 | [Basketball backboard](https://freesound.org/s/324247/) | PerMagnusLindborg | CC0 | 전체 0.62초 |
| `net.mp3` | 그물 통과 | [Basketball Swish](https://freesound.org/s/716930/) | vhschool2019 | CC0 | 전체 0.5초 |
| `floor.mp3` | 바닥에 튕김 | [Basketball 3](https://freesound.org/s/319785/) | zmobie | CC0 | 전체 0.46초 |
| `cheer.mp3` | 골 성공 | [Voice_Crowd_Small_Expression_Applause_Cheer_Stereo](https://freesound.org/s/752709/) | Nox_Sound | CC0 | 0.05–1.85초 |
| `sad.mp3` | 실패 | [disappointed aww](https://freesound.org/s/727358/) | kanyonwyvern | CC0 | 0.18–1.48초 |
