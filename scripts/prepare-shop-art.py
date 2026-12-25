#!/usr/bin/env python3
"""Cut the shop icon sheet into four pictures (docs/shop-image-prompts.md).

Usage: python3 scripts/prepare-shop-art.py <sheet.png>
The sheet is a transparent 2x2 grid, cut along the empty gap nearest its
middle, as a picture may reach past the exact half. Faint specks (alpha 24 or less) are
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


def gap(empty: list[bool]) -> int:
    """The middle of the empty stretch nearest to the middle of the sheet."""
    middle, runs, start = len(empty) // 2, [], None
    for at, clear in enumerate([*empty, False]):
        if clear and start is None:
            start = at
        elif not clear and start is not None:
            runs.append((start + at) // 2)
            start = None
    return min(runs, key=lambda cut: abs(cut - middle))


def across(sheet: Image.Image) -> int:
    """Where to cut a sheet of one column of two pictures."""
    alpha = sheet.getchannel("A")
    return gap([alpha.crop((0, y, sheet.width, y + 1)).getbbox() is None for y in range(sheet.height)])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("sheet", type=Path)
    with Image.open(parser.parse_args().sheet) as original:
        sheet = original.convert("RGBA")
    sheet.putalpha(sheet.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value))
    OUT.mkdir(parents=True, exist_ok=True)
    middle = across(sheet)
    for names, line in zip(NAMES, (sheet.crop((0, 0, sheet.width, middle)), sheet.crop((0, middle, sheet.width, sheet.height)))):
        centre = across(line.transpose(Image.Transpose.TRANSPOSE))
        for name, cell in zip(names, (line.crop((0, 0, centre, line.height)), line.crop((centre, 0, line.width, line.height)))):
            picture = cell.crop(cell.getbbox())
            side = round(max(picture.size) * (1 + MARGIN))
            square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
            square.paste(picture, ((side - picture.width) // 2, (side - picture.height) // 2))
            target = OUT / f"{name}.webp"
            square.resize((SIDE, SIDE), Image.Resampling.LANCZOS).save(target, format="WEBP", quality=85, alpha_quality=100, method=6, exact=True)
            print(target.name, picture.size, target.stat().st_size)


if __name__ == "__main__":
    main()
