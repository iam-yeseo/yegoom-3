#!/bin/sh
# Package each pair of generated atlases as four walls and three chapter images.
# Usage from the repository root: sh scripts/prepare-mystery-s3.sh ../generated_images/mystery-s3
set -eu
src=${1:?Pass the directory containing room13.png through wide18.png}
for n in 13 14 15 16 17 18; do
  out=public/mystery/ep$n
  mkdir -p "$out"
  # 1448 x 1086, two rows. Trim the seams, keeping the 4:3 composition.
  i=0
  for wall in north east south west; do
    x=$((6 + i % 2 * 724))
    y=$((4 + i / 2 * 543))
    cwebp -quiet -q 86 -crop "$x" "$y" 712 534 "$src/room$n.png" -o "$out/room-$wall.webp"
    i=$((i+1))
  done
  # 965 x 1629, three strips. The chapter cards are 16:9.
  i=0
  for card in cover ending-normal ending-true; do
    y=$((6 + i * 543))
    cwebp -quiet -q 84 -crop 10 "$y" 944 531 "$src/wide$n.png" -o "$out/$card.webp"
    i=$((i+1))
  done
done
