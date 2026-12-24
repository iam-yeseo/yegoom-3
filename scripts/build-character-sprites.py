#!/usr/bin/env python3
"""Build the stills and sprite strips of the four friends added in December 2026.

Usage: python3 scripts/build-character-sprites.py <design sheet> <pose sheet> <output folder> [--install]
The design sheet is a 2x2 grid (sheep, frog / hedgehog, chick) and gives the
still. The pose sheet is 4 columns (same order) by 3 rows: waving, cheering,
floating. Both were made with the prompts in docs/character-image-prompts.md.
Eyes that blink, doze or smile are drawn on the still itself, so the body does
not flicker between frames. Every frame follows the rules checked by
scripts/prepare-characters.py: 512px cells, feet at y=472, body centred.
--install also writes the stills and strips to public/characters.
Requires Python 3, Pillow (with WebP support), and numpy.
"""

import argparse
import importlib.util
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("prepare_characters", HERE / "prepare-characters.py")
rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rules)

KEYS = ("sheep", "frog", "hedgehog", "chick")
BIG = 1024           # Frames are drawn at twice the final size, then reduced.
FLOOR = 944          # Feet line at that size (472 in the 512px cell).
INK = np.array([72, 43, 35], float)
# Eye centres in the design cell (1024px), and the extra pair to paint out.
EYES = {"sheep": ((429, 524), (625, 555)), "frog": ((354, 361), (709, 402)),
        "hedgehog": ((486, 494), (680, 513)), "chick": ((382, 459), (608, 484))}
EXTRA_EYES = {"design": ((385, 519), (626, 543)), "wave": ((290, 410), (480, 427)),
              "float": ((302, 322), (484, 332))}  # frog only; pose cells are 768px
# Raised hand and shoulder in the waving cell (768px).
HANDS = {"sheep": ((624, 524), (530, 590)), "frog": ((618, 524), (532, 590)),
         "hedgehog": ((604, 524), (524, 590)), "chick": ((640, 524), (556, 600))}


def clean(image):
    """Drop stray specks: keep the largest shape and a solid inside."""
    a = np.array(image.convert("RGBA"))
    a[..., 3][a[..., 3] <= 24] = 0
    a[..., 3][a[..., 3] >= 250] = 255
    small = a[::4, ::4, 3] > 0
    label = np.zeros(small.shape, int)
    sizes, n = {}, 0
    for start in zip(*np.where(small)):
        if label[start]:
            continue
        n += 1
        label[start], stack, count = n, [start], 0
        while stack:
            y, x = stack.pop()
            count += 1
            for u in range(max(0, y - 1), min(small.shape[0], y + 2)):
                for v in range(max(0, x - 1), min(small.shape[1], x + 2)):
                    if small[u, v] and not label[u, v]:
                        label[u, v] = n
                        stack.append((u, v))
        sizes[n] = count
    keep = np.kron(label == max(sizes, key=sizes.get), np.ones((4, 4), bool))[:a.shape[0], :a.shape[1]]
    for _ in range(4):
        grown = keep.copy()
        grown[1:] |= keep[:-1]; grown[:-1] |= keep[1:]; grown[:, 1:] |= keep[:, :-1]; grown[:, :-1] |= keep[:, 1:]
        keep = grown
    a[~keep] = 0
    return a


def fill(a, mask):
    """Replace the masked skin with a smooth blend from its rim (Laplace)."""
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
    p, m = a[y0:y1, x0:x1, :3].astype(float), mask[y0:y1, x0:x1]
    p[m] = p[~m].mean(0)
    for _ in range(1600):
        s = (np.roll(p, 1, 0) + np.roll(p, -1, 0) + np.roll(p, 1, 1) + np.roll(p, -1, 1)) / 4
        p[m] = s[m]
    a[y0:y1, x0:x1, :3] = np.clip(p + 0.5, 0, 255)


def disc(shape, cx, cy, rx, ry=None, angle=0.0):
    yy, xx = np.mgrid[:shape[0], :shape[1]]
    c, s = np.cos(angle), np.sin(angle)
    u, v = (xx - cx) * c + (yy - cy) * s, -(xx - cx) * s + (yy - cy) * c
    return (u / rx) ** 2 + (v / (ry or rx)) ** 2 <= 1


def place(a, scale, cx=BIG / 2):
    """Scale a cut-out and stand it on the floor line of a big canvas."""
    im = Image.fromarray(a)
    im = im.crop(im.getbbox())
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
    canvas.paste(im, (round(cx - im.width / 2), FLOOR - im.height))
    return np.array(canvas).astype(float), (round(cx - im.width / 2), FLOOR - im.height)


def sample(a, sx, sy):
    """Bilinear lookup of premultiplied colour at float source coordinates."""
    p = a.copy()
    p[..., :3] *= p[..., 3:] / 255
    x0, y0 = np.floor(sx).astype(int), np.floor(sy).astype(int)
    fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
    inside = (x0 >= 0) & (y0 >= 0) & (x0 < BIG - 1) & (y0 < BIG - 1)
    x0, y0 = np.clip(x0, 0, BIG - 2), np.clip(y0, 0, BIG - 2)
    out = (p[y0, x0] * (1 - fx) * (1 - fy) + p[y0, x0 + 1] * fx * (1 - fy)
           + p[y0 + 1, x0] * (1 - fx) * fy + p[y0 + 1, x0 + 1] * fx * fy)
    out[~inside] = 0
    alpha = out[..., 3:]
    out[..., :3] = np.where(alpha > 0, out[..., :3] * 255 / np.maximum(alpha, 1e-6), 0)
    return out


YY, XX = np.mgrid[:BIG, :BIG].astype(float)


def pose(a, wide=1.0, tall=1.0, tilt=0.0, bend=0.0, lift=0.0, hand=None, wave=0.0):
    """Squash, stretch, tilt (degrees, about the belly), bend (px at the head), lift (px), wave."""
    x, y = XX - BIG / 2, YY - FLOOR + 2 * lift + 400
    t = np.radians(tilt)
    x, y = x * np.cos(t) + y * np.sin(t), -x * np.sin(t) + y * np.cos(t) - 400
    x, y = x / wide, y / tall
    x -= 2 * bend * (np.clip(-y, 0, None) / 800) ** 1.5
    x, y = x + BIG / 2, y + FLOOR
    if wave:
        (hx, hy), (px, py), near, far = hand
        w = np.clip((far - np.hypot(x - hx, y - hy)) / (far - near), 0, 1)
        r = np.radians(wave) * w * w * (3 - 2 * w)
        dx, dy = x - px, y - py
        x, y = px + dx * np.cos(r) - dy * np.sin(r), py + dx * np.sin(r) + dy * np.cos(r)
    return sample(a, x, y)


def final(a):
    """Reduce to 512px with premultiplied averaging."""
    p = a.copy()
    p[..., :3] *= p[..., 3:] / 255
    p = p.reshape(512, 2, 512, 2, 4).mean((1, 3))
    alpha = p[..., 3:]
    p[..., :3] = np.where(alpha > 0, p[..., :3] * 255 / np.maximum(alpha, 1e-6), 0)
    p = np.clip(p + 0.5, 0, 255).astype(np.uint8)
    p[p[..., 3] < 4] = 0
    return Image.fromarray(p)


def colour_shifts(source, target):
    """How far each colour of the pose sheet lies from the still's palette."""
    both = (source[..., 3] == 255) & (target[..., 3] == 255)
    x, y = source[both][::3, :3], target[both][::3, :3]
    bins = (x // 24).astype(int) @ np.array([121, 11, 1])
    out = []
    for b in np.unique(bins):
        use = bins == b
        shift = np.median(y[use] - x[use], 0)
        # Eyes and mouths move between poses, so their bins say nothing.
        if use.sum() >= 150 and x[use].mean() > 120 and np.abs(shift).max() < 45:
            out.append((x[use].mean(0), shift, use.sum() ** 0.5))
    return [np.array(part) for part in zip(*out)]


def recolour(a, shifts):
    centres, deltas, weights = shifts
    out, body = a.copy(), a[..., 3] > 0
    x = a[body][:, :3]
    moved = np.empty_like(x)
    for i in range(0, len(x), 60_000):
        part = x[i:i + 60_000]
        w = np.exp(-((part[:, None] - centres[None]) ** 2).sum(2) / (2 * 20 ** 2)) * weights + 1e-9
        fade = np.clip((part.mean(1) - 80) / 60, 0, 1)[:, None]  # Leave the dark ink alone.
        moved[i:i + 60_000] = part + (w @ deltas) / w.sum(1, keepdims=True) * fade
    out[body, :3] = np.clip(moved, 0, 255)
    return out


def nearest_shift(a, still):
    """Sideways shift that lays a pose over the still (coarse search)."""
    def small(p):
        q = p[..., :3] * p[..., 3:] / 255
        return np.concatenate((q, p[..., 3:]), 2).reshape(128, 8, 128, 8, 4).mean((1, 3))
    s, t = small(still), small(a)
    best = min(((np.abs(np.roll(np.roll(t, dx, 1), dy, 0) - s).sum(), dx) for dx in range(-8, 9) for dy in range(-6, 7)))
    return best[1] * 8


class Eyes:
    def __init__(self, still, centres):
        self.still, self.parts = still, []
        (x1, y1), (x2, y2) = centres
        self.angle = np.arctan2(y2 - y1, x2 - x1)
        self.bare = still.copy()
        lum = still[..., :3].mean(2)
        for cx, cy in centres:
            dark = (lum < 120) & disc(lum.shape, cx, cy, 44) & (still[..., 3] > 0)
            ys, xs = np.where(dark)
            cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
            rx, ry = (xs.max() - xs.min()) / 2 + 1, (ys.max() - ys.min()) / 2 + 1
            self.parts.append((cx, cy, rx, ry))
            fill(self.bare, disc(lum.shape, cx, cy, rx + 6, ry + 6))

    def _ink(self, mask):
        out = self.bare.copy()
        m = np.asarray(mask.resize((BIG, BIG), Image.Resampling.BOX), float)[..., None] / 255
        out[..., :3] = out[..., :3] * (1 - m) + INK * m
        return out

    def _arc(self, up):
        k = 3
        mask = Image.new("L", (BIG * k, BIG * k), 0)
        draw = ImageDraw.Draw(mask)
        c, s = np.cos(self.angle), np.sin(self.angle)
        for cx, cy, rx, ry in self.parts:
            half, deep, pen = (max(rx * 1.2, 21), 17, 5.2) if up else (max(rx * 1.12, 19), 8, 4.3)
            for t in np.linspace(-1, 1, 90):
                u, v = t * half, deep * (t * t - 0.5) if up else -deep * (t * t - 0.6)
                x, y = cx + u * c - v * s, cy + u * s + v * c
                r = pen * (1 - 0.25 * abs(t) ** 3)
                draw.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=255)
        return self._ink(mask)

    def happy(self):
        return self._arc(True)

    def closed(self):
        return self._arc(False)

    def half(self):
        k = 3
        yy, xx = np.mgrid[:BIG * k, :BIG * k].astype(np.float32) / k
        mask = np.zeros((BIG * k, BIG * k), bool)
        c, s = np.cos(self.angle), np.sin(self.angle)
        for cx, cy, rx, ry in self.parts:
            u, v = (xx - cx) * c + (yy - cy) * s, -(xx - cx) * s + (yy - cy) * c
            # A low oval whose upper edge droops at both ends reads as drowsy, not cross.
            lid = ry * (-0.12 + 0.42 * (u / rx) ** 2)
            mask |= ((u / (rx * 1.12)) ** 2 + (v / (ry * 0.72)) ** 2 <= 1) & (v >= lid)
        return self._ink(Image.fromarray(mask.astype(np.uint8) * 255))


def build(job):
    key, design, sheet, output, install = job
    col = KEYS.index(key)
    cell = clean(Image.open(design).convert("RGBA").crop((col % 2 * 1024, col // 2 * 1024, col % 2 * 1024 + 1024, col // 2 * 1024 + 1024)))
    if key == "frog":
        for x, y in EXTRA_EYES["design"]:
            fill(cell, disc(cell.shape, x, y, 29))
    x0, y0, x1, y1 = Image.fromarray(cell).getbbox()
    scale = 2 * min(420 / (x1 - x0), 400 / (y1 - y0))
    still, (left, top) = place(cell, scale)
    eyes = Eyes(still, [(left + (x - x0) * scale, top + (y - y0) * scale) for x, y in EYES[key]])

    poses, hand, grow = {}, None, None
    image = Image.open(sheet).convert("RGBA")
    for row, name in enumerate(("wave", "cheer", "float")):
        a = clean(image.crop((col * 768, row * 768, col * 768 + 768, row * 768 + 768)))
        if key == "frog" and name in EXTRA_EYES:
            for x, y in EXTRA_EYES[name]:
                fill(a, disc(a.shape, x, y, 25))
        bx0, by0, bx1, by1 = Image.fromarray(a).getbbox()
        if grow is None:
            grow = (y1 - y0) * scale / (by1 - by0)  # The waving pose stands as tall as the still.
        placed, _ = place(a, grow)
        placed, (left, top) = place(a, grow, BIG / 2 + nearest_shift(placed, still))
        poses[name] = placed
        if name == "wave":
            to = lambda p: (left + (p[0] - bx0) * grow, top + (p[1] - by0) * grow)
            hand = (to(HANDS[key][0]), to(HANDS[key][1]), 62 * grow, 118 * grow)
    shifts = colour_shifts(poses["wave"], still)
    wave, cheer, floating = (recolour(poses[n], shifts) for n in ("wave", "cheer", "float"))
    happy, closed, half = eyes.happy(), eyes.closed(), eyes.half()

    neutral = pose(still)
    states = {
        "idle": [neutral, pose(still, 1.02, .97), pose(still, .985, 1.02), neutral, pose(closed), neutral],
        "happy": [neutral, pose(happy, 1.015, .985), pose(cheer, .985, 1.015, tilt=-3, lift=34),
                  pose(happy, 1.05, .93), pose(cheer, 1, 1, tilt=3, lift=20), neutral],
        "sleepy": [pose(half, 1.01, .985), pose(closed, 1.015, .975, bend=-9), pose(closed, 1.02, .965),
                   pose(closed, 1.015, .975, bend=9), pose(half, 1.01, .98, bend=3), pose(half, 1.01, .985)],
        "greet": [neutral, pose(wave, hand=hand, wave=7), pose(wave, .995, 1.01, hand=hand, wave=-9, bend=-3),
                  pose(wave, hand=hand, wave=7), pose(wave, .995, 1.01, hand=hand, wave=-9, bend=-3), neutral],
        "jump": [pose(still, 1.06, .88), pose(floating, .985, 1.01, lift=16), pose(cheer, .98, 1.02, lift=48),
                 pose(floating, .985, 1.01, lift=24), pose(still, 1.06, .89), neutral],
    }
    report, stills, public = [], output / "stills", HERE.parent / "public/characters"
    for state, frames in states.items():
        frames = [final(f) for f in frames]
        reasons = [r for i, f in enumerate(frames) for m in [rules.inspect_frame(f, state, i)] for r in m["failures"] + m["flags"]]
        path = output / f"sprites/{key}-{state}.webp"
        quality = rules.save_strip(frames, path)
        report.append(f"{key:9s}{state:7s}q{quality} {path.stat().st_size:7d} B  {'; '.join(reasons) or 'PASS'}")
        if install:
            (public / "sprites" / path.name).write_bytes(path.read_bytes())
        if state == "idle":
            rules.save_png(frames[0], stills / f"{key}.png")
            if install:
                rules.save_png(frames[0], public / f"{key}.png")
    return "\n".join(report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("design", type=Path)
    parser.add_argument("poses", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    with Pool(len(KEYS)) as pool:
        for text in pool.imap(build, [(k, args.design, args.poses, args.output, args.install) for k in KEYS]):
            print(text, flush=True)
