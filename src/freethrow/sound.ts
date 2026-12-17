// Recorded effects from Freesound (CC0; docs/sound-sources.md), played through
// Web Audio. The audio context starts only after the player touches the ball.
import { createClips, type ClipSet, type PlayOptions } from "../audio/clips";
import { createMusic } from "../audio/music";

const STORAGE_KEY = "yegoom3:freethrow:muted";
const sfx = (name: string, gain: number) => ({ src: `/freethrow/sfx/${name}.mp3`, gain });
export const FREE_THROW_CLIPS: ClipSet = {
  grab: sfx("grab", .58), throw: sfx("throw", .19), rim: sfx("rim", 1), board: sfx("board", 1),
  net: sfx("net", .9), floor: sfx("floor", .6), cheer: sfx("cheer", .55), sad: sfx("sad", .27),
  // ElevenLabs track, cut to a seamless loop padded by 0.25 s of wrapped audio on each side;
  // kept quiet so it stays under the effects (docs/sound-sources.md).
  music: { ...sfx("music", .18), music: true, loop: { start: .25, end: .25 + 20.005 } },
};

export function createFreeThrowSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }
  const clips = createClips(FREE_THROW_CLIPS, { eager: !muted });
  const music = createMusic(clips);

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
        clips.load(ctx);
      }
      return ctx;
    } catch { return null; }
  }
  function audio() {
    const ac = prepare();
    if (ac?.state === "suspended") void ac.resume().catch(() => {});
    if (ac && master) music.start(ac, master);
    return ac;
  }
  function play(name: string, options: PlayOptions = {}) {
    const ac = audio();
    if (ac && master) clips.play(ac, master, name, options);
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    prepare,
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
      // Switching the sound on is a tap, so the music may start straight away.
      if (value) music.stop(); else audio();
    },
    grab() { play("grab", { vary: true }); },
    throw() { play("throw", { vary: true }); },
    rim() { play("rim", { vary: true }); vibrate(18); },
    board() { play("board", { vary: true }); },
    net() { play("net"); vibrate([12, 30, 12]); },
    floor() { play("floor", { vary: true }); },
    /** The crowd gets louder as the streak grows. */
    cheer(streak: number) { play("cheer", { gain: .6 + .1 * Math.min(4, streak) }); },
    sad() { play("sad"); },
    dispose() { music.dispose(); disposed = true; clips.close(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type FreeThrowSound = ReturnType<typeof createFreeThrowSound>;
