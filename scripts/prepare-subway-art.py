#!/usr/bin/env python3
"""Optimize the user-provided 초속 0cm images (docs/asset-provenance.md).

Usage: python3 scripts/prepare-subway-art.py <folder with the original PNGs>
Reads the ten pictures named as in docs/subway-image-prompts.md and writes WebP
files under public/subway.

- The tile and the three result pictures are cut-outs: faint specks (alpha 24
  or less) are cleared, the transparent margin is cropped and the picture is
  centred on a square (RGB quality 85, lossless alpha). The tile keeps a margin
  so the home tile, which shows its icon a little larger than its box, does not
  cut the cap and the wheels off.
- The train's front and side and the three adverts are opaque textures for the
  3D scene: only resized (quality 82).
- The driver's desk came on black: the black outside its rounded corners is
  made transparent, so the tunnel shows around the desk.
Requires Pillow with WebP support.
"""

import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

QUALITY = 85
TEXTURE_QUALITY = 82
SPECK_ALPHA = 24
# name -> (output path, square side, margin as a share of the side)
SQUARES = {
    "subway-tile": ("public/subway/tile.webp", 210, 0.12),
    "subway-result-perfect": ("public/subway/result-perfect.webp", 240, 0),
    "subway-result-good": ("public/subway/result-good.webp", 240, 0),
    "subway-result-oops": ("public/subway/result-oops.webp", 240, 0),
}
# name -> (output path, size). The scene stretches each over its surface.
TEXTURES = {
    "subway-train-front": ("public/subway/train-front.webp", (512, 512)),
    "subway-train-side": ("public/subway/train-side.webp", (1344, 384)),
    "subway-ad-1": ("public/subway/ad-1.webp", (768, 384)),
    "subway-ad-2": ("public/subway/ad-2.webp", (768, 384)),
    "subway-ad-3": ("public/subway/ad-3.webp", (768, 384)),
}
# The desk spans the stage (360 logical pixels wide), stored at three times that.
CAB = {"output": "public/subway/cab.webp", "size": (1080, 360), "black": 26}


def cutout(source: Path) -> Image.Image:
    with Image.open(source) as original:
        image = original.convert("RGBA")
    alpha = image.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value)
    image.putalpha(alpha)
    bounds = alpha.getbbox()
    if not bounds:
        raise ValueError(f"Image is fully transparent: {source}")
    return image.crop(bounds)


def desk(source: Path) -> Image.Image:
    """The desk with the black around its rounded corners cleared. Only black
    connected to a corner goes: dark parts of the desk itself stay."""
    with Image.open(source) as original:
        image = original.convert("RGB")
    dark = image.convert("L").point(lambda value: 255 if value <= CAB["black"] else 0)
    outside = dark.copy()
    for corner in [(0, 0), (image.width - 1, 0), (0, image.height - 1), (image.width - 1, image.height - 1)]:
        if outside.getpixel(corner) == 255:
            ImageDraw.floodfill(outside, corner, 128)
    outside = outside.point(lambda value: 255 if value == 128 else 0)
    # One pixel wider and softened, so no black fringe is left on the rim.
    alpha = ImageChops.invert(outside.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1)))
    result = image.convert("RGBA")
    result.putalpha(alpha)
    return result.resize(CAB["size"], Image.Resampling.LANCZOS)


def prepare(folder: Path, root: Path) -> None:
    print("name\toriginal\toriginal_bytes\twebp_bytes\tdimensions")

    def report(name: str, source: Path, destination: Path, image: Image.Image) -> None:
        with Image.open(source) as original:
            size = original.size
        print(f"{name}\t{size[0]}x{size[1]}\t{source.stat().st_size}\t{destination.stat().st_size}\t{image.width}x{image.height}")

    for name, (output, side, margin) in SQUARES.items():
        source = folder / f"{name}.png"
        image = cutout(source)
        inner = round(side * (1 - 2 * margin))
        scale = inner / max(image.size)
        image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
        destination = root / output
        destination.parent.mkdir(parents=True, exist_ok=True)
        square.save(destination, format="WEBP", quality=QUALITY, alpha_quality=100, lossless=False, method=6, exact=True)
        report(name, source, destination, square)
    for name, (output, size) in TEXTURES.items():
        source = folder / f"{name}.png"
        with Image.open(source) as original:
            image = original.convert("RGB").resize(size, Image.Resampling.LANCZOS)
        destination = root / output
        image.save(destination, format="WEBP", quality=TEXTURE_QUALITY, method=6)
        report(name, source, destination, image)
    source = folder / "subway-cab.png"
    image = desk(source)
    destination = root / CAB["output"]
    image.save(destination, format="WEBP", quality=QUALITY, alpha_quality=100, lossless=False, method=6, exact=True)
    report("subway-cab", source, destination, image)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="folder with the original PNGs")
    arguments = parser.parse_args()
    prepare(arguments.folder, Path(__file__).resolve().parent.parent)
