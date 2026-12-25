import type { ClipSet, SoundClip } from "../audio/clips";

/** Recorded penalty sounds from Freesound (CC0; docs/sound-sources.md). Picking
 * the ball up borrows the free-throw grab. */
export const PENALTY_SOUND = "yegoom3:penalty:muted";
export const PENALTY_CLIPS: ClipSet = {
  touch: { src: "/freethrow/sfx/grab.mp3", gain: .58 },
  kick: { src: "/penalty/sfx/kick.mp3", gain: 1 },
  whistle: { src: "/penalty/sfx/whistle.mp3", gain: .18 },
  net: { src: "/penalty/sfx/net.mp3", gain: 1 },
  save: { src: "/penalty/sfx/save.mp3", gain: 1.3 },
  post: { src: "/penalty/sfx/post.mp3", gain: .6 },
  cheer: { src: "/penalty/sfx/cheer.mp3", gain: .5 },
  sad: { src: "/penalty/sfx/sad.mp3", gain: .37 },
};
// ElevenLabs track, cut to a seamless loop padded by 0.25 s of wrapped audio on each side;
// kept quiet so it stays under the effects (docs/sound-sources.md).
export const PENALTY_MUSIC: SoundClip = { src: "/penalty/sfx/music.mp3", gain: .16, music: true, loop: { start: .25, end: .25 + 19.342 } };
