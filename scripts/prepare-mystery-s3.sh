#!/bin/sh
# Requires FFmpeg (ffmpeg and ffprobe) and libwebp (cwebp).
# Usage from the repository root: sh scripts/prepare-mystery-s3.sh ../generated_images/mystery-s3
set -eu
src=${1:?Pass the directory containing room13.png through wide18.png}

# The crop offsets below are specific to the delivered PNGs, not the requested prompt size.
check_atlas() {
  size=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "$1")
  if [ "$size" != "$2" ]; then
    echo "$1: expected $2, got $size" >&2
    exit 1
  fi
}
for n in 13 14 15 16 17 18; do
  check_atlas "$src/room$n.png" 1448x1086
  check_atlas "$src/wide$n.png" 965x1629
done

# Split first so the resize filter cannot pull in pixels from the adjacent panel.
# Send full RGB data directly to cwebp, with just one lossy encode.
encode_panel() {
  ffmpeg -nostdin -v error -i "$1" -vf "crop=$2:exact=1,scale=$3:flags=lanczos+accurate_rnd,format=rgb24" \
    -frames:v 1 -c:v ppm -f image2pipe - |
    cwebp -quiet -m 6 -sharp_yuv -q "$4" -o "$5" -- -
}

for n in 13 14 15 16 17 18; do
  out=public/mystery/ep$n
  mkdir -p "$out"
  # 1448 x 1086, two rows. Trim the seams, keeping the 4:3 composition.
  i=0
  for wall in north east south west; do
    x=$((6 + i % 2 * 724))
    y=$((4 + i / 2 * 543))
    encode_panel "$src/room$n.png" "712:534:$x:$y" 1200:900 86 "$out/room-$wall.webp"
    i=$((i+1))
  done
  # 965 x 1629, three strips. The chapter cards are 16:9.
  i=0
  for card in cover ending-normal ending-true; do
    y=$((6 + i * 543))
    encode_panel "$src/wide$n.png" "944:531:10:$y" 960:540 84 "$out/$card.webp"
    i=$((i+1))
  done
done
