// Recorded effects (docs/sound-sources.md) for the solo games, played through
// Web Audio. Each game passes its own clips; cheer and sad are shared names.
// The music belongs to the game's page (src/audio/game-music.ts).

import { createClips, type ClipSet, type PlayOptions } from "../audio/clips";
import { openAudio, type OpenAudio } from "../audio/context";
import { soundOff } from "../audio/game-music";

export function createArcadeSound(storageKey: string, clipSet: ClipSet = {}) {
  let audio: OpenAudio | null = null;
  let muted = soundOff(storageKey);
  let disposed = false;
  const clips = createClips(clipSet, { eager: !muted });

  /** Opening the audio device takes a moment on phones, and decoding does too:
   * done as the game opens, neither holds up the first touch of the ball. */
  function activate() {
    if (muted || disposed) return null;
    if (!audio) {
      audio = openAudio(.7);
      if (audio) clips.load(audio.ctx);
    }
    return audio;
  }
  /** Plays one of this game's clips (nothing if it has none by that name). */
  function play(name: string, options: PlayOptions = {}) {
    const open = activate();
    if (open?.audible) clips.play(open.ctx, open.out, name, options);
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    activate, play, vibrate,
    setMuted(value: boolean) { muted = value; activate(); },
    /** The crowd grows louder with `level` (0–2). */
    cheer(level = 1) { play("cheer", { gain: Math.min(1, .6 + .2 * level) }); },
    sad() { play("sad"); },
    dispose() { disposed = true; clips.close(); audio?.close(); },
  };
}
export type ArcadeSound = ReturnType<typeof createArcadeSound>;
