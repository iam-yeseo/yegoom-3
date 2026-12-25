// Recorded effects (docs/sound-sources.md) for the solo games, played through
// Web Audio. Each game passes its own clips; cheer and sad are shared names.
// The music belongs to the game's page (src/audio/game-music.ts).

import { createClips, type Clips, type ClipSet, type PlayOptions } from "../audio/clips";
import { openAudio, type OpenAudio } from "../audio/context";

// The page's switch can differ from storage when a write failed.
export function createArcadeSound(muted: boolean, clipSet: ClipSet) {
  let active: { audio: OpenAudio; clips: Clips } | null = null;
  let disposed = false;

  /** Opening the audio device takes a moment on phones, and decoding does too:
   * done as the game opens, neither holds up the first touch of the ball. */
  function activate() {
    if (muted || disposed) return null;
    if (!active) {
      const audio = openAudio(.7);
      if (!audio) return null;
      const clips = createClips(clipSet);
      clips.load(audio.ctx);
      active = { audio, clips };
    }
    return active;
  }
  function close() {
    if (!active) return;
    active.clips.close();
    active.audio.close();
    active = null;
  }
  /** Plays one of this game's clips (nothing if it has none by that name). */
  function play(name: string, options: PlayOptions = {}) {
    const open = activate();
    if (open?.audio.audible) open.clips.play(open.audio.ctx, open.audio.out, name, options);
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    activate, play, vibrate,
    setMuted(value: boolean) {
      muted = value;
      if (!muted) { activate(); return; }
      // Silence scheduled sources immediately and discard pending decodes,
      // even if the player switches sound straight back on.
      if (active) active.audio.out.gain.value = 0;
      close();
    },
    /** The crowd grows louder with `level` (0–2). */
    cheer(level = 1) { play("cheer", { gain: Math.min(1, .6 + .2 * level) }); },
    sad() { play("sad"); },
    dispose() { disposed = true; close(); },
  };
}
export type ArcadeSound = ReturnType<typeof createArcadeSound>;
