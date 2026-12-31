// Numbers for the Olympic engines. The browser plays a game and the Worker
// plays the same inputs again, so every step has to give the same result in
// every JavaScript engine: only + - * / and Math.sqrt, integer operations, and
// the sine below. Math.sin, Math.pow and friends may differ in the last digit.

/** FNV-1a over the text: one 32-bit seed per date, session and sport. */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
/** A seeded stream of numbers in [0, 1) (mulberry32). */
export function randomOf(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
}
/** A smooth wave of period 1 in [−1, 1] made of two parabolas. */
export function wave(phase: number): number {
  const turn = phase - Math.floor(phase), half = turn < 0.5 ? turn * 2 : turn * 2 - 1;
  const value = 4 * half * (1 - half);
  return turn < 0.5 ? value : -value;
}
export const clamp = (value: number, low: number, high: number): number => (value < low ? low : value > high ? high : value);
/** A finite whole number in range, for inputs a gesture produced. */
export const whole = (value: number, low: number, high: number): number => clamp(Math.round(Number.isFinite(value) ? value : 0), low, high);
export const isWhole = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;
export const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
