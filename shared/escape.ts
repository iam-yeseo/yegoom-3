/** Both entry points share episode IDs. Only the server chooses the cast and judges answers. */
export const episodes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type Episode = typeof episodes[number];
export type Adventure = 2 | 3 | 4;
export type Original = 1 | Adventure;
export const chapterNumber = (id: Episode) => String(id).padStart(2,'0');
export const grades = ['아주 쉬움','쉬움','보통','어려움','아주 어려움'] as const;
export const grade = (id: Episode) => Math.floor((id-1)/2);
export type Workshop = {
  seed: number;
  completed: string[];
  tips: Record<string, { lines: string[]; demo?: number[] }>;
};
export type Progress = Partial<Record<Episode, { active: boolean; best: number | null }>>;
export const HINT_MS = 30_000;
export const phases = ['chest', 'gate', 'press', 'clock', 'stamp', 'exit', 'done'] as const;
export type Phase = typeof phases[number];
export const finalClueAvailable = (episode: Episode, phase: Phase) =>
  phase === 'exit' || phase === 'done' || (episode === 1 && phase === 'stamp');
export type Clue = 'desk' | 'post' | 'slip' | 'parcels' | 'atlas' | 'plane' | 'scope';
export type Names = [string, string, string];
export interface EscapeRun {
  workshop?: Workshop;
  id: string;
  revision: number;
  started: number;
  finished: number | null;
  phase: Phase;
  found: Clue[];
  hints: number;
  tips: string[];
  name: string;
}
export type EscapeAction =
  | { type: 'start'; name?: string; season?: 1 }
  | { type: 'operate'; station: string; moves: number[] }
  | { type: 'advice'; station: string }
  | { type: 'show'; who: string; item: string }
  | { type: 'find'; clue: Clue }
  | { type: 'hint' }
  | { type: 'solve'; answer: string };
export interface EscapeScore {
  name: string;
  ms: number;
  hints: number;
  mine: boolean;
}
export interface EscapeState {
  /** Highest episode available to this arcade account. Absent for free selection and admin browsing. */
  unlockedThrough?: Episode;
  progress: Progress;
  now: number;
  names: Names;
  run: EscapeRun | null;
  top: EscapeScore[];
  best: { ms: number; rank: number } | null;
  canPlay: boolean;
  /** This account may open the season that is still being built. */
  preview?: boolean;
}
export const elapsed = (run: EscapeRun, now: number) => Math.max(0, (run.finished ?? now) - run.started);
export const score = (run: EscapeRun, now: number) => elapsed(run, now) + run.hints * HINT_MS;
export function formatTime(ms: number) {
  const z = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return z(ms / 60000) + ':' + z(ms / 1000 % 60) + '.' + String(Math.floor(ms % 1000)).padStart(3, '0');
}
/** The clock shown while playing: whole seconds. Results and rankings use formatTime. */
export const formatClock = (ms: number) => formatTime(ms).split('.')[0]!;
export const guestName = /^[가-힣a-zA-Z0-9_]{1,12}$/;
