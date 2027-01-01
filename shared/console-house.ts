import { type Subject } from './console';
import { holidayName, isWeekend } from './holidays';

type RestDay = { date: string; name: string };
const isDate = (value: unknown): value is string => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const dayName = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;

/** Settings that are not about one game. Each game's own 쉬는 날 switches are on its card (console-rest.ts). */
export const HOUSE_SUBJECTS: Subject[] = [
  { id: 'rest', name: '쉬는 날', cards: [
    { title: '달력', when: 'tomorrow', lines: [
      { type: 'table', key: 'rest.days', label: '직접 고른 쉬는 날', rows: value => (value as RestDay[]).map(day => `${dayName(day.date)} ${day.name}`),
        valid: value => !Array.isArray(value) || value.length > 100 ? '쉬는 날은 100일까지 고를 수 있어요.'
          : value.some(day => !day || !isDate(day.date) || typeof day.name !== 'string' || !day.name.trim() || day.name.length > 20) ? '쉬는 날의 이름을 20자 안으로 적어 주세요.'
          : new Set(value.map(day => day.date)).size !== value.length ? '같은 날을 두 번 고를 수 없어요.' : null },
      { type: 'table', key: 'rest.open', label: '공휴일에도 여는 날', rows: value => (value as string[]).map(date => `${dayName(date)} ${holidayName(date) ?? ''}`.trim()),
        valid: value => !Array.isArray(value) || value.length > 100 || value.some(date => !isDate(date) || !holidayName(date) || isWeekend(date)) || new Set(value).size !== value.length ? '공휴일을 다시 골라 주세요.' : null },
    ] },
  ] },
];
