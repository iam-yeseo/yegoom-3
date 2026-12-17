"""Convert the 22 original ElevenLabs masters to game audio. See docs/sound-sources.md."""
import argparse
from pathlib import Path
import subprocess
import sys

import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument("masters", type=Path, help="Folder with the original, named MP3 downloads")
parser.add_argument("--out", type=Path, default=Path("public/mystery/audio"))
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
for name in ("s1", "s2", "s3"):
    print(name, flush=True)
    subprocess.run([sys.executable, Path(__file__).with_name("make-music-loop.py"),
                    args.masters / (name + ".mp3"), args.out / (name + ".mp3"), "--min", "36"], check=True)

# Trim to the intended attack/tail. In particular the stopwatch has two
# beeps in the master, and the bicycle's release is timed separately.
cuts = {
    "page": (.04, .5), "click": (0, .16), "solve": (0, 1.1), "unlock": (.23, .56),
    "beep": (.04, .19), "clock": (0, 2), "bike": (0, .65), "bell": (0, 1.6),
    "tick": (0, .27), "tin": (.08, .36), "body": (0, 2), "water": (0, .75),
    "grind": (0, 2.48), "tray": (0, .9), "rain": (0, 10), "wind": (0, 5),
    "breath": (0, .55), "sneeze": (0, 1.15), "sniff": (.05, .65), "waltz": (8, 2),
}
rate = 44100
for name, (start, duration) in cuts.items():
    master = "s2" if name == "waltz" else name
    src = args.masters / (master + ".mp3")
    decoded = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-ac", "1", "-ar", str(rate),
                              "-f", "f32le", "-"], check=True, capture_output=True).stdout
    first = round(rate * start)
    audio = np.frombuffer(decoded, dtype="<f4")[first:first + round(rate * duration)].copy()
    # Set a ceiling for both the peak and the loudest 100 ms.
    window = rate // 10
    power = np.cumsum(np.square(audio, dtype=np.float64))
    loudest = np.sqrt(np.max(power[window:] - power[:-window]) / window)
    audio *= min(.8 / np.abs(audio).max(), .18 / loudest)
    fade = min(round(.05 * rate), len(audio) // 5)
    audio[:44] *= np.linspace(0, 1, 44)
    audio[-fade:] *= np.linspace(1, 0, fade)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1",
                    "-i", "-", "-c:a", "libmp3lame", "-b:a", "96k", args.out / (name + ".mp3")],
                   input=audio.tobytes(), check=True)
