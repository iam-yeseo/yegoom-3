#!/usr/bin/env bash
# Usage from the repository root: bash scripts/prepare-vault-audio.sh <ElevenLabs masters folder>
set -euo pipefail
src=${1:?Pass the directory with the eight original MP3 files}
out=public/vault/audio
mkdir -p "$out"
python3 scripts/make-music-loop.py "$src/music.mp3" "$out/music.mp3" --min 33 --bitrate 128k

# Measured on the selected takes. Keep peaks below -1.9 dBFS and the loudest
# 100 ms below -14.9 dBFS before encoding, then mix in src/vault/audio.ts.
while read -r name start duration gain fade; do
  ffmpeg -v error -y -i "$src/$name.mp3" \
    -af "aformat=channel_layouts=mono,volume=${gain}dB,atrim=start=$start:duration=$duration,asetpts=PTS-STARTPTS,afade=t=in:d=0.001,afade=t=out:st=$fade:d=0.04" \
    -ar 44100 -c:a libmp3lame -b:a 128k -map_metadata -1 "$out/$name.mp3"
done <<'CUTS'
coin    0     0.42   0     0.38
tick    0     0.12  -4.0   0.08
seal    0.065 0.49  -5.4   0.45
sniff   0     0.51  -3.4   0.47
win     0     1.62  -5.7   1.58
fail    0     1.22  -9.2   1.18
busted  0     0.68 -10.8   0.64
CUTS
