import type { SoundClip } from "../arcade/sound";

/** Recorded penalty sounds from Freesound (CC0; docs/sound-sources.md). Picking
 * the ball up borrows the free-throw grab. */
export const PENALTY_CLIPS: Readonly<Record<string, SoundClip>> = {
  touch: { src: "/freethrow/sfx/grab.mp3", gain: .58 },
  kick: { src: "/penalty/sfx/kick.mp3", gain: 1 },
  whistle: { src: "/penalty/sfx/whistle.mp3", gain: .18 },
  net: { src: "/penalty/sfx/net.mp3", gain: 1 },
  save: { src: "/penalty/sfx/save.mp3", gain: 1.3 },
  post: { src: "/penalty/sfx/post.mp3", gain: .6 },
  cheer: { src: "/penalty/sfx/cheer.mp3", gain: .5 },
  sad: { src: "/penalty/sfx/sad.mp3", gain: .37 },
};
