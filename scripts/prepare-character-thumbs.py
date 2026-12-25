#!/usr/bin/env python3
"""Make the small character stills used by avatars, lists and tickets.

Usage: python3 scripts/prepare-character-thumbs.py
Reads the 512px stills in public/characters and writes 256px WebP copies to
public/characters/small. Run it again whenever a still is replaced.
Requires Pillow with WebP support.
"""

from pathlib import Path

from PIL import Image

STILLS = Path(__file__).resolve().parent.parent / "public/characters"
SIZE = 256

(STILLS / "small").mkdir(exist_ok=True)
for still in sorted(STILLS.glob("*.png")):
    small = STILLS / "small" / f"{still.stem}.webp"
    with Image.open(still) as image:
        image.convert("RGBA").resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(small, "WEBP", quality=85, method=6)
    print(f"{small.name}: {still.stat().st_size} -> {small.stat().st_size} bytes")
