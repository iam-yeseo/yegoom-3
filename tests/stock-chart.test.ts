import { expect, it } from 'vitest';
import { dailyCloses } from '../src/stock-chart';

const candle = (date: string, close: number) => ({ date, open: close, high: close, low: close, close });
const tick = (at: string, price: number) => ({ at: Date.parse(at), price });
const stock = { price: 130 };
const daily = [candle('2026-12-21', 100), candle('2026-12-22', 110), candle('2026-12-23', 120)];

it('ends the longer lines on the day the last price belongs to', () => {
  // Trading: today has no candle yet, and is the last day of the line.
  expect(dailyCloses({ daily, ticks: [tick('2026-12-24T00:20:00Z', 130)], stock }, 5).at(-1)).toEqual({ date: '2026-12-24', price: 130 });
  // Closed, a holiday or the hours before the next opening: the candle says it, and only once.
  const closed = dailyCloses({ daily, ticks: [tick('2026-12-23T00:00:00Z', 90), tick('2026-12-23T09:00:00Z', 120)], stock: { price: 120 } }, 5);
  expect(closed).toEqual(daily.map(({ date, close }) => ({ date, price: close })));
  expect(dailyCloses({ daily, ticks: [tick('2026-12-23T09:00:00Z', 120)], stock }, 2)).toHaveLength(2);
});
it('has a line for a stock without candles', () => {
  expect(dailyCloses({ daily: [], ticks: [], stock }, 5)).toEqual([]);
  expect(dailyCloses({ daily: [], ticks: [tick('2026-12-24T00:20:00Z', 130)], stock }, 5)).toEqual([{ date: '2026-12-24', price: 130 }]);
});
