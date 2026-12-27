import { describe, expect, it } from 'vitest';
import { holdingMetrics, holdingsTotal, marketStatus, percent, pricedAt, signed, type Holding } from '../src/stock-portfolio';

const first: Holding = { ticker: 'YEGM', held: 3, price: 600, costBasis: 1516, status: 'listed', halted: false, prevClose: 580, dayOpen: 590 };
const second: Holding = { ticker: 'YEDO', held: 2, price: 810, costBasis: 2020, status: 'listed', halted: true, prevClose: 810, dayOpen: null };

describe('market and room portfolio', () => {
  it('computes each return from exact cost, including fees and suspended holdings', () => {
    const gain = holdingMetrics(first);
    expect(gain).toMatchObject({ value: 1800, pnl: 284, average: 505 });
    expect(gain.rate).toBeCloseTo(100 * 284 / 1516);
    expect(percent(gain.rate)).toBe('+18.7%');
    expect(percent(holdingMetrics(second).rate)).toBe('−19.8%');
  });

  it('weights the total by cost and ignores positions with no shares', () => {
    const totals = holdingsTotal([first, second, { ...first, held: 0 }]);
    expect(totals).toMatchObject({ count: 2, value: 3420, cost: 3536, pnl: -116 });
    expect(percent(totals.rate)).toBe('−3.3%');
  });

  it('handles a delisting, break-even and an empty portfolio', () => {
    const lost = { ...first, status: 'delisted' as const };
    expect(holdingMetrics(lost)).toMatchObject({ value: 0, rate: -100 });
    expect(holdingsTotal([lost]).rate).toBe(-100);
    expect(percent(holdingMetrics({ ...first, costBasis: 1800 }).rate)).toBe('0.0%');
    expect(holdingsTotal([])).toEqual({ count: 0, value: 0, cost: 0, pnl: 0, rate: 0 });
  });

  it('adds up the numbers on the approved board', () => {
    const one = { ...first, ticker: 'YEDO' as const, held: 3, price: 1234, costBasis: 3000 };
    const two = { ...first, held: 4, price: 1099, costBasis: 5000 };
    const text = ({ pnl, rate }: { pnl: number; rate: number }) => `${signed(pnl)}G (${percent(rate)})`;
    expect(text(holdingMetrics(one))).toBe('+702G (+23.4%)');
    expect(text(holdingMetrics(two))).toBe('−604G (−12.1%)');
    const totals = holdingsTotal([one, two, { ...second, held: 0 }]);
    expect(totals).toMatchObject({ count: 2, value: 8098 });
    expect(text(totals)).toBe('+98G (+1.2%)');
  });

  it('says when the prices on the board were set', () => {
    const market = (date: string, open = false, holiday: string | null = null) =>
      ({ open, date, holiday, opensAt: `${date}T09:00:00+09:00`, closesAt: `${date}T18:00:00+09:00`, nextTickAt: null });
    const at = (date: string, time: string, priced: string, open = false, holiday: string | null = null) =>
      pricedAt({ market: market(date, open, holiday), serverTime: `${date}T${time}+09:00`, pricesAt: `${priced}+09:00` });
    expect(at('2026-12-21', '12:00:00', '2026-12-21T12:00:00', true)).toBe('12시 00분 기준');
    expect(at('2026-12-21', '20:10:00', '2026-12-21T18:00:00')).toBe('18시 00분 기준');
    // Five seconds after the close nobody has written about the day yet, but these are its prices.
    expect(at('2026-12-21', '18:00:05', '2026-12-21T18:00:00')).toBe('18시 00분 기준');
    // Before the open, at the weekend and on a day off it is the last day that was traded.
    expect(at('2026-12-21', '08:00:00', '2026-12-18T18:00:00')).toBe('금요일 18시 00분 기준');
    expect(at('2026-12-20', '14:47:00', '2026-12-18T18:00:00')).toBe('금요일 18시 00분 기준');
    expect(at('2026-12-22', '20:00:00', '2026-12-21T18:00:00', false, '임시 휴장')).toBe('월요일 18시 00분 기준');
    expect(marketStatus(market('2026-12-21', true), '2026-12-21T12:00:00+09:00')).toBe('장 열림 · 18시에 닫아요');
  });
});
