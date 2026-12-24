#!/usr/bin/env python3
"""Cut the shop icon sheet into four pictures (docs/shop-image-prompts.md).

Usage: python3 scripts/prepare-shop-art.py <sheet.png>
The sheet is a transparent 2x2 grid. Faint specks (alpha 24 or less) are
cleared, the empty margin is trimmed, and each picture is centred in a square
and written as WebP (RGB quality 85, lossless alpha) under public/shop.
Requires Pillow with WebP support.
"""

import argparse
from pathlib import Path

from PIL import Image

NAMES = (("lotto", "speetto"), ("slot", "tag"))
SIDE = 210  # as the other game tiles; shown at 56px at most
SPECK_ALPHA = 24
MARGIN = 0.06
OUT = Path(__file__).resolve().parent.parent / "public" / "shop"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("sheet", type=Path)
    with Image.open(parser.parse_args().sheet) as original:
        sheet = original.convert("RGBA")
    sheet.putalpha(sheet.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value))
    OUT.mkdir(parents=True, exist_ok=True)
    for row, names in enumerate(NAMES):
        for column, name in enumerate(names):
            cell = sheet.crop((column * sheet.width // 2, row * sheet.height // 2, (column + 1) * sheet.width // 2, (row + 1) * sheet.height // 2))
            picture = cell.crop(cell.getbbox())
            side = round(max(picture.size) * (1 + MARGIN))
            square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
            square.paste(picture, ((side - picture.width) // 2, (side - picture.height) // 2))
            target = OUT / f"{name}.webp"
            square.resize((SIDE, SIDE), Image.Resampling.LANCZOS).save(target, format="WEBP", quality=85, alpha_quality=100, method=6, exact=True)
            print(target.name, picture.size, target.stat().st_size)


if __name__ == "__main__":
    main()
