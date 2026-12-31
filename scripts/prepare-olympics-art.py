"""Fits the Olympics cut-outs (docs/olympics-image-prompts.md) to the size they
are drawn at, on a phone with three pixels to the point.
Usage: python3 scripts/prepare-olympics-art.py <folder with the PNG cut-outs>"""
import os, sys
from PIL import Image

SIZES = {"cup": 720, "gold": 480, "silver": 480, "bronze": 480, "doll": 420, "pin": 400, "ball": 320, "bow": 520, "tree": 300}
src, out = sys.argv[1], "public/olympics"
os.makedirs(out, exist_ok=True)
for name in ["torch", "cup", "gold", "silver", "bronze", "bowling", "archery", "shooting", "golf", "sprint", "horn", "doll", "pin", "ball", "bow", "tree"]:
    art = Image.open(f"{src}/{name}.png").convert("RGBA")
    art = art.crop(art.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
    art.thumbnail((SIZES.get(name, 420),) * 2, Image.LANCZOS)
    art.save(f"{out}/{name}.webp", quality=92, method=6)
    print(name, art.size, os.path.getsize(f"{out}/{name}.webp"))
