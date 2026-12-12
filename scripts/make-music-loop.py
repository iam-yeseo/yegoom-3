"""Cuts a seamless background-music loop out of a generated track.

Finds the point near the end of the track that sounds most like a point near
its start (same spectrum over two seconds, then the best waveform match),
keeps the music between them, and blends the first moments of the loop with
what followed the end, so the jump back is inaudible. The file holds the
loop plus PAD seconds of wrapped audio on each side, like the claw music, so
the game loops [PAD, PAD + length] whatever delay the MP3 decoder adds.

Usage: make-music-loop.py in.(mp3|wav) out.mp3 [--head 1.0] [--min 16]
Prints the loop length to put in the game's ClipSet. Needs numpy and ffmpeg.
"""
import argparse, subprocess, sys
import numpy as np

SR, PAD, BLEND = 44100, .25, .35

ap = argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("dst")
ap.add_argument("--head", type=float, default=1.0, help="seconds of intro to skip")
ap.add_argument("--min", type=float, default=16.0, help="shortest loop in seconds")
ap.add_argument("--bitrate", default="112k")
args = ap.parse_args()

raw = subprocess.run(["ffmpeg", "-v", "error", "-i", args.src, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                     check=True, capture_output=True).stdout
x = np.frombuffer(raw, dtype="<f4").astype(np.float64)

HOP, WIN = 512, 2048
frames = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP] * np.hanning(WIN)
spec = np.log1p(np.abs(np.fft.rfft(frames, axis=1))[:, :400])  # up to ~8.6 kHz
fps = SR / HOP
block = int(2 * fps)

def vec(i):
    v = spec[i:i + block].ravel()
    v = v - v.mean()
    return v / (np.linalg.norm(v) + 1e-9)

a = int(args.head * fps)
ref = vec(a)
lo = a + int(args.min * fps)
hi = len(spec) - block - int((BLEND + .5) * fps)  # keep audio after the end for the blend
if hi <= lo:
    sys.exit("track too short for --min/--head")
scores = np.array([ref @ vec(i) for i in range(lo, hi)])
b = lo + int(scores.argmax())

# Fine-tune the end to the sample: best waveform match within ±25 ms.
sa, sb = a * HOP, b * HOP
n, r = int(.05 * SR), int(.025 * SR)
seg = x[sa:sa + n]
best = max(range(-r, r + 1), key=lambda d: float(seg @ x[sb + d:sb + d + n]))
sb += best

loop = x[sa:sb].copy()
m = int(BLEND * SR)
k = np.sin(np.linspace(0, np.pi / 2, m)) ** 2
loop[:m] = loop[:m] * k + x[sb:sb + m] * (1 - k)

p = int(PAD * SR)
out = np.concatenate([loop[-p:], loop, loop[:p]])
out = out / np.abs(out).max() * .89  # -1 dBFS
pcm = (out * 32767).astype("<i2").tobytes()
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
                "-c:a", "libmp3lame", "-b:a", args.bitrate, args.dst], input=pcm, check=True)
print(f"loop start {sa / SR:.2f}s, length {len(loop) / SR:.3f}s (match {scores.max():.2f}), pad {PAD}s")
