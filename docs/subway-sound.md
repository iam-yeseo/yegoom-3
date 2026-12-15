# 초속 0cm 리마스터 효과음

2026-12-15에 [ElevenLabs Sound Effects v2](https://elevenlabs.io/sound-effects) 모델 `eleven_text_to_sound_v2`로 생성했습니다. 아래 파일은 `public/subway/sfx/`에 있어 게임을 실행할 때 ElevenLabs에 접속하지 않습니다. 배경음악은 기존 [ElevenLabs Music 연주곡](sound-sources.md#게임별-배경음악-2026-12-12)을 유지합니다.

| 파일 | 용도 | ElevenLabs generation_id | 원본 구간(초) |
| --- | --- | --- | --- |
| `surface.mp3` | 지상 운전실에서 들리는 바퀴와 바람 | `IAMkqpcZEDmAe50MAMe5` | 0–6 반복 |
| `tunnel.mp3` | 터널 벽에 울리는 주행음 | `XC96lePtRC0zpS5cx8at` | 0–6 반복 |
| `brake.mp3` | 브레이크 마찰 | `rC1Y2f20JgIGx2cQzdsp` | 0–4 반복 |
| `depart.mp3` | 출발 차임 | `l2zKPU62IgTBXCca0AZL` | 0–1.30 |
| `notch.mp3` | 제동 손잡이를 한 단 움직일 때 | `zBdaPcoLTyaDhMPvVijm` | 0.24–0.40 |
| `emergency.mp3` | 손잡이를 비상 제동 위치로 옮길 때 | `JSVcOiPEvqAPJ8NKOQgo` | 0.07–0.50 |
| `alarm.mp3` | 시간 초과 경고음 세 번 | `zbSfUngsr7Ztg4yFlh2g` | 0–0.61 |
| `hiss.mp3` | 정차 직후 공기 배출 | `cb7pGAdM1dCAr8yZvEgF` | 0–0.84 |
| `arrive.mp3` | 정차 오차 30cm 이내 차임 | `BxAJuudQSu1KO8GHgCnN` | 0–1.55 |
| `doors.mp3` | 정차 오차 30cm 초과 출입문 소리 | `6rl8FP5qzsSr8e3h2LgH` | 0–1.68 |

## 가공과 재생

- 운전실에서 듣는 거리감을 맞추기 위해 극저음과 고음을 정리하고 최대 진폭을 0.76으로 맞춘 뒤 44.1kHz 모노 MP3 128kbps로 저장했습니다. 두 차임은 같은 역 안내음 프롬프트에서 나온 서로 다른 소리입니다.
- 반복음은 생성할 때 `loop`를 켰습니다. 반복 경계를 원본 가운데로 옮기고 앞뒤에 각각 0.25초씩 이어지는 소리를 덧붙였습니다. 주행음은 0.25–6.25초, 마찰음은 0.25–4.25초를 반복합니다.
- [재생 코드](../src/subway/sound.ts)는 코스에 맞는 주행음 한 종류만 불러옵니다. 속도가 떨어지면 주행음의 음높이와 음량이 낮아지고, 마찰음은 열차의 실제 제동력이 오르내리는 속도에 맞춰 변합니다. 정차 직전 1.5m/s부터 마찰음도 줄어듭니다.
