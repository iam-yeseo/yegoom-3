import { SWITCHES } from './game-switches';
import { live } from './live';
import { attach } from './words';

/**
 * 이벤트: for a while the games pay more, the shop sells for less or gives more free uses. The whole list is one
 * setting (`event.list`), so it is saved, checked and kept in the history like any other, and when an event ends
 * everything is as it was without anybody changing it back.
 *
 * More gold or score is paid by the database itself (migration 0076): a reward's ledger row brings a second row,
 * '<이벤트 이름> 보너스', so no game has to know about events.
 */
export type EventKind = 'gold' | 'score' | 'sale' | 'free';
export interface GameEvent {
  id: string; name: string; kind: EventKind;
  /** Epoch milliseconds: from the first one, until just before the second. */
  from: number; until: number;
  /** 'all', a game, 'attendance' (gold only) or a product of the shop. */
  target: string;
  /** How many times as much, how many percent off, or how many more free uses a day. */
  amount: number;
  /** The most one person is paid on top in a day, 0 for no limit. Gold and score events only. */
  cap: number;
  /** A post from the moment it starts, and a notification on its last day. */
  notice: boolean; remind: boolean;
}
export const EVENTS = live('event', { list: [] as GameEvent[] });

const DAY = 86_400_000, KST = 9 * 3_600_000;
/** Ledger references that are a reward of a game, by how they start. Prizes of tickets, trades, ranking rewards,
 * achievements and what an operator gives are left out. The same list is in the database (migration 0076). */
export const REWARD_SOURCES: readonly (readonly [prefix: string, target: string])[] = [
  ...(['wake', 'commute', 'offwork', 'luck'] as const).flatMap(game => [`predict:${game}:`, `score:${game}:`, `first:${game}:`].map(prefix => [prefix, game] as const)),
  ...(['catchmind', 'vault', 'quiz', 'snack', 'bingo', 'yacht', 'yacht-single', 'toilet', 'freethrow', 'curling', 'penalty', 'subway', 'claw', 'escape', 'attendance'] as const).map(game => [`${game}:`, game] as const),
];
export const ALL = 'all';
const PAYING = [...new Set(REWARD_SOURCES.map(([, target]) => target))];
/** Games whose rewards never hold any score. */
const GOLD_ONLY = ['attendance', 'subway', 'yacht-single'];
const SHOP = ['speetto', 'lotto', 'slot', 'tag', 'kuji'];
export const EVENT_TARGETS: Record<EventKind, readonly string[]> = {
  gold: [ALL, ...PAYING], score: [ALL, ...PAYING.filter(target => !GOLD_ONLY.includes(target))], sale: [ALL, ...SHOP], free: [ALL, ...SHOP.filter(kind => kind !== 'kuji')],
};
export function targetName(kind: EventKind, target: string): string {
  if (target === ALL) return kind === 'sale' ? '상점 모두' : kind === 'free' ? '모든 이용권' : '모든 게임';
  return target === 'attendance' ? '출석체크' : SWITCHES.find(item => item.id === target)?.name.replace(' 뽑기', '') ?? target;
}
export const KIND_NAMES: Record<EventKind, string> = { gold: '골드 배수', score: '점수 배수', sale: '상점 할인', free: '무료 이용' };
export const EVENT_AMOUNTS: Record<EventKind, { label: string; unit: string; min: number; max: number; step: number; start: number }> = {
  gold: { label: '몇 배로', unit: '배', min: 1.1, max: 5, step: .1, start: 1.5 },
  score: { label: '몇 배로', unit: '배', min: 1.5, max: 5, step: .5, start: 2 },
  sale: { label: '얼마나 할인', unit: '%', min: 5, max: 90, step: 5, start: 20 },
  free: { label: '하루에 더', unit: '번', min: 1, max: 20, step: 1, start: 2 },
};
export const EVENT_RULES = { nameMax: 20, count: 30, daysMax: 60, /** Ended events stay in the list this long, to be made again. */ keepDays: 120 } as const;

/** An event's own day ends at 0시, so a multiplier that ends 'on the 9th' counts until the 9th is over. */
export const isOn = (event: GameEvent, now: number) => event.from <= now && now < event.until;
export const activeEvents = (now: number): GameEvent[] => EVENTS.list.filter(event => isOn(event, now));
const counts = (event: GameEvent, kind: EventKind, target: string) => event.kind === kind && (event.target === ALL || event.target === target);
/** Percent off a product at `now` because of an event. */
export const eventSale = (product: string, now: number, list: readonly GameEvent[] = EVENTS.list): number =>
  Math.max(0, ...list.filter(event => counts(event, 'sale', product) && isOn(event, now)).map(event => event.amount));
/** More free uses on a KST day. These events begin and end at 0시, so a day is never cut. */
export const eventFree = (product: string, midnight: number): number =>
  Math.max(0, ...EVENTS.list.filter(event => counts(event, 'free', product) && event.from <= midnight && midnight < event.until).map(event => event.amount));

const kst = (at: number) => new Date(at + KST);
const dayName = (at: number) => `${kst(at).getUTCMonth() + 1}월 ${kst(at).getUTCDate()}일`;
const moment = (at: number) => { const date = kst(at), minutes = date.getUTCMinutes(); return `${dayName(at)} ${date.getUTCHours()}시${minutes ? ` ${minutes}분` : ''}`; };
const atMidnight = (at: number) => (at + KST) % DAY === 0;
/** '2월 6일부터 2월 9일까지', with the hours when it does not run from 0시 to 0시. */
export function eventPeriod({ from, until }: Pick<GameEvent, 'from' | 'until'>): string {
  const last = atMidnight(until) ? dayName(until - 1) : moment(until), first = atMidnight(from) ? dayName(from) : moment(from);
  return first === last ? `${first} 하루 동안` : `${first}부터 ${last}까지`;
}
/** What it does, in a sentence. */
export function eventEffect({ kind, target, amount }: Pick<GameEvent, 'kind' | 'target' | 'amount'>): string {
  const where = target === ALL ? '' : targetName(kind, target);
  switch (kind) {
    case 'gold': return where ? `${where}에서 골드를 ${amount}배로 받아요.` : `게임에서 골드를 ${amount}배로 받아요.`;
    case 'score': return where ? `${where}에서 점수를 ${amount}배로 받아요.` : `게임에서 점수를 ${amount}배로 받아요.`;
    case 'sale': return `${attach(where || '상점의 모든 상품', '를')} ${amount}% 할인해요.`;
    case 'free': return where ? `${attach(where, '를')} 날마다 ${amount}번 더 무료로 즐겨요.` : `스피또, 로또, 슬롯머신, 별명 태그를 날마다 ${amount}번씩 더 무료로 즐겨요.`;
  }
}
export const eventCap = ({ kind, cap }: Pick<GameEvent, 'kind' | 'cap'>): string | null =>
  cap > 0 && (kind === 'gold' || kind === 'score') ? `한 사람이 하루에 ${cap.toLocaleString('ko-KR')}${kind === 'gold' ? 'G' : '점'}까지 더 받을 수 있어요.` : null;
export const eventText = (event: GameEvent): string => `${eventPeriod(event)} ${eventEffect(event)}`;

/** When everybody is told that it is about to end: at noon on the day before its last day, or on the last day when it is that short. */
export function eventReminder(event: Pick<GameEvent, 'from' | 'until' | 'name' | 'remind'>): { at: number; title: string } | null {
  if (!event.remind) return null;
  const noon = Math.floor((event.until - 1 + KST) / DAY) * DAY - KST + DAY / 2;
  const title = (when: string) => `${when} 끝나요: ${event.name}`;
  return noon - DAY >= event.from ? { at: noon - DAY, title: title('내일') } : noon >= event.from && noon < event.until ? { at: noon, title: title('오늘') } : null;
}

const overlap = (a: GameEvent, b: GameEvent) => a.kind === b.kind && a.from < b.until && b.from < a.until
  && (a.target === b.target || (a.target === ALL && b.target !== 'attendance') || (b.target === ALL && a.target !== 'attendance'));
/** What is wrong with a list, or null. */
export function eventsProblem(value: unknown): string | null {
  if (!Array.isArray(value) || value.length > EVENT_RULES.count) return `이벤트는 ${EVENT_RULES.count}개까지 둘 수 있어요.`;
  const list = value as GameEvent[];
  for (const event of list) {
    if (!event || typeof event !== 'object' || !/^[\w-]{8,64}$/.test(String(event.id)) || !(event.kind in EVENT_TARGETS) || typeof event.notice !== 'boolean' || typeof event.remind !== 'boolean') return '이벤트를 다시 확인해 주세요.';
    if (typeof event.name !== 'string' || !event.name.trim() || event.name !== event.name.trim() || event.name.length > EVENT_RULES.nameMax || /[\u0000-\u001f\u007f]/.test(event.name)) return `이벤트 이름은 1~${EVENT_RULES.nameMax}자로 적어 주세요.`;
    const { min, max, step, unit } = EVENT_AMOUNTS[event.kind], name = `‘${event.name}’`;
    if (![event.from, event.until].every(at => Number.isInteger(at) && at % 600_000 === 0)) return `${name}: 시각은 10분 단위로 골라 주세요.`;
    if (event.until <= event.from) return `${name}: 끝나는 때가 시작하는 때보다 늦어야 해요.`;
    if (event.until - event.from > EVENT_RULES.daysMax * DAY) return `${name}: 이벤트는 ${EVENT_RULES.daysMax}일까지 열 수 있어요.`;
    if (event.kind === 'free' && !(atMidnight(event.from) && atMidnight(event.until))) return `${name}: 무료 이용은 하루 단위로 열 수 있어요.`;
    if (!EVENT_TARGETS[event.kind].includes(event.target)) return `${name}: 대상을 다시 골라 주세요.`;
    if (typeof event.amount !== 'number' || event.amount < min || event.amount > max || Math.abs(event.amount / step - Math.round(event.amount / step)) > 1e-6) return `${name}: ${min}~${max}${unit} 사이로 골라 주세요.`;
    const capMax = event.kind === 'gold' ? 1_000_000 : event.kind === 'score' ? 1000 : 0;
    if (typeof event.cap !== 'number' || event.cap < 0 || event.cap > capMax || !Number.isInteger(event.cap * (event.kind === 'score' ? 2 : 1))) return `${name}: 하루 한도를 다시 확인해 주세요.`;
  }
  if (new Set(list.map(event => event.id)).size !== list.length) return '이벤트를 다시 확인해 주세요.';
  for (const [at, a] of list.entries()) for (const b of list.slice(at + 1)) if (overlap(a, b)) return `‘${a.name}’와 ‘${b.name}’의 기간이 겹쳐요. 같은 대상에는 같은 종류의 이벤트를 하나씩만 열 수 있어요.`;
  return null;
}
export const eventLine = (event: GameEvent): string => `${event.name}(${KIND_NAMES[event.kind]}, ${targetName(event.kind, event.target)} ${event.amount}${EVENT_AMOUNTS[event.kind].unit}, ${eventPeriod(event)})`;
