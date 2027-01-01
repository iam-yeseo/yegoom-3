import type { Line } from './case';
import { live } from './live';
import type { Episode } from './season';

/** Both entry points share episode ids. Only the server chooses the cast and judges answers. */
export type Progress = Partial<Record<Episode, { active: boolean; best: number | null }>>;
export const HINT_MS = 30_000;
/** What a player gets for the first time out of an episode. Guests get nothing. */
export const ESCAPE_RULES = live('escape', { firstScore: 0, firstGold: 0 });
export type Names = [string, string, string];
export interface EscapeRun {
  id: string;
  revision: number;
  started: number;
  finished: number | null;
  /** Time spent with the episode on the screen, up to this save. */
  played: number;
  name: string;
  hints: number;
  /** Chooses the puzzle layouts of this attempt. */
  seed: number;
  /** What has been found out so far: ids from `facts` in shared/case.ts. */
  known: string[];
  tips: Record<string, { lines: string[]; demo?: number[] }>;
}
export type EscapeAction =
  | { type: 'start'; name?: string }
  | { type: 'operate'; station: string; moves: number[] }
  | { type: 'advice'; station: string }
  | { type: 'show'; who: string; item: string };
export type EscapeCommand = EscapeAction | { type: 'clock' };
/** total is cumulative for this run. active is the delta for servers predating clock saves. */
export type EscapeRequest = EscapeCommand & { id: string | null; revision: number; active: number; total: number };
export interface EscapeScore {
  name: string;
  ms: number;
  hints: number;
  mine: boolean;
}
export interface EscapeState {
  progress: Progress;
  /** For tabs opened before the clock stopped for players who are away (2026-12-25). */
  now: number;
  names: Names;
  run: EscapeRun | null;
  top: EscapeScore[];
  best: { ms: number; rank: number } | null;
  /** False for an operator, whose clears never take a place on the board. */
  ranked: boolean;
  /** Scenes this run has earned, by fact id. */
  pages: Record<string, Line[]>;
  /** What was said back to an action that changed nothing. */
  reply?: Line[];
}
export const score = (run: EscapeRun) => run.played + run.hints * HINT_MS;
export function formatTime(ms: number) {
  const z = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return z(ms / 60000) + ':' + z(ms / 1000 % 60) + '.' + String(Math.floor(ms % 1000)).padStart(3, '0');
}
/** The clock shown while playing: whole seconds. Results and rankings use formatTime. */
export const formatClock = (ms: number) => formatTime(ms).split('.')[0]!;
export const guestName = /^[가-힣a-zA-Z0-9_]{1,12}$/;
