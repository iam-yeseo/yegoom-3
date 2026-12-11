import type { ClipSet } from "../audio/clips";

/** Recorded curling sounds from Freesound (CC0; docs/sound-sources.md). A miss
 * borrows the free-throw "aww". */
export const CURLING_CLIPS: ClipSet = {
  touch: { src: "/curling/sfx/touch.mp3", gain: .42 },
  slide: { src: "/curling/sfx/slide.mp3", gain: .77 },
  sweep: { src: "/curling/sfx/sweep.mp3", gain: .62 },
  hit: { src: "/curling/sfx/hit.mp3", gain: 1 },
  out: { src: "/curling/sfx/out.mp3", gain: 1 },
  cheer: { src: "/curling/sfx/cheer.mp3", gain: .47 },
  sad: { src: "/freethrow/sfx/sad.mp3", gain: .27 },
};
