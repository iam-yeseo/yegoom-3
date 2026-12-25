#!/usr/bin/env python3
"""Cut the prediction icon sheet into three pictures (docs/prediction-image-prompts.md).

Usage: python3 scripts/prepare-prediction-art.py <sheet.png> [--large <directory>]
The sheet is transparent, with three objects in one row. Faint specks (alpha 24
or less) are cleared, the empty margin is trimmed, and each picture is centred
in a square and written as WebP (RGB quality 85, lossless alpha) under
public/prediction. --large also writes 420px PNGs, for Figma.
Requires Pillow with WebP support.
"""

import argparse
from pathlib import Path

from PIL import Image

NAMES = ("wake", "offwork", "luck")
SIDE = 210  # as the other game tiles; shown at 56px at most
SPECK_ALPHA = 24
MARGIN = 0.06
OUT = Path(__file__).resolve().parent.parent / "public" / "prediction"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("sheet", type=Path)
    parser.add_argument("--large", type=Path)
    options = parser.parse_args()
    with Image.open(options.sheet) as original:
        sheet = original.convert("RGBA")
    sheet.putalpha(sheet.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value))
    OUT.mkdir(parents=True, exist_ok=True)
    for column, name in enumerate(NAMES):
        cell = sheet.crop((column * sheet.width // 3, 0, (column + 1) * sheet.width // 3, sheet.height))
        picture = cell.crop(cell.getbbox())
        side = round(max(picture.size) * (1 + MARGIN))
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(picture, ((side - picture.width) // 2, (side - picture.height) // 2))
        target = OUT / f"{name}.webp"
        square.resize((SIDE, SIDE), Image.Resampling.LANCZOS).save(target, format="WEBP", quality=85, alpha_quality=100, method=6, exact=True)
        if options.large:
            square.resize((420, 420), Image.Resampling.LANCZOS).save(options.large / f"{name}.png")
        print(target.name, picture.size, target.stat().st_size)


if __name__ == "__main__":
    main()
