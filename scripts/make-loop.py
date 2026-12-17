"""Turns a mono 16-bit WAV into a seamless loop: the last `fade` seconds are
crossfaded into the start and dropped. Usage: make-loop.py in.wav out.wav fade"""
import array, sys, wave

src, dst, fade = sys.argv[1], sys.argv[2], float(sys.argv[3])
with wave.open(src) as w:
    rate, frames = w.getframerate(), w.readframes(w.getnframes())
    assert w.getnchannels() == 1 and w.getsampwidth() == 2, "mono 16-bit WAV expected"
data = array.array("h", frames)
n = int(rate * fade)
body, tail = data[:len(data) - n], data[len(data) - n:]
for i in range(n):
    k = i / n  # equal-power would be smoother, but noise beds hide a linear fade
    body[i] = max(-32768, min(32767, round(body[i] * k + tail[i] * (1 - k))))
with wave.open(dst, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(body.tobytes())
