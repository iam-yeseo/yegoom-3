import type { OlympicDetail } from './judge';
import type { MedalTally, OlympicHalf, OlympicMoment, OlympicSport } from './rules';

/** One of my games today. */
export interface OlympicAttempt {
  id: string; requestId: string;
  sport: OlympicSport; half: OlympicHalf; date: string;
  /** The inputs saved so far: a game left halfway goes on from them. */
  inputs: unknown[];
  finished: boolean; finishedAt: string | null;
  detail: OlympicDetail | null;
}
export interface OlympicEntry {
  userId: string;
  /** Sports finished today, by session. What they scored stays hidden until 22:00. */
  am: OlympicSport[]; pm: OlympicSport[];
}
export interface OlympicStanding extends MedalTally { userId: string; place: number }
export interface OlympicFinal extends OlympicStanding { reward: number; tag: string | null }
export interface OlympicsSummary extends OlympicMoment {
  serverNow: number;
  isAdmin: boolean;
  /** Sports I can still play in the session that is on. */
  left: number;
  /** My medals and gold of the last ceremony, on its own evening; else null. */
  tonight: { date: string; gold: number; silver: number; bronze: number; reward: number } | null;
  /** Who came first, once the event is over (more than one when shared). */
  champions: string[];
}
export interface OlympicsState extends OlympicsSummary {
  mine: OlympicAttempt[];
  entries: OlympicEntry[];
  /** Medal table up to the last ceremony. */
  standings: OlympicStanding[];
  /** Dates whose medals have been given, oldest first. */
  settled: string[];
  /** Points each player took on each settled date. */
  daily: { date: string; userId: string; points: number }[];
  finals: OlympicFinal[] | null;
}
export interface OlympicRow {
  userId: string; place: number; points: number; gold: number;
  half: OlympicHalf; detail: OlympicDetail;
}
export interface OlympicDayResult { date: string; sports: { sport: OlympicSport; rows: OlympicRow[] }[] }
export interface OlympicStartInput { sport: OlympicSport; requestId: string; expectedUserId: string; expectedEngine: number; date: string; half: OlympicHalf }
export interface OlympicStartResponse { state: OlympicsState; attempt: OlympicAttempt }
export interface OlympicFinishResponse { state: OlympicsState; attempt: OlympicAttempt; replayed: boolean }
