import { createBoard, DOLL_COUNT, fillBoard, type Board } from './claw-physics';
import { DOLLS, drawing, type DollKind, type DrawDoll } from './dolls';

/** A generator with a well-mixed 32-bit state. The one of the original engine is kept only for
 * the boards that were always made with it: its neighbouring numbers are too much alike to
 * draw something as rare as a legendary doll. */
export function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
}

/** The dolls of one machine, each place drawn by itself. */
export const drawMachine = (draw: DrawDoll, random: () => number): DollKind[] => Array.from({ length: DOLL_COUNT }, () => draw(random));

/** Fills a machine: an account's first, or the next one after its last doll has come out.
 * Each doll carries its weight, so a machine is played to its end just as it was filled, even
 * when the list has changed meanwhile. */
export function newBoard(generation: number, seed: number, dolls: readonly DollKind[] = DOLLS): Board {
  const draw = drawing(dolls);
  if (!draw) return createBoard(generation, seed);
  const random = randomFrom(seed), drawn = drawMachine(draw, random).values();
  return fillBoard(generation, random, () => {
    const { id, radius, weight } = drawn.next().value!;
    return { type: id, radius, weight };
  });
}
