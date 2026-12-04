#!/usr/bin/env python3
"""Optimize the user-provided 마라탕의 무게는? images (docs/asset-provenance.md).

Usage: python3 scripts/prepare-malatang-art.py [incoming/malatang]
Reads the pictures the user cut per game ID under <folder>/webp (see the
folder's README) and writes WebP files (RGB quality 85, lossless alpha) under
public/malatang. Faint specks (alpha 24 or less) are cleared.

The bowl, the covered bowl and the scale are not trimmed: the screen lays the
ingredient heap and the weight on them by position (src/malatang.css), so
they keep the generator's 1024 frame and are only scaled. Everything else is
trimmed to its picture and centred in a square.
Requires Pillow with WebP support.
"""

import argparse
from pathlib import Path

from PIL import Image

QUALITY = 85
SPECK_ALPHA = 24
OUT = Path("public/malatang")
# source (relative to <folder>/webp) -> (output, side, margin). The home row
# shows its icon at 64px in a 54px box, so the tile keeps a margin around it.
SQUARES = {"tile": ("tile", 210, 0.18), "result-win": ("result-win", 240, 0), "result-pay": ("result-pay", 240, 0), "void": ("void", 240, 0)}
GROUPS = {"ingredients": (128, 0.04), "events": (128, 0.04), "hints": (160, 0.02), "eat": (240, 0)}
FRAMES = {"bowl": 480, "bowl-covered": 480, "scale": 480}


def load(source: Path) -> Image.Image:
    with Image.open(source) as original:
        image = original.convert("RGBA")
    image.putalpha(image.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value))
    return image


def save(image: Image.Image, destination: Path) -> int:
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.save(destination, format="WEBP", quality=QUALITY, alpha_quality=100, lossless=False, method=6, exact=True)
    return destination.stat().st_size


def square(image: Image.Image, side: int, margin: float) -> Image.Image:
    image = image.crop(image.getchannel("A").getbbox())
    canvas = Image.new("RGBA", (round(max(image.size) * (1 + margin)),) * 2, (0, 0, 0, 0))
    canvas.paste(image, ((canvas.width - image.width) // 2, (canvas.height - image.height) // 2))
    return canvas.resize((side, side), Image.Resampling.LANCZOS)


def prepare(folder: Path) -> None:
    source = folder / "webp"
    jobs: list[tuple[Path, Path, Image.Image]] = []
    for name, (output, side, margin) in SQUARES.items():
        image = load(source / f"{name}.webp")
        jobs.append((source / f"{name}.webp", OUT / f"{output}.webp", square(image, side, margin)))
    for group, (side, margin) in GROUPS.items():
        for path in sorted((source / group).glob("*.webp")):
            jobs.append((path, OUT / group / path.name, square(load(path), side, margin)))
    for name, side in FRAMES.items():
        image = load(source / f"{name}.webp")
        jobs.append((source / f"{name}.webp", OUT / f"{name}.webp", image.resize((side, side), Image.Resampling.LANCZOS)))
    print("name\tsource_bytes\twebp_bytes\tdimensions")
    for path, output, image in jobs:
        size = save(image, output)
        print(f"{output.relative_to(OUT).with_suffix('')}\t{path.stat().st_size}\t{size}\t{image.width}x{image.height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("folder", nargs="?", default="incoming/malatang", type=Path)
    prepare(parser.parse_args().folder)
