import { FREETHROW_RULES } from '../balance';
import { SHEET, simulateEnd, validStone, type StoneInput } from '../curling-physics';
import { cleanShots, simulateShot } from '../freethrow-physics';
import type { FreeThrowShotInput } from '../types';
import { archeryTie, cleanArchery, judgeArchery } from './archery';
import { cleanBowling, judgeBowling } from './bowling';
import { cleanGolf, judgeGolf } from './golf';
import { seedOf } from './math';
import { OLYMPICS, sessionSeed, type OlympicHalf, type OlympicSport } from './rules';
import { cleanShooting, judgeShooting } from './shooting';
import { cleanShootout, judgeOlympicShootout } from './shootout';
import { cleanSprint, judgeSprint } from './sprint';

/** What each sport keeps about a game besides its two ranking numbers. The
 * screens word it (text.ts); nothing here is worded. */
export type OlympicDetail =
  | { sport: 'freethrow'; made: number; shots: number; /** Tenths of a percent. */ rate: number }
  | { sport: 'curling'; points: number; /** The stone nearest the middle, in millimetres; null with none in play. */ gap: number | null; stones: number }
  | { sport: 'penalty'; goals: number; kicks: number; cs: number }
  | { sport: 'bowling'; points: number; strikes: number; spares: number; frames: { throws: number[]; points: number | null }[] }
  | { sport: 'archery'; points: number; average: number; tens: number; x10?: number; arrows: number }
  | { sport: 'shooting'; /** The sum in tenths of a point. */ tenths: number; cs: number; /** Shots of ten points or more. */ tens: number; shots: number }
  | { sport: 'golf'; strokes: number; holes: number[] }
  | { sport: 'sprint'; status: 'finish' | 'out' | 'short'; cs: number | null; warnings: number; metres: number };
export interface OlympicRecord {
  detail: OlympicDetail;
  /** Everything was played: a game that can be resumed is recorded only then. */
  complete: boolean;
  /** Null when nothing can be ranked: disqualified, never reached the line, or left before the first throw, kick or shot. */
  rank: { score: number; tie: number } | null;
  /** The least time this game takes: a record cannot arrive sooner after its start. */
  playedMs: number;
}
export const CURLING_STONES = 5;
/** Tie-break of a game that was left early: behind everyone who finished. */
const UNFINISHED = Number.MIN_SAFE_INTEGER;

/** The randomness of a game: a session's own, except the starting gun, which
 * differs in every game so nobody can pass its timing on. */
export function olympicSeed(sport: OlympicSport, date: string, half: OlympicHalf, attemptId: string): number {
  const seed = seedOf(sport === 'sprint' ? `sprint:${attemptId}` : sessionSeed(date, half, sport));
  if (sport !== 'golf') return seed;
  // The low byte schedules the course. The remaining bits vary the wind by session.
  const day = Math.max(0, OLYMPICS.dates.findIndex(value => value === date));
  return ((seed & 0xffffff00) | (day * 2 + (half === 'pm' ? 1 : 0))) >>> 0;
}
/** Practice never shows the conditions of a real session. */
export const practiceSeed = (sport: OlympicSport, round: number): number => seedOf(`practice:${sport}:${round}:${Math.floor(Math.random() * 0x100000000)}`);

/** The inputs in a fixed shape, or why they are not valid. */
export function cleanOlympic(sport: OlympicSport, value: unknown): unknown[] | string {
  switch (sport) {
    case 'freethrow': return cleanShots(value);
    case 'curling':
      if (!Array.isArray(value) || value.length > CURLING_STONES || !value.every(validStone)) return '컬링 기록이 올바르지 않아요.';
      return (value as StoneInput[]).map(({ power, aim, sweep }) => ({ power, aim, ...(sweep?.length ? { sweep: [...sweep] } : {}) }));
    case 'penalty': return cleanShootout(value);
    case 'bowling': return cleanBowling(value);
    case 'archery': return cleanArchery(value);
    case 'shooting': return cleanShooting(value);
    case 'golf': return cleanGolf(value);
    case 'sprint': return cleanSprint(value);
  }
}
/** Success rate in tenths of a percent, as it is shown and compared. */
export const freeThrowRate = (made: number, shots: number): number => (shots ? Math.round(made * 1000 / shots) : 0);

/** Plays the inputs again and says what they are worth. A string is a refusal. */
export function judgeOlympic(sport: OlympicSport, inputs: readonly unknown[], seed: number): OlympicRecord | string {
  switch (sport) {
    case 'freethrow': {
      const shots = inputs as FreeThrowShotInput[], made = shots.filter(shot => simulateShot(shot).made).length, rate = freeThrowRate(made, shots.length);
      return { detail: { sport, made, shots: shots.length, rate }, complete: true, rank: shots.length ? { score: made, tie: rate } : null, playedMs: shots[shots.length - 1]?.t ?? 0 };
    }
    case 'curling': {
      const end = simulateEnd(inputs as StoneInput[]), sheet = end.throws[end.throws.length - 1]?.after ?? [];
      const gaps = sheet.map(stone => { const dx = stone.x, dy = stone.y - SHEET.tee; return Math.round(Math.sqrt(dx * dx + dy * dy) * 1000); });
      const gap = gaps.length ? Math.min(...gaps) : null;
      return { detail: { sport, points: end.total, gap, stones: inputs.length }, complete: inputs.length === CURLING_STONES,
        rank: { score: end.total, tie: gap === null ? UNFINISHED : 0 - gap }, playedMs: inputs.length * 2_000 };
    }
    case 'penalty': {
      const result = judgeOlympicShootout(inputs as Parameters<typeof judgeOlympicShootout>[0], seed);
      return { detail: { sport, goals: result.goals, kicks: inputs.length, cs: result.cs }, complete: result.complete,
        rank: inputs.length ? { score: result.goals, tie: result.complete ? 0 - result.cs : UNFINISHED } : null, playedMs: result.playedMs };
    }
    case 'bowling': {
      const result = judgeBowling(inputs as Parameters<typeof judgeBowling>[0], seed);
      if (result.used !== inputs.length) return '볼링 기록이 올바르지 않아요.';
      return { detail: { sport, points: result.points, strikes: result.strikes, spares: result.spares, frames: result.frames.map(({ throws, points }) => ({ throws, points })) },
        complete: result.complete, rank: { score: result.points, tie: 0 }, playedMs: result.playedMs };
    }
    case 'archery': {
      const result = judgeArchery(inputs as Parameters<typeof judgeArchery>[0], seed);
      return { detail: { sport, points: result.points, average: result.average, tens: result.tens, x10: result.x10, arrows: inputs.length }, complete: result.complete,
        rank: { score: result.points, tie: archeryTie(result.tens, result.x10, result.average) }, playedMs: result.playedMs };
    }
    case 'shooting': {
      const result = judgeShooting(inputs as Parameters<typeof judgeShooting>[0], seed);
      return { detail: { sport, tenths: result.tenths, cs: result.cs, tens: result.tens, shots: inputs.length }, complete: result.complete,
        rank: inputs.length ? { score: result.tenths, tie: result.complete ? 0 - result.cs : UNFINISHED } : null, playedMs: result.playedMs };
    }
    case 'golf': {
      // Resuming may read a previous version's locally stored shots without a club.
      const shots = cleanGolf(inputs);
      if (typeof shots === 'string') return shots;
      const result = judgeGolf(shots, seed);
      if (result.used !== inputs.length) return '골프 기록이 올바르지 않아요.';
      return { detail: { sport, strokes: result.strokes, holes: result.holes.map(hole => hole.strokes) }, complete: result.complete,
        rank: { score: 0 - result.strokes, tie: 0 }, playedMs: result.playedMs };
    }
    case 'sprint': {
      const result = judgeSprint(inputs as number[][], seed);
      return { detail: { sport, status: result.status, cs: result.cs, warnings: result.warnings, metres: result.metres }, complete: result.status !== 'short',
        rank: result.cs === null ? null : { score: 0 - result.cs, tie: 0 }, playedMs: result.playedMs };
    }
  }
}
/** The free throw's hoop stands still, as it did before 자유투 익스트림. */
export const OLYMPIC_FREETHROW_MS = FREETHROW_RULES.durationMs;
