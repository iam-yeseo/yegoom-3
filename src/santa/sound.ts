// Recorded effects from Freesound (CC0; docs/sound-sources.md) and the sleigh's music.
import { createArcadeSound } from "../arcade/sound";
import type { ClipSet, SoundClip } from "../audio/clips";

export const SANTA_SOUND = "yegoom3:santa:muted";
const sfx = (name: string, gain: number) => ({ src: `/santa/sfx/${name}.mp3`, gain });
export const SANTA_CLIPS: ClipSet = {
  bells: sfx("bells", .95), hohoho: sfx("hohoho", .52), drop: sfx("drop", .21), chime: sfx("chime", 1.4),
  rim: sfx("rim", .72), thud: sfx("thud", .4), pass: sfx("pass", .37), fanfare: sfx("fanfare", .62),
};
// ElevenLabs track, cut to a seamless loop padded by 0.25 s of wrapped audio on each side;
// kept quiet so it stays under the effects (docs/sound-sources.md).
export const SANTA_MUSIC: SoundClip = { ...sfx("music", .2), music: true, loop: { start: .25, end: .25 + 27.421 } };

export function createSantaSound(muted: boolean) {
  const sound = createArcadeSound(muted, SANTA_CLIPS), { play, vibrate } = sound;
  return {
    ...sound,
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
  };
}
export type SantaSound = ReturnType<typeof createSantaSound>;
