#!/usr/bin/env bash
# Builds the free-throw sound effects in public/freethrow/sfx/ from Freesound
# previews (all CC0; sources listed in docs/sound-sources.md).
# Each clip is trimmed, faded out, peak-normalised to -1 dBFS and saved as
# 44.1 kHz mono MP3 at 96 kbps. Needs curl and ffmpeg with libmp3lame.
set -euo pipefail
cd "$(dirname "$0")/.."
out=public/freethrow/sfx
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$out"

# name  preview-url  start(s)  length(s)  fade-out(s)
while read -r name url start length fade; do
  [ -z "$name" ] && continue
  curl -fsS -o "$work/$name.src.mp3" "$url"
  ffmpeg -nostdin -v error -y -ss "$start" -t "$length" -i "$work/$name.src.mp3" -ac 1 -ar 44100 \
    -af "afade=t=out:st=$(awk "BEGIN{print $length-$fade}"):d=$fade" -f wav "$work/$name.wav"
  peak=$(ffmpeg -nostdin -v info -i "$work/$name.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB/\1/p')
  ffmpeg -nostdin -v error -y -i "$work/$name.wav" -af "volume=$(awk "BEGIN{print -1-($peak)}")dB" \
    -codec:a libmp3lame -b:a 96k -map_metadata -1 "$out/$name.mp3"
  echo "$name.mp3 $(stat -c %s "$out/$name.mp3") bytes"
done <<'EOF'
grab   https://cdn.freesound.org/previews/450/450725_612689-hq.mp3     0     0.32 0.10
throw  https://cdn.freesound.org/previews/60/60013_71257-hq.mp3        0     0.43 0.12
rim    https://cdn.freesound.org/previews/406/406490_5923045-hq.mp3    0     0.90 0.50
board  https://cdn.freesound.org/previews/324/324247_4157407-hq.mp3    0     0.62 0.15
net    https://cdn.freesound.org/previews/716/716930_9589340-hq.mp3    0     0.50 0.12
floor  https://cdn.freesound.org/previews/319/319785_3262745-hq.mp3    0     0.46 0.12
cheer  https://cdn.freesound.org/previews/752/752709_9250976-hq.mp3    0.05  1.80 0.70
sad    https://cdn.freesound.org/previews/727/727358_15125504-hq.mp3   0.18  1.30 0.35
EOF
