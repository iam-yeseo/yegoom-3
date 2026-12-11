#!/usr/bin/env bash
# Builds game sound effects in public/<game>/sfx/ from Freesound previews
# (all CC0; sources listed in docs/sound-sources.md).
# Each clip is trimmed, faded out, peak-normalised to -1 dBFS and saved as
# 44.1 kHz mono MP3 at 96 kbps. A clip marked loop=<seconds> is made seamless
# by crossfading its end into its start and saved as 11.025 kHz WAV instead (loops are low engine noise)
# (MP3 pads the ends, which clicks when it loops). Needs curl, python3 and
# ffmpeg with libmp3lame.
# Usage: scripts/prepare-sounds.sh [game...]   (default: every game below)
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# game  name  preview-url  start(s)  length(s)  fade-out(s)  [extra ffmpeg filter | loop=<crossfade s>]
CLIPS='
freethrow grab   https://cdn.freesound.org/previews/450/450725_612689-hq.mp3     0     0.32 0.10
freethrow throw  https://cdn.freesound.org/previews/60/60013_71257-hq.mp3        0     0.43 0.12
freethrow rim    https://cdn.freesound.org/previews/406/406490_5923045-hq.mp3    0     0.90 0.50
freethrow board  https://cdn.freesound.org/previews/324/324247_4157407-hq.mp3    0     0.62 0.15
freethrow net    https://cdn.freesound.org/previews/716/716930_9589340-hq.mp3    0     0.50 0.12
freethrow floor  https://cdn.freesound.org/previews/319/319785_3262745-hq.mp3    0     0.46 0.12
freethrow cheer  https://cdn.freesound.org/previews/752/752709_9250976-hq.mp3    0.05  1.80 0.70
freethrow sad    https://cdn.freesound.org/previews/727/727358_15125504-hq.mp3   0.18  1.30 0.35
penalty   kick    https://cdn.freesound.org/previews/555/555042_11910076-hq.mp3  0     0.40 0.15
penalty   whistle https://cdn.freesound.org/previews/538/538422_11966684-hq.mp3  0     0.54 0.12
penalty   net     https://cdn.freesound.org/previews/816/816989_17552599-hq.mp3  0.05  0.67 0.20 acompressor=threshold=-30dB:ratio=6:attack=1:release=60
penalty   save    https://cdn.freesound.org/previews/164/164536_2320755-hq.mp3   0.22  0.40 0.15 acompressor=threshold=-30dB:ratio=6:attack=1:release=60
penalty   post    https://cdn.freesound.org/previews/244/244983_3008343-hq.mp3   0     0.80 0.40
penalty   cheer   https://cdn.freesound.org/previews/113/113698_190760-hq.mp3    0     2.20 0.90
penalty   sad     https://cdn.freesound.org/previews/870/870651_18412227-hq.mp3  0.30  2.30 0.60
curling   touch   https://cdn.freesound.org/previews/743/743262_71257-hq.mp3     0     0.25 0.10
curling   slide   https://cdn.freesound.org/previews/669/669449_1106446-hq.mp3   0.15  0.85 0.40
curling   sweep   https://cdn.freesound.org/previews/154/154376_2592496-hq.mp3   0.05  0.27 0.10 acompressor=threshold=-30dB:ratio=6:attack=1:release=60
curling   hit     https://cdn.freesound.org/previews/539/539854_12029332-hq.mp3  0     0.24 0.08
curling   out     https://cdn.freesound.org/previews/319/319226_3443504-hq.mp3   0.10  0.28 0.10
curling   cheer   https://cdn.freesound.org/previews/410/410868_3895722-hq.mp3   0     2.20 0.90
claw      coin    https://cdn.freesound.org/previews/674/674041_11007330-hq.mp3  0     0.95 0.30 acompressor=threshold=-30dB:ratio=4:attack=1:release=80
claw      tick    https://cdn.freesound.org/previews/422/422642_6227951-hq.mp3   0     0.11 0.03
claw      clack   https://cdn.freesound.org/previews/94/94119_1554918-hq.mp3     0     0.21 0.06
claw      slip    https://cdn.freesound.org/previews/403/403002_84709-hq.mp3     0     0.85 0.30
claw      prize   https://cdn.freesound.org/previews/607/607207_7724198-hq.mp3   0     1.90 0.60
claw      sad     https://cdn.freesound.org/previews/777/777557_15627700-hq.mp3  0     1.49 0.40
claw      motor   https://cdn.freesound.org/previews/264/264592_2884593-hq.mp3   0.10  1.10 0    loop=0.30
santa     bells   https://cdn.freesound.org/previews/369/369506_270868-hq.mp3    0     0.88 0.30
santa     hohoho  https://cdn.freesound.org/previews/110/110641_1903175-hq.mp3   0     1.25 0.25
santa     drop    https://cdn.freesound.org/previews/497/497093_942821-hq.mp3    0     0.90 0.30
santa     chime   https://cdn.freesound.org/previews/789/789596_16951523-hq.mp3  0     1.04 0.40
santa     rim     https://cdn.freesound.org/previews/321/321478_5485024-hq.mp3   0.42  0.38 0.15
santa     thud    https://cdn.freesound.org/previews/450/450848_612689-hq.mp3    0     0.50 0.15
santa     pass    https://cdn.freesound.org/previews/879/879801_19512113-hq.mp3  0     1.40 0.60
santa     fanfare https://cdn.freesound.org/previews/397/397355_4284968-hq.mp3   0     1.72 0.50
subway    depart  https://cdn.freesound.org/previews/724/724060_12024110-hq.mp3  0     1.62 0.30
subway    rumble  https://cdn.freesound.org/previews/363/363737_6598647-hq.mp3   2     6.00 0    loop=0.60
subway    notch   https://cdn.freesound.org/previews/404/404049_5701973-hq.mp3   0     0.30 0.10
subway    emergency https://cdn.freesound.org/previews/801/801435_17244242-hq.mp3 0.95 1.35 0.50
subway    alarm   https://cdn.freesound.org/previews/525/525270_2456299-hq.mp3   0     0.94 0.20
subway    arrive  https://cdn.freesound.org/previews/419/419491_4284968-hq.mp3   0     2.20 0.60
subway    doors   https://cdn.freesound.org/previews/249/249835_4579609-hq.mp3   0     0.93 0.20
subway    hiss    https://cdn.freesound.org/previews/513/513304_10403568-hq.mp3  0.12  1.10 0.40
'
games=("$@")
while read -r game name url start length fade extra; do
  [ -z "$game" ] && continue
  if [ ${#games[@]} -gt 0 ] && [[ ! " ${games[*]} " =~ " $game " ]]; then continue; fi
  out=public/$game/sfx; mkdir -p "$out"
  curl -fsS -o "$work/src.mp3" "$url"
  loop=""
  case "${extra:-}" in loop=*) loop=${extra#loop=}; extra="" ;; esac
  filters="anull"
  [ "$fade" != 0 ] && filters="afade=t=out:st=$(awk "BEGIN{print $length-$fade}"):d=$fade"
  # A clip cut from the middle of a sound starts with a 5 ms fade so it does not click.
  [ "$start" != 0 ] && [ -z "$loop" ] && filters="afade=t=in:d=0.005,$filters"
  [ -n "${extra:-}" ] && filters="$extra,$filters"
  ffmpeg -nostdin -v error -y -ss "$start" -t "$length" -i "$work/src.mp3" -ac 1 -ar 44100 -af "$filters" -f wav "$work/clip.wav"
  peak=$(ffmpeg -nostdin -v info -i "$work/clip.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB/\1/p')
  volume="volume=$(awk "BEGIN{print -1-($peak)}")dB"
  if [ -n "$loop" ]; then
    ffmpeg -nostdin -v error -y -i "$work/clip.wav" -af "$volume" -ar 11025 -c:a pcm_s16le -map_metadata -1 "$work/norm.wav"
    python3 -I scripts/make-loop.py "$work/norm.wav" "$out/$name.wav" "$loop"
    file="$out/$name.wav"
  else
    ffmpeg -nostdin -v error -y -i "$work/clip.wav" -af "$volume" -codec:a libmp3lame -b:a 96k -map_metadata -1 "$out/$name.mp3"
    file="$out/$name.mp3"
  fi
  echo "$file $(stat -c %s "$file") bytes"
done <<< "$CLIPS"
