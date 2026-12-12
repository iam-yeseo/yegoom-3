// Recorded effects (docs/sound-sources.md) for the arcade games, played
// through Web Audio. Each game passes its own clips; cheer and sad are
// shared names. The audio context starts only after the player touches the game.

import { createClips, type ClipSet, type PlayOptions } from "../audio/clips";
import { createMusic } from "../audio/music";

export function createArcadeSound(storageKey: string, clipSet: ClipSet = {}) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(storageKey) === "1"; } catch { /* Storage is optional. */ }
  const clips = createClips(clipSet, { eager: !muted });
  /** The game's background music, when its clips have one named "music". */
  const music = createMusic(clips);

  /** Builds the audio graph without starting it (opening the device takes a moment on phones). */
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
  /** Plays one of this game's clips (nothing if it has none by that name). */
  function play(name: string, options: PlayOptions = {}) {
    const ac = audio();
    if (ac && master) clips.play(ac, master, name, options);
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    prepare, activate: audio, play, vibrate,
    setMuted(value: boolean) {
      muted = value;
      try { localStorage.setItem(storageKey, value ? "1" : "0"); } catch { /* Storage is optional. */ }
      // Switching the sound on is a tap, so the music may start straight away.
      if (value) music.stop(); else audio();
    },
    /** The crowd grows louder with `level` (0–2). */
    cheer(level = 1) { play("cheer", { gain: Math.min(1, .6 + .2 * level) }); },
    sad() { play("sad"); },
    dispose() { music.dispose(); disposed = true; clips.close(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type ArcadeSound = ReturnType<typeof createArcadeSound>;
