// Web Audio effects in the style of src/claw/sound.ts: synthesized tones and
// noise, plus recorded clips (docs/sound-sources.md) for games that list them.
// The audio context starts only after the player touches the game.

/** A recorded clip: where it is served and how loud it plays (the files are
 * peak-normalised, not loudness-matched). */
export interface SoundClip { src: string; gain: number }

export function createArcadeSound(storageKey: string, clips: Readonly<Record<string, SoundClip>> = {}) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let disposed = false;
  const buffers = new Map<string, AudioBuffer>();
  try { muted = localStorage.getItem(storageKey) === "1"; } catch { /* Storage is optional. */ }

  /** Builds the audio graph without starting it (opening the device takes a moment on phones). */
  function prepare() {
    if (muted || disposed) return null;
    try {
      if (!ctx) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return null;
        ctx = new Context();
        master = ctx.createGain(); master.gain.value = .7; master.connect(ctx.destination);
        load(ctx);
      }
      return ctx;
    } catch { return null; }
  }
  function audio() {
    const ac = prepare();
    if (ac?.state === "suspended") void ac.resume().catch(() => {});
    return ac;
  }
  function tone(freq: number, { at = 0, duration = .12, type = "triangle" as OscillatorType, gain = .05, to = 0 } = {}) {
    const ac = audio();
    if (!ac || !master) return;
    const start = ac.currentTime + at, osc = ac.createOscillator(), amp = ac.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, start);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, start + duration);
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(.0001, start + duration);
    osc.connect(amp).connect(master);
    osc.start(start); osc.stop(start + duration + .02);
  }
  function noise(duration: number, gain: number, frequency: number, type: BiquadFilterType = "bandpass") {
    const ac = audio();
    if (!ac || !master) return;
    const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * duration), ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ac.createBufferSource(), amp = ac.createGain(), filter = ac.createBiquadFilter();
    filter.type = type; filter.frequency.value = frequency;
    amp.gain.value = gain; source.buffer = buffer;
    source.connect(filter).connect(amp).connect(master);
    source.start();
  }
  /** Fetches and decodes the clips once; a clip asked for before it arrives is skipped. */
  function load(ac: AudioContext) {
    for (const [name, clip] of Object.entries(clips)) {
      void fetch(clip.src)
        .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))))
        // The callback form also works in older Safari, whose decodeAudioData returns nothing.
        .then(data => new Promise<AudioBuffer>((resolve, reject) => { ac.decodeAudioData(data, resolve, reject); }))
        .then(buffer => { if (!disposed) buffers.set(name, buffer); })
        .catch(() => { /* Sound is optional. */ });
    }
  }
  /** Plays a recorded clip; `vary` nudges the pitch so repeats do not sound identical. */
  function play(name: string, { gain = 1, vary = false } = {}) {
    const ac = audio(), buffer = buffers.get(name), clip = clips[name];
    if (!ac || !master || !buffer || !clip) return;
    const source = ac.createBufferSource(), amp = ac.createGain();
    source.buffer = buffer;
    if (vary) source.playbackRate.value = .94 + Math.random() * .12;
    amp.gain.value = clip.gain * gain;
    source.connect(amp).connect(master);
    source.start();
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    prepare, activate: audio, tone, noise, play, vibrate,
    setMuted(value: boolean) {
      muted = value;
      try { localStorage.setItem(storageKey, value ? "1" : "0"); } catch { /* Storage is optional. */ }
    },
    /** Recorded cheers grow louder with `level`; without a clip, more notes play. */
    cheer(level = 1) {
      if (clips.cheer) { play("cheer", { gain: Math.min(1, .6 + .2 * level) }); return; }
      [784, 988, 1175, 1568].slice(0, Math.min(4, 1 + level)).forEach((f, i) => tone(f, { at: .05 + i * .08, duration: .16, gain: .04 }));
    },
    sad() {
      if (clips.sad) { play("sad"); return; }
      [440, 415].forEach((f, i) => tone(f, { at: i * .14, duration: .18, gain: .035 }));
    },
    dispose() { disposed = true; if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type ArcadeSound = ReturnType<typeof createArcadeSound>;
