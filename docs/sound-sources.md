# 효과음 출처

게임 효과음은 [Freesound](https://freesound.org)에서 받은 소리를 다듬어 씁니다.
가능하면 **CC0**(출처 표기 의무 없음) 소리를 고르고, 소리마다 아래 표에 링크·작성자·라이선스를 남깁니다.
CC BY·CC BY-NC 소리를 쓰게 되면 출처 표기 의무가 생기므로 게임 안 크레딧도 함께 챙깁니다.

받는 파일은 로그인 없이 받을 수 있는 고음질 미리듣기(`-hq.mp3`, 128kbps)입니다.
잘라내고, 끝을 부드럽게 줄이고, 최대 음량을 -1 dBFS에 맞춘 뒤 44.1kHz 모노 96kbps MP3로 저장합니다.
소리마다 체감 음량이 달라서 최종 음량은 코드의 `GAIN`에서 맞춥니다.

`scripts/prepare-sounds.sh [게임...]`을 실행하면 아래 파일을 다시 만들 수 있습니다(게임을 빼면 전부).
소리를 바꾸거나 추가할 때는 이 스크립트의 표와 아래 표를 함께 고칩니다.

## 자유투 (`public/freethrow/sfx/`, 2026-12-11)

음량은 `src/freethrow/sound.ts`의 `GAIN`에서 맞춥니다.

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

## 승부차기 (`public/penalty/sfx/`, 2026-12-11)

음량은 `src/penalty/sound.ts`의 `PENALTY_CLIPS`에서 맞춥니다. 공을 잡는 소리는 자유투의 `grab.mp3`를 같이 씁니다.
골망과 선방 소리는 원본이 작고 순간적이라 압축(`acompressor`)을 걸어 소리를 키웠습니다.

| 파일 | 쓰는 곳 | 원본 | 작성자 | 라이선스 | 자른 구간 |
| --- | --- | --- | --- | --- | --- |
| `whistle.mp3` | 킥 차례 시작 | [Referee whistle sound](https://freesound.org/s/538422/) | Rosa-Orenes256 | CC0 | 전체 0.54초 |
| `kick.mp3` | 킥 | [Soccer Ball Kick](https://freesound.org/s/555042/) | bittermelonheart | CC0 | 0–0.4초 |
| `net.mp3` | 골 | [soccer net](https://freesound.org/s/816989/) | Luisa_Sanchez | CC0 | 0.05–0.72초 |
| `save.mp3` | 골키퍼 선방 | [Glove Catch 12 FF003](https://freesound.org/s/164536/) | martinimeniscus | CC0 | 0.22–0.62초 |
| `post.mp3` | 골대에 맞음 | [ANI Big Pipe Hit](https://freesound.org/s/244983/) | ani_music | CC0 | 0–0.8초 |
| `cheer.mp3` | 골 성공 (관중 함성) | [goalloop](https://freesound.org/s/113698/) | huubjeroen | CC0 | 0–2.2초 |
| `sad.mp3` | 실패 (관중 "오~") | [Group Ooh 2](https://freesound.org/s/870651/) | CHallSmith | CC0 | 0.3–2.6초 |
