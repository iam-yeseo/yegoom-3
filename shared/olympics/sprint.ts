import { isWhole, randomOf } from './math';

// 100m 달리기. The runner is moved only by taps. A round begins with "준비";
// the gun goes off after a time nobody can learn by heart, and a tap before it
// is a false start. Times are whole milliseconds from "준비" of that round.
export const SPRINT = {
  metres: 100, maxFalseStarts: 2,
  /** Taps this soon after "준비" are left over from the button before it. */
  settleMs: 500,
  gunMinMs: 1_600, gunSpreadMs: 2_600,
  /** Taps closer than this share one push between them: two thumbs lose nothing
   * to an uneven rhythm, and nothing pushes harder than about 16 taps a second. */
  minTapGapMs: 60,
  stepMs: 10,
  /** Speed gained by a tap from a standstill, the speed no tapping can pass, and the drag per second (m/s). */
  kick: 1.6, topSpeed: 16, drag: 1,
  /** A run not over by then ends without a record. */
  giveUpMs: 60_000,
  maxTaps: 1_200,
} as const;

/** When the gun of a round goes off, in ms after "준비". Different in every game and round. */
export function gunAt(seed: number, round: number): number {
  const random = randomOf((seed ^ Math.imul(round + 1, 0x9e3779b1)) >>> 0);
  random();
  return SPRINT.gunMinMs + Math.floor(random() * SPRINT.gunSpreadMs);
}

/** A run in progress. The browser taps it live; the Worker taps it from the record. */
export interface Run {
  /** Metres and metres per second at the time advanced to. */
  readonly x: number;
  readonly v: number;
  /** Milliseconds from the gun to the line, once crossed. */
  readonly finishedMs: number | null;
  /** Taps that moved the runner. */
  readonly steps: number;
  /** A tap, in ms after the gun. Returns whether it counted. */
  tap(ms: number): boolean;
  /** Plays on to this many ms after the gun. */
  advance(ms: number): void;
}
export function startRun(): Run {
  let x = 0, v = 0, clock = 0, last = -Infinity, steps = 0, finishedMs: number | null = null;
  function advance(to: number) {
    while (clock + SPRINT.stepMs <= to && finishedMs === null) {
      const dt = SPRINT.stepMs / 1000, before = x;
      v -= SPRINT.drag * v * dt;
      x += v * dt;
      clock += SPRINT.stepMs;
      if (x >= SPRINT.metres) finishedMs = clock - SPRINT.stepMs + Math.round((SPRINT.metres - before) / (x - before) * SPRINT.stepMs);
    }
  }
  return {
    get x() { return x; }, get v() { return v; }, get finishedMs() { return finishedMs; }, get steps() { return steps; },
    advance,
    tap(ms) {
      advance(ms);
      const share = Math.min(1, (ms - last) / SPRINT.minTapGapMs);
      if (finishedMs !== null || share <= 0) return false;
      last = ms; steps++;
      v += SPRINT.kick * share * (1 - v / SPRINT.topSpeed);
      return true;
    },
  };
}

/** One entry per round: the times it was tapped. A false start holds the one tap that broke it. */
export type SprintInput = number[];
export function cleanSprint(value: unknown): SprintInput[] | string {
  if (!Array.isArray(value) || value.length > SPRINT.maxFalseStarts + 1) return '달리기 기록이 올바르지 않아요.';
  for (const round of value as unknown[]) {
    if (!Array.isArray(round) || round.length > SPRINT.maxTaps) return '달리기 기록이 올바르지 않아요.';
    let last = 0;
    for (const time of round as unknown[]) {
      if (!isWhole(time, last, SPRINT.gunMinMs + SPRINT.gunSpreadMs + SPRINT.giveUpMs)) return '누른 시간이 올바르지 않아요.';
      last = time;
    }
  }
  return (value as number[][]).map(round => [...round]);
}
export interface SprintResult {
  /** finish: crossed the line · out: two false starts · short: stopped on the way. */
  status: 'finish' | 'out' | 'short';
  /** Hundredths of a second from the gun to the line. */
  cs: number | null;
  warnings: number;
  /** How far the last run got. */
  metres: number;
  playedMs: number;
}
export function judgeSprint(rounds: readonly SprintInput[], seed: number): SprintResult {
  let warnings = 0, playedMs = 0;
  for (let index = 0; index < rounds.length; index++) {
    const gun = gunAt(seed, index), taps = rounds[index]!.filter(time => time >= SPRINT.settleMs);
    playedMs += taps[taps.length - 1] ?? 0;
    if (taps.length && taps[0]! < gun) {
      if (++warnings >= SPRINT.maxFalseStarts) return { status: 'out', cs: null, warnings, metres: 0, playedMs };
      continue;
    }
    const run = startRun();
    for (const time of taps) run.tap(time - gun);
    // The last tap may carry the runner over the line.
    run.advance(SPRINT.giveUpMs);
    if (run.finishedMs === null || run.finishedMs > SPRINT.giveUpMs) return { status: 'short', cs: null, warnings, metres: Math.floor(run.x), playedMs };
    return { status: 'finish', cs: Math.round(run.finishedMs / 10), warnings, metres: SPRINT.metres, playedMs };
  }
  return { status: 'short', cs: null, warnings, metres: 0, playedMs };
}
