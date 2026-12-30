"""Cuts the sounds of 마이룸 and 예기요 out of their ElevenLabs masters.

Usage from the repository root: python3 scripts/prepare-room-snack-audio.py <masters folder>
The folder holds the takes listed in docs/sound-sources.md as myroom/<name>.mp3 and
snack/<name>.mp3. Needs numpy and ffmpeg.

Every effect is cut to its first sound, brought to the level in the table (its loudest
100 ms, in dBFS) and kept below -2 dBFS. How loud it plays is set in src/myroom/sound.tsx
and src/snack/sound.ts.
"""
import subprocess, sys
from pathlib import Path
import numpy as np

SR, CEILING = 44100, .79
# name, start in the master (s), length in the game (s), fade in, fade out, level, speed, high-pass (Hz)
# A speed below 1 lowers the pitch: the bells came out piercing. The marimba came out too low for a phone.
CUTS = {
    'myroom': [
        ('step',    .024, .11, .002, .06, -17, 1,   0),
        ('sit',     .100, .26, .004, .12, -20, 1,   0),
        ('wave',    .086, .30, .002, .16, -18, .5,  0),
        ('place',   None, .20, .002, .07, -15, 1,   0),
        ('turn',    .049, .13, .002, .06, -17, .75, 0),
        ('style',   .090, .21, .012, .09, -18, 1,   180),
        ('inspect', .126, .23, .002, .10, -18, 1,   0),
        ('saved',   .046, .40, .003, .18, -17, .5,  0),
        ('visit',   .004, .48, .002, .22, -17, .8,  0),
    ],
    'snack': [
        ('card',     .128, .14, .006, .07, -17, 1,   0),
        ('swap',     .195, .22, .012, .06, -18, 1,   0),
        ('fill',     .075, .32, .012, .12, -18, 1,   0),
        ('stamp',    .132, .26, .004, .08, -15, 1,   0),
        ('envelope', None, .36, .012, .09, -18, 1,   0),
        ('point',    .000, .30, .001, .14, -16, 2,   0),
        ('void',     .180, .22, .006, .09, -18, .8,  0),
        ('finish',   .092, .64, .002, .30, -17, .6,  0),
    ],
}


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, '<f4').astype(float)


def decibel(value):
    return round(20 * np.log10(max(value, 1e-9)), 1)


def loudest(x):
    """RMS of the loudest 100 ms."""
    window = SR // 10
    x = np.pad(x, (0, max(0, window - len(x) + 1)))
    total = np.concatenate([[0], np.cumsum(x ** 2)])
    return np.sqrt((total[window:] - total[:-window]).max() / window)


def first_sound(x):
    """Where 가구 놓기 begins: 4 ms before the knock."""
    window = int(.002 * SR)
    envelope = np.sqrt(np.convolve(x ** 2, np.ones(window) / window, 'same'))
    return np.argmax(envelope > envelope.max() * .12) / SR - .004


def limit(x, gain):
    """Peaks stay below the ceiling; the level recovers within 20 ms."""
    y = x * gain
    size, window = np.abs(y), int(.002 * SR)
    peaks = np.array([size[max(0, i - window):i + window].max() for i in range(0, len(size), 32)])
    share, state, release = np.empty_like(peaks), 1., np.exp(-32 / (.02 * SR))
    for i, needed in enumerate(np.minimum(1, CEILING / np.maximum(peaks, 1e-9))):
        state = min(needed, 1 - (1 - state) * release)
        share[i] = state
    return y * np.interp(np.arange(len(y)), np.arange(len(share)) * 32, share)


def high_pass(x, frequency):
    bins = np.fft.rfft(x, len(x) * 2)
    f = np.fft.rfftfreq(len(x) * 2, 1 / SR)
    return np.fft.irfft(bins / np.sqrt(1 + (frequency / np.maximum(f, 1)) ** 8))[:len(x)]


def cut(source, target, start, length, fade_in, fade_out, level, speed, lowest):
    x = load(source)
    if start is None:
        # The envelope's loudest moment comes 0.13 s in, as it is torn open.
        start = first_sound(x) if target.stem == 'place' else np.abs(x).argmax() / SR - .13
    if lowest:
        x = high_pass(x, lowest)
    begin, count = max(0, int(start * SR)), int(length * SR)
    if speed != 1:
        x = np.interp(begin + np.arange(count) * speed, np.arange(len(x)), x)
    else:
        x = x[begin:begin + count].copy()
    n = int(fade_in * SR)
    x[:n] *= np.linspace(0, 1, n)
    n = int(fade_out * SR)
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    gain = 10 ** ((level - decibel(loudest(x))) / 20)
    y = limit(x, gain)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-c:a', 'libmp3lame', '-b:a', '96k', '-map_metadata', '-1', str(target)],
                   input=y.astype('<f4').tobytes(), check=True)
    print(f'{target}: {start:.3f}s + {length:.2f}s x{speed}, {decibel(gain):+} dB, peak {decibel(np.abs(y).max())}, '
          f'loudest 100 ms {decibel(loudest(y))} dBFS, {target.stat().st_size} bytes')


masters = Path(sys.argv[1])
for game, cuts in CUTS.items():
    out = Path('public') / game / 'audio'
    out.mkdir(parents=True, exist_ok=True)
    # The printed length is the loop in the game's sound.ts.
    subprocess.run([sys.executable, 'scripts/make-music-loop.py', str(masters / game / 'music.mp3'), str(out / 'music.mp3'),
                    '--min', '42', '--bitrate', '128k'], check=True)
    for name, *how in cuts:
        cut(str(masters / game / f'{name}.mp3'), out / f'{name}.mp3', *how)
