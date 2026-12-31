import { clamp, isWhole, randomOf, wave } from './math';

// 사격. The 10 m air pistol: three sheets of eight shots at the paper target of
// the Olympic Games, scored to a tenth of a point. Lengths are millimetres on
// the sheet, from its middle: x to the right, y upward.
export const SHOOTING = {
  phases: 3, shots: 8,
  /** From the shooter to the sheet, and the sheet itself. */
  distance: 10_000, sheet: 170,
  /** The ten is 11.5 mm wide and every ring 16 mm wider than the one inside it: the one is 155.5 mm. */
  ten: 11.5, ring: 16, inner: 5, black: 59.5, pellet: 4.5,
  /** The gun is loaded again, and steady after its kick, this long after a shot (and after "시작!"). */
  reloadMs: 1_000,
  /** The full sheet comes in and a new one goes out before the first shot of the next phase. */
  changeMs: 4_200,
  /** The clock runs on while the player is away; this only bounds what a record may say. */
  maxMs: 24 * 60 * 60_000,
} as const;
export const SHOOTING_TOTAL = SHOOTING.phases * SHOOTING.shots;
export const ringRadius = (points: number): number => (SHOOTING.ten + SHOOTING.ring * (10 - points)) / 2;

/** How a hand and the body behind it move, in millimetres on the sheet and seconds. */
export const HAND = {
  /** The whole body leans slowly this way and that. */
  body: { x: 11, y: 7.2 },
  /** The arm rises with each breath and lies still between two of them. */
  breath: { every: 4.6, moving: .58, rise: 17.5 },
  /** Every heartbeat nudges the muzzle. */
  pulse: { every: .82, lasts: .24, rise: 2.3 },
  /** The fine shiver of the fingers. */
  shiver: 2.8,
  /** An arm held out too long tires and moves more and more, up to `most` times as much. */
  tired: { afterMs: 8_000, perSecond: .1, most: 2 },
  /** After its kick the gun comes back a little beside where it was. */
  settle: { least: 14, most: 42 },
} as const;

/** 숨 참기: air is drawn, the breath is held, let go, and has to be caught before the next one (ms). */
export const HOLD = {
  draw: 400, still: 2_000, go: 500, rest: 2_000,
  /** What is left of every movement of the hand while the breath is held. */
  left: .15,
} as const;
/** How long a held breath is felt, and how soon after it began the next one may begin. */
export const HOLD_FELT = HOLD.draw + HOLD.still + HOLD.go, HOLD_EVERY = HOLD.draw + HOLD.still + HOLD.rest;
const ease = (share: number) => share * share * (3 - 2 * share);
/** The share of its movement the hand keeps, this long after a breath was drawn to be held. */
export function movementAt(since: number): number {
  if (since < 0 || since >= HOLD_FELT) return 1;
  const calm = since < HOLD.draw ? ease(since / HOLD.draw) : since < HOLD.draw + HOLD.still ? 1 : 1 - ease((since - HOLD.draw - HOLD.still) / HOLD.go);
  return 1 - (1 - HOLD.left) * calm;
}

/** Where the hand held the front sight, in tenths of a millimetre, without anything the body adds. */
export interface GunInput { x: number; y: number; /** ms after "시작!" */ t: number; /** When the breath was drawn that was still held or being let go at this shot. */ b?: number }
const AIM_LIMIT = 3_000;
export const clampGun = (mm: number): number => Math.round(clamp(Number.isFinite(mm) ? mm * 10 : 0, -AIM_LIMIT, AIM_LIMIT));
/** When the gun of this shot is taken up again: after the last one, or once a new sheet hangs. */
export const takenUpAt = (index: number, previous: number): number => !index ? 0 : previous + (index % SHOOTING.shots ? 0 : SHOOTING.changeMs);

export function cleanShooting(value: unknown): GunInput[] | string {
  if (!Array.isArray(value) || value.length > SHOOTING_TOTAL) return '사격 기록이 올바르지 않아요.';
  const shots: GunInput[] = [];
  let drawn = -HOLD_EVERY;
  for (const entry of value as (Record<string, unknown> | null)[]) {
    const up = takenUpAt(shots.length, shots[shots.length - 1]?.t ?? 0), from = up + SHOOTING.reloadMs;
    if (!entry || !isWhole(entry.x, -AIM_LIMIT, AIM_LIMIT) || !isWhole(entry.y, -AIM_LIMIT, AIM_LIMIT) || !isWhole(entry.t, from, SHOOTING.maxMs)) return '쏜 자리와 시간이 올바르지 않아요.';
    if (entry.b === undefined) { shots.push({ x: entry.x, y: entry.y, t: entry.t }); continue; }
    // One breath may serve two shots at the same sheet; a new one waits until the last is caught.
    if (!isWhole(entry.b, Math.max(shots.length % SHOOTING.shots ? 0 : up, entry.t - HOLD_FELT), entry.t) || entry.b !== drawn && entry.b < drawn + HOLD_EVERY) return '숨을 참은 시간이 올바르지 않아요.';
    drawn = entry.b;
    shots.push({ x: entry.x, y: entry.y, t: entry.t, b: entry.b });
  }
  return shots;
}

export interface Offset { x: number; y: number }
/** What moves the gun at a moment of the game: `shake` is the part too quick to follow by hand. */
export interface Sway extends Offset { shake: Offset; /** 0 between two breaths, 1 at the top of one. */ breath: number }
const bump = (share: number) => 4 * share * (1 - share);
const turn = (value: number) => value - Math.floor(value);
/** The hand of one game. Everyone of a session has the same one. */
export function handOf(seed: number) {
  const random = randomOf((seed ^ 0x5f356495) >>> 0), [a, b, c, d, e, f, g, h, i, j] = Array.from({ length: 10 }, random) as [number, number, number, number, number, number, number, number, number, number];
  return {
    /** `held`: how long the gun has been up for this shot; `drawn`: how long ago a breath was drawn to be held (ms). */
    sway(t: number, held: number, drawn = Infinity): Sway {
      const s = t / 1000, { body, breath, pulse, tired } = HAND;
      const strain = movementAt(drawn) * Math.min(tired.most, 1 + tired.perSecond * Math.max(0, held - tired.afterMs) / 1000);
      const air = turn(s / breath.every + e), beat = turn(s / pulse.every + f) * pulse.every / pulse.lasts;
      const lung = air < breath.moving ? bump(air / breath.moving) : 0;
      const shake = {
        x: strain * HAND.shiver * (.6 * wave(s * 7.9 + g) + .4 * wave(s * 11.3 + h)),
        y: strain * (HAND.shiver * (.6 * wave(s * 8.6 + i) + .4 * wave(s * 10.7 + j)) + (beat < 1 ? pulse.rise * bump(beat) : 0)),
      };
      return {
        x: strain * body.x * (.68 * wave(s / 5.9 + a) + .32 * wave(s / 2.3 + b)) + shake.x,
        y: strain * (body.y * (.68 * wave(s / 4.7 + c) + .32 * wave(s / 1.9 + d)) + breath.rise * lung * lung) + shake.y,
        shake, breath: lung,
      };
    },
    /** Where the gun comes to rest for this shot. */
    rest(index: number): Offset {
      const next = randomOf((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
      let x = 0, y = 0, far = 0;
      // A direction without a sine: a point in the disc, not too near its middle.
      do { x = next() * 2 - 1; y = next() * 2 - 1; far = Math.sqrt(x * x + y * y); } while (far > 1 || far < .2);
      const size = (HAND.settle.least + (HAND.settle.most - HAND.settle.least) * next()) / far;
      return { x: x * size, y: y * size };
    },
  };
}
export type Hand = ReturnType<typeof handOf>;

/** Tenths of a point for a pellet whose middle is this far from the target's. A
 * hole that touches a line has the higher ring, so half a pellet is given to
 * every one of them; inside a ring each tenth is as wide as the next. */
export function tenthsAt(gap: number): number {
  const reach = (SHOOTING.ten + SHOOTING.pellet) / 2, tenth = SHOOTING.ring / 20, best = 109;
  const steps = Math.ceil(gap / tenth - 1e-9), value = best + 1 - Math.max(1, steps);
  return gap > reach + 9 * SHOOTING.ring / 2 ? 0 : value;
}
export interface GunResult extends Offset { /** Millimetres from the middle. */ gap: number; tenths: number }
export function shootAt(hand: Hand, input: GunInput, index: number, previous: number): GunResult {
  const sway = hand.sway(input.t, input.t - takenUpAt(index, previous), input.b === undefined ? Infinity : input.t - input.b), rest = hand.rest(index);
  // Hundredths of a millimetre, so that what is drawn is what was judged.
  const x = Math.round((input.x / 10 + sway.x + rest.x) * 100) / 100, y = Math.round((input.y / 10 + sway.y + rest.y) * 100) / 100;
  const gap = Math.sqrt(x * x + y * y);
  return { x, y, gap, tenths: tenthsAt(gap) };
}
export interface ShootingResult { shots: GunResult[]; /** The sum in tenths of a point. */ tenths: number; /** Shots of ten points or more. */ tens: number; complete: boolean; /** Hundredths of a second from "시작!" to the last shot. */ cs: number; playedMs: number }
export function judgeShooting(inputs: readonly GunInput[], seed: number): ShootingResult {
  const hand = handOf(seed), shots = inputs.map((input, index) => shootAt(hand, input, index, inputs[index - 1]?.t ?? 0)), last = inputs[inputs.length - 1]?.t ?? 0;
  return {
    shots, tenths: shots.reduce((sum, shot) => sum + shot.tenths, 0), tens: shots.filter(shot => shot.tenths >= 100).length,
    complete: inputs.length === SHOOTING_TOTAL, cs: Math.round(last / 10), playedMs: last,
  };
}
/** 218.4: how a sum or a shot is said everywhere. */
export const pointsText = (tenths: number): string => (tenths / 10).toFixed(1);
