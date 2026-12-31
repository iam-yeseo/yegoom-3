#!/usr/bin/env bash
# Usage from the repository root: bash scripts/prepare-olympics-audio.sh <ElevenLabs masters folder>
# The folder holds the takes listed in docs/sound-sources.md under their game names.
set -euo pipefail
src=${1:?Pass the directory with the original MP3 files}
out=public/olympics/audio
mkdir -p "$out"
for track in main focus go; do
  python3 scripts/make-music-loop.py "$src/$track.mp3" "$out/$track.mp3" --min 28 --bitrate 112k &
done

# Measured on the selected takes: the loudest 100 ms lands near -15 dBFS and no
# peak passes -2 dBFS before encoding. The mix is in src/olympics/sound.ts.
while read -r name start duration gain fade extra; do
  ffmpeg -nostdin -v error -y -i "$src/$name.mp3" \
    -af "aformat=channel_layouts=mono,volume=${gain}dB,atrim=start=$start:duration=$duration,asetpts=PTS-STARTPTS${extra:+,$extra},afade=t=in:d=0.002,afade=t=out:st=$fade:d=0.05,alimiter=limit=0.79:attack=1:release=20:level=false" \
    -ar 44100 -c:a libmp3lame -b:a 96k -map_metadata -1 "$out/$name.mp3"
done <<'CUTS'
arrow     0     0.18  1.8 0.12
board     0     0.38 -0.1 0.32
bounce    0.004 0.14  0.1 0.08
cheer     0.014 2.06 -3.0 2.00
cork      0     0.27  0.5 0.21
cup       0.019 0.62  0.4 0.56
curtain   0.039 0.12  7.0 0.06
doll      0.024 0.14  2.5 0.08
draw      0.129 0.71 19.4 0.65
fanfare   0.029 1.95 -1.6 1.89
goalnet   0.039 0.52 -5.0 0.46
gun       0     0.67  3.3 0.61
gutter    0     1.08 -2.0 1.02
kick      0     0.15  0.1 0.09
medal     0     0.90 -1.9 0.84
megaphone 0.004 0.49 -0.8 0.43
pins      0.009 1.02 -3.3 0.96
post      0.014 0.56  2.7 0.50
putt      0.034 0.12  7.1 0.06
release   0.024 0.36 -0.3 0.30
rim       0.024 0.69  0.1 0.63
roll      0.014 2.54  5.3 2.48
sad       0.024 1.26 10.1 1.20
sand      0.039 0.22  5.7 0.16
save      0.044 0.14  2.8 0.08
slide     0.228 1.18  1.8 1.12
splash    0.009 0.47  3.9 0.41
step      0.009 0.15  1.7 0.09
stone     0.004 0.34  4.9 0.28
strike    0     1.26 -4.0 1.20
sweep     0.019 0.45  4.9 0.39
swing     0.059 0.17 -0.9 0.11
swish     0.029 0.51 -1.1 0.45
throw     0.019 0.42  9.0 0.40 lowpass=f=3200,asetrate=44100*0.85
tick      0.024 0.14  8.6 0.08
whistle   0.004 0.53 -7.7 0.47
CUTS
wait
