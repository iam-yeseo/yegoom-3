import { flag, gold, isDay, num, pick, say, type Card, type Subject } from './console';
import type { RewardPeriod } from './ranking-rewards';
import { saleProblem } from './console-shop';
import { eventLine, eventsProblem, type GameEvent } from './events';
import { STOCKS } from './stocks';
import { holidayName, isWeekend } from './holidays';

type RestDay = { date: string; name: string };
const dayName = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;

const ranking = (period: RewardPeriod, name: string, days: number): Card => ({ title: `${name} 랭킹 보상`, when: period, desc: `${name} 점수에 배수를 곱한 골드를 받아요. 점수가 적어도 최소 골드는 받아요.`, lines: [
  ...[1, 2, 3, 4].map(place => ({ label: `${place}등`, pair: [num(`rank.${period}.multipliers.${place - 1}`, `${place}등 배수`, '배', 0, 50, { step: 0.5 }), gold(`rank.${period}.minimums.${place - 1}`, `${place}등 최소`, 50)] as const })),
  { label: '5등부터', pair: [num(`rank.${period}.others.multiplier`, '5등부터 배수', '배', 0, 50, { step: 0.5 }), gold(`rank.${period}.others.minimum`, '5등부터 최소', 50)] },
  pick(`rank.${period}.tie`, '공동 순위', [['all', '모두 받기'], ['split', '나눠 받기']]),
  num(`rank.${period}.minDays`, '점수를 얻은 날', '일 이상', 0, days, { zero: '조건 없음' }), num(`rank.${period}.minScore`, '모은 점수', '점 이상', 0, 1000, { step: 5, zero: '조건 없음' }), num(`rank.${period}.minPlayers`, '참여한 사람', '명 이상', 0, 20, { zero: '조건 없음' }),
] });
const day = (n: number) => gold(`attendance.gold.${n - 1}`, `${n}일째`, 50, 10_000);
const range = (label: string, low: string, high: string, unit: string, max: number, rest: Parameters<typeof num>[5] = {}) =>
  ({ label, pair: [num(low, `${label} 최소`, unit, 0, max, rest), num(high, `${label} 최대`, unit, 0, max, rest)] as const });

/** Settings that are not about one game. Each game's own 쉬는 날 switches are on its card (console-rest.ts). */
export const HOUSE_SUBJECTS: Subject[] = [
  { id: 'rest', name: '쉬는 날', cards: [
    { title: '달력', when: 'tomorrow', lines: [
      { type: 'table', key: 'rest.days', label: '직접 고른 쉬는 날', rows: value => (value as RestDay[]).map(day => `${dayName(day.date)} ${day.name}`),
        valid: value => !Array.isArray(value) || value.length > 100 ? '쉬는 날은 100일까지 고를 수 있어요.'
          : value.some(day => !day || !isDay(day.date) || typeof day.name !== 'string' || !day.name.trim() || day.name.length > 20) ? '쉬는 날의 이름을 20자 안으로 적어 주세요.'
          : new Set(value.map(day => day.date)).size !== value.length ? '같은 날을 두 번 고를 수 없어요.' : null },
      { type: 'table', key: 'rest.open', label: '공휴일에도 여는 날', rows: value => (value as string[]).map(date => `${dayName(date)} ${holidayName(date) ?? ''}`.trim()),
        valid: value => !Array.isArray(value) || value.length > 100 || value.some(date => !isDay(date) || !holidayName(date) || isWeekend(date)) || new Set(value).size !== value.length ? '공휴일을 다시 골라 주세요.' : null },
    ] },
  ] },
  { id: 'events', name: '이벤트', cards: [{ title: '이벤트', when: 'now', check: saleProblem,
    lines: [{ type: 'table', key: 'event.list', label: '이벤트', rows: value => (value as GameEvent[]).map(eventLine), valid: eventsProblem }] }] },
  { id: 'rank', name: '랭킹', cards: [ranking('week', '주간', 7), ranking('month', '월간', 31)] },
  { id: 'attendance', name: '출석', cards: [
    { title: '출석 보상', when: 'tomorrow', lines: [
      { label: '1일째 · 2일째', pair: [day(1), day(2)] }, { label: '3일째 · 4일째', pair: [day(3), day(4)] }, { label: '5일째 · 6일째', pair: [day(5), day(6)] }, day(7),
      pick('attendance.miss', '하루 빠지면', [['restart', '1일째부터'], ['continue', '이어서']]), flag('attendance.restDays', '쉬는 날에도 출석', { desc: '끄면 주말과 공휴일은 건너뛰고 이어져요' }),
    ] },
  ] },
  { id: 'stock', name: '주식 시장', cards: [
    { title: '거래', when: 'now', gate: 'stock.trading', off: '사고팔 수 없어요. 주가와 뉴스는 계속 움직여요.', lines: [say('장이 열리는 시간', '평일 9시~18시', '주말과 공휴일에는 늘 쉬어요')] },
    { title: '거래 규칙', when: 'tomorrow', lines: [
      num('stock.dailyLimit', '하루 변동폭', '%', 5, 30, { scale: .01, desc: '어제 종가에서 이만큼까지만 움직여요' }), num('stock.fee', '수수료', '%', 0, 10, { scale: .01, step: 0.5, zero: '받지 않음' }),
      num('stock.maxOrder', '한 번에 거래', '주', 1, 10_000, { step: 50 }), num('stock.maxHolding', '한 종목 보유', '주', 1, 10_000, { step: 50 }),
    ] },
    { title: '상장 폐지', when: 'tomorrow', lines: [
      num('stock.delistRatio', '상장가의', '% 아래', 0, 90, { scale: .01, step: 5, zero: '폐지하지 않음', desc: '이틀 연속 이 아래에서 마감하면 폐지돼요' }), num('stock.relistAfterTradingDays', '다시 상장', '거래일 뒤', 1, 60),
    ] },
    { title: '하루 뉴스', when: 'tomorrow', lines: [
      range('주가를 움직이는 뉴스', 'stock.newsPerDay.0', 'stock.newsPerDay.1', '건', 30), range('찌라시', 'stock.rumor.perDay.0', 'stock.rumor.perDay.1', '건', 8),
      num('stock.rumor.truthRate', '찌라시가 사실일 확률', '%', 0, 100, { scale: .01, step: 5 }),
    ], check: read => ['stock.newsPerDay', 'stock.rumor.perDay'].some(key => Number(read(`${key}.0`)) > Number(read(`${key}.1`))) ? '최소가 최대보다 커요.' : null },
    { title: '예굼 모기 사냥', when: 'tomorrow', lines: [
      num('stockgame.mosquito.maxPerDay', '하루 최대', '번', 0, 6, { zero: '사냥하지 않음' }), num('stockgame.mosquito.successRate', '성공할 확률', '%', 0, 100, { scale: .01, step: 5 }),
      range('주가 움직임', 'stockgame.mosquito.effect.0', 'stockgame.mosquito.effect.1', '%', 30, { scale: .01 }),
    ], check: read => Number(read('stockgame.mosquito.effect.0')) > Number(read('stockgame.mosquito.effect.1')) ? '최소가 최대보다 커요.' : null },
    { title: 'AI 예산', when: 'now', lines: [num('ai.dailyCapMicroUsd', '하루에 쓸 돈', '달러', 0, 10, { step: 0.1, scale: 1_000_000, secret: true, desc: '뉴스, 퀴즈, 빙고가 함께 써요. 다 쓰면 미리 써 둔 글이 나가요' })] },
    { title: '종목별 거래 멈추기', when: 'now', wide: true, lines: STOCKS.map(stock => flag(`stock.halts.${stock.ticker}`, stock.name)) },
  ] },
];
