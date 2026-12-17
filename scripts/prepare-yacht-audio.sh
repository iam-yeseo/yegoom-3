#!/usr/bin/env bash
# Usage from the repository root: bash scripts/prepare-yacht-audio.sh <ElevenLabs masters folder>
# The folder holds the ten takes listed in docs/sound-sources.md under their game names.
set -euo pipefail
src=${1:?Pass the directory with the ten original MP3 files}
out=public/yacht/audio
mkdir -p "$out"
python3 scripts/make-music-loop.py "$src/music.mp3" "$out/music.mp3" --min 28 --bitrate 128k
python3 scripts/make-music-loop.py "$src/single.mp3" "$out/single.mp3" --min 28 --bitrate 128k

# Measured on the selected takes. Keep peaks below -2 dBFS and the loudest
# 100 ms near -15 dBFS before encoding, then mix in src/yacht/audio.ts.
while read -r name start duration gain fade; do
  ffmpeg -nostdin -v error -y -i "$src/$name.mp3" \
    -af "aformat=channel_layouts=mono,volume=${gain}dB,atrim=start=$start:duration=$duration,asetpts=PTS-STARTPTS,afade=t=in:d=0.002,afade=t=out:st=$fade:d=0.05,alimiter=limit=0.79:attack=1:release=20:level=false" \
    -ar 44100 -c:a libmp3lame -b:a 96k -map_metadata -1 "$out/$name.mp3"
done <<'CUTS'
roll   0.10 1.35  4.3 1.30
hold   0    0.20  4.4 0.15
score  0    0.50 -8.7 0.45
zero   0.06 0.75  6.5 0.70
bonus  0    0.95 -0.6 0.90
yacht  0    1.40 -4.4 1.35
turn   0    0.60  7.4 0.55
end    0    2.25 -2.5 2.20
CUTS
