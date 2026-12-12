// Recorded effects from Freesound (CC0; docs/sound-sources.md), played through
// Web Audio. The audio context starts only after the player presses something.
import { createClips, type ClipSet, type PlayOptions } from "../audio/clips";
import { createMusic } from "../audio/music";

const STORAGE_KEY = "yegoom3:santa:muted";
const sfx = (name: string, gain: number) => ({ src: `/santa/sfx/${name}.mp3`, gain });
export const SANTA_CLIPS: ClipSet = {
  bells: sfx("bells", .95), hohoho: sfx("hohoho", .52), drop: sfx("drop", .21), chime: sfx("chime", 1.4),
  rim: sfx("rim", .72), thud: sfx("thud", .4), pass: sfx("pass", .37), fanfare: sfx("fanfare", .62),
  // ElevenLabs track, cut to a seamless loop padded by 0.25 s of wrapped audio on each side;
  // kept quiet so it stays under the effects (docs/sound-sources.md).
  music: { ...sfx("music", .2), music: true, loop: { start: .25, end: .25 + 27.421 } },
};

export function createSantaSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }
  const clips = createClips(SANTA_CLIPS, { eager: !muted });
  const music = createMusic(clips);

  function audio() {
    if (muted || disposed) return null;
    try {
      if (!ctx) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return null;
        ctx = new Context();
        master = ctx.createGain(); master.gain.value = .7; master.connect(ctx.destination);
        clips.load(ctx);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      if (master) music.start(ctx, master);
      return ctx;
    } catch { return null; }
  }
  function play(name: string, options: PlayOptions = {}) {
    const ac = audio();
    if (ac && master) clips.play(ac, master, name, options);
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
      // Switching the sound on is a tap, so the music may start straight away.
      if (value) music.stop(); else audio();
    },
    /** The sleigh sets off: bells, then Santa's laugh. */
    start() { play("bells"); play("hohoho", { at: .35 }); },
    drop() { play("drop", { vary: true }); },
    /** A present lands in the chimney. */
    hit() { play("chime", { vary: true }); play("bells", { at: .12, gain: .5 }); vibrate([10, 30, 10]); },
    rim() { play("rim", { vary: true }); vibrate(18); },
    thud() { play("thud", { vary: true }); },
    pass() { play("pass"); },
    finish(perfect: boolean) {
      play("fanfare");
      if (perfect) { play("bells", { at: .5 }); play("hohoho", { at: .9 }); }
    },
    dispose() { music.dispose(); disposed = true; clips.close(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type SantaSound = ReturnType<typeof createSantaSound>;
