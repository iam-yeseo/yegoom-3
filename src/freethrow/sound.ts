// Recorded effects from Freesound (CC0; docs/sound-sources.md) and the court's music.
import { createArcadeSound } from "../arcade/sound";
import type { ClipSet, SoundClip } from "../audio/clips";

export const FREE_THROW_SOUND = "yegoom3:freethrow:muted";
const sfx = (name: string, gain: number) => ({ src: `/freethrow/sfx/${name}.mp3`, gain });
export const FREE_THROW_CLIPS: ClipSet = {
  grab: sfx("grab", .58), throw: sfx("throw", .19), rim: sfx("rim", 1), board: sfx("board", 1),
  net: sfx("net", .9), floor: sfx("floor", .6), cheer: sfx("cheer", .55), sad: sfx("sad", .27),
};
// ElevenLabs track, cut to a seamless loop padded by 0.25 s of wrapped audio on each side;
// kept quiet so it stays under the effects (docs/sound-sources.md).
export const FREE_THROW_MUSIC: SoundClip = { ...sfx("music", .18), music: true, loop: { start: .25, end: .25 + 20.005 } };

/** 올림픽 자유투 brings its own clips under the same names. */
export function createFreeThrowSound(muted: boolean, clips: ClipSet = FREE_THROW_CLIPS) {
  const sound = createArcadeSound(muted, clips), { play, vibrate } = sound;
  return {
    ...sound,
    grab() { play("grab", { vary: true }); },
    throw() { play("throw", { vary: true }); },
    rim() { play("rim", { vary: true }); vibrate(18); },
    board() { play("board", { vary: true }); },
    net() { play("net"); vibrate([12, 30, 12]); },
    floor() { play("floor", { vary: true }); },
    /** The crowd gets louder as the streak grows. */
    cheer(streak: number) { play("cheer", { gain: .6 + .1 * Math.min(4, streak) }); },
  };
}
export type FreeThrowSound = ReturnType<typeof createFreeThrowSound>;
