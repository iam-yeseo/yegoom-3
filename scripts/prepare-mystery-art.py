#!/usr/bin/env python3
"""Optimize the user-provided 예굼탐정단 EP.01 images (docs/asset-provenance.md).

Usage: python3 scripts/prepare-mystery-art.py <folder with the original PNGs>
Reads the sixteen pictures named as in docs/mystery-image-prompts.md and writes
WebP files under public/mystery.

- The four room walls are the play view's 4:3 backgrounds. Hotspot positions in
  src/mystery/episodes/ep01.public.ts are fractions of these pictures, so they
  are only resized, never cropped (a picture that is not 4:3 is refused).
- The cover and the two ending pictures are centre-cropped to 16:9 and resized.
- The home tile, the three portraits and the five bag items are cut-outs: faint
  specks (alpha 24 or less) are cleared, the transparent margin is cropped and
  the picture is centred on a square (RGB quality 85, lossless alpha). The tile
  keeps a margin because the home tile shows its icon a little larger than its box.
Requires Pillow with WebP support.
"""

import argparse
from pathlib import Path

from PIL import Image

QUALITY = 85
SCENE_QUALITY = 82
SPECK_ALPHA = 24
ROOM_SIZE = (1200, 900)
WIDE_SIZE = (960, 540)
ROOMS = {f"mystery-room-{side}": f"public/mystery/ep01/room-{side}.webp" for side in ("north", "east", "south", "west")}
WIDE = {
    "mystery-cover": "public/mystery/ep01/cover.webp",
    "mystery-ending-normal": "public/mystery/ep01/ending-normal.webp",
    "mystery-ending-true": "public/mystery/ep01/ending-true.webp",
}
# name -> (output path, square side, margin as a share of the side)
SQUARES = {
    "mystery-tile": ("public/mystery/tile.webp", 210, 0.12),
    **{f"mystery-suspect-{name}": (f"public/mystery/ep01/suspect-{name}.webp", 192, 0.02) for name in ("momo", "bori", "dudu")},
    **{f"mystery-item-{name}": (f"public/mystery/ep01/item-{name}.webp", 192, 0.04) for name in ("battery", "uv-off", "uv-on", "key", "kuji")},
}


def cutout(source: Path) -> Image.Image:
    with Image.open(source) as original:
        image = original.convert("RGBA")
    alpha = image.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value)
    image.putalpha(alpha)
    bounds = alpha.getbbox()
    if not bounds:
        raise ValueError(f"Image is fully transparent: {source}")
    return image.crop(bounds)


def centre_crop(image: Image.Image, ratio: float) -> Image.Image:
    width, height = image.size
    if width / height > ratio:
        wanted = round(height * ratio)
        left = (width - wanted) // 2
        return image.crop((left, 0, left + wanted, height))
    wanted = round(width / ratio)
    top = (height - wanted) // 2
    return image.crop((0, top, width, top + wanted))


def prepare(folder: Path, root: Path) -> None:
    print("name\toriginal\toriginal_bytes\twebp_bytes\tdimensions")

    def save(name: str, source: Path, output: str, image: Image.Image, **options) -> None:
        destination = root / output
        destination.parent.mkdir(parents=True, exist_ok=True)
        image.save(destination, format="WEBP", method=6, **options)
        with Image.open(source) as original:
            size = original.size
        print(f"{name}\t{size[0]}x{size[1]}\t{source.stat().st_size}\t{destination.stat().st_size}\t{image.width}x{image.height}")

    for name, output in ROOMS.items():
        source = folder / f"{name}.png"
        with Image.open(source) as original:
            if abs(original.width / original.height - 4 / 3) > 0.005:
                raise ValueError(f"{source} is not 4:3; the hotspots are measured on the uncropped picture")
            image = original.convert("RGB").resize(ROOM_SIZE, Image.Resampling.LANCZOS)
        save(name, source, output, image, quality=SCENE_QUALITY)
    for name, output in WIDE.items():
        source = folder / f"{name}.png"
        with Image.open(source) as original:
            image = centre_crop(original.convert("RGB"), 16 / 9).resize(WIDE_SIZE, Image.Resampling.LANCZOS)
        save(name, source, output, image, quality=SCENE_QUALITY)
    for name, (output, side, margin) in SQUARES.items():
        source = folder / f"{name}.png"
        image = cutout(source)
        inner = round(side * (1 - 2 * margin))
        scale = inner / max(image.size)
        image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
        save(name, source, output, square, quality=QUALITY, alpha_quality=100, lossless=False, exact=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="folder with the original PNGs")
    arguments = parser.parse_args()
    prepare(arguments.folder, Path(__file__).resolve().parent.parent)
