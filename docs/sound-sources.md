# 게임 음원 출처

[초속 0cm](subway-sound.md), 금고 털기, 예굼탐정단, [붕어빵 타이쿤](bungeo-audio.md), 야추다이스, 마이룸, 예기요, [제1회 예굼 올림픽](#제1회-예굼-올림픽-2026-12-31)은 ElevenLabs로 음원을 만들었습니다. 그 외 게임의 효과음은 [Freesound](https://freesound.org)에서 받은 소리를 다듬어 씁니다.
가능하면 **CC0**(출처 표기 의무 없음) 소리를 고르고, 소리마다 아래 표에 링크·작성자·라이선스를 남깁니다.
CC BY·CC BY-NC 소리를 쓰게 되면 출처 표기 의무가 생기므로 게임 안 크레딧도 함께 챙깁니다.

받는 파일은 로그인 없이 받을 수 있는 고음질 미리듣기(`-hq.mp3`, 128kbps)입니다.
잘라내고, 끝을 부드럽게 줄이고, 최대 음량을 -1 dBFS에 맞춘 뒤 44.1kHz 모노 96kbps MP3로 저장합니다.
소리마다 체감 음량이 달라서 최종 음량은 코드의 `GAIN`에서 맞춥니다.

`scripts/prepare-sounds.sh [게임...]`을 실행하면 Freesound에서 가져온 파일을 다시 만들 수 있습니다(게임을 빼면 해당 게임 전부).
뽑기 모터 소리는 끝을 앞부분에 겹쳐 이음매 없는 반복 구간으로 만들고, MP3 대신 11.025kHz WAV로 저장합니다(MP3는 앞뒤에 빈 구간이 붙어 반복할 때 틱 소리가 납니다).
불러오기와 재생은 모든 게임이 `src/audio/clips.ts`를 같이 씁니다.
Freesound 소리를 바꾸거나 추가할 때는 이 스크립트의 표와 아래 표를 함께 고칩니다.

## 금고 털기 (`public/vault/audio/`, 2026-12-14)

ElevenLabs Music v2로 만든 무보컬 테마 한 곡과 Sound Effects v2로 만든 효과음 일곱 개를 게임에 넣었습니다. 재생할 때 API 키나 외부 음원 서버는 필요하지 않습니다.

| 파일 | 쓰는 곳 |
| --- | --- |
| `music.mp3` | 〈살금살금 예굼은행〉. 현을 짧게 뜯는 소리와 낮은 관악기가 번갈아 나옵니다. 48초 원곡에서 38.401초를 반복합니다. |
| `coin.mp3` | 골드를 담을 때 짤랑. 금액 버튼에 따라 음높이가 달라집니다. |
| `tick.mp3` | 초기화, 냄새만 맡기 선택, 효과음 켜기, 보고서에서 한 사람씩 금액을 공개할 때 나는 다이얼 소리입니다. |
| `seal.mp3`, `sniff.mp3`, `busted.mp3` | 금액이 확정되면 철컥, 0G면 킁킁, 초과로 체포되면 짧은 사이렌이 울립니다. |
| `win.mp3`, `fail.mp3` | 보고서에서 지급 성공과 합계 초과를 구분합니다. 아무도 오지 않으면 금고를 잠그고, 다들 0G를 골랐으면 코를 킁킁거립니다. |

화면 상단에서 음악과 효과음을 따로 끌 수 있습니다. 켜 둔 채널만 불러오고, 이 기기의 선택을 기억합니다. 배경음악은 화면에 들어가면 바로 나옵니다([언제 시작하나](#언제-시작하나-2026-12-25)). 결과가 나올 때 음악이 잠시 작아집니다. 탭을 숨기면 재생을 멈추고, 게임에서 나가면 소리를 모두 정리합니다.

원본 MP3 여덟 개를 표와 같은 이름으로 모은 뒤 저장소 루트에서 `bash scripts/prepare-vault-audio.sh <원본 폴더>`를 실행합니다. Python, NumPy, FFmpeg가 필요합니다. 게임 파일은 44.1kHz 모노 128kbps MP3입니다. 음악은 `make-music-loop.py`로 양쪽에 0.25초씩 덧댑니다. 곡을 바꾸면 출력한 반복 길이를 `src/vault/audio.ts`에 반영하고, 효과음을 바꾸면 변환 스크립트의 시작점과 길이, 음량, 페이드 시작점을 다시 맞춥니다.

## 야추다이스 (`public/yacht/audio/`, 2026-12-17)

ElevenLabs Music v2.5(`eleven_music_v2_5`)로 만든 무보컬 곡 두 개와 Sound Effects v3(`eleven_text_to_sound_v3`)로 만든 효과음 여덟 개입니다. 원본과 탈락한 후보는 ElevenLabs 작업 공간의 **야추다이스 • 배경음악과 효과음** 플로에 있습니다. 곡은 후보 두 개, 효과음은 후보 두세 개 중에서 사용자가 직접 골랐습니다. 게임은 저장소의 MP3만 재생합니다.

| 파일 | 쓰는 곳 | 프롬프트 요약 | ElevenLabs generation_id |
| --- | --- | --- | --- |
| `music.mp3` | 같이 하기 배경음악. 40초 원곡에서 33.102초를 반복합니다. | 116BPM 칼립소 팝, 스틸 드럼·우쿨렐레·통통 튀는 베이스·박수·우드블록 | `KlKEt7Yg1CMtFMGnYaJd` |
| `single.mp3` | 혼자 하기 배경음악. 40초 원곡에서 31.313초를 반복합니다. | 92BPM 보사노바 라운지, 나일론 기타·로즈·비브라폰·브러시 드럼 | `A89UJUCkyH9F7WfLY7eN` |
| `roll.mp3` | 굴리기, 혼자 하기에서 첫 주사위를 굴리며 시작할 때 | 가죽 컵에서 흔든 주사위 다섯 개가 펠트 쟁반에 구름 | `sxtPb1wBiNVMskxTdZNH` |
| `hold.mp3` | 주사위 고정·풀기, 효과음 켜기 | 주사위를 나무 탁자에 톡 내려놓는 소리 | `BW8OSN343JU0ebNXLm91` |
| `score.mp3`, `zero.mp3` | 족보에 점수를 적을 때, 0점을 적을 때 | 마림바 두 음 / 바람 빠지는 만화 효과음 | `mH1tR9T60ZlObCg7k3qd`, `v8nGgUC8XBR9chM3wuv9` |
| `bonus.mp3` | 기록으로 숫자 합계 보너스를 처음 넘겼을 때 | 올라가는 글로켄슈필과 동전 소리 | `sy7xqFsXuOGlPSWGmD7n` |
| `yacht.mp3` | 굴린 주사위 다섯 개가 모두 같을 때 | 스틸 드럼 팡파르와 글로켄슈필 | `XPhsF5rSrWFv360rU3F0` |
| `turn.mp3` | 같이 하기에서 다른 사람 다음으로 내 차례가 왔을 때 | 실로폰 두 음 알림 | `fFTuTbHO816jm2Ae7tHB` |
| `end.mp3` | 판이 끝나 최종 점수나 순위가 나올 때 | 우쿨렐레·글로켄슈필 마무리 징글 | `1l6mDO7F7lpDy5cr7NZY` |

곡 프롬프트 끝에는 다른 게임 배경음악과 같이 "보컬 없음, 처음부터 끝까지 같은 에너지, 인트로·아웃트로·페이드 없음, 효과음 아래에 깔리는 부드러운 믹스"를 붙였습니다.

원본 MP3 열 개를 표의 파일 이름으로 한 폴더에 모은 뒤 저장소 루트에서 `bash scripts/prepare-yacht-audio.sh <원본 폴더>`를 실행합니다. Python, NumPy, FFmpeg가 필요합니다. 곡은 `make-music-loop.py`로 양쪽에 0.25초씩 덧대 128kbps로, 효과음은 시작점과 길이를 자르고 가장 큰 100ms 구간을 −15dBFS 근처에 맞춰 모노 96kbps로 저장합니다. 곡을 바꾸면 출력한 반복 길이를 `src/yacht-audio.ts`에 반영합니다.

화면 오른쪽 위에서 배경음악과 효과음을 따로 끌 수 있고, 같이 하기와 혼자 하기가 같은 설정을 씁니다. 켜 둔 채널만 불러오고, 배경음악은 화면에 들어가면 바로 나옵니다. 보너스·야추·게임 끝에서는 배경음악이 잠시 작아집니다. 다른 사람의 굴림과 기록에는 소리가 나지 않습니다. 다른 사람이 야추를 굴렸을 때, 내 차례가 왔을 때, 판이 끝났을 때는 소리가 납니다.

## 마이룸과 예기요 (`public/myroom/audio/`, `public/snack/audio/`, 2026-12-30)

ElevenLabs Music v2.5(`eleven_music_v2_5`)로 만든 무보컬 곡 두 개와 Sound Effects v3(`eleven_text_to_sound_v3`)로 만든 효과음 열일곱 개입니다. 원본과 탈락한 후보는 ElevenLabs 작업 공간의 플로 `91Sl3PWdInbpKxhKc0ur`에 있고 저장소에는 넣지 않습니다. 게임은 저장소의 MP3만 재생하므로 플레이어의 기기에서 ElevenLabs를 부르지 않습니다.

음악 두 곡과 가구 놓기, 봉투 열기는 후보 A·B 중에서 사용자가 골랐습니다. 나머지 효과음 열다섯 개는 종류마다 후보 네 개를 만들어, 시작이 빠르고 꼬리가 짧으며 휴대폰 스피커 대역에서도 들리는 것을 파형과 음량 측정값으로 골랐습니다.

### 마이룸 (742KB)

| 파일 | 언제 | 후보, generation_id | 편집 구간 | 크기 | `gain` |
| --- | --- | --- | --- | --- | --- |
| `music.mp3` | 내 방, 방 구경 목록, 친구 방에서 이어지는 배경음악 | B, `KZECoUwLibstf156AdSJ` | 1초부터 43.643초를 반복 | 707,231B | .17 |
| `step.mp3` | 걷기 시작할 때 한 번 | 1, `jp3sudRlqamUCYOOLGzP` | 0.024초부터 0.11초 | 2,239B | .38 |
| `sit.mp3` | 자리에 다 앉았을 때 | 4, `ABsiHo28zwAWXjsRrhK1` | 0.1초부터 0.26초 | 3,806B | .52 |
| `wave.mp3` | 인사하며 손을 가장 높이 들었을 때 | 2, `QiPd6TEgrRelrcPxxFfM` | 0.086초부터 0.3초, 0.5배속 | 4,433B | .21 |
| `place.mp3` | 가구를 빈자리에 놓았을 때 | A, `3NvMmfMu9suHhv0NA4sM` | 0.132초부터 0.2초 | 3,179B | .3 |
| `turn.mp3` | 가구의 방향이 바뀌었을 때 | 4, `Jfnmx9MZ2YDMPjKXPqko` | 0.049초부터 0.13초, 0.75배속 | 2,239B | .22 |
| `style.mp3` | 벽지·바닥·옷·방 크기가 바뀌었을 때 | 4, `noKjzNcP2wsYW18Qb2IB` | 0.09초부터 0.21초, 180Hz 아래 줄임 | 3,493B | .22 |
| `inspect.mp3` | 걸어가서 물건 창이 열릴 때 | 3, `GK5H6RVBBsm1aMkcb9Hd` | 0.126초부터 0.23초 | 3,493B | .28 |
| `saved.mp3` | 방·진열·액자 저장이 확인됐을 때 | 2, `k37w4kE9YyCgfGGUQsW8` | 0.046초부터 0.4초, 0.5배속 | 5,687B | .27 |
| `visit.mp3` | 목록에서 고른 방이 다 그려졌을 때 | 3, `EjVTAMuwCgYYz01707nb` | 0.004초부터 0.48초, 0.8배속 | 6,627B | .25 |

### 예기요 (814KB)

| 파일 | 언제 | 후보, generation_id | 편집 구간 | 크기 | `gain` |
| --- | --- | --- | --- | --- | --- |
| `music.mp3` | 예기요 배경음악 | B, `QJlRzYZqlfbyPxDqGPW0` | 1초부터 48.013초를 반복 | 777,448B | .145 |
| `card.mp3` | 숫자 카드를 담을 때 | 2, `9tny3qpziQvXa8abZppt` | 0.128초부터 0.14초 | 2,552B | .62 |
| `swap.mp3` | 두 메뉴의 카드가 바뀔 때 | 4, `dpeB82SOQoZPSiLNlRs0` | 0.195초부터 0.22초 | 3,493B | .79 |
| `fill.mp3` | 한 번에 담기, 다시 섞기 | 1, `aUEXFD85q9m2JChHscSl` | 0.075초부터 0.32초 | 4,747B | .69 |
| `stamp.mp3` | 서버가 주문을 받았을 때 | 2, `KXOmP4swIdTTJpmF0WRj` | 0.132초부터 0.26초 | 3,806B | .81 |
| `envelope.mp3` | 봉투를 열 때 | A, `yezCsAONQryeOapd2fsH` | 0.253초부터 0.36초 | 5,060B | .6 |
| `point.mp3` | 연 메뉴의 배달이 성사됐을 때 | 3, `Zns4wa4GUe58LjTPlWzN` | 처음부터 0.3초, 2배속 | 4,433B | .35 |
| `void.mp3` | 연 메뉴의 배달이 취소됐을 때 | 1, `EXgUqjltbc6VihTxDMKk` | 0.18초부터 0.22초, 0.8배속 | 3,493B | .46 |
| `finish.mp3` | 다섯 봉투가 모두 열렸을 때 | 2, `tKQ8f2GpizbupP2Kzhb3` | 0.092초부터 0.64초, 0.6배속 | 8,508B | .43 |

`point`, `void`, `finish`는 누가 이겼는지에 따라 달라지지 않습니다. 봉투를 열기 전에는 소리, 색, 길이 어느 것으로도 결과를 알 수 없게 했습니다. 주말과 취소된 판에서는 결과 소리가 나지 않고, 같은 판을 다시 볼 때는 봉투 소리만 납니다.

### 재생과 파일 만들기

두 게임 모두 화면 위 음표 버튼에서 배경음악과 효과음을 따로 끌 수 있고 이 기기의 선택을 기억합니다(`src/components/SoundSettings.tsx`). 둘 다 꺼 두면 음원을 받지 않습니다. 소리마다 언제 낼지는 `src/myroom/sound.tsx`와 `src/snack/sound.ts`를 쓰는 화면이 정하고, 재생은 `src/audio/game-sound.ts`가 맡습니다. 600ms 넘게 늦게 도착한 소리, 숨긴 화면의 소리, 새 동작으로 바뀐 앞 동작의 소리는 내지 않습니다.

원본을 `<폴더>/myroom/`과 `<폴더>/snack/`에 표와 같은 이름으로 모은 뒤 저장소 루트에서 `python3 scripts/prepare-room-snack-audio.py <폴더>`를 실행합니다. NumPy와 FFmpeg가 필요합니다. 편집 구간과 속도, 음량은 이 스크립트에 있습니다. 곡을 바꾸면 출력한 반복 길이를 위 두 파일에 반영합니다.

### 프롬프트

- 마이룸 `music`: Original gentle bossa lounge, around 88 BPM. Mellow electric piano, palm-muted guitar, a light brushed snare and a soft rounded bass. Let the rhythm carry the piece, with a tiny occasional wooden mallet accent. Relaxed enough for a long decorating session.
- 예기요 `music`: Original pocket-sized diner swing, around 100 BPM. Short nylon-string guitar chords, soft upright bass, mellow clarinet replies and crisp quiet brushes. Friendly, slightly mischievous and easy to repeat. Keep the high register open for the reveal sounds.
- `step`: One tiny soft slipper step on a wooden floor, a padded felt tap, barely audible.
- `sit`: A small soft cushion gently compresses under a toy with a quiet airy fabric puff. No squeak.
- `wave`: A tiny rounded wooden bead flick with a single soft bright chime tail, like a shy hello.
- `place`: A small wooden toy with felt underneath settles onto a smooth tabletop. One warm muted knock with a tactile low middle.
- `turn`: One soft mechanical detent from a miniature wooden swivel clicking into position.
- `style`: One quick, delicate swish of a cotton fabric swatch turning, light and close.
- `inspect`: The gentle opening click of a tiny wooden cabinet latch with a soft glass overtone.
- `saved`: A soft wooden closure with one small warm bell resonance, calm and reassuring, no fanfare.
- `visit`: One little ceramic doorway chime touched lightly, friendly and mellow, very short decay.
- `card`: A single thick matte menu card laid lightly on a cork counter, crisp paper edge and soft tap.
- `swap`: Two matte paper cards sliding past one another in a single quick exchange, one compact soft swish.
- `fill`: A small fan of cardstock swiftly squared into a neat stack, brief ruffle ending in one tidy tap.
- `stamp`: One small rubber stamp pressed onto a paper receipt on a padded counter, satisfying soft thunk. No cash register.
- `envelope`: A miniature kraft paper delivery envelope opens in one gentle pull. Crisp flap release, soft rustling tail, no loud ripping.
- `point`: One warm marimba-like wooden ping, small and cheerful, clean rounded decay.
- `void`: A small folded paper packet softly flattening with a muted pat, matter-of-fact and friendly, no buzzer.
- `finish`: A tiny ceramic diner bell touched once, rounded and gently conclusive. Neutral, equally suitable for a win, tie or zero score.

효과음 프롬프트 끝에는 모두 "One isolated close-up sound for a friendly miniature tabletop game. Immediate, soft-edged attack, short clean tail. Dry studio sound, quiet background, mono compatible. No speech, music bed, room ambience, piercing highs or unrelated extra events."를 붙였습니다.
음악 프롬프트 끝에는 "Original instrumental music for a cozy mobile game. Start immediately in the groove and keep a steady energy through the final bar. Leave room for short tactile sound effects and spoken conversation outside the game. Clear on a small phone speaker. No voices, lyrics, whistling, intro, outro, fade, abrupt build, field recording or embedded UI sounds. Keep the opening and closing bars compatible for seamless looping."을 붙였습니다.

## 예굼탐정단 시즌 1~3 (`public/mystery/audio/`, 2026-12-14)

ElevenLabs에서 이 게임에 맞춰 만든 오리지널 음원이다. Freesound 목록과는 출처가 다르다. 음악은 Music v2로 만든 무보컬 곡 3개, 효과음은 Sound Effects v2로 만든 19개다. 게임은 저장소에 포함된 MP3를 사용한다. 플레이할 때 ElevenLabs에 연결하거나 API 키를 요청하지 않는다.

| 파일 | 용도 |
| --- | --- |
| `s1`, `s2`, `s3` | 시즌마다 다른 배경음악. 원본 각 48초에서 35.985초, 44.006초, 41.984초를 반복한다. |
| `page`, `click`, `unlock`, `solve` | 세 시즌 공통으로 페이지 넘기기, 방향 전환과 조사, 물건 획득과 사용, 퍼즐 해결에 반응한다. |
| `beep`, `clock`, `bike`, `tick`, `bell` | 짧은 신호와 서로 다른 울림, 기계식 부품의 마찰을 구분한다. |
| `tin`, `body`, `grind`, `tray`, `water`, `rain`, `wind` | 재질과 위치에 따른 차이를 재현한다. 양쪽 마이크를 함께 들을 때는 좌우로 나눈다. |
| `breath`, `sneeze`, `sniff` | 사람이 내는 소리를 글과 함께 제공한다. 대사는 글로만 표시한다. |
| `waltz` | `s2` 원본의 8~10초를 따로 추출했다. 시즌 3에서 음악 한 마디를 비교할 때 쓴다. |

원본 파일을 표의 이름대로 한 폴더에 놓고 저장소 루트에서 `python3 scripts/prepare-mystery-audio.py <원본 폴더>`를 실행한다. Python, NumPy, FFmpeg가 필요하다. 음악은 기존 `make-music-loop.py`로 이어 붙이고 앞뒤 0.25초를 덧댄다. 음악을 교체한 경우 출력한 반복 길이를 `src/mystery/audio.ts`에 반영한다. 효과음은 시작점과 여운을 맞추고 피크와 100ms 구간 음량을 제한해 모노 96kbps로 저장한다.

배경음악과 효과음은 에피소드 대기 화면과 조사 화면에서 따로 설정한다. 실제로 사용할 시즌의 음악과 공통 효과음만 먼저 불러온다. 자세히 듣기는 `src/mystery/listening.ts`에서 각 선택에 따른 소리를 정의한다. 모든 조각이 준비되면 한 오디오 시계로 시작하고 배경음악을 잠시 낮춘다. 재생에 실패해도 판정과 저장에는 영향을 주지 않는다.

## 자유투 대결 (`public/freethrow/sfx/`, 2026-12-11)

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

## 컬링 (`public/curling/sfx/`, 2026-12-11)

음량은 `src/curling/sound.ts`의 `CURLING_CLIPS`에서 맞춥니다. 실패 소리는 자유투의 `sad.mp3`를 같이 씁니다. 비질 소리는 원본이 작아 압축을 걸었습니다.

| 파일 | 쓰는 곳 | 원본 | 작성자 | 라이선스 | 자른 구간 |
| --- | --- | --- | --- | --- | --- |
| `touch.mp3` | 스톤 잡기 | [Stone Sliding](https://freesound.org/s/743262/) | qubodup | CC0 | 0–0.25초 |
| `slide.mp3` | 스톤 밀기 | [SFX_stone_scrap_massive_01](https://freesound.org/s/669449/) | EricsSoundschmiede | CC0 | 0.15–1.0초 |
| `sweep.mp3` | 비질 | [broom sweep](https://freesound.org/s/154376/) | semccab | CC0 | 0.05–0.32초 |
| `hit.mp3` | 스톤끼리 부딪힘 | [billiard ball clack](https://freesound.org/s/539854/) | Za-Games | CC0 | 전체 0.24초 |
| `out.mp3` | 스톤이 밖으로 나감 | [Single rock hitting wood](https://freesound.org/s/319226/) | worthahep88 | CC0 | 0.1–0.38초 |
| `cheer.mp3` | 좋은 결과 (관중 환호) | [crowd_cheering_and_clapping](https://freesound.org/s/410868/) | NobodyYouKnowOf | CC0 | 0–2.2초 |

## 캐릭터 뽑기 (`public/claw/sfx/`, 2026-12-11)

음량은 `src/claw/sound.ts`의 `CLAW_CLIPS`에서 맞춥니다. 코인 소리는 원본이 작아 압축을 걸었습니다.

| 파일 | 쓰는 곳 | 원본 | 작성자 | 라이선스 | 자른 구간 |
| --- | --- | --- | --- | --- | --- |
| `coin.mp3` | 코인 넣기 | [230104-078_normalized_coin_slot](https://freesound.org/s/674041/) | mmmtoop | CC0 | 0–0.95초 |
| `tick.mp3` | 마지막 5초 (3초부터 높게) | [SFX Ambiance: Clock Tick](https://freesound.org/s/422642/) | trullilulli | CC0 | 전체 0.11초 |
| `clack.mp3` | 집게 닫힘·내려놓기 | [ClipLoad2](https://freesound.org/s/94119/) | BMacZero | CC0 | 전체 0.21초 |
| `slip.mp3` | 인형이 미끄러짐 | [classic dizzy take slide whistle](https://freesound.org/s/403002/) | martian | CC0 | 0–0.85초 |
| `prize.mp3` | 뽑기 성공 | [Congrats](https://freesound.org/s/607207/) | Fupicat | CC0 | 0–1.9초 |
| `sad.mp3` | 빈손 | [Sad, Downwards Jingle (Tremolo Version)](https://freesound.org/s/777557/) | IndyArts | CC0 | 전체 1.49초 |
| `motor.wav` | 집게 이동 (반복) | [servomotor](https://freesound.org/s/264592/) | vacuumfan7072 | CC0 | 0.1–1.2초, 0.3초 겹침 |

배경음악 `music.mp3`는 Freesound 소리가 아니라, 예굼 원작의 16음 아르페지오 멜로디를 그대로 두고 직접 편곡해 합성한 곡입니다(2026-12-11).
글로켄슈필 멜로디에 한 옥타브 아래 뜯는 소리, 엇박 코드(C–Dm–C–G), 베이스, 킥·스네어·하이햇, 리버브를 더했고, 마지막 마디에 짧은 필인이 들어갑니다.
158BPM 8마디(12.16초)가 이음새 없이 반복되며, 파일 앞뒤에 0.25초씩 이어지는 소리를 덧붙여 MP3 디코더 지연과 상관없이 그 사이 구간만 반복합니다.
`scripts/render-claw-music.py`로 다시 만들 수 있습니다(numpy 필요). 같은 템포·조로 ElevenLabs에서 만든 곡 두 개와 비교해 이 편곡을 골랐습니다.

## 산타 선물 배달 (`public/santa/sfx/`, 2026-12-11)

음량은 `src/santa/sound.ts`의 `SANTA_CLIPS`에서 맞춥니다.

| 파일 | 쓰는 곳 | 원본 | 작성자 | 라이선스 | 자른 구간 |
| --- | --- | --- | --- | --- | --- |
| `bells.mp3` | 출발·배달 성공·완벽 | [Sleigh bells hit](https://freesound.org/s/369506/) | Selector | CC0 | 전체 0.88초 |
| `hohoho.mp3` | 출발·완벽 (산타 웃음) | [santa - ho ho ho #1](https://freesound.org/s/110641/) | canucklovingbrit | CC0 | 0–1.25초 |
| `drop.mp3` | 선물 던지기 | [FX swanee whistle down](https://freesound.org/s/497093/) | v0idation | CC0 | 0–0.9초 |
| `chime.mp3` | 굴뚝에 쏙 | [Chimes 1 - Short](https://freesound.org/s/789596/) | 13712885766 | CC0 | 전체 1.04초 |
| `rim.mp3` | 굴뚝 테두리에 맞음 | [Concrete Hit 2](https://freesound.org/s/321478/) | dslrguide | CC0 | 0.42–0.8초 |
| `thud.mp3` | 눈밭에 떨어짐 | [snow block of snow igloo brick put down crunch](https://freesound.org/s/450848/) | kyles | CC0 | 0–0.5초 |
| `pass.mp3` | 집을 그냥 지나침 | [Celesta Chime Descending](https://freesound.org/s/879801/) | Qvantor | CC0 | 0–1.4초 |
| `fanfare.mp3` | 배달 끝 | [Tada Fanfare A](https://freesound.org/s/397355/) | plasterbrain | CC0 | 전체 1.72초 |

## 초속 0cm (`public/subway/sfx/`, 2026-12-15)

[ElevenLabs 효과음 10종의 생성 기록과 편집 구간](subway-sound.md)을 따로 정리했습니다. 지상과 지하의 주행음은 각각 속도를 따르고, 브레이크 마찰음은 실제 제동력을 따릅니다. 출발, 제동 단수 전환, 비상 제동, 제한 시간 경고, 도착, 문 열림, 공기 배출은 한 번씩 재생합니다. 음량과 반복 구간은 `src/subway/sound.ts`에서 관리합니다.

## 게임별 배경음악 (2026-12-12)

자유투 대결·승부차기·컬링·산타 선물 배달·초속 0cm의 배경음악 `music.mp3`는 ElevenLabs Music v2.5(`eleven_music_v2_5`)로 만든 연주곡입니다.
게임마다 32초짜리 곡을 한 번씩 만들고, `scripts/make-music-loop.py 원본.mp3 public/<게임>/sfx/music.mp3`로 이음새 없는 반복 구간을 잘라냈습니다(승부차기만 `--head 1.5`).
파일 앞뒤에 0.25초씩 이어지는 소리를 덧붙여, 게임은 그 사이 구간만 반복합니다(캐릭터 뽑기 배경음악과 같은 방식).
원본 곡보다 작게 들리도록 캐릭터 뽑기 배경음악보다 체감 음량을 약 6dB 낮췄고, 초속 0cm는 열차 주행음이 잘 들리도록 그보다 더 낮췄습니다.
재생은 `src/audio/music.ts`가 맡습니다. 게임 화면에 들어가면 서서히 켜지고, 소리를 끄거나 게임을 나가면 멈추고, 화면이 가려지면 조용해집니다.

### 언제 시작하나 (2026-12-25)

배경음악이 있는 게임은 모두 첫 화면(대기 화면)에 들어가는 순간부터 음악이 나옵니다. 그 게임의 소리를 꺼 두었으면 나오지 않습니다. 자유투·산타·컬링·승부차기·초속 0cm는 음악을 게임 전에도 끌 수 있게 대기 화면에 `소리` 줄을 두었습니다.

휴대폰 브라우저는 사람이 화면을 한 번 누르기 전에는 소리를 막습니다. 그래서 앱 전체가 소리 장치(`AudioContext`) 하나를 함께 쓰고(`src/audio/context.ts`), 앱 어디에서든 처음 누를 때 그 장치를 켜 둡니다. 홈에서 게임을 눌러 들어가면 그 누름으로 이미 켜져 있어 음악이 바로 나옵니다. 게임 화면에서 새로고침했거나 주소로 바로 들어온 때에만 첫 터치를 기다립니다.

- 게임은 `openAudio(volume)`로 자기 몫의 출구를 받고, 나갈 때 `close()`로 돌려줍니다. 새 `AudioContext`를 따로 만들지 않습니다.
- 대기 화면과 게임 화면의 음악은 `useGameMusic`(`src/audio/game-music.ts`)이 이어 줍니다. 새 게임도 이것을 씁니다.
- `tests/e2e/music.spec.ts`가 터치 전에는 소리를 막는 휴대폰을 흉내 내어(`tests/e2e/phone-audio.ts`) 확인합니다.

| 게임 | 파일 | 반복 구간 | 음량(`gain`) | 프롬프트 요약 |
| --- | --- | --- | --- | --- |
| 자유투 대결 | `public/freethrow/sfx/music.mp3` | 0.25–20.255초 | .18 | 96BPM 펑키 힙합, 붐뱁 드럼·슬랩 베이스·로즈 코드·짧은 브라스 |
| 승부차기 | `public/penalty/sfx/music.mp3` | 0.25–19.592초 | .16 | 124BPM 경기장 응원가, 마칭 스네어·스톰프 클랩·브라스 팡파르·피콜로 |
| 컬링 | `public/curling/sfx/music.mp3` | 0.25–23.453초 | .16 | 88BPM 칠합, 브러시 드럼·마림바·첼레스타·글래시 벨 |
| 산타 선물 배달 | `public/santa/sfx/music.mp3` | 0.25–27.671초 | .2 | 140BPM 스윙 크리스마스, 썰매 방울·글로켄슈필·피치카토·튜바 |
| 초속 0cm | `public/subway/sfx/music.mp3` | 0.25–19.469초 | .1 | 100BPM 밤 시티팝, 일렉 베이스·신스 패드·일렉 피아노·아르페지오 |

모든 프롬프트 끝에는 "보컬 없음, 처음부터 끝까지 같은 에너지, 인트로·아웃트로·페이드 없음, 효과음 아래에 깔리는 부드러운 믹스"를 붙였습니다.

## 제1회 예굼 올림픽 (2026-12-31)

100m 달리기의 영어 출발 구호는 OpenAI Sound의 VoiceCaster 스포츠 아나운서 음성으로 제작했다. 같은 목소리로 녹음한 두 테이크에서 구호를 각각 잘라 시작 부분의 침묵을 제거했다. Ready의 길이와 세 구호의 음량을 조정하고 FFmpeg로 모노 44.1kHz MP3로 내보냈다. `public/olympics/audio/`의 `start-ready.mp3`(454ms), `start-set.mp3`(395ms), `start-go.mp3`(552ms)를 각 출발 자세에 맞춰 재생한다. Go는 기존 출발 총성과 동시에 들린다.

ElevenLabs Music v2.5(`eleven_music_v2_5`)로 만든 무보컬 곡 세 개와 Sound Effects v3(`eleven_text_to_sound_v3`)로 만든 효과음 서른여섯 개입니다. 파일은 `public/olympics/audio/`에 있고, 원본과 탈락한 후보는 ElevenLabs 플로 `CQQJ9kfFPJI5yAwOwA8U`에 남아 있습니다.
고른 원본을 표와 같은 이름으로 한 폴더에 모은 뒤 저장소 루트에서 `bash scripts/prepare-olympics-audio.sh <원본 폴더>`를 실행하면 게임 파일을 다시 만들 수 있습니다. 자르는 구간과 음량도 그 스크립트에 있습니다.

| 배경음악 | 쓰는 곳 | 반복 구간 | 음량(`gain`) | 프롬프트 요약 | ElevenLabs generation_id |
| --- | --- | --- | --- | --- | --- |
| `main.mp3` | 올림픽 메인, 결과와 순위, 종목 대기 | 0.25–30.267초 | .16 | 112BPM 장난감 행진곡, 작은 금관·글로켄슈필·스네어·튜바 | `gk4LU7noJJsK23IInrLK` |
| `focus.mp3` | 컬링, 양궁, 사격, 골프 | 0.25–30.237초 | .19 | 96BPM 피치카토, 마림바·우드블록·콘트라베이스·셰이커 | `mGAasJ6Zxs9qmb7Nlwso` |
| `go.mp3` | 자유투, 승부차기, 볼링, 100m 달리기 | 0.25–30.72초 | .16 | 126BPM 운동회 펑크, 리듬 기타·클라비넷·신스 베이스·손뼉 | `Uz3FgNf27dsYxLCaZh7m` |

효과음 프롬프트 끝에는 모두 "One isolated close-up sound for a friendly toy sports game. Immediate attack, short clean tail, dry. No speech, no music."를 붙였습니다. 게임마다 다른 음량은 `src/olympics/sound.ts`에 있습니다.

| 효과음 | 쓰는 곳 | 프롬프트 요약 | ElevenLabs generation_id |
| --- | --- | --- | --- |
| `bounce.mp3` | 자유투에서 공을 잡고 튈 때, 승부차기 공을 잡을 때, 골프공이 땅에 떨어질 때 | 고무 농구공이 한 번 튀는 소리 | `4KaEEblApNWiNf9V9BLO` |
| `throw.mp3` | 자유투 던지기 | 가볍게 스치는 바람 소리(비질 소리를 느리고 낮게) | `pfXfPLNYcab0xkuoq9JC` |
| `rim.mp3` | 자유투 림 | 농구공이 림을 때리는 소리 | `3M2EN8YK5lh0sOo23JBg` |
| `board.mp3` | 자유투 백보드 | 농구공이 백보드에 부딪는 소리 | `mQkWEYmBhn9mQj0oq2IB` |
| `swish.mp3` | 자유투 골 | 그물을 스치는 소리 | `MhX8iNEgi4qEwyVT8BD3` |
| `slide.mp3` | 컬링 스톤 | 화강암 스톤이 얼음 위로 미끄러지는 소리 | `uAmDIh9Z7eToTHcuWYSq` |
| `sweep.mp3` | 컬링 비질 | 빗자루로 얼음을 빠르게 한 번 쓰는 소리 | `WyfatFzTEo5rukszD9QG` |
| `stone.mp3` | 컬링 충돌과 아웃 | 무거운 스톤 두 개가 부딪는 소리 | `UoPPpQt9i1bArLs1CQgy` |
| `kick.mp3` | 승부차기 킥 | 축구공을 차는 소리 | `6VUEkez65mtEyen75KL6` |
| `goalnet.mp3` | 승부차기 골 | 공이 골망에 걸리는 소리 | `VCQBTH6bvZmUzyhbUX6H` |
| `save.mp3` | 승부차기 선방 | 공이 장갑에 맞는 소리 | `QacnOWQykUoJUNQemefl` |
| `post.mp3` | 승부차기 골대 | 공이 금속 골대에 맞는 소리 | `98wtmPmfcGWXFWIScEv3` |
| `whistle.mp3` | 승부차기와 사격 시작, 달리기 준비 | 짧고 밝은 심판 호루라기 | `OKclUJl3fIk39J68RYa9` |
| `roll.mp3` | 볼링공이 구를 때 | 무거운 공이 나무 레인을 구르는 소리 | `7YRHutRiOyo2wonPxSKE` |
| `pins.mp3` | 볼링 핀 | 나무 핀 서너 개가 쓰러지는 소리 | `HJgxNjtzhANT0979Ia4P` |
| `strike.mp3` | 볼링 스트라이크 | 핀 열 개가 한꺼번에 쓰러지는 소리 | `4WdbQQqMy9kgmDAojSAc` |
| `gutter.mp3` | 볼링 거터 | 공이 옆 홈으로 빠져 구르는 소리 | `VfX2GyRWecAa58sO2dmN` |
| `draw.mp3` | 양궁 당기기 | 나무 활이 팽팽해지는 소리 | `bZDpWmN6QQnqATVT9iyU` |
| `release.mp3` | 양궁 놓기 | 활시위가 튕기는 소리 | `qXJ2s8NxVR1Ige2bdSYr` |
| `arrow.mp3` | 양궁 적중 | 화살이 짚 과녁에 꽂히는 소리 | `UZMyxWhDz9wzwHv7XsAG` |
| `cork.mp3` | 사격 발사 | 장난감 코르크 총 소리 | `XG1U3W63sOaMaII7nAAX` |
| `doll.mp3` | 지금은 쓰지 않음(예전 사격의 인형 적중) | 봉제 인형이 넘어지는 소리 | `10h4eZpIKBa3XEN73wqe` |
| `curtain.mp3` | 사격장에 들어갈 때, 표적지를 바꿀 때 | 작은 코르크가 천 막에 맞는 소리 | `nEOpaDERNHiKTuJqTKff` |
| `swing.mp3` | 골프 샷 | 골프채가 공을 치는 소리 | `grNzdgGy7Asae6k69buw` |
| `putt.mp3` | 골프 퍼팅 | 퍼터로 살살 미는 소리 | `Ua1S3hTZbuh2hl8kiFDV` |
| `cup.mp3` | 골프 홀인 | 공이 컵에 들어가는 소리 | `9oR8emGghz0qdWg16QaV` |
| `splash.mp3` | 골프 물 | 작은 공이 물에 빠지는 소리 | `259e7L7JIBuLP4CtWf45` |
| `sand.mp3` | 골프 모래, 양궁 빗나감 | 작은 공이 모래에 떨어지는 소리 | `c0qqs7LVlFDqjP9dajwr` |
| `gun.mp3` | 달리기 출발 | 육상 출발 총 소리 | `cD324lpIHmZMph6hsnZI` |
| `megaphone.mp3` | 달리기 부정출발 | 장난감 확성기 경고음 | `wjVb71TGG5SZ2MEZmkWs` |
| `step.mp3` | 달리기 발소리 | 가벼운 운동화 한 걸음 | `AKvcHg9gVkKyfuN60V93` |
| `tick.mp3` | 컬링, 볼링, 골프에서 공이나 스톤을 잡을 때 | 부드러운 나무 딸깍 | `f9w27FHgXJtndJRvlLOa` |
| `cheer.mp3` | 잘했을 때와 시상 | 작은 관중의 환호 | `G9xtrqR3vEwLhzPcetXQ` |
| `sad.mp3` | 아쉬울 때 | 작은 관중의 탄식 | `0v5BIqvIS3XJPRx2FZZG` |
| `fanfare.mp3` | 22시 시상과 최종 시상 | 짧고 당당한 장난감 나팔 팡파르 | `sAzaiQHlV9xAdUX0k8DL` |
| `medal.mp3` | 메달을 받을 때 | 금메달이 부딪는 맑은 소리 | `FUdXXI05tUuhb6mjWbX8` |

화면 위의 소리 버튼 하나로 올림픽 전체 소리를 끄고 켭니다. 이 기기의 선택을 기억합니다.
