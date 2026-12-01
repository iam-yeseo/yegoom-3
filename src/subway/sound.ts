// Web Audio effects with no sound files, like src/santa/sound.ts.
// The audio context starts only after the player presses something.
const STORAGE_KEY = "yegoom3:subway:muted";

export function createSubwaySound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  /** The rolling noise of the train: filtered noise that follows the speed. */
  let rumble: { gain: GainNode; filter: BiquadFilterNode; source: AudioBufferSourceNode } | null = null;
  let rumbleUpdateAt = -Infinity;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }

  function audio() {
    if (muted || disposed) return null;
    try {
      if (!ctx) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return null;
        ctx = new Context();
        master = ctx.createGain(); master.gain.value = .7; master.connect(ctx.destination);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      return ctx;
    } catch { return null; }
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
  function startRumble() {
    const ac = audio();
    if (!ac || !master || rumble) return;
    const buffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), data = buffer.getChannelData(0);
    // A fixed pseudo-random sequence: Math.random is not needed for a noise bed.
    let seed = 1234567;
    for (let i = 0; i < data.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; data[i] = seed / 0x3fffffff - 1; }
    const source = ac.createBufferSource(); source.buffer = buffer; source.loop = true;
    const filter = ac.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 120;
    const gain = ac.createGain(); gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    rumble = { gain, filter, source };
  }
  function stopRumble() {
    if (!rumble) return;
    try { rumble.source.stop(); } catch { /* Already stopped. */ }
    rumble.gain.disconnect();
    rumble = null; rumbleUpdateAt = -Infinity;
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      if (value) stopRumble();
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
    },
    /** Departure chime. */
    start() { [659, 523, 587, 392].forEach((f, i) => tone(f, { at: i * .16, duration: .28, type: "sine", gain: .04 })); },
    /** Rolling noise for the current speed (m/s) and brake force (m/s²); call every frame. */
    run(speed: number, brake: number) {
      if (muted || disposed) return;
      if (!rumble) startRumble();
      if (!rumble || !ctx) return;
      if (ctx.currentTime - rumbleUpdateAt < 0.05) return;
      rumbleUpdateAt = ctx.currentTime;
      const level = Math.min(1, speed / 22);
      rumble.gain.gain.setTargetAtTime(.02 + level * .11 + Math.min(.05, brake * .04), ctx.currentTime, .08);
      rumble.filter.frequency.setTargetAtTime(90 + level * 520 + brake * 160, ctx.currentTime, .08);
    },
    quiet() { rumbleUpdateAt = -Infinity; if (rumble && ctx) rumble.gain.gain.setTargetAtTime(0, ctx.currentTime, .15); },
    /** One step of the brake handle; higher notches click lower. */
    notch(notch: number, emergency: boolean) {
      if (emergency) { tone(180, { duration: .3, type: "sawtooth", gain: .05, to: 90 }); vibrate([20, 30, 20]); return; }
      tone(520 - notch * 34, { duration: .05, type: "square", gain: .028 }); vibrate(8);
    },
    /** The forced emergency brake after the time limit. */
    alarm() { [880, 660, 880, 660].forEach((f, i) => tone(f, { at: i * .14, duration: .12, type: "square", gain: .04 })); vibrate([40, 40, 40]); },
    /** The train stands: door chime, brighter the closer it stopped. */
    stopped(good: boolean) {
      const notes = good ? [784, 988, 1175, 1568] : [523, 392];
      notes.forEach((f, i) => tone(f, { at: .25 + i * .12, duration: .26, type: "sine", gain: .045 }));
      tone(140, { duration: .5, type: "sine", gain: .05, to: 60 });
    },
    dispose() { disposed = true; stopRumble(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type SubwaySound = ReturnType<typeof createSubwaySound>;
