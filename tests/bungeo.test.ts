import { describe, expect, it } from 'vitest';
import {
  AFFINITY_MAX, DURATION, FLAVORS, GRACE, HEATS, MAX_LEVEL, REGULARS, SLOT_MS,
  act, advance, canStart, closedAt, configure, dailyMenu, dayAt, freshness, isAction, isSetupAction,
  levelAt, materialCost, moldCount, newProfile, openShop, progress, rackSize, salePrice, settle,
  shopGold, slotAt, startRun, titleAt, xpAt, type Action, type Run,
} from '../shared/bungeo';

const midnight = Date.parse('2026-12-14T00:00:00+09:00');
const tomorrow = midnight + 86_400_000;
const start = () => startRun(newProfile(), midnight, 12345);
const change = (run: Run, action: Action) => {
  const next = act(run, action);
  expect(next).not.toBe(run);
  return next;
};
function bake(run: Run, extraFirst = 0, extraSecond = 0) {
  const side = HEATS[run.heat].seconds * 1000;
  run = change(run, { type: 'bake', flavor: run.customers[0].flavor, mold: 0 });
  run = change(advance(run, run.elapsed + side + extraFirst), { type: 'flip', mold: 0 });
  return change(advance(run, run.elapsed + side + extraSecond), { type: 'take', mold: 0 });
}
function sell(run: Run) {
  return change(run, { type: 'serve', customer: run.customers[0].id, fish: run.rack[0].id });
}

describe('붕어빵 가게 준비', () => {
  it('uses fixed KST waves, a ten-minute maintenance window, and a rotating daily menu', () => {
    expect(dayAt(midnight - 1)).toBe('2026-12-13');
    expect(dayAt(midnight)).toBe('2026-12-14');
    expect(slotAt(midnight + SLOT_MS - 1)).toBe(midnight);
    expect(slotAt(midnight + SLOT_MS)).toBe(midnight + SLOT_MS);
    expect(slotAt(tomorrow - 1)).toBe(tomorrow - SLOT_MS);
    expect(closedAt(tomorrow - 600_001)).toBe(false);
    expect(closedAt(tomorrow - 600_000)).toBe(true);
    expect(closedAt(tomorrow)).toBe(false);
    expect(canStart(newProfile(), tomorrow - 1)).toBe(false);
    const menu = dailyMenu(midnight);
    expect(dailyMenu(tomorrow - 1)).toBe(menu);
    expect(dailyMenu(tomorrow)).toBe((menu + 1) % FLAVORS.length);
    expect(salePrice(menu, 'B', midnight)).toBe(Math.round(salePrice(menu, 'B') * 1.2));
  });

  it('locks the custom shop name at the first opening, including a blank default', () => {
    const p = newProfile();
    const named = configure(p, { type: 'name', name: '  미니🐟붕어빵가게  ' }, midnight);
    expect(named.name).toBe('미니🐟붕어빵가게');
    const locked = openShop(named, midnight);
    expect(configure(locked, { type: 'name', name: '변경' }, midnight + SLOT_MS)).toBe(locked);
    expect(openShop(locked, tomorrow).name).toBe('');
    expect(configure(locked, { type: 'name', name: '새간판' }, tomorrow).name).toBe('새간판');
    const blank = openShop(p, midnight);
    expect(configure(blank, { type: 'name', name: '이름' }, midnight)).toBe(blank);
    expect(p.name).toBe('');
  });

  it('rejects malformed actions and setup requests without changing state', () => {
    for (const action of [null, {}, { type: 'bake', mold: 1, flavor: 10 }, { type: 'take', mold: 0, customer: -1 },
      { type: 'flip', mold: 1.5 }, { type: 'serve', customer: 12, fish: '1' }, { type: 'discard', fish: NaN }]) {
      expect(isAction(action)).toBe(false);
    }
    for (const setup of [{ type: 'heat', index: 6 }, { type: 'mix', index: -1 }, { type: 'name', name: '123456789' },
      { type: 'name', name: '붕\n어' }, { type: 'buy', id: '__proto__' }, { type: 'invite', index: 5 }]) {
      expect(isSetupAction(setup)).toBe(false);
    }
    const run = start();
    expect(act(run, { type: 'bake', mold: 6, flavor: 1 })).toBe(run);
    expect(advance(run, -1)).toBe(run);
    expect(advance(run, NaN)).toBe(run);
  });

  it('purchases once, equips one item per category and keeps the equipment across days', () => {
    const p = newProfile();
    expect(moldCount(p)).toBe(6);
    expect(rackSize(p)).toBe(4);
    expect(configure(p, { type: 'buy', id: 'mold7' }, midnight)).toBe(p);
    let rich = { ...p, xp: xpAt(20), gold: 10_000 };
    for (const id of ['mold7', 'mold8', 'rack5', 'warmer', 'mint']) {
      rich = configure(rich, { type: 'buy', id }, midnight);
      expect(configure(rich, { type: 'buy', id }, midnight)).toBe(rich);
    }
    expect(rich.gold).toBe(10_000 - 200 - 400 - 150 - 350 - 350);
    expect(rich.equipped).toEqual(['mold8', 'rack5', 'warmer', 'mint']);
    const changed = configure(rich, { type: 'equip', id: 'mold7' }, tomorrow);
    const run = startRun(changed, tomorrow, 0);
    expect(run.molds).toHaveLength(7);
    expect(run.rackSize).toBe(5);
    expect(run.warmer).toBe(true);
    expect(configure(rich, { type: 'buy', id: 'gift0' }, midnight)).toBe(rich);
  });

  it('cannot spend gas twice, buy unaffordable ingredients or repeatedly collect the daily allowance', () => {
    const p = { ...openShop(newProfile(), midnight), gold: 0, xp: 5000 };
    expect(canStart(p, midnight)).toBe(false);
    expect(canStart(p, tomorrow)).toBe(true);
    expect(configure(p, { type: 'buy', id: 'mint' }, midnight)).toBe(p);
    const next = configure(p, { type: 'buy', id: 'mint' }, tomorrow);
    expect(shopGold(next, tomorrow)).toBe(150);
    const run = startRun(next, tomorrow, 0);
    expect(run.stats.profit).toBe(-HEATS[run.heat].cost);
    const a = change(run, { type: 'bake', mold: 0, flavor: 8 });
    const b = change(a, { type: 'bake', mold: 1, flavor: 8 });
    expect(act(b, { type: 'bake', mold: 2, flavor: 8 })).toBe(b);
    expect(b.stats.materials).toBe(2 * materialCost(0, 8));
  });
});

describe('붕어빵 영업', () => {
  it('guarantees a learnable first wave and rolls 20–40 visitors thereafter', () => {
    const run = start();
    expect(run.total).toBe(20);
    expect(run.customers).toHaveLength(6);
    expect(run.queue).toHaveLength(14);
    expect(start()).toEqual(run);
    const sizes = Array.from({ length: 250 }, (_, seed) => startRun({ ...newProfile(), plays: 1 }, midnight, seed).total);
    expect(Math.min(...sizes)).toBe(20);
    expect(Math.max(...sizes)).toBe(40);
  });

  it('applies one flip, two full sides and independent overcook timing at all six heats', () => {
    expect(HEATS.map(h => h.seconds)).toEqual([30, 25, 20, 15, 10, 5]);
    for (const [heat, { seconds }] of HEATS.entries()) {
      const run = startRun({ ...newProfile(), heat, mix: 2 }, midnight, 0);
      const inPan = change(run, { type: 'bake', mold: 0, flavor: 0 });
      const early = advance(inPan, seconds * 1000 - 1);
      expect(progress(early, early.molds[0]!)).toBeLessThan(1);
      expect(act(early, { type: 'flip', mold: 0 })).toBe(early);
      const ready = advance(early, seconds * 1000);
      expect(act(ready, { type: 'take', mold: 0 })).toBe(ready);
      const flipped = advance(change(ready, { type: 'flip', mold: 0 }), seconds * 2000);
      expect(act(flipped, { type: 'flip', mold: 0 })).toBe(flipped);
      expect(bake(run, GRACE, GRACE).rack[0].grade).toBe('S');
      expect(bake(run, GRACE + 1000).rack[0].grade).toBe('A');
      const burnt = bake(run, GRACE + 4000, GRACE + 2000);
      expect(burnt.rack[0].grade).toBe('C');
      expect(burnt.stats).toMatchObject({ sides: 2, burnt: 1, overcooked: 2, lateMs: 6000 });
    }
  });

  it('pays higher grades for better dough and reduces sales and points for cold food', () => {
    const results = [0, 1, 2].map(mix => sell(bake(startRun({ ...newProfile(), mix }, midnight, 1))));
    expect(results.map(r => r.stats.xp)).toEqual([3, 4, 5]);
    expect(results.map(r => r.stats.grades.S)).toEqual([0, 0, 1]);
    expect(results[0].stats.revenue).toBeLessThan(results[1].stats.revenue);
    expect(results[1].stats.revenue).toBeLessThan(results[2].stats.revenue);
    const rack = bake(start());
    const fish = rack.rack[0];
    const times = [29_999, 30_000, 45_000, 60_000, 90_000, 105_000];
    const aged = times.map(t => advance(rack, rack.elapsed + t));
    expect(aged.map(r => freshness(r, fish))).toEqual([100, 90, 90, 70, 50, 50]);
    expect(aged.map(r => freshness({ ...r, warmer: true }, fish))).toEqual([100, 100, 90, 90, 70, 50]);
    const cold = sell(aged[1]);
    expect(cold.stats.cold).toBe(1);
    expect(cold.stats.revenue).toBeLessThan(sell(rack).stats.revenue);
    expect(cold.stats.score).toBeLessThan(sell(rack).stats.score);
  });

  it('can deliver straight from a full grill when the rack is full, but never to the wrong order', () => {
    let run = start();
    const orders = run.customers;
    for (const [mold, { flavor }] of orders.entries()) run = change(run, { type: 'bake', mold, flavor });
    run = advance(run, 15_000);
    for (const mold of orders.keys()) run = change(run, { type: 'flip', mold });
    run = advance(run, 30_000);
    for (let mold = 0; mold < 4; mold++) run = change(run, { type: 'take', mold });
    expect(act(run, { type: 'take', mold: 4 })).toBe(run);
    const wrong = orders.find(c => c.flavor !== orders[4].flavor)!;
    expect(act(run, { type: 'take', mold: 4, customer: wrong.id })).toBe(run);
    run = change(run, { type: 'take', mold: 4, customer: orders[4].id });
    expect(run.rack).toHaveLength(4);
    expect(run.stats.sold).toBe(1);
    expect(run.customers[4].arrived).toBe(30_000);
    const fish = run.rack[0].id;
    run = change(run, { type: 'discard', fish });
    expect(act(run, { type: 'discard', fish })).toBe(run);
    expect(run.stats.discarded).toBe(1);
  });
});

// Serve a full batch straight from the grill, including any extra orders.
// Use actions exclusively so the same sequence can be replayed by the Worker.
function playWave(run: Run): Run {
  const step = HEATS[run.heat].seconds * 1000;
  while (!run.finished && run.elapsed + 2 * step < DURATION) {
    const batch = run.customers;
    for (const [mold, c] of batch.entries()) run = change(run, { type: 'bake', mold, flavor: c.flavor });
    run = advance(run, run.elapsed + step);
    for (const mold of batch.keys()) run = change(run, { type: 'flip', mold });
    run = advance(run, run.elapsed + step);
    for (const [mold, c] of batch.entries()) run = change(run, { type: 'take', mold, customer: c.id });
  }
  return advance(run, DURATION);
}

describe('영업 저장과 성장', () => {
  it('resumes mid-flip from a JSON checkpoint and reaches the identical result', () => {
    const before = start();
    const snapshot = JSON.stringify(before);
    const baking = change(before, { type: 'bake', mold: 0, flavor: before.customers[0].flavor });
    const checkpoint = advance(baking, 14_990);
    const restored: Run = JSON.parse(JSON.stringify(checkpoint));
    expect(advance(restored, restored.elapsed)).toEqual(checkpoint);
    const flip = change(advance(restored, 15_000), { type: 'flip', mold: 0 });
    const take = change(advance(flip, 30_000), { type: 'take', mold: 0 });
    expect(sell(take)).toEqual(sell(bake(before)));
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('expires customers at their exact deadline independent of sync frequency, never exceeding five minutes', () => {
    const run = startRun({ ...newProfile(), heat: 0 }, midnight, 1);
    const deadline = Math.min(...run.customers.map(c => c.patience));
    expect(advance(run, deadline - 1).stats.lost).toBe(0);
    const expired = advance(run, deadline);
    expect(expired.stats.lost).toBeGreaterThan(0);
    expect(expired.customers.find(c => c.id === 6)?.arrived).toBe(deadline);
    let stepped = run;
    for (let t = 0; t <= DURATION; t += 1000) stepped = advance(stepped, t);
    const finished = advance(run, DURATION + 10);
    expect(finished).toEqual(stepped);
    expect(finished).toMatchObject({ elapsed: DURATION, finished: true, stats: { lost: 20 } });
    expect(act(finished, { type: 'bake', flavor: 1, mold: 3 })).toBe(finished);
  });

  it('ends an insolvent wave only after all sellable stock is gone', () => {
    const poor = { ...openShop(newProfile(), midnight), gold: 118 };
    expect(canStart(poor, midnight)).toBe(true);
    const run = bake(startRun(poor, midnight, 7));
    expect(run.finished).toBe(false);
    expect(sell(run).stats.outOfFunds).toBe(false);
    const exited = change(run, { type: 'discard', fish: run.rack[0].id });
    expect(exited).toMatchObject({ finished: true, elapsed: 30_000, stats: { outOfFunds: true, lost: 20 } });
    expect(canStart(settle(poor, exited), midnight + SLOT_MS)).toBe(false);
    expect(canStart(settle(poor, exited), tomorrow)).toBe(true);
  });

  it('ends a sold-out first wave early, accounts for every sale and reaches level 2', () => {
    const run = start();
    const profile = openShop(newProfile(), midnight);
    expect(settle(profile, run)).toBe(profile);
    const done = playWave(run);
    expect(done.elapsed).toBe(120_000);
    expect(done.stats).toMatchObject({ sold: 20, served: 20, lost: 0, extra: 0, xp: 60, grades: { B: 20 } });
    expect(done.stats.profit).toBe(done.stats.revenue - done.stats.materials - done.stats.gas);
    expect(done.stats.flavors.reduce((sum, n) => sum + n, 0)).toBe(20);
    const next = settle(profile, done);
    expect(next.gold).toBe(profile.gold + done.stats.profit);
    expect(levelAt(next.xp)).toBe(2);
    expect(next.plays).toBe(1);
    expect(profile.plays).toBe(0);
  });

  it('allows four batches of six at the slowest heat in the opening wave', () => {
    const slow = startRun({ ...newProfile(), heat: 0 }, midnight, 88);
    const visitors = [...slow.customers, ...slow.queue];
    expect(visitors.every(c => c.patience >= 105_000)).toBe(true);
    const done = playWave(slow);
    expect(done).toMatchObject({ elapsed: 240_000, finished: true, stats: { served: 20, lost: 0 } });
  });

  it('closes at once when a follow-up order arrives that the shop cannot afford', () => {
    const p = { ...newProfile(), plays: 3, mix: 2, heat: 5 };
    const outcome = (seed: number, spare: number) => {
      const opened = startRun(p, midnight, seed);
      const guest = opened.customers[0];
      if (guest.flavor === opened.menu) return null;
      let run: Run = { ...opened, customers: [guest], queue: [], budget: opened.stats.gas + materialCost(2, guest.flavor) + spare };
      run = change(run, { type: 'bake', mold: 0, flavor: guest.flavor });
      run = change(advance(run, 5000), { type: 'flip', mold: 0 });
      // Late enough for a B even with the best dough: the sale cannot pay for another one.
      return change(advance(run, 10_000 + GRACE + 2500), { type: 'take', mold: 0, customer: guest.id });
    };
    const seed = Array.from({ length: 200 }, (_, i) => i).find(i => outcome(i, 0)?.stats.extraLost === 1);
    expect(seed).toBeDefined();
    expect(outcome(seed!, 0)).toMatchObject({
      finished: true, stats: { outOfFunds: true, served: 1, lost: 0, extraLost: 1, grades: { B: 1 } },
    });
    // With money for the dough the same guest stays for the second order.
    const funded = outcome(seed!, 100)!;
    expect(funded.finished).toBe(false);
    expect(funded.customers[0]).toMatchObject({ extra: true });
  });

  it('accounts for bonus orders separately from unique guests and caps wave XP and level', () => {
    const p = { ...newProfile(), plays: 7, mix: 2, heat: 4, xp: xpAt(MAX_LEVEL) - 1 };
    const done = playWave(startRun(p, midnight, 22));
    expect(done.stats.extra).toBeGreaterThan(0);
    expect(done.stats.extra).toBeLessThanOrEqual(done.stats.served);
    expect(done.stats.served).toBe(done.total);
    expect(done.stats.sold).toBe(done.stats.served + done.stats.extra);
    expect(done.stats.xp).toBe(100);
    expect(settle(openShop(p, midnight), done).xp).toBe(5000);
    expect(titleAt(levelAt(5000))).toBe('붕어빵의 신');
  });

  it('limits invitations to once per shop day and unlocks a permanent cosmetic gift at max affinity', () => {
    const invite = { type: 'invite', index: 1 } as const;
    const p = { ...newProfile(), xp: xpAt(12), plays: 10 };
    expect(configure(p, invite, midnight)).toBe(p);
    const ready = { ...p, xp: xpAt(13), regulars: [0, AFFINITY_MAX - 1, 0, 0, 0] };
    expect(configure(ready, { ...invite, index: 4 }, midnight)).toBe(ready);
    const invited = configure(ready, invite, midnight);
    const run = startRun(invited, midnight, 17);
    expect(run.customers[0]).toMatchObject({ regular: 1, flavor: REGULARS[1].flavor });
    const visits = [...run.customers, ...run.queue].map(c => c.regular).filter(id => id >= 0);
    expect(new Set(visits).size).toBe(visits.length);
    const opened = openShop(invited, midnight);
    expect(opened.invite).toBe(-1);
    expect(configure(opened, invite, midnight + SLOT_MS)).toBe(opened);
    expect(configure(opened, invite, tomorrow).invite).toBe(1);
    const sold = sell(bake(run));
    expect(sold.stats.regulars[1]).toBe(1);
    const settled = settle(opened, advance(sold, DURATION));
    expect(settled.regulars[1]).toBe(AFFINITY_MAX);
    expect(settled.owned).toContain('gift1');
    expect(configure(settled, { type: 'equip', id: 'gift1' }, tomorrow).equipped).toContain('gift1');
  });
});
