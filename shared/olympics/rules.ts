import type { NicknameTagGrade } from '../nickname-tags';

/** 제1회 예굼 올림픽 (docs/plan-olympics.md). Ten days, eight sports a day,
 * each played once in the morning and once in the afternoon. The better of the
 * two counts, and every day at 22:00 KST the medals of all eight are given. */
export const OLYMPIC_SPORTS = ['freethrow', 'curling', 'penalty', 'bowling', 'archery', 'shooting', 'golf', 'sprint'] as const;
export type OlympicSport = typeof OLYMPIC_SPORTS[number];
export const isOlympicSport = (value: unknown): value is OlympicSport => typeof value === 'string' && (OLYMPIC_SPORTS as readonly string[]).includes(value);
export type OlympicHalf = 'am' | 'pm';
export const isOlympicHalf = (value: unknown): value is OlympicHalf => value === 'am' || value === 'pm';

export const OLYMPICS = {
  edition: 1, title: '제1회 예굼 올림픽',
  dates: [
    '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05',
    '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10',
  ],
  noon: '12:00:00', ceremony: '22:00:00',
  /** Every recorded input is judged again by the engine it was played with. Bump
   * this when an engine changes an outcome: a set started before is refused. */
  engine: 9,
  /** 1st to 4th of one sport on one day. */
  medalPoints: [4, 3, 2, 1], medalGold: [1_000, 500, 300, 100],
  /** 1st to 4th of the whole event. */
  finalGold: [50_000, 30_000, 10_000, 5_000],
  /** The home card stays up this long after the last ceremony. */
  afterglowMs: 24 * 60 * 60 * 1000,
} as const;
export const OLYMPIC_DAY_MAX = OLYMPIC_SPORTS.length * OLYMPICS.medalPoints[0];
/** Tags given for the final places. They are not in TAG_TEXTS, so no draw or
 * evolution can make one, and they cannot be spent or thrown away. */
export const OLYMPIC_TAGS: readonly { grade: NicknameTagGrade; text: string }[] = [
  { grade: 'S', text: '우승자' }, { grade: 'A', text: '콩콩이' }, { grade: 'B', text: '삼삼한' }, { grade: 'C', text: '노력한' },
];
/** An award row in nickname_tags: its date is not a day, so it never counts as a draw. */
export const OLYMPIC_TAG_PAYMENT = 'olympics';

export const HALF_NAME: Record<OlympicHalf, string> = { am: '오전', pm: '오후' };
export const SPORT_NAME: Record<OlympicSport, string> = {
  freethrow: '자유투', curling: '컬링', penalty: '승부차기', bowling: '볼링', archery: '양궁', shooting: '사격', golf: '골프', sprint: '100m 달리기',
};
/** Leaving ends these with the record so far; the others wait where they were
 * left until their session is over. */
export const RESUMABLE: Record<OlympicSport, boolean> = {
  freethrow: false, curling: true, penalty: false, bowling: true, archery: true, shooting: false, golf: true, sprint: false,
};
/** Roughly how long one game takes, for the warning before a late start. */
export const SPORT_MINUTES: Record<OlympicSport, number> = {
  freethrow: 1, curling: 2, penalty: 3, bowling: 4, archery: 3, shooting: 3, golf: 5, sprint: 1,
};

const at = (date: string, time: string) => Date.parse(`${date}T${time}+09:00`);
const kst = (now: number) => new Date(now + 9 * 60 * 60 * 1000).toISOString();
const DAY_MS = 24 * 60 * 60 * 1000;
export const OLYMPIC_START = at(OLYMPICS.dates[0], '00:00:00');
export const OLYMPIC_LAST_DATE: string = OLYMPICS.dates[OLYMPICS.dates.length - 1]!;
export const OLYMPIC_END = at(OLYMPIC_LAST_DATE, OLYMPICS.ceremony);
export const isOlympicDate = (value: unknown): value is string => typeof value === 'string' && (OLYMPICS.dates as readonly string[]).includes(value);
/** When that day's medals are given, which is also when its afternoon closes. */
export const ceremonyAt = (date: string): number => at(date, OLYMPICS.ceremony);
export const noonOf = (date: string): number => at(date, OLYMPICS.noon);
/** A morning game may run past noon, but no game outlives its day. */
export const sessionOpens = (date: string, half: OlympicHalf): number => half === 'am' ? at(date, '00:00:00') : noonOf(date);
/** The last moment a game of this session may be started or taken up again. */
export const sessionCloses = (date: string, half: OlympicHalf): number => half === 'am' ? noonOf(date) : ceremonyAt(date);

/** before: not open yet · play: a session is on · ceremony: tonight's medals are
 * out and the next day has not begun · ended: the event is over. */
export type OlympicPhase = 'before' | 'play' | 'ceremony' | 'ended';
export interface OlympicMoment {
  phase: OlympicPhase;
  /** The event day (also on its evening), or null before and after it. */
  date: string | null;
  /** One-based day number, or 0 outside the event. */
  day: number;
  half: OlympicHalf | null;
  /** When the phase or the session next changes; null once it is all over. */
  changesAt: number | null;
}
export function olympicMoment(now: number): OlympicMoment {
  if (now < OLYMPIC_START) return { phase: 'before', date: null, day: 0, half: null, changesAt: OLYMPIC_START };
  if (now >= OLYMPIC_END) return { phase: 'ended', date: null, day: 0, half: null, changesAt: null };
  const date = kst(now).slice(0, 10), day = (OLYMPICS.dates as readonly string[]).indexOf(date) + 1;
  if (now >= ceremonyAt(date)) return { phase: 'ceremony', date, day, half: null, changesAt: at(date, '00:00:00') + DAY_MS };
  const half = now < noonOf(date) ? 'am' : 'pm';
  return { phase: 'play', date, day, half, changesAt: sessionCloses(date, half) };
}
/** Event days whose ceremony time has come, oldest first. */
export const ceremoniesDue = (now: number): string[] => OLYMPICS.dates.filter(date => now >= ceremonyAt(date));
/** The conditions of one session (wind, targets, keepers): the same for everyone. */
export const sessionSeed = (date: string, half: OlympicHalf, sport: OlympicSport): string => `${date}:${half}:${sport}`;

export const medalPoints = (place: number): number => OLYMPICS.medalPoints[place - 1] ?? 0;
export const medalGold = (place: number): number => OLYMPICS.medalGold[place - 1] ?? 0;
export const finalGold = (place: number): number => OLYMPICS.finalGold[place - 1] ?? 0;
export const MEDAL_NAME: readonly string[] = ['금메달', '은메달', '동메달'];

/** A record that can be ranked: more is better in both, and `tie` only decides between equal scores. */
export interface RankedRecord { score: number; tie: number }
export const compareRecords = (left: RankedRecord, right: RankedRecord): number => right.score - left.score || right.tie - left.tie;
/** Places with shared ranks: two firsts are followed by a third. */
export function placesOf<T>(rows: readonly T[], compare: (left: T, right: T) => number): (T & { place: number })[] {
  const sorted = [...rows].sort(compare);
  let place = 0;
  return sorted.map((row, index) => {
    if (!index || compare(sorted[index - 1]!, row) !== 0) place = index + 1;
    return { ...row, place };
  });
}
export interface MedalTally { points: number; gold: number; silver: number; bronze: number }
/** 승점 합계, then gold, silver and bronze medals. Equal after that is shared. */
export const compareTallies = (left: MedalTally, right: MedalTally): number =>
  right.points - left.points || right.gold - left.gold || right.silver - left.silver || right.bronze - left.bronze;
