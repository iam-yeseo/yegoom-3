"""Renders the claw machine's background music: the original 16-note arpeggio
(ported from yegoom's gatcha-sound.js) arranged for glockenspiel, plucked
doubling, off-beat chords, bass, drums and reverb, over 8 bars that loop
seamlessly. The file holds one cycle plus PAD seconds of wrapped audio on each
side, so the game can loop between PAD and PAD + L whatever delay the MP3
decoder adds (see CLAW_CLIPS.music in src/claw/sound.ts).

Usage: python3 scripts/render-claw-music.py out.wav   (needs numpy)
Then:  ffmpeg -i out.wav -b:a 112k public/claw/sfx/music.mp3"""
import numpy as np, wave, sys
SR=44100; STEP=.19; MEL=[523.25,659.26,783.99,659.26,587.33,698.46,880.0,698.46,523.25,659.26,783.99,1046.5,987.77,783.99,659.26,587.33]
CHORDS=[[261.63,329.63,392.0],[293.66,349.23,440.0],[261.63,329.63,392.0],[246.94,293.66,392.0]]  # C, Dm, C, G/B
ROOTS=[65.41,73.42,65.41,98.0]
PASSES=4; L=STEP*16*PASSES; PAD=.25
rng=np.random.default_rng(7)
def env(n,dec,att=.002):
    t=np.arange(n)/SR; e=np.exp(-t/dec); a=int(att*SR); e[:a]*=np.linspace(0,1,a); return t,e
def glock(f,d=.9):
    t,e=env(int(d*SR),.28); return e*(np.sin(2*np.pi*f*t)+.35*np.sin(2*np.pi*2.76*f*t)*np.exp(-t/.08)+.12*np.sin(2*np.pi*5.4*f*t)*np.exp(-t/.03))
def pluck(f,d=.45):
    t,e=env(int(d*SR),.5)
    return sum((1/k)*np.sin(2*np.pi*k*f*t)*np.exp(-t*(4+k*3)) for k in range(1,9))*e
def keys(fs,d=.3):
    t,e=env(int(d*SR),.12,.004); return e*sum(np.sin(2*np.pi*f*t)+.25*np.sin(2*np.pi*2*f*t)*np.exp(-t/.05) for f in fs)/len(fs)
def bass(f,d=.32):
    t,e=env(int(d*SR),.16,.003); ph=(f*t)%1; return e*(.6*np.sin(2*np.pi*f*t)+.4*(4*np.abs(ph-.5)-1))
def kick():
    t,e=env(int(.3*SR),.09,.001); f=50+110*np.exp(-t/.03); return e*np.sin(2*np.pi*np.cumsum(f)/SR)
def noise(d,dec,lo,hi):
    n=int(d*SR); x=rng.standard_normal(n); X=np.fft.rfft(x); fr=np.fft.rfftfreq(n,1/SR); X[(fr<lo)|(fr>hi)]=0
    t,e=env(n,dec,.001); y=np.fft.irfft(X,n); return y/np.abs(y).max()*e
def snare():
    t,e=env(int(.2*SR),.07,.001); return .7*noise(.2,.06,900,7000)+.3*e*np.sin(2*np.pi*190*t)
def hat(): return noise(.06,.018,6000,16000)
def put(buf,t,sig,g):
    i=int(round(t*SR)); n=min(len(sig),len(buf)-i)
    if n>0: buf[i:i+n]+=g*sig[:n]
cycles=3; total=L*cycles+1.5
dry=np.zeros(int(total*SR)); verb_in=np.zeros_like(dry)
for c in range(cycles):
  for p in range(PASSES):
    base=c*L+p*16*STEP
    for s in range(16):
        t=base+s*STEP; f=MEL[s]; beat=s%2==0; chord=s//4
        put(dry,t,glock(f),.32); put(verb_in,t,glock(f),.32)
        put(dry,t,pluck(f/2),.16)
        if p==2: put(dry,t,glock(f*2),.12); put(verb_in,t,glock(f*2),.16)          # sparkle pass
        if p>=1 and not beat: put(dry,t,keys(CHORDS[chord]),.16); put(verb_in,t,keys(CHORDS[chord]),.12)  # off-beat chords
        if beat: put(dry,t,bass(ROOTS[chord]*(2 if s%4==2 and p>=1 else 1)),.42)
        # drums
        if s%4==0: put(dry,t,kick(),.55 if p>0 else .4)
        if p>=1 and s%4==2: put(dry,t,snare(),.22); put(verb_in,t,snare(),.15)
        put(dry,t,hat(),.07 if beat else .11)
        if p==3 and s>=12:   # little fill into the top of the loop
            put(dry,t+STEP/2,snare(),.14); put(verb_in,t+STEP/2,snare(),.1)
# reverb: decaying noise impulse response
ir_t=np.arange(int(1.4*SR))/SR; ir=rng.standard_normal(len(ir_t))*np.exp(-ir_t/.32); ir[:int(.012*SR)]=0
wet=np.fft.irfft(np.fft.rfft(verb_in,len(verb_in)+len(ir))*np.fft.rfft(ir,len(verb_in)+len(ir)))[:len(dry)]
mix=dry+wet/np.abs(wet).max()*np.abs(dry).max()*.22
# soft saturation glue
mix=np.tanh(mix/np.abs(mix).max()*1.6)
a=int(round((L-PAD)*SR)); b=int(round((2*L+PAD)*SR)); out=mix[a:b]
out=out/np.abs(out).max()*.89
with wave.open(sys.argv[1],"wb") as w: w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes((out*32767).astype("<i2").tobytes())
print(f"loop {L:.3f}s pad {PAD}s file {len(out)/SR:.3f}s")
