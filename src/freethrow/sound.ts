// Recorded effects from Freesound (CC0; docs/sound-sources.md), played through
// Web Audio. The audio context starts only after the player touches the ball.
const STORAGE_KEY = "yegoom3:freethrow:muted";
const CLIPS = ["grab", "throw", "rim", "board", "net", "floor", "cheer", "sad"] as const;
type Clip = typeof CLIPS[number];
/** Loudness of each clip; the files are peak-normalised, not loudness-matched. */
const GAIN: Record<Clip, number> = { grab: .58, throw: .19, rim: 1, board: 1, net: .9, floor: .6, cheer: .55, sad: .27 };

export function createFreeThrowSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let disposed = false;
  const buffers = new Map<Clip, AudioBuffer>();
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }

  /** Builds the audio graph without starting it. Opening the audio device
   * takes a moment on phones; done at the first touch it made the ball stick
   * to the finger, so the court does it as it opens instead. */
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
  /** Fetches and decodes the clips once; a clip asked for before it arrives is skipped. */
  function load(ac: AudioContext) {
    for (const name of CLIPS) {
      void fetch(`/freethrow/sfx/${name}.mp3`)
        .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))))
        // The callback form also works in older Safari, whose decodeAudioData returns nothing.
        .then(data => new Promise<AudioBuffer>((resolve, reject) => { ac.decodeAudioData(data, resolve, reject); }))
        .then(buffer => { if (!disposed) buffers.set(name, buffer); })
        .catch(() => { /* Sound is optional. */ });
    }
  }
  function play(name: Clip, { gain = 1, rate = 1 } = {}) {
    const ac = audio(), buffer = buffers.get(name);
    if (!ac || !master || !buffer) return;
    const source = ac.createBufferSource(), amp = ac.createGain();
    source.buffer = buffer; source.playbackRate.value = rate;
    amp.gain.value = GAIN[name] * gain;
    source.connect(amp).connect(master);
    source.start();
  }
  /** A little variety so repeated shots do not sound identical. */
  const vary = () => .94 + Math.random() * .12;
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    prepare,
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
    },
    grab() { play("grab", { rate: vary() }); },
    throw() { play("throw", { rate: vary() }); },
    rim() { play("rim", { rate: vary() }); vibrate(18); },
    board() { play("board", { rate: vary() }); },
    net() { play("net"); vibrate([12, 30, 12]); },
    floor() { play("floor", { rate: vary() }); },
    /** The crowd gets louder as the streak grows. */
    cheer(streak: number) { play("cheer", { gain: .6 + .1 * Math.min(4, streak) }); },
    sad() { play("sad"); },
    dispose() { disposed = true; if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type FreeThrowSound = ReturnType<typeof createFreeThrowSound>;
