import { holidayName, isWeekend } from './holidays';
import { live, rulesAt } from './live';
import type { GameId, Inventory, PredictionRules } from './types';

/** A prediction game's rules without the switch, which is kept with every other game's (shared/game-switches.ts). */
export type PredictionSettings = Omit<PredictionRules, 'enabled'>;

export const ANNOUNCEMENT_RULES = { recentMs: 10 * 60_000, limit: 5, displayMs: 4000, lottoRanks: [1, 2, 3] as const } as const;

/** `mystery` (예굼탐정단): closed on 2026-12-25, in the serverless preview too. Nobody
 * sees it or can open its address, and /api/mystery answers 404. The code stays. */
export const FEATURES = { stock: true, mystery: false };
/** 예굼탐정단: each episode has a difficulty of 1 to 5 stars, and a player's first
 * clear of it pays `goldPerStar` for every star, once. Replays pay nothing and
 * are not put on the board. `released` says which episodes signed-in players
 * can start; the rest play only in the serverless preview. */
export const MYSTERY_RULES = {
  goldPerStar: 500, maxStars: 5, boardLimit: 50,
  stars: {
    ep01: 2, ep02: 2, ep03: 3, ep04: 3, ep05: 4, ep06: 5,
    ep07: 3, ep08: 3, ep09: 3, ep10: 4, ep11: 4, ep12: 5,
    ep13: 3, ep14: 3, ep15: 3, ep16: 4, ep17: 4, ep18: 5,
  } as Record<string, number>,
  /** An episode opens once its cover and four room pictures are in. */
  released: {
    ep01: true, ep02: true, ep03: true, ep04: true, ep05: true, ep06: true,
    ep07: true, ep08: true, ep09: true, ep10: true, ep11: true, ep12: true,
    ep13: true, ep14: true, ep15: true, ep16: true, ep17: true, ep18: true,
  } as Record<string, boolean>,
} as const;
export const mysteryStars = (episodeId: string): number => MYSTERY_RULES.stars[episodeId] ?? 0;
export const mysteryReleased = (episodeId: string): boolean => MYSTERY_RULES.released[episodeId] === true;
export const mysteryRewardGold = (episodeId: string): number => mysteryStars(episodeId) * MYSTERY_RULES.goldPerStar;
/** AI stock news (docs/plan-stock.md §8). Prices per million tokens for Claude
 * Opus 5.5 ($4 input, $20 output, $5 cache write, $0.20 cache read), checked
 * 2026-11-05 against the Claude API reference; when a server-side fallback model
 * answers, the higher Opus rates ($5/$25/$6.25/$0.50) are charged to be safe.
 * The daily cap keeps spending under the user's $1/day limit. */
export const AI_RULES = live('ai', {
  model: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000, timeoutMs: 120_000,
  dailyCapMicroUsd: 800_000,
  microUsdPerToken: { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  fallbackMicroUsdPerToken: { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  /** OpenAI alternative (the administrator picks the engine). gpt-6.1-sol: $2 input,
   * $10 output per million tokens; cached input is listed at $0.10–$0.20 by different
   * sources (checked 2026-11-05, secondary pricing pages), so the higher is charged.
   * Prompt caching is automatic; reasoning tokens are billed as output. */
  openai: { model: 'gpt-6.1-sol', reasoningEffort: 'medium', microUsdPerToken: { input: 2, output: 10, cacheWrite: 2, cacheRead: 0.2 } },
  providers: ['openai', 'anthropic'],
  headlineMax: 40, bodyMax: 200, commentMax: 120, recentHeadlines: 40,
  /** 08:50: the day's articles are written in this many parallel calls, then an editor call
   * rewrites the weak ones and fills in what is missing. An engine too expensive for that
   * within the daily cap (see `writeMorningNews`) writes everything in one call instead.
   * The editor reads every draft, so it gets longer: 2 + 4 minutes still end before 09:00. */
  morning: { batches: 3, maxTokens: 8000, editorTimeoutMs: 240_000 },
  /** Whale trades: anonymous news, no price effect, once an hour per person and stock. */
  whaleGold: 20_000, whaleShares: 100,
});
export const LAUNCH_GIFT = { date: '2026-11-02', lottoTickets: 5, speettoTickets: 5 } as const;

/** Every game closes at 23:50 KST each day (Catchmind, predictions, the shop
 * games, the claw and free throw). Whatever is still played, guessed or revealed
 * after that may show its result, but it never counts toward score or ranking:
 * the last ten minutes keep each day's ranking final before midnight. */
export const PLAY_RULES = { closeTime: '23:50:00', closedMessage: '오늘 게임은 밤 11시 50분에 마감했어요. 자정에 다시 열려요.' } as const;
/** When the given KST game day stops taking play and scores. */
export const playCloseAt = (date: string): number => Date.parse(`${date}T${PLAY_RULES.closeTime}+09:00`);
/** True from 23:50 to midnight KST. */
export const playClosed = (now: number): boolean =>
  new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(11, 19) >= PLAY_RULES.closeTime;
/** The play window at `now`: whether the 23:50 close is on, and the instant it
 * next flips (23:50 today, or the coming midnight). A screen that knows the
 * server's clock can close and reopen its inputs on time from this alone. */
export function playWindow(now: number): { closed: boolean; changesAt: string } {
  const date = new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const closed = playClosed(now);
  const changesAt = closed ? Date.parse(`${date}T00:00:00+09:00`) + 24 * 60 * 60 * 1000 : playCloseAt(date);
  return { closed, changesAt: new Date(changesAt).toISOString() };
}
/** A score belongs to its game day only if it was earned before that day closed. */
export const scoreCounts = (gameDate: string, earnedAt: number): boolean => earnedAt < playCloseAt(gameDate);

/** Who sets each prediction game's answer. What an operator can change is in PREDICTION_RULES. */
export const GAME_RULES = {
  wake: { title: '기상 시간 맞히기', author: 'min' },
  commute: { title: '출근 시간 맞히기', author: 'soeun' },
  offwork: { title: '퇴근 시간 맞히기', author: 'siwon' },
  luck: { title: '행운 점수 맞히기', author: 'yeseo' },
} as const satisfies Record<GameId, { title: string; author: string }>;
export const PREDICTION_IDS = Object.keys(GAME_RULES) as GameId[];

const commuteScores = [
  { maxDifference: 0, points: 30 }, { maxDifference: 15, points: 25 },
  { maxDifference: 30, points: 20 }, { maxDifference: 60, points: 15 },
  { maxDifference: 180, points: 10 }, { maxDifference: 300, points: 5 },
  { maxDifference: 600, points: 1 },
];
const predictionRules = (group: GameId, times: Pick<PredictionSettings, 'deadline' | 'revealTime'>, scoreTable: PredictionSettings['scoreTable']) =>
  live<PredictionSettings>(group, { ...times, scoreTable, participationGold: 100, placeScore: [0, 0, 0, 0], placeGold: [100, 0, 0, 0],
    minPlayers: 1, tie: 'all', placeWithin: 0 });
/** The rules of a round are those at 0시 of its day; its first prediction or answer writes them into the round. */
export const PREDICTION_RULES: Record<GameId, PredictionSettings> = {
  wake: predictionRules('wake', { deadline: '10:30:00', revealTime: null }, [
    { maxDifference: 0, points: 30 }, { maxDifference: 60, points: 25 },
    { maxDifference: 180, points: 20 }, { maxDifference: 600, points: 15 },
    { maxDifference: 1800, points: 10 }, { maxDifference: 3600, points: 5 },
    { maxDifference: 7200, points: 3 },
  ]),
  commute: predictionRules('commute', { deadline: '17:45:00', revealTime: '18:00:00' }, commuteScores),
  offwork: predictionRules('offwork', { deadline: '17:00:00', revealTime: null }, commuteScores),
  luck: predictionRules('luck', { deadline: '17:00:00', revealTime: '18:00:00' }, [
    { maxDifference: 0, points: 15 }, { maxDifference: 1, points: 12 },
    { maxDifference: 2, points: 10 }, { maxDifference: 3, points: 8 },
    { maxDifference: 4, points: 6 }, { maxDifference: 5, points: 4 },
    { maxDifference: 10, points: 2 }, { maxDifference: 15, points: 1 },
  ]),
};
/** How near the office (its place is never shown, worker/commute.ts) counts as having arrived. */
export const OFFICE_RULES = live('office', { radius: 150 });

/** Which days each game rests. `days` are the ones the operator added, `open` public holidays kept as ordinary days. */
const NEVER = { weekend: false, holiday: false, extra: false }, ALWAYS = { weekend: true, holiday: true, extra: true };
export const REST_RULES = live('rest', {
  days: [] as readonly { date: string; name: string }[], open: [] as readonly string[],
  games: {
    wake: ALWAYS, commute: ALWAYS, offwork: ALWAYS, luck: ALWAYS, snack: { weekend: true, holiday: false, extra: false },
    catchmind: NEVER, vault: NEVER, quiz: NEVER, bingo: NEVER, yacht: NEVER, toilet: NEVER,
    freethrow: NEVER, curling: NEVER, penalty: NEVER, subway: NEVER, claw: NEVER, escape: NEVER, bungeo: NEVER, 'yacht-single': NEVER,
    lotto: NEVER, speetto: NEVER, slot: NEVER, tag: NEVER, kuji: NEVER,
  },
});
export type RestGame = keyof typeof REST_RULES.games;
export const REST_GAMES = Object.keys(REST_RULES.games) as RestGame[];
export type RestReason = 'weekend' | 'holiday' | 'extra';
const midnight = (date: string) => Date.parse(`${date}T00:00:00+09:00`);
/** Why `game` rests on a day, by the rules at its 0시, or null when it is open. */
export function restReason(game: RestGame, date: string): RestReason | null {
  const { days, open, games } = rulesAt(REST_RULES, midnight(date)), rest = games[game];
  if (rest.extra && days.some(day => day.date === date)) return 'extra';
  if (rest.weekend && isWeekend(date)) return 'weekend';
  return rest.holiday && holidayName(date) && !open.includes(date) ? 'holiday' : null;
}
/** A weekend, a public holiday or a day the operator closed: what "쉬는 날" means where it is not about one game. */
export function isRestDay(date: string): boolean {
  const { days, open } = rulesAt(REST_RULES, midnight(date));
  return isWeekend(date) || days.some(day => day.date === date) || !!holidayName(date) && !open.includes(date);
}
/** 0시 of the next day `game` is open. A game that never opens again within a year gives the day after that. */
export function nextOpenAt(game: RestGame, date: string): number {
  let next = midnight(date) + 86_400_000;
  for (let day = 0; day < 366 && restReason(game, new Date(next + 9 * 3_600_000).toISOString().slice(0, 10)); day++) next += 86_400_000;
  return next;
}

/** KST whole hours at which each solo game opens: the first, then every so many. */
export interface SoloHours { startHour: number; intervalHours: number }
/** The hours of a day are those at its 0시. */
export const SOLO_HOURS = live('hours', {
  freethrow: { startHour: 0, intervalHours: 3 }, curling: { startHour: 1, intervalHours: 3 }, penalty: { startHour: 2, intervalHours: 3 },
  subway: { startHour: 0, intervalHours: 1 }, bungeo: { startHour: 0, intervalHours: 2 },
});
export type SoloGame = keyof typeof SOLO_HOURS;
export const SOLO_GAMES = Object.keys(SOLO_HOURS) as SoloGame[];

export const ATTENDANCE_RULES = live('attendance', {
  cycleLength: 7,
  /** Gold of day 1 to day 7. */
  gold: [100, 100, 100, 100, 100, 100, 500] as readonly number[],
  /** A missed day starts again from day 1, or carries on where it stopped. */
  miss: 'restart' as 'restart' | 'continue',
  /** Whether weekends and holidays can be attended. When not, they do not break the run either. */
  restDays: true,
  /** Attendance paid one lotto and one speetto ticket from 11/3 to 11/6; from
   * 11/7 the daily free items (DAILY_FREE) replace them. */
  ticketsFrom: '2026-11-03', ticketsUntil: '2026-11-07', lottoTickets: 1, speettoTickets: 1,
});
/** Every KST day each player may use this many of each item for free. Unused
 * ones are not carried over: the count starts again at midnight. */
export const DAILY_FREE = live('free', { lotto: 3, speetto: 3, slot: 3, tag: 3 });
export type DailyFreeKind = keyof typeof DAILY_FREE;
/** date is the server's KST attendance day (the local KST day in previews). */
export function attendanceTickets(date: string): Inventory {
  const active = date >= ATTENDANCE_RULES.ticketsFrom && date < ATTENDANCE_RULES.ticketsUntil;
  return { lottoTickets: active ? ATTENDANCE_RULES.lottoTickets : 0, speettoTickets: active ? ATTENDANCE_RULES.speettoTickets : 0, tagTickets: 0 };
}
export function attendanceRewardLabel(gold: number, date: string): string {
  const tickets = attendanceTickets(date);
  return `${gold}G${tickets.lottoTickets ? ` + 로또 ${tickets.lottoTickets}` : ''}${tickets.speettoTickets ? ` + 스피또 ${tickets.speettoTickets}` : ''}`;
}
/** The rules of one attendance day: whether it takes attendance at all, and the gold of each day of the cycle. */
export function attendancePayout(date: string): { open: boolean; cycle: readonly number[] } {
  const { restDays, gold } = rulesAt(ATTENDANCE_RULES, midnight(date));
  return { open: restDays || !isRestDay(date), cycle: gold };
}
/** The earliest day whose streak still goes on at `date`: the day before it that took attendance, or any day when a missed day is forgiven. */
export function attendanceSince(date: string): string {
  if (rulesAt(ATTENDANCE_RULES, midnight(date)).miss === 'continue') return '2000-01-01';
  const before = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
  let day = before(date);
  for (let i = 0; i < 60 && !attendancePayout(day).open; i++) day = before(day);
  return day;
}
export function attendanceCycleDay(streak: number): number {
  return ((streak - 1) % ATTENDANCE_RULES.cycleLength) + 1;
}
export function attendanceReward(streak: number): number {
  return ATTENDANCE_RULES.gold[attendanceCycleDay(streak) - 1]!;
}
/** What a reward is in words: "3점과 5G", "5G", or `none` when there is nothing. */
export const rewardText = (score: number, gold: number, none = '보상 없음', join = '과 '): string =>
  [score ? `${score}점` : '', gold ? `${gold.toLocaleString('ko-KR')}G` : ''].filter(Boolean).join(join) || none;
/** The rules something that began at `iso` keeps to its end. */
export const rulesFrom = <T extends object>(rules: T, iso: string | null | undefined): T => rulesAt(rules, iso ? Date.parse(iso) : Date.now());
/** Shares of a reward for places that `tied` people cover together: each takes the whole place, or all of them split the places they cover. */
export function placeReward(rewards: readonly number[], rank: number, tied: number, tie: 'all' | 'split', step = 1): number {
  if (tie === 'all' || tied < 2) return rewards[rank - 1] ?? 0;
  const sum = rewards.slice(rank - 1, rank - 1 + tied).reduce((total, value) => total + value, 0);
  return Math.floor(sum / tied / step) * step;
}
export const CATCHMIND_RULES = live('catchmind', {
  hintAfter: 5, endAfter: 10, score: 3, gold: 5,
  /** What the one who drew it gets when somebody guesses it. */
  painterScore: 0, painterGold: 0,
  pollIntervalMs: 5000, idlePollIntervalMs: 10000,
  skipAfterMs: 10 * 60 * 1000,
  maxImageBytes: 300 * 1024, maxAnswerLength: 80, maxWordLength: 20, galleryPageSize: 9,
  // A drawing's decoded size is bounded as well as its file size: a few hundred
  // kilobytes can encode an image that decodes to gigabytes. The canvas is
  // 680px and exports at 680, 544, 408 or 340px (DrawingCanvas), so one side of
  // 1,024px leaves room; 1,024 x 1,024 pixels decode to 4MiB of RGBA.
  canvasSide: 680, maxImageSide: 1024, maxImagePixels: 1024 * 1024,
});
/** Public claw economy only; grip settings and counters stay in the server DB. */
export const CLAW_RULES = live('claw', {
  /** One play costs one coin; coins are sold in these packs and never expire. */
  packs: [{ plays: 3, gold: 1000 }, { plays: 6, gold: 2000 }, { plays: 10, gold: 3000 }],
  dollScore: 1, dollGold: 10, clearScore: 5, clearGold: 300,
  playDurationMs: 6000, controlDurationMs: 10000, engine: 2,
});
/** What fills the claw machine. When a new machine is filled, each of its 30 places draws a
 * grade by `share` (ten-thousandths, 10,000 in all) and then one doll of that grade, all of
 * them alike. A grade changes neither the points and gold nor how a doll is gripped. */
export const DOLL_GRADES = live('dolls', {
  1: { name: '일반', share: 7500 }, 2: { name: '희귀', share: 2000 }, 3: { name: '영웅', share: 450 }, 4: { name: '전설', share: 50 },
});
export type DollGrade = keyof typeof DOLL_GRADES;
/** Free Throw Extreme (docs/plan-freethrow.md). Practice is unlimited and pays
 * nothing. An official set opens every setIntervalMs (KST 00·03·06·…·21시, like
 * the claw's coins) and lasts durationMs from the first ball picked up: every
 * ball released in that time counts, and each goal pays goalScore + goalGold
 * (30 goals are 15 points). The next ball is in the hand reloadMs after a
 * release; the server accepts releases at least minGapMs apart, which also
 * bounds how many balls a set can hold. A set started near the end of its slot
 * may finish within graceMs after it. engine is stored with each set; bump it
 * whenever shared/freethrow-physics.ts or these rules change outcomes.
 * Sets opened before the moving hoop keep their fixedEngine until expiry. */
export const FREETHROW_RULES = live('freethrow', {
  durationMs: 30_000, reloadMs: 300, minGapMs: 250,
  setIntervalMs: 3 * 60 * 60 * 1000, graceMs: 10 * 60 * 1000,
  goalScore: 0.5, goalGold: 5, engine: 4, fixedEngine: 2,
});
/** The most balls one set can hold. */
export const FREETHROW_MAX_SHOTS = Math.floor(FREETHROW_RULES.durationMs / FREETHROW_RULES.minGapMs) + 1;
export const freeThrowSlot = (now: number): number => Math.floor(now / FREETHROW_RULES.setIntervalMs);
export const freeThrowSlotStart = (slot: number): number => slot * FREETHROW_RULES.setIntervalMs;
export const freeThrowDeadline = (slot: number): number => (slot + 1) * FREETHROW_RULES.setIntervalMs + FREETHROW_RULES.graceMs;
/** Curling and the penalty shoot-out (docs/plan-curling.md, docs/plan-penalty.md).
 * Like the free throw, each opens one set every three hours, but an hour apart
 * so a new solo game opens every hour: free throw at KST 00·03·…·21시, curling
 * at 01·04·…·22시 and penalties at 02·05·…·23시. A set is `tries` throws or
 * kicks, recorded in one request. A penalty goal pays score + gold. A curling
 * stone pays gold when it lies in the house at the end, and points by how
 * close to the centre it lies (CURLING_ZONES in shared/curling-physics.ts). A set
 * started near the end of its slot may finish within graceMs after it. engine
 * is stored with each set; bump it whenever the game's shared engine changes
 * outcomes. */
export const ARCADE_RULES = live('arcade', {
  curling: { tries: 5, slotMs: 3 * 60 * 60 * 1000, offsetMs: 1 * 60 * 60 * 1000, graceMs: 10 * 60 * 1000, score: 1, gold: 10, engine: 2 },
  penalty: { tries: 10, slotMs: 3 * 60 * 60 * 1000, offsetMs: 2 * 60 * 60 * 1000, graceMs: 10 * 60 * 1000, score: 1, gold: 10, engine: 2 },
});
export type ArcadeGame = keyof typeof ARCADE_RULES;
export const ARCADE_GAMES = Object.keys(ARCADE_RULES) as ArcadeGame[];
export const isArcadeGame = (value: unknown): value is ArcadeGame => typeof value === 'string' && Object.hasOwn(ARCADE_RULES, value);
export const arcadeSlot = (game: ArcadeGame, now: number): number => Math.floor((now - ARCADE_RULES[game].offsetMs) / ARCADE_RULES[game].slotMs);
export const arcadeSlotStart = (game: ArcadeGame, slot: number): number => slot * ARCADE_RULES[game].slotMs + ARCADE_RULES[game].offsetMs;
export const arcadeDeadline = (game: ArcadeGame, slot: number): number => arcadeSlotStart(game, slot + 1) + ARCADE_RULES[game].graceMs;
/** Bingo (docs/plan-bingo.md): the leader names a topic and the winning line
 * count, words are made from it, and everyone fills a 5x5 board from them. */
export const BINGO_RULES = live('bingo', {
  size: 5, words: 50, items: 2, /** At least one full 5x5 board. */ wordLimits: [25, 100], lineChoices: [3, 5] as const,
  /** Points for the first three to finish, paid the moment each place is settled. */
  rankScores: [5, 3, 1] as const, rankGold: [0, 0, 0],
  minPlayers: 2,
  /** With fewer boards than this a game can be played, but nobody is paid for a place. */
  paidPlayers: 2,
  /** After this long another player may pass a waiting turn, start a filled game, or pass the lead. */
  skipAfterMs: 10 * 60 * 1000,
  maxTopicLength: 40, maxWordLength: 10,
  pollIntervalMs: 5000, idlePollIntervalMs: 10000,
  /** The word list is written by OpenAI (worker/bingo-ai.ts); the daily cap is shared with stock news. */
  ai: { reasoningEffort: 'low' as const, maxTokens: 4000, timeoutMs: 45_000 },
});
/** 야추다이스. A stalled turn keeps its dice and scorecard when another
 * participant takes the controls. Only the final standings pay ranking points. */
export const YACHT_RULES = live('yacht', {
  minPlayers: 2, dice: 5, rolls: 3, singleGold: 100,
  bonusThreshold: 63, bonus: 35, smallStraight: 15, largeStraight: 30, yacht: 50,
  rankScores: [5, 3, 1], rankGold: [0, 0, 0], paidPlayers: 2,
  /** Joint places: everyone takes the whole reward, or they share the places they cover. */
  tie: 'all' as 'all' | 'split',
  skipAfterMs: 10 * 60 * 1000,
  pollIntervalMs: 5000, idlePollIntervalMs: 10000,
});
/** 변기 폭파 (docs/plan-toilet.md): twice a day (오전 00:00–12:00, 오후 12:00–23:50
 * KST) every active player takes turns adding to the toilet until it bursts on
 * someone. A round has players × slotsPerPlayer pushes and bursts on exactly one
 * of them, each equally likely, so the chance climbs with every safe push and
 * every seat carries the same risk. The start rotates one seat each round. A
 * round still standing when its window ends counts for nothing. */
export const TOILET_RULES = live('toilet', {
  halves: [
    { half: 'am', label: '오전', start: '00:00:00', end: '12:00:00' },
    { half: 'pm', label: '오후', start: '12:00:00', end: PLAY_RULES.closeTime },
  ] as const,
  slotsPerPlayer: 10,
  minPlayers: 2,
  /** The one it bursts on loses these; everyone else in the round gains winScore. */
  loseScore: -10, winScore: 5, winGold: 0,
  /** Whether each half day opens a round. */
  open: { am: true, pm: true },
  /** After this long another player may push for a turn that is waiting. */
  skipAfterMs: 10 * 60 * 1000,
  /** The toilet looks nervous once this share of the round's pushes is used. */
  nervousShare: 0.5,
  pollIntervalMs: 5000, idlePollIntervalMs: 15000,
});
/** 금고 털기: two vaults a KST day, each open for `durationMs` from a secret whole
 * hour between `firstHour` and `lastHour`, at least `gapHours` apart. On
 * `bothPeakPercent` of days both start before `peakEndHour`; otherwise one does.
 * A vault holds a random `minBase`–`maxBase` plus what the last one left, up to
 * `maxCarry`. Leftovers roll over at most `maxCarries` times in a row: what is
 * still there after the third rollover is gone. Asking alone for more than the
 * vault holds costs `fine`. If the valid claims exceed the pot, every entrant
 * loses `failureFinePercent` of their available gold at settlement. */
export const VAULT_RULES = live('vault', {
  rounds: 2, minBase: 3_000, maxBase: 10_000, maxCarry: 30_000, maxCarries: 3, fine: 500, failureFinePercent: 10, maxAmount: 999_999_999,
  durationMs: 60 * 60_000, gapHours: 3, firstHour: 9, lastHour: 22, peakEndHour: 18, bothPeakPercent: 60,
});
/** 벼락퀴즈대회 (docs/plan-quiz.md). A day has `minRounds`–`maxRounds` questions
 * between `firstHour` and `lastHour`:00 KST, each open for `slotMs`. A round
 * starts on a ten-minute mark, because that is when the cron runs, with at
 * least one empty slot between two rounds. Prizes and points are drawn as
 * multiples of `unit` (2×3), so two or three winners always split them evenly.
 * An unclaimed prize rolls over without a limit; points never do. An answer may
 * land `graceMs` late, for the time it travels. */
export const QUIZ_RULES = live('quiz', {
  firstHour: 9, lastHour: 22, slotMs: 10 * 60_000, minRounds: 10, maxRounds: 20,
  unit: 6, minPrize: 60, maxPrize: 1_200, minScore: 6, maxScore: 18,
  solveMs: 20_000, graceMs: 2_000, options: 5,
  /** `carry`: an unclaimed prize waits for the next question. `split`: several winners share the gold evenly,
   * or the fastest take `shares` percent of it. `dayGold` caps one player's prize gold in a day; 0 is no cap. */
  carry: true, split: 'even' as 'even' | 'fast', shares: [50, 30, 20], dayGold: 0,
  /** The cron asks for `batch` questions whenever fewer than `lowWater` are
   * left, at most `dayMicroUsd` a day. That share leaves the day's cap in
   * AI_RULES to the stock news and the bingo words. */
  ai: { batch: 12, lowWater: 24, dayMicroUsd: 400_000, recent: 80, writeTokens: 14_000, checkTokens: 9_000 },
});
/** Santa's gift delivery, a limited Christmas event (docs/plan-santa.md). One run
 * of `houses` chimneys per KST half day (오전 00–12시, 오후 12–24시). Each gift in a
 * chimney pays hitScore, all of them adds perfectBonus, and finishing the run
 * (every house thrown at or passed) pays clearGold whatever the hits. A run
 * started near the end of its half day may finish within graceMs after it.
 * engine is stored with each run; bump it whenever shared/santa-engine.ts
 * changes outcomes. */
export const SANTA_RULES = {
  houses: 10, slotMs: 12 * 60 * 60 * 1000, graceMs: 10 * 60 * 1000,
  hitScore: 1, perfectBonus: 3, clearGold: 100, engine: 1,
  /** No new run starts from this moment (2026-12-26 00:00 KST). */
  endsAt: Date.parse('2026-12-26T00:00:00+09:00'),
  lastDay: '2026-12-25',
} as const;
const KST_OFFSET = 9 * 60 * 60 * 1000;
/** Half-day slots are aligned to KST midnight and noon, not to UTC. */
export const santaSlot = (now: number): number => Math.floor((now + KST_OFFSET) / SANTA_RULES.slotMs);
export const santaSlotStart = (slot: number): number => slot * SANTA_RULES.slotMs - KST_OFFSET;
export const santaDeadline = (slot: number): number => santaSlotStart(slot + 1) + SANTA_RULES.graceMs;
/** The event takes new runs until endsAt; it has no start date (it opens with the release). */
export const santaOpen = (now: number): boolean => now < SANTA_RULES.endsAt;
/** "오전" or "오후" for a slot. */
export const santaHalf = (slot: number): '오전' | '오후' => (slot % 2 === 0 ? '오전' : '오후');
/** Wait for the very last afternoon's submissions, then give everyone the same 72 hours. */
export const SANTA_LAST_START_CUTOFF = playCloseAt(SANTA_RULES.lastDay);
export const SANTA_RECAP_START = santaDeadline(santaSlot(SANTA_RULES.endsAt - 1));
export const SANTA_RECAP_END = SANTA_RECAP_START + 72 * 3_600_000;
export const santaPhase = (now: number) => now < SANTA_LAST_START_CUTOFF ? 'play'
  : now < SANTA_RECAP_START ? 'settling' : now < SANTA_RECAP_END ? 'recap' : 'ended';
/** 초속 0cm (docs/plan-subway.md): bring a subway train to rest on the stop mark
 * with the brake handle. One run every hour (KST 정각), no score: only gold, by
 * how far from the mark the train stands in whole centimetres (`tiers`, first
 * match wins). Anything further, or a train that ran through the station, pays
 * otherGold. A run started near the end of its hour may finish within graceMs
 * after it. engine is stored with each run; bump it whenever
 * shared/subway-engine.ts changes outcomes. */
export const SUBWAY_RULES = live('subway', {
  slotMs: 60 * 60 * 1000, graceMs: 10 * 60 * 1000,
  tiers: [
    { maxCm: 0, gold: 3000 }, { maxCm: 10, gold: 1500 }, { maxCm: 30, gold: 1000 },
    { maxCm: 100, gold: 500 }, { maxCm: 300, gold: 100 },
  ],
  otherGold: 50, engine: 1,
});
/** The best single run of the day in each solo game is paid the next morning. Nothing unless the operator sets it. */
export const DAY_BEST_RULES = live('best', {
  freethrow: { score: 0, gold: 0, minPlayers: 2 }, curling: { score: 0, gold: 0, minPlayers: 2 },
  penalty: { score: 0, gold: 0, minPlayers: 2 }, subway: { score: 0, gold: 0, minPlayers: 2 },
});
export type DayBestGame = keyof typeof DAY_BEST_RULES;
/** The last run of a day may end well after midnight, so the day is closed this long after it (KST 04:00). */
export const DAY_BEST_AFTER_MS = 4 * 3_600_000;
/** KST is a whole number of hours from UTC, so hour slots start on the KST hour. */
export const subwaySlot = (now: number): number => Math.floor(now / SUBWAY_RULES.slotMs);
export const subwaySlotStart = (slot: number): number => slot * SUBWAY_RULES.slotMs;
export const subwayDeadline = (slot: number): number => subwaySlotStart(slot + 1) + SUBWAY_RULES.graceMs;
/** Gold for a recorded run: `errorCm` is the signed distance from the stop mark. */
export function subwayGold(kind: 'stop' | 'late' | 'pass', errorCm: number, { tiers, otherGold } = rulesFrom(SUBWAY_RULES, null)): number {
  if (kind === 'pass') return otherGold;
  const off = Math.abs(errorCm);
  return tiers.find(tier => off <= tier.maxCm)?.gold ?? otherGold;
}
/** Shop prices, odds and rewards are shared by the Worker and every screen. */
/** Selling in general: `salePercent` off the price, the hours it is sold (to 23:50 means all day), and how many a
 * person and everybody can buy with gold in a day (0: no limit). shared/shop-rules.ts reads them. */
const SELLING = { salePercent: 0, sellFrom: '00:00' as string, sellUntil: '23:50' as string, totalMax: 0 };
const KUJI_GRADES = [
  { grade: 'A', count: 1, score: 10, gold: 100, lottoTickets: 0, speettoTickets: 0, tagTickets: 0 },
  { grade: 'B', count: 2, score: 5, gold: 50, lottoTickets: 0, speettoTickets: 0, tagTickets: 0 },
  { grade: 'C', count: 3, score: 3, gold: 30, lottoTickets: 0, speettoTickets: 0, tagTickets: 0 },
  { grade: 'D', count: 6, score: 1, gold: 10, lottoTickets: 0, speettoTickets: 0, tagTickets: 0 },
  { grade: 'E', count: 10, score: 0, gold: 0, lottoTickets: 3, speettoTickets: 0, tagTickets: 0 },
  { grade: 'F', count: 15, score: 0, gold: 0, lottoTickets: 1, speettoTickets: 0, tagTickets: 0 },
  { grade: 'G', count: 25, score: 0, gold: 0, lottoTickets: 0, speettoTickets: 3, tagTickets: 0 },
  { grade: 'H', count: 38, score: 0, gold: 0, lottoTickets: 0, speettoTickets: 1, tagTickets: 0 },
] as const;
export const KUJI_RULES = live('kuji', {
  price: 500, ...SELLING, dailyMax: 0, /** How many at once; 0: as many as are left. */ orderMax: 0, lastOneGold: 1000, lastOneScore: 0, historyLimit: 20, grades: KUJI_GRADES,
});
/** Boards for an occasion, with a name, a price and prizes of their own. On sale from `from` through `until`. */
export const KUJI_EVENT = live('kujiEvent', {
  on: false, name: '이벤트판' as string, from: '2027-01-01' as string, until: '2027-01-07' as string, boards: 1, price: 500, lastOneGold: 1000, lastOneScore: 0, grades: KUJI_GRADES,
});
export const MAX_TICKET_BATCH = 50;
export const LOTTO_RULES = live('lotto', {
  price: 500, ...SELLING, dailyMax: 0, maxNumber: 25, pickCount: 5, drawTime: '17:30:00' as string,
  prizes: { 5: 5000, 4: 3000, 3: 1000, 2: 500 },
});
/** When the numbers of a day are drawn. Selling for that draw ends at the same moment. */
export const lottoDrawAt = (date: string): number => Date.parse(`${date}T${rulesAt(LOTTO_RULES, midnight(date)).drawTime}+09:00`);
export const SHOP_HISTORY_DAYS = 7;
/** Nickname tags: buying draws one tag immediately (grades and phrases in shared/nickname-tags.ts). */
/** `welcomeTickets` is the one-off grant every active player received in
 * migration 0018; a draw spends a ticket first and only then gold. */
export const NICKNAME_TAG_RULES = live('tag', { price: 300, ...SELLING, dailyLimit: 5, welcomeTickets: 5,
  /** Percent of each grade; together 100. */ odds: { S: 5, A: 20, B: 30, C: 45 } });
/** Evolution: two of my tags with the same phrase. The one being evolved rises a
 * grade on success; the other (the material) is always spent on success and
 * half the time on failure. `chance` is the percent to reach each grade; every
 * grade step between the two tags adds `bonusPerStep`, up to `maxBonusSteps`.
 * The first `dailyFree` attempts of a KST day cost nothing, later ones `price`. */
export const TAG_EVOLUTION_RULES = live('evolve', {
  dailyFree: 3, price: 100, chance: { B: 30, A: 15, S: 5 }, bonusPerStep: 3, maxBonusSteps: 2, loseOnFailPercent: 50,
});
export const SLOT_RULES = live('slot', {
  price: 500, ...SELLING, dailyMax: 0, jackpotPercent: 7, jackpotPrize: 2000,
  /** Three of the same fruit. At 0 they never come up. */
  fruitPercent: 0, fruitPrize: 500,
  symbols: ['banana', 'apple', 'strawberry', 'grape', 'watermelon', 'chamoe', 'seven'],
  reels: 3, historyLimit: 20,
});
export const SPEETTO_RULES = live('speetto', {
  price: 300, ...SELLING, dailyMax: 0, winPercent: 10, prize: 1500,
  /** Two of the same character. At 0 a pair wins nothing. */
  pairPercent: 0, pairPrize: 300,
  characters: ['axolotl', 'drop', 'cat', 'bunny', 'bread', 'manta', 'moon', 'monkey'],
});
/** A ticket is paid by the prizes it was bought with (`boughtAt`), whatever they are at the draw. */
export function lottoPrize(matches: number, boughtAt: string | null = null): number {
  return rulesFrom(LOTTO_RULES, boughtAt).prizes[matches as keyof typeof LOTTO_RULES.prizes] ?? 0;
}
export function lottoRank(matches: number, boughtAt: string | null = null): number | null {
  return lottoPrize(matches, boughtAt) ? LOTTO_RULES.pickCount - matches + 1 : null;
}
/** Lab sizes are local previews. Only a released room can buy a priced level. */
export const ROOM_RULES: RoomRules = {
  lab: true,
  levels: [
    { tiles: 8, gold: 0 }, { tiles: 9, gold: null }, { tiles: 10, gold: null }, { tiles: 11, gold: null }, { tiles: 12, gold: null },
  ],
  dome: null,
};
export interface RoomLevel { tiles: number; gold: number | null }
export interface RoomRules {
  lab: boolean; levels: readonly RoomLevel[];
  /** What the glass case for a legendary doll costs once the game is released. null: not decided, and not on sale. */
  dome: number | null;
}
