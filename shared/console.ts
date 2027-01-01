import { liveValue } from './live';

/**
 * What the operator can change, field by field: the label and limits the screens show are the limits the
 * Worker checks. A field's `key` is a path in one of the live rule groups (shared/live.ts), so a saved
 * value needs no other wiring. The lists themselves are in console-games.ts, console-shop.ts and console-house.ts.
 */
/** The soonest a value can count: at once, from the next board on (a running one keeps its own), from tomorrow 0시,
 * or from the next Monday or first of a month (a ranking that is already running keeps its rewards). */
export type When = 'now' | 'board' | 'tomorrow' | 'week' | 'month';
interface Base {
  key: string;
  label: string;
  desc?: string;
  /** Shown only while another field has this value. */
  only?: readonly [key: string, value: unknown];
  /** Stays in the Worker and on the operator's screen; players never receive it. */
  secret?: true;
}
export interface NumberField extends Base {
  type: 'number';
  unit: string;
  min: number;
  max: number;
  step: number;
  /** Stored value = shown value × scale (seconds kept as milliseconds, percent as a share). */
  scale?: number;
  /** What an empty or zero value means, e.g. '제한 없음'. */
  zero?: string;
}
export interface SwitchField extends Base { type: 'switch' }
export interface ChoiceField extends Base { type: 'choice'; options: readonly (readonly [value: string, label: string])[] }
/** 'HH:MM:SS' or 'HH:MM', in ten-minute steps: the service's own clock runs every ten minutes. */
export interface TimeField extends Base { type: 'time'; min: string; max: string }
/** A whole hour, 0–23 (or 24 for an end). */
export interface HourField extends Base { type: 'hour'; min: number; max: number }
export interface StockField extends Base { type: 'stock' }
/** A KST day, 'YYYY-MM-DD'. */
export interface DateField extends Base { type: 'date' }
/** Words players read. More than one `rows` lets it have line breaks. */
export interface TextField extends Base { type: 'text'; max: number; rows?: number }
/** A table the screen draws on its own; `valid` says what is wrong with a value, `rows` reads it line by line. */
export interface TableField extends Base { type: 'table'; valid: (value: unknown) => string | null; rows: (value: unknown) => string[] }
export type Field = NumberField | SwitchField | ChoiceField | TimeField | HourField | StockField | DateField | TextField | TableField;
/** Two values on one line: points and gold, from and to. */
export interface Pair { label: string; desc?: string; pair: readonly [Field, Field]; only?: readonly [key: string, value: unknown] }
export interface Note { note: string; value: string; desc?: string }
export type Line = Field | Pair | Note;
type Read = (key: string) => unknown;
export interface Card {
  title: string;
  when: When;
  lines: readonly Line[];
  desc?: string;
  /** The key of the switch in the card's corner. Off hides the lines and shows `off`. */
  gate?: string;
  off?: string;
  /** Which phone tab the card belongs to. */
  tab?: '보상' | '시간' | '주가';
  /** The whole card at once: an end before a start, shares that do not add up. */
  check?: (read: Read) => string | null;
  /** What the values come to, said under them: the average pay, the chance of nothing. */
  tell?: (read: Read) => string;
  /** Takes the whole width of a PC's screen. */
  wide?: true;
}
export interface Subject {
  id: string;
  name: string;
  cards: readonly Card[];
  /** 설명 글: what players read about it. It has a screen of its own (src/admin/Texts.tsx). */
  texts?: Card;
}

export const num = (key: string, label: string, unit: string, min: number, max: number, rest: Partial<Omit<NumberField, 'type' | 'key' | 'label' | 'unit' | 'min' | 'max'>> = {}): NumberField =>
  ({ type: 'number', key, label, unit, min, max, step: 1, ...rest });
export const flag = (key: string, label: string, rest: Partial<Base> = {}): SwitchField => ({ type: 'switch', key, label, ...rest });
export const day = (key: string, label: string, rest: Partial<Base> = {}): DateField => ({ type: 'date', key, label, ...rest });
export const words = (key: string, label: string, max: number, rest: Partial<Omit<TextField, 'type' | 'key' | 'label' | 'max'>> = {}): TextField => ({ type: 'text', key, label, max, ...rest });
export const pick = (key: string, label: string, options: ChoiceField['options'], rest: Partial<Base> = {}): ChoiceField => ({ type: 'choice', key, label, options, ...rest });
export const clock = (key: string, label: string, min: string, max: string, rest: Partial<Base> = {}): TimeField => ({ type: 'time', key, label, min, max, ...rest });
export const hour = (key: string, label: string, min: number, max: number, rest: Partial<Base> = {}): HourField => ({ type: 'hour', key, label, min, max, ...rest });
/** Points move in halves, gold in whole coins. */
export const points = (key: string, label = '점수', max = 100): NumberField => num(key, label, '점', 0, max, { step: 0.5 });
export const gold = (key: string, label = '골드', step = 10, max = 100_000): NumberField => num(key, label, 'G', 0, max, { step });
export const prize = (label: string, scoreKey: string, goldKey: string, rest: { desc?: string; step?: number } = {}): Pair =>
  ({ label, desc: rest.desc, pair: [points(scoreKey, `${label} 점수`), gold(goldKey, `${label} 골드`, rest.step)] });
export const say = (note: string, value: string, desc?: string): Note => ({ note, value, desc });
export const TIE_OPTIONS = [['all', '모두 받기'], ['split', '나눠 받기']] as const;

export const isPair = (line: Line): line is Pair => 'pair' in line;
export const isNote = (line: Line): line is Note => 'note' in line;
export const fieldsOf = (card: Card): Field[] => [
  ...(card.gate ? [flag(card.gate, `${card.title} 켜기`)] : []),
  ...card.lines.flatMap(line => isPair(line) ? [...line.pair] : isNote(line) ? [] : [line]),
];

export const shownNumber = (field: NumberField, value: unknown) =>
  typeof value === 'number' ? Math.round(value / (field.scale ?? 1) * 1e6) / 1e6 : 0;
/** The value as the operator reads it in the save bar and the change history. */
export function fieldText(field: Field, value: unknown, stockName: (ticker: string) => string = ticker => ticker): string {
  switch (field.type) {
    case 'number': {
      const shown = shownNumber(field, value);
      return !shown && field.zero ? field.zero : `${shown.toLocaleString('ko-KR')}${field.unit}`;
    }
    case 'switch': return value ? '켜기' : '끄기';
    case 'choice': return field.options.find(([id]) => id === value)?.[1] ?? '고르지 않음';
    case 'time': return timeText(String(value));
    case 'hour': return `${value}시`;
    case 'stock': return value ? stockName(String(value)) : '고르지 않음';
    case 'date': return dayText(String(value));
    case 'text': return String(value).replaceAll('\n', ' / ');
    case 'table': return field.rows(value).join(', ') || '없음';
  }
}
/** A change in words. Of a table only the lines that differ. */
export function changeText(field: Field, from: unknown, to: unknown, stockName?: (ticker: string) => string): [from: string, to: string] {
  if (field.type !== 'table') return [fieldText(field, from, stockName), fieldText(field, to, stockName)];
  const a = field.rows(from), b = field.rows(to), only = (rows: string[], other: string[]) => rows.filter(row => !other.includes(row)).join(', ') || '없음';
  return [only(a, b), only(b, a)];
}
const dayText = (date: string) => `${Number(date.slice(0, 4))}년 ${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
export const isDay = (value: unknown): value is string => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
export function timeText(value: string): string {
  const [h, m] = value.split(':').map(Number);
  return `${h}시${m ? ` ${m}분` : ''}`;
}

/** Null when `value` fits the field. `before` lets a value that was saved before the limits stay as it is. */
export function fieldProblem(field: Field, value: unknown, before?: unknown): string | null {
  if (before !== undefined && JSON.stringify(value) === JSON.stringify(before)) return null;
  const bad = (why: string) => `${field.label}: ${why}`;
  switch (field.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return bad('숫자로 입력해 주세요.');
      const low = Math.min(field.min, field.max), high = Math.max(field.min, field.max), exact = value / (field.scale ?? 1);
      const range = `${low.toLocaleString('ko-KR')}~${high.toLocaleString('ko-KR')}${field.unit} 사이로 입력해 주세요.`;
      if (exact < low - 1e-9 || exact > high + 1e-9) return bad(range);
      // Typed gold may be any whole coin; points and percentages keep to their steps.
      const step = Math.min(field.step, 1), units = exact / step;
      return Math.abs(units - Math.round(units)) > 1e-6 ? bad(`${step} 단위로 입력해 주세요.`) : null;
    }
    case 'switch': return typeof value === 'boolean' ? null : bad('켜거나 꺼 주세요.');
    case 'choice': return field.options.some(([id]) => id === value) ? null : bad('목록에서 골라 주세요.');
    case 'time': return typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]0(:00)?$/.test(value) || value.length !== field.min.length ? bad('10분 단위로 골라 주세요.')
      : value < field.min || value > field.max ? bad(`${timeText(field.min)}부터 ${timeText(field.max)}까지 고를 수 있어요.`) : null;
    case 'hour': return typeof value === 'number' && Number.isInteger(value) && value >= field.min && value <= field.max ? null
      : bad(`${field.min}시부터 ${field.max}시까지 고를 수 있어요.`);
    case 'stock': return typeof value === 'string' && /^([A-Z]{4})?$/.test(value) ? null : bad('종목을 골라 주세요.');
    case 'date': return isDay(value) ? null : bad('날짜를 다시 골라 주세요.');
    case 'text': return typeof value !== 'string' || !value.trim() ? bad('글을 적어 주세요.') : value.length > field.max ? bad(`${field.max}자까지 적을 수 있어요.`)
      : (field.rows ? /[\u0000-\u0009\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value) ? bad('쓸 수 없는 글자가 있어요.') : null;
    case 'table': return field.valid(value);
  }
}

const DAY = 86_400_000, KST = 9 * 3_600_000;
export const nextMidnight = (now: number) => (Math.floor((now + KST) / DAY) + 1) * DAY - KST;
const midnightOf = (at: number) => Math.floor((at + KST) / DAY) * DAY - KST;
/** When a field's new value starts to count: as soon as it may, or at the day and time the operator chose. */
export function startsAt(when: When, now: number, wanted?: number | null): number {
  const day = when !== 'now' && when !== 'board', first = day ? nextMidnight(now) : now;
  let at = wanted == null ? first : Math.max(first, day ? midnightOf(wanted) : wanted);
  const off = (kst: Date) => when === 'week' ? kst.getUTCDay() !== 1 : when === 'month' && kst.getUTCDate() !== 1;
  while (off(new Date(at + KST))) at += DAY;
  return at;
}

export interface FieldPlace { field: Field; card: Card; subject: Subject }
export function indexFields(subjects: readonly Subject[]): Map<string, FieldPlace> {
  const map = new Map<string, FieldPlace>();
  for (const subject of subjects) for (const card of [...subject.cards, ...(subject.texts ? [subject.texts] : [])]) for (const field of fieldsOf(card)) map.set(field.key, { field, card, subject });
  return map;
}
/** The first thing wrong with a set of changes, or null. `read` gives the value in force when they start. */
export function changesProblem(places: Map<string, FieldPlace>, changes: Record<string, unknown>, read: Read): string | null {
  const cards = new Set<Card>();
  for (const [key, value] of Object.entries(changes)) {
    const place = places.get(key);
    if (!place) return '바꿀 수 없는 값이 들어 있어요. 화면을 새로고침해 주세요.';
    const problem = fieldProblem(place.field, value, read(key));
    if (problem) return problem;
    cards.add(place.card);
  }
  const merged: Read = key => Object.hasOwn(changes, key) ? changes[key] : read(key);
  for (const card of cards) {
    const problem = card.check?.(merged);
    if (problem) return problem;
  }
  return null;
}
export const readLive = (at: number): Read => key => liveValue(key, at);

/** The operator's own view of every value. */
export interface ConsoleState {
  serverTime: string;
  version: number;
  /** What each changeable value is when a change to it would start (now, or tomorrow 0시). */
  values: Record<string, unknown>;
  /** Changes that have been saved for later, soonest first. */
  planned: PlannedChange[];
  switches: Record<string, boolean>;
}
export interface PlannedChange { id: string; at: string; values: Record<string, unknown>; adminName: string }
export interface ConsoleSave {
  changes: Record<string, { from: unknown; to: unknown }>;
  /** ISO time; left out means as soon as each value allows. */
  at?: string | null;
  note?: string;
}
export interface ConsoleChange {
  id: string;
  target: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  adminName: string;
  note: string;
  effectiveFrom: string;
  createdAt: string;
  canceledAt: string | null;
}
export interface ConsoleHistory { changes: ConsoleChange[]; nextBefore: string | null }
