#!/usr/bin/env python3
"""Optimize the user-provided 예굼탐정단 images (docs/asset-provenance.md).

Usage: python3 scripts/prepare-mystery-art.py [--season | --season2 | --howto] <folder with the original PNGs>
Without a flag it reads the sixteen EP.01 pictures named as in
docs/mystery-image-prompts.md; with --season the forty-one EP.02~06 pictures
named as in docs/mystery-season-image-prompts.md; with --season2 the fifty
EP.07~12 pictures and with --howto the five 조사 방법 pictures, both named as in
docs/mystery-images-all.md. The pictures may sit in subfolders of the folder.
WebP files are written under public/mystery.

- The four room walls are the play view's 4:3 backgrounds. Hotspot positions in
  src/mystery/episodes/epNN.public.ts are fractions of these pictures, so they
  are only resized, never cropped (a picture that is not 4:3 is refused).
- The cover and the two ending pictures are centre-cropped to 16:9 and resized.
- The how-to pictures are centre-cropped to 4:3 and made small (they sit in a dialog).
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
HOWTO_SIZE = (640, 480)
SEASON = ("ep02", "ep03", "ep04", "ep05", "ep06")
PEOPLE = ("naru", "sora", "santa", "tori", "yeoul", "gaon")
SEASON2 = ("ep07", "ep08", "ep09", "ep10", "ep11", "ep12")
# File names use hyphens; the game's person ids use underscores (src/mystery/art.tsx).
PEOPLE2 = ("danchu", "guest", "photo-owner", "bakery-owner", "old-viewer", "stationer", "laundry-owner", "laundry-daughter")


def jobs(mode: str):
    """(rooms, wide pictures, squares, how-to cards) as source name -> output; squares carry their side and margin."""
    if mode == "howto":
        return {}, {}, {}, {f"mystery-howto-{n}": f"public/mystery/howto/step-{n}.webp" for n in range(1, 6)}
    if mode == "season2":
        rooms = {f"mystery-{ep}-room-{side}": f"public/mystery/{ep}/room-{side}.webp" for ep in SEASON2 for side in ("north", "east", "south", "west")}
        wide = {f"mystery-{ep}-{kind}": f"public/mystery/{ep}/{kind}.webp" for ep in SEASON2 for kind in ("cover", "ending-normal", "ending-true")}
        squares = {f"mystery-person-{name}": (f"public/mystery/people/{name.replace('-', '_')}.webp", 192, 0.02) for name in PEOPLE2}
        return rooms, wide, squares, {}
    if mode == "ep01":
        rooms = {f"mystery-room-{side}": f"public/mystery/ep01/room-{side}.webp" for side in ("north", "east", "south", "west")}
        wide = {
            "mystery-cover": "public/mystery/ep01/cover.webp",
            "mystery-ending-normal": "public/mystery/ep01/ending-normal.webp",
            "mystery-ending-true": "public/mystery/ep01/ending-true.webp",
        }
        squares = {
            "mystery-tile": ("public/mystery/tile.webp", 210, 0.12),
            **{f"mystery-suspect-{name}": (f"public/mystery/ep01/suspect-{name}.webp", 192, 0.02) for name in ("momo", "bori", "dudu")},
            **{f"mystery-item-{name}": (f"public/mystery/ep01/item-{name}.webp", 192, 0.04) for name in ("battery", "uv-off", "uv-on", "key", "kuji")},
        }
        return rooms, wide, squares, {}
    rooms = {f"mystery-{ep}-room-{side}": f"public/mystery/{ep}/room-{side}.webp" for ep in SEASON for side in ("north", "east", "south", "west")}
    wide = {f"mystery-{ep}-{kind}": f"public/mystery/{ep}/{kind}.webp" for ep in SEASON for kind in ("cover", "ending-normal", "ending-true")}
    squares = {f"mystery-person-{name}": (f"public/mystery/people/{name}.webp", 192, 0.02) for name in PEOPLE}
    return rooms, wide, squares, {}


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


def find(folder: Path, name: str) -> Path:
    matches = sorted(folder.rglob(f"{name}.png"))
    if len(matches) != 1:
        raise FileNotFoundError(f"expected exactly one {name}.png under {folder}, found {len(matches)}")
    return matches[0]


def prepare(folder: Path, root: Path, mode: str) -> None:
    ROOMS, WIDE, SQUARES, CARDS = jobs(mode)
    print("name\toriginal\toriginal_bytes\twebp_bytes\tdimensions")

    def save(name: str, source: Path, output: str, image: Image.Image, **options) -> None:
        destination = root / output
        destination.parent.mkdir(parents=True, exist_ok=True)
        image.save(destination, format="WEBP", method=6, **options)
        with Image.open(source) as original:
            size = original.size
        print(f"{name}\t{size[0]}x{size[1]}\t{source.stat().st_size}\t{destination.stat().st_size}\t{image.width}x{image.height}")

    for name, output in ROOMS.items():
        source = find(folder, name)
        with Image.open(source) as original:
            if abs(original.width / original.height - 4 / 3) > 0.005:
                raise ValueError(f"{source} is not 4:3; the hotspots are measured on the uncropped picture")
            image = original.convert("RGB").resize(ROOM_SIZE, Image.Resampling.LANCZOS)
        save(name, source, output, image, quality=SCENE_QUALITY)
    for name, output in WIDE.items():
        source = find(folder, name)
        with Image.open(source) as original:
            image = centre_crop(original.convert("RGB"), 16 / 9).resize(WIDE_SIZE, Image.Resampling.LANCZOS)
        save(name, source, output, image, quality=SCENE_QUALITY)
    for name, output in CARDS.items():
        source = find(folder, name)
        with Image.open(source) as original:
            image = centre_crop(original.convert("RGB"), 4 / 3).resize(HOWTO_SIZE, Image.Resampling.LANCZOS)
        save(name, source, output, image, quality=SCENE_QUALITY)
    for name, (output, side, margin) in SQUARES.items():
        source = find(folder, name)
        image = cutout(source)
        inner = round(side * (1 - 2 * margin))
        scale = inner / max(image.size)
        image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
        save(name, source, output, square, quality=QUALITY, alpha_quality=100, lossless=False, exact=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    which = parser.add_mutually_exclusive_group()
    which.add_argument("--season", action="store_true", help="the EP.02~06 pictures instead of EP.01")
    which.add_argument("--season2", action="store_true", help="the EP.07~12 pictures and the eight new people")
    which.add_argument("--howto", action="store_true", help="the five 조사 방법 pictures")
    parser.add_argument("folder", type=Path, help="folder with the original PNGs")
    arguments = parser.parse_args()
    mode = "season" if arguments.season else "season2" if arguments.season2 else "howto" if arguments.howto else "ep01"
    prepare(arguments.folder, Path(__file__).resolve().parent.parent, mode)
