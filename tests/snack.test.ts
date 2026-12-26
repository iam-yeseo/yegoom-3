import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { kstTimestamp, nextDate } from '../shared/market-calendar';
import { resolveSnack, snackFood, snackMenus, snackWindow, validSnackOrder } from '../shared/snack';
import { advancePreview, previewDay, previewOrder, resetPreview } from '../src/snack/preview';

const player = { id: 'preview', displayName: 'yeseo' };
const cards = [1, 2, 3, 4, 5];
const entries = (...bids: number[]) => bids.map((bid, index) => ({
  userId: String(index), displayName: String(index), request: 0, cards: [bid, ...cards.filter(n => n !== bid)],
}));
const rice = ['김치볶음밥'];

describe('예기요', () => {
  it('takes the last weekday order before 21:00 KST, including market holidays, then rests all weekend', () => {
    const close = kstTimestamp('2026-12-25', '21:00');
    expect(snackWindow(close - 1).status).toBe('open');
    expect(snackWindow(close).status).toBe('closed');
    const monday = kstTimestamp('2026-12-28', '00:00');
    for (const time of [kstTimestamp('2026-12-26', '00:00'), monday - 1]) {
      const rest = snackWindow(time);
      expect(rest.status).toBe('weekend');
      expect(Date.parse(rest.nextOpenAt)).toBe(monday);
      expect(snackMenus(rest.roundDate)).toEqual([]);
    }
    expect(snackWindow(monday).status).toBe('open');
  });

  it('gives everyone the same draw from each store and uses all 24 dishes and all point values', () => {
    const artwork = new Set<string>(), pizzaPoints = new Set<number>();
    for (let day = 0; day < 100; day++) {
      const date = nextDate('2026-12-28', day), menus = snackMenus(date);
      if (!menus.length) continue;
      expect(snackMenus(date)).toEqual(menus);
      const foods = menus.map(snackFood);
      expect(foods.map(food => food.shop).sort()).toEqual(['GU', '에바참치', '피자대학', '민두래곤', '동네 맛집'].sort());
      pizzaPoints.add(5 - foods.findIndex(food => food.ticker === 'PZUV'));
      foods.forEach(food => artwork.add(food.art));
    }
    expect(pizzaPoints.size).toBe(5);
    expect(artwork.size).toBe(24);
    artwork.forEach(file => expect(existsSync('public' + file)).toBe(true));
  });

  it('only accepts one of each card and an existing request', () => {
    expect(validSnackOrder([2, 4, 1, 5, 3], 5)).toBe(true);
    for (const bad of [null, '12345', [1, 2, 3, 4], [1, 2, 3, 4, 4], [1, 2, 3, 4, '5'], [...cards, 0]]) {
      expect(validSnackOrder(bad, 0)).toBe(false);
    }
    for (const bad of [null, -1, 0.1, '0', 6]) expect(validSnackOrder(cards, bad)).toBe(false);
  });

  it.each([
    [[5, 5, 4, 2], 2, 100], [[5, 5, 5, 1], 3, 100], [[5, 5, 3, 3], -1, 0],
    [[1, 1, 1, 2], 3, -175], [[5, 5, 5, 4], 3, 175], [[5, 4, 2, 1], 0, 0],
    [[5, 5, 3], 2, 133], [[1, 1, 3], 2, -133], [[1, 2], 1, -150], [[4, 4], -1, 0], [[5], -1, 0],
  ] as [number[], number, number][])('pays only the largest unique card for %j but counts every bid for demand', (bids, winner, effectBp) => {
    const { rows, scores } = resolveSnack(rice, entries(...bids));
    expect(rows[0]).toMatchObject({ ticker: 'GEUU', winner, effectBp });
    expect(scores).toEqual(bids.map((_, p) => p === winner ? 5 : 0));
  });

  it('delivers local food for points without touching stocks', () => {
    const { scores, rows } = resolveSnack(['마라탕'], entries(5, 4, 3, 2));
    expect(scores).toEqual([5, 0, 0, 0]);
    expect(rows[0]).toMatchObject({ ticker: null, effectBp: 0 });
  });

  it('previews four people, edits, linked prices through Friday and a weekend, then keeps three receipts', () => {
    const next = (day: ReturnType<typeof previewDay>) => advancePreview(day, player);
    const first = previewOrder(previewDay('2026-12-24'), [5, 3, 1, 2, 4], 0);
    const edit = previewOrder(first, cards, 3);
    expect(edit.summary.players).toBe(4);
    expect(edit.mine?.orderNo).toBe(first.mine?.orderNo);
    const thu = next(edit), round = thu.history[0];
    expect(round.orders[3].request).toBe(3);
    expect(resolveSnack(round.menus, round.orders).scores).toEqual([4, 3, 2, 6]);
    const fri = next(previewOrder(next(thu), cards, 2));
    expect(fri.history[0].market).toHaveLength(4);
    for (const stock of fri.history[0].market) {
      const prev = round.market.find(item => item.ticker === stock.ticker)!;
      expect(stock.applyDate).toBe('2026-12-28');
      expect(stock.totalBp).toBe(stock.effectBp + prev.effectBp);
    }
    expect(next(previewOrder(resetPreview(fri), cards, 2)).history).toEqual(fri.history);
    const sat = next(fri);
    expect(sat.summary.status).toBe('weekend');
    expect(sat.menus).toEqual([]);
    const mon = next(sat);
    expect(mon.summary.roundDate).toBe('2026-12-28');
    expect(mon.history.every(r => r.market.every(item => item.applied))).toBe(true);
    const tue = next(next(previewOrder(mon, cards, 0)));
    expect(next(previewOrder(tue, cards, 0)).history.map(r => r.roundDate)).toEqual(['2026-12-29', '2026-12-28', '2026-12-25']);
  });
});
