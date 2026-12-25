#!/usr/bin/env python3
"""Cut the 수다방 reaction sheet into six pictures (docs/chat-image-prompts.md).

Usage: python3 scripts/prepare-chat-art.py <sheet.png>
The sheet is a transparent 3x2 grid. Faint specks (alpha 24 or less) are
cleared, the empty margin is trimmed, and each picture is centred in a square
and written as WebP (RGB quality 85, lossless alpha) under public/chat.
Requires Pillow with WebP support.
"""

import argparse
from pathlib import Path

from PIL import Image

NAMES = (("heart", "thumb", "laugh"), ("wow", "sad", "check"))
SIDE = 120  # shown at 34px at most, so 3x screens stay sharp
SPECK_ALPHA = 24
MARGIN = 0.06
OUT = Path(__file__).resolve().parent.parent / "public" / "chat"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("sheet", type=Path)
    with Image.open(parser.parse_args().sheet) as original:
        sheet = original.convert("RGBA")
    sheet.putalpha(sheet.getchannel("A").point(lambda value: 0 if value <= SPECK_ALPHA else value))
    OUT.mkdir(parents=True, exist_ok=True)
    for row, names in enumerate(NAMES):
        for column, name in enumerate(names):
            cell = sheet.crop((column * sheet.width // 3, row * sheet.height // 2, (column + 1) * sheet.width // 3, (row + 1) * sheet.height // 2))
            picture = cell.crop(cell.getbbox())
            side = round(max(picture.size) * (1 + MARGIN))
            square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
            square.paste(picture, ((side - picture.width) // 2, (side - picture.height) // 2))
            target = OUT / f"{name}.webp"
            square.resize((SIDE, SIDE), Image.LANCZOS).save(target, format="WEBP", quality=85, alpha_quality=100, method=6, exact=True)
            print(target.name, target.stat().st_size)


if __name__ == "__main__":
    main()
