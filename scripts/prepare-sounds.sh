#!/usr/bin/env bash
# Builds game sound effects in public/<game>/sfx/ from Freesound previews
# (all CC0; sources listed in docs/sound-sources.md).
# Each clip is trimmed, faded out, peak-normalised to -1 dBFS and saved as
# 44.1 kHz mono MP3 at 96 kbps. Needs curl and ffmpeg with libmp3lame.
# Usage: scripts/prepare-sounds.sh [game...]   (default: every game below)
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# game  name  preview-url  start(s)  length(s)  fade-out(s)  [extra ffmpeg filter]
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
'
games=("$@")
while read -r game name url start length fade extra; do
  [ -z "$game" ] && continue
  if [ ${#games[@]} -gt 0 ] && [[ ! " ${games[*]} " =~ " $game " ]]; then continue; fi
  out=public/$game/sfx; mkdir -p "$out"
  curl -fsS -o "$work/src.mp3" "$url"
  filters="afade=t=out:st=$(awk "BEGIN{print $length-$fade}"):d=$fade"
  # A clip cut from the middle of a sound starts with a 5 ms fade so it does not click.
  [ "$start" != 0 ] && filters="afade=t=in:d=0.005,$filters"
  [ -n "${extra:-}" ] && filters="$extra,$filters"
  ffmpeg -nostdin -v error -y -ss "$start" -t "$length" -i "$work/src.mp3" -ac 1 -ar 44100 -af "$filters" -f wav "$work/clip.wav"
  peak=$(ffmpeg -nostdin -v info -i "$work/clip.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB/\1/p')
  ffmpeg -nostdin -v error -y -i "$work/clip.wav" -af "volume=$(awk "BEGIN{print -1-($peak)}")dB" \
    -codec:a libmp3lame -b:a 96k -map_metadata -1 "$out/$name.mp3"
  echo "$out/$name.mp3 $(stat -c %s "$out/$name.mp3") bytes"
done <<< "$CLIPS"
