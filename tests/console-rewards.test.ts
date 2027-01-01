import type { Miniflare } from 'miniflare';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { placeReward, rewardText } from '../shared/balance';
import { settleBingoCall } from '../shared/bingo';
import { changesProblem, fieldProblem } from '../shared/console';
import { CONSOLE_FIELDS, CONSOLE_SUBJECTS } from '../shared/console-fields';
import { liveValue, setLiveRows } from '../shared/live';
import { quizPrize } from '../shared/quiz';
import { resolveSnack, snackRulesOn } from '../shared/snack';
import { toiletResults } from '../shared/toilet';
import { vaultCarry, vaultRulesOf } from '../shared/vault';
import { dayBest, settleDayBest } from '../worker/day-best';
import { advanceSnack, snackRoute } from '../worker/snack';
import { clearSettings, setSettings } from './console-settings';
import { seedPushDatabase } from './push-database';

const since = (values: Record<string, unknown>, at = 1) => setLiveRows(Object.entries(values).map(([key, value]) => ({ key, at, value })));
afterEach(() => setLiveRows([]));

describe('what the operator may change', () => {
  it('offers only values that exist, each within its own limits, and no card that starts out wrong', () => {
    expect(CONSOLE_FIELDS.size).toBeGreaterThan(150);
    for (const [key, { field }] of CONSOLE_FIELDS) {
      const value = liveValue(key);
      expect(value, key).toBeDefined();
      // 17:45 was set before times went by ten minutes: it may stay, and only a new one has to fit.
      if (key !== 'commute.deadline') expect(fieldProblem(field, value), key).toBeNull();
    }
    for (const subject of CONSOLE_SUBJECTS) for (const card of subject.cards) expect(card.check?.(key => liveValue(key)) ?? null, `${subject.name} ${card.title}`).toBeNull();
  });

  it('refuses combinations that cannot work', () => {
    const problem = (changes: Record<string, unknown>) => changesProblem(CONSOLE_FIELDS, changes, key => liveValue(key));
    expect(problem({ 'vault.minBase': 20_000 })).toContain('가장 많은 상금보다 커요');
    expect(problem({ 'quiz.minPrize': 100 })).toContain('6의 배수');
    expect(problem({ 'quiz.lastHour': 11 })).toBe('이 시간에는 하루 7문제까지 낼 수 있어요.');
    expect(problem({ 'quiz.shares.0': 60 })).toContain('100%');
    expect(problem({ 'dolls.4.share': 100 })).toContain('100%');
    expect(problem({ 'dolls.4.share': 100, 'dolls.3.share': 400 })).toBeNull();
    expect(problem({ 'toilet.open.am': false, 'toilet.open.pm': false })).toContain('하나는 켜');
    expect(problem({ 'catchmind.hintAfter': 10 })).toContain('공개하기 전');
    expect(problem({ 'subway.tiers.1.maxCm': 40 })).toContain('멀어져야');
    expect(problem({ 'catchmind.score': 1.3 })).toContain('0.5 단위');
    expect(problem({ 'catchmind.score': 2.5, 'catchmind.painterGold': 30 })).toBeNull();
  });
});

describe('rewards the operator changed', () => {
  it('shares joint places only when told to', () => {
    expect(placeReward([5, 3, 1], 1, 2, 'all')).toBe(5);
    expect([placeReward([5, 3, 1], 1, 2, 'split', .5), placeReward([5, 3, 0], 1, 3, 'split', .5), placeReward([100, 50, 0], 2, 2, 'split')]).toEqual([4, 2.5, 25]);
    expect([rewardText(3, 50), rewardText(0, 50), rewardText(0, 0)]).toEqual(['3점과 50G', '50G', '보상 없음']);
  });

  it('pays gold next to points in bingo, 변기 폭파 and 예기요', () => {
    since({ 'bingo.rankGold.0': 200, 'bingo.rankScores.0': 0, 'toilet.winGold': 30, 'toilet.loseScore': -1.5 });
    const row = Array.from({ length: 25 }, (_, index) => `w${index}`);
    expect(settleBingoCall([{ userId: 'a', username: 'a', displayName: 'a', cells: row, rank: null, active: true }, { userId: 'b', username: 'b', displayName: 'b', cells: [...row].reverse(), rank: null, active: true }] as never, 1, new Set(row.slice(0, 5)), 'a').ranked[0])
      .toMatchObject({ userId: 'a', rank: 1, points: 0, gold: 200 });
    expect(toiletResults(['a', 'b'], 'b', () => true)).toEqual([{ userId: 'a', points: 5, gold: 30 }, { userId: 'b', points: -1.5, gold: 0 }]);
  });

  it('keeps every 예기요 day on its own points, and caps what a dish does to a share', () => {
    const midnight = Date.parse('2027-01-05T00:00:00+09:00');
    setLiveRows([{ key: 'snack.points.0', at: midnight, value: 8 }, { key: 'snack.gold.0', at: midnight, value: 100 },
      { key: 'snack.percentPerCard', at: midnight, value: 3 }, { key: 'snack.maxPercent', at: midnight, value: 4 }]);
    const menus = ['치즈 라면', '국물 떡볶이', '페퍼로니 피자', '바삭 민두', '반반 치킨'], orders = [[5, 1, 2, 3, 4], [4, 2, 3, 5, 1]].map((cards, index) => ({ userId: String(index), displayName: '', cards, request: 0 }));
    const before = resolveSnack(menus, orders, snackRulesOn('2027-01-04')), after = resolveSnack(menus, orders, snackRulesOn('2027-01-05'));
    expect([before.scores, before.golds]).toEqual([[5 + 1, 4 + 3 + 2], [0, 0]]);
    expect([after.scores, after.golds]).toEqual([[8 + 1, 9], [100, 0]]);
    expect([before.rows[0]!.effectBp, after.rows[0]!.effectBp]).toEqual([150, 400]);
    expect(after.rows.map(entry => entry.step)).toEqual([5, 4, 3, 2, 1]);
  });

  it('splits a quiz prize evenly or by speed, and never more than the prize', () => {
    expect([0, 1, 2].map(place => quizPrize(600, 3, place, { split: 'even', shares: [50, 30, 20] }))).toEqual([200, 200, 200]);
    const fast = [0, 1, 2].map(place => quizPrize(600, 3, place, { split: 'fast', shares: [50, 30, 20] }));
    expect(fast).toEqual([300, 180, 120]);
    for (let winners = 1; winners < 8; winners++) expect(Array.from({ length: winners }, (_, place) => quizPrize(600, winners, place, { split: 'fast', shares: [50, 30, 20] })).reduce((a, b) => a + b)).toBeLessThanOrEqual(600);
  });

  it('hands an untaken vault on by the rules of the day it opened', () => {
    const round = { opensAt: '2027-01-04T03:00:00.000Z', total: 8000, carries: 0 }, from = (day: string) => Date.parse(`${day}T00:00:00+09:00`);
    setLiveRows([{ key: 'vault.maxCarry', at: from('2027-01-05'), value: 1000 }]);
    expect(vaultCarry(round, 500, vaultRulesOf(round))).toEqual({ carry: 7500, carries: 1 });
    setLiveRows([{ key: 'vault.maxCarry', at: from('2027-01-04'), value: 1000 }]);
    expect(vaultCarry(round, 500, vaultRulesOf(round))).toEqual({ carry: 1000, carries: 1 });
  });

  it('finds the best run of the day, joint ones included, and nobody when too few took part', () => {
    const runs = [{ user_id: 'a', value: 3 }, { user_id: 'b', value: 7 }, { user_id: 'b', value: 5 }, { user_id: 'c', value: 7 }, { user_id: 'd', value: null }];
    expect(dayBest(runs, 4)).toEqual(['b', 'c']);
    expect(dayBest(runs, 5)).toEqual([]);
    expect(dayBest([{ user_id: 'a', value: null }, { user_id: 'b', value: null }], 2)).toEqual([]);
  });
});

describe('in D1', () => {
  let mf: Miniflare, db: D1Database;
  beforeAll(async () => { mf = createLocalD1(); db = await mf.getD1Database('DB') as unknown as D1Database; await seedPushDatabase(db); });
  afterEach(() => clearSettings(db));
  afterAll(() => mf.dispose());
  const paid = async (prefix: string) => (await db.prepare('SELECT user_id, currency, amount, reason, week_start FROM ledger WHERE reference LIKE ? ORDER BY reference').bind(`${prefix}%`).all()).results;

  it('pays yesterday\'s best runs once, after 04:00, by the rules of that day', async () => {
    const at = (time: string) => new Date(`${time}+09:00`), iso = (time: string) => at(time).toISOString();
    const set = (id: string, user: string, slot: number, made: number, end: string | null, date = '2027-01-04') => db.prepare(`INSERT INTO freethrow_sets (id, user_id, request_id, slot, date, engine, shots, made, created_at, finished_at)
      VALUES (?, ?, ?, ?, ?, 4, 40, ?, ?, ?)`).bind(id, user, id, slot, date, made, iso(`${date}T12:00:00`), end && iso(end));
    const run = (id: string, user: string, slot: number, kind: string, error: number) => db.prepare(`INSERT INTO subway_runs (id, user_id, request_id, slot, date, engine, kind, error_cm, created_at, finished_at)
      VALUES (?, ?, ?, ?, '2027-01-04', 1, ?, ?, ?, ?)`).bind(id, user, id, slot, kind, error, iso('2027-01-04T12:00:00'), iso('2027-01-04T12:01:00'));
    const stones = (id: string, user: string, made: number, points: number[]) => db.prepare(`INSERT INTO arcade_sets (id, user_id, game, request_id, slot, date, engine, tries, made, results_json, created_at, finished_at)
      VALUES (?, ?, 'curling', ?, 1, '2027-01-04', 2, 5, ?, ?, ?, ?)`).bind(id, user, id, made, JSON.stringify(points.map((value, index) => ({ index, made: value > 0, kind: 'in', points: value }))), iso('2027-01-04T12:00:00'), iso('2027-01-04T12:01:00'));
    await db.batch([
      set('f1', 'min', 1, 20, '2027-01-04T12:01:00'), set('f2', 'siwon', 1, 24, '2027-01-04T12:01:00'), set('f3', 'yeseo', 1, 24, '2027-01-05T00:05:00'),
      set('f4', 'min', 2, 39, null), set('f5', 'min', 3, 38, '2027-01-05T04:10:00'), set('f6', 'admin', 1, 40, '2027-01-04T12:01:00'), set('f7', 'min', 9, 30, '2027-01-05T03:00:00', '2027-01-05'),
      run('s1', 'min', 1, 'stop', -4), run('s2', 'siwon', 1, 'late', 3), run('s3', 'yeseo', 1, 'pass', 0),
      // More stones in the house is not more points.
      stones('c1', 'min', 3, [1, 1, 2, 0, 0]), stones('c2', 'siwon', 1, [10, 0, 0, 0, 0]),
    ]);
    await settleDayBest(db, at('2027-01-05T05:00:00'));
    expect(await paid('%:best:')).toEqual([]);
    await setSettings(db, { 'best.freethrow.score': 2.5, 'best.freethrow.gold': 300, 'best.subway.gold': 500, 'best.curling.score': 1 }, '2027-01-04');
    await setSettings(db, { 'best.freethrow.gold': 9000 }, '2027-01-05');
    await settleDayBest(db, at('2027-01-05T03:50:00'));
    expect(await paid('%:best:')).toEqual([]);
    for (const time of ['04:00', '04:10', '23:50']) await settleDayBest(db, at(`2027-01-05T${time}:00`));
    expect(await paid('freethrow:best:')).toEqual(['siwon', 'yeseo'].flatMap(user_id => [
      { user_id, currency: 'gold', amount: 300, reason: '자유투 익스트림 오늘의 1등', week_start: null },
      { user_id, currency: 'score', amount: 2.5, reason: '자유투 익스트림 오늘의 1등', week_start: '2027-01-04' }]));
    expect(await paid('subway:best:')).toEqual([{ user_id: 'siwon', currency: 'gold', amount: 500, reason: '초속 0cm 오늘의 1등', week_start: null }]);
    expect(await paid('curling:best:')).toMatchObject([{ user_id: 'siwon', currency: 'score', amount: 1 }]);
  });

  it('cancels a 예기요 day with fewer people than the operator asked for, and adds gold where it is set', async () => {
    const at = (day: string, time: string) => new Date(`${day}T${time}+09:00`), EVE = '2026-12-24', FRIDAY = '2026-12-25';
    await setSettings(db, { 'snack.minPlayers': 3, 'snack.gold.0': 70 }, FRIDAY);
    for (const day of [EVE, FRIDAY]) {
      await advanceSnack(db, at(day, '00:00'));
      const binding = { prepare: (sql: string) => db.prepare(sql.replaceAll("unixepoch('now') * 1000", String(at(day, '20:00').getTime()))), batch: (list: D1PreparedStatement[]) => db.batch(list) } as D1Database;
      for (const [id, cards] of [['min', [5, 4, 3, 2, 1]], ['siwon', [4, 5, 1, 3, 2]]] as const) await snackRoute(binding, { id, role: 'player' }, { roundDate: day, cards, request: 0 }, at(day, '20:00'));
      await advanceSnack(db, at(day, '21:00'));
    }
    expect(await paid(`snack:${EVE}`)).toMatchObject([{ user_id: 'min', currency: 'score', amount: 8 }, { user_id: 'siwon', currency: 'score', amount: 7 }]);
    expect(await paid(`snack:${FRIDAY}`)).toEqual([]);
    const shown = await snackRoute(db, { id: 'min', role: 'player' }, undefined, at(FRIDAY, '21:10'));
    expect(shown.summary.status).toBe('cancelled');
    expect(shown.history.map(round => round.roundDate)).toEqual([EVE]);
  });
});
