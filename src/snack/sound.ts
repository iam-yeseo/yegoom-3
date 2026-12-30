import { useGameSound, type GameSound, type SoundPlayer } from "../audio/game-sound";

// What is heard in 예기요 (docs/sound-sources.md). Nothing here depends on whose card won or how the
// shops did: before the orders are opened no sound may give a hint, and afterwards the words do.
export type SnackCue = "card" | "swap" | "fill" | "stamp" | "envelope" | "point" | "void" | "finish";
const sounds: GameSound<SnackCue> = {
  game: "snack",
  folder: "/snack/audio/",
  music: { src: "/snack/audio/music.mp3", gain: .145, music: true, loop: { start: .25, end: .25 + 48.013 } },
  gains: { card: .62, swap: .79, fill: .69, stamp: .81, envelope: .6, point: .35, void: .46, finish: .43 },
  vary: ["card", "swap", "fill", "envelope"],
  sample: "card",
};
export const useSnackSound = () => useGameSound(sounds);
export type SnackSound = SoundPlayer<SnackCue>;
