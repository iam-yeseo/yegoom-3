import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREETHROW_MAX_SHOTS, FREETHROW_RULES, freeThrowDeadline, freeThrowSlot, freeThrowSlotStart } from '../shared/balance';
import { AIM_RATIO, COURT, hoopMotion, simulateShot } from '../shared/freethrow-physics';
import { scoreSource } from '../shared/ranking-periods';
import { createFreeThrowPreview } from '../src/freethrow/preview';
import { syncAchievements } from '../worker/achievements';
import { FreeThrowError, finishFreeThrowSet, getFreeThrowState, getFreeThrowSummary, startFreeThrowSet } from '../worker/freethrow';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const MAKE = { power: 54, aim: 0 } as const;
const MISS = { power: 10, aim: 0 } as const;
const player = (id: string) => ({ id, role: 'player' as const });
const admin = { id: 'admin', role: 'admin' as const };
// 2026-11-07 12:30 KST: the 12:00–15:00 KST slot.
const NOON = Date.parse('2026-11-07T03:30:00Z');
const SLOT_END = freeThrowSlotStart(freeThrowSlot(NOON) + 1);

let mf: Miniflare; let db: Database;
async function migrate(database: Database) {
  for (const name of (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort()) {
    let statement = '';
    for (const sourceLine of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = sourceLine.trim();
      if (!line || line.startsWith('--')) continue;
      statement += `${line}\n`;
      const trigger = /^CREATE TRIGGER\b/i.test(statement);
      if (line.endsWith(';') && (!trigger || /\bEND;$/i.test(line))) { await database.prepare(statement).run(); statement = ''; }
    }
  }
}
async function rejects(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(() => null, (failure: unknown) => failure);
  expect(error).toBeInstanceOf(FreeThrowError);
  expect(error).toMatchObject({ status, code });
}
const rid = (label: string) => `req-${label}-0123456789abcdef`;
const startInput = (label: string) => ({ requestId: rid(label), expectedEngine: FREETHROW_RULES.engine });
async function start(user = 'min', now = NOON, label = 'start') {
  const state = await startFreeThrowSet(db as unknown as D1Database, player(user), startInput(`${user}-${label}`), now);
  return state.current!;
}
type Shot = { power: number; aim: number; t: number };
/** A 30-second set of `total` balls a second apart: the first `made` go in, the rest fall short. */
const balls = (made: number, total = Math.max(10, made), slot = freeThrowSlot(NOON)): Shot[] => Array.from({ length: total }, (_, i) => {
  const t = i * 1000;
  if (i >= made) return { ...MISS, t };
  // At power 54 the ball reaches rim height 950 ms after release.
  const aim = Math.round(100 * hoopMotion(t + 950, slot).x / (AIM_RATIO * COURT.rim.z));
  return { ...MAKE, aim, t };
});
/** Recorded when the 30 seconds are over: the server refuses a set that ends sooner than it can be played. */
const finish = (user: string, setId: string, shots: Shot[], now = NOON + FREETHROW_RULES.durationMs) =>
  finishFreeThrowSet(db as unknown as D1Database, player(user), { setId, shots }, now);
// The ledger is append-only, so rows are scoped to the set under test.
const ledger = (setId: string) => db.prepare("SELECT currency, amount, reason, reference, week_start FROM ledger WHERE user_id = 'min' AND substr(reference, 1, ?) = ? ORDER BY reference")
  .bind(`freethrow:set:${setId}:`.length, `freethrow:set:${setId}:`).all<{ currency: string; amount: number; reason: string; reference: string; week_start: string | null }>().then(result => result.results);

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  await migrate(db);
});
afterAll(async () => { await mf.dispose(); });
beforeEach(async () => {
  for (const table of ['freethrow_sets', 'achievements', 'operation_settings']) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare('DELETE FROM users').run().catch(() => {});
  for (const [id, role] of [['min', 'player'], ['siwon', 'player'], ['yeseo', 'player'], ['admin', 'admin']] as const) {
    await db.prepare('INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)').bind(id, id, id, 'x', role).run();
  }
});

it('refuses a changed account and an expired unsent start without spending either slot', async () => {
  const hour = freeThrowSlot(NOON);
  const request = { requestId: rid('account-slot'), expectedSlot: hour, expectedUserId: 'min' };
  await rejects(startFreeThrowSet(db as unknown as D1Database, player('siwon'), request, NOON), 409, 'ACCOUNT_CHANGED');
  await rejects(startFreeThrowSet(db as unknown as D1Database, player('min'), { ...request, expectedSlot: hour - 1 }, NOON), 409, 'SLOT_CHANGED');
  expect((await db.prepare('SELECT COUNT(*) AS n FROM freethrow_sets').first<{ n: number }>())?.n).toBe(0);
});

describe('free-throw official sets', () => {
  it('preserves the attempt when a stale tab omits the engine or requests the old court', async () => {
    const database = db as unknown as D1Database;
    const current = startInput('updated'), stale = { ...current, expectedEngine: FREETHROW_RULES.fixedEngine };
    await rejects(startFreeThrowSet(database, player('min'), { requestId: current.requestId }, NOON), 409, 'ENGINE_CHANGED');
    await rejects(startFreeThrowSet(database, player('min'), stale, NOON), 409, 'ENGINE_CHANGED');
    expect(await getFreeThrowSummary(database, player('min'), NOON)).toMatchObject({ available: true, played: false });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM freethrow_sets').first('n')).toBe(0);
    expect((await startFreeThrowSet(database, player('min'), current, NOON)).current?.engine).toBe(FREETHROW_RULES.engine);
    const preview = createFreeThrowPreview('min');
    const owner = { expectedUserId: 'min', expectedSlot: preview.state().slot };
    await expect(preview.start({ ...stale, ...owner })).rejects.toMatchObject({ status: 409, code: 'ENGINE_CHANGED' });
    expect(preview.summary().available).toBe(true);
    expect((await preview.start({ ...current, ...owner })).current?.engine).toBe(FREETHROW_RULES.engine);
  });

  it('rejects a stale owner, slot or engine before spending a chance', async () => {
    const input = { requestId: rid('guard'), expectedUserId: 'min', expectedSlot: freeThrowSlot(NOON), expectedEngine: FREETHROW_RULES.engine };
    const open = (change: Record<string, unknown>) => startFreeThrowSet(db as unknown as D1Database, player('min'), { ...input, ...change }, NOON);
    await rejects(open({ expectedUserId: 'siwon' }), 409, 'ACCOUNT_CHANGED');
    await rejects(open({ expectedSlot: input.expectedSlot - 1 }), 409, 'SLOT_CHANGED');
    await rejects(open({ expectedEngine: input.expectedEngine - 1 }), 409, 'ENGINE_CHANGED');
    expect(await db.prepare('SELECT COUNT(*) AS n FROM freethrow_sets').first('n')).toBe(0);
    const started = await open({});
    expect(started.current?.requestId).toBe(input.requestId);
    expect((await open({})).current?.id).toBe(started.current!.id);
  });

  it('derives availability without writing and keeps admins to practice', async () => {
    expect(await getFreeThrowSummary(db as unknown as D1Database, player('min'), NOON)).toEqual({
      available: true, played: false, completed: false, made: 0, nextSlotAt: SLOT_END, serverNow: NOON, isAdmin: false });
    expect(await getFreeThrowSummary(db as unknown as D1Database, admin, NOON)).toMatchObject({ available: false, isAdmin: true });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM freethrow_sets').first('n')).toBe(0);
    await rejects(startFreeThrowSet(db as unknown as D1Database, admin, { requestId: rid('admin') }, NOON), 403, 'CANNOT_PLAY');
  });

  it('opens one set per three-hour slot, and a retried start returns the same set', async () => {
    const set = await start();
    expect(set).toMatchObject({ shots: [], made: 0, completed: false, finished: false, slotStart: freeThrowSlotStart(freeThrowSlot(NOON)), deadline: SLOT_END + FREETHROW_RULES.graceMs, engine: FREETHROW_RULES.engine });
    expect((await start()).id).toBe(set.id);
    await rejects(startFreeThrowSet(db as unknown as D1Database, player('min'), startInput('again'), NOON + 60_000), 409, 'SET_USED');
    const summary = await getFreeThrowSummary(db as unknown as D1Database, player('min'), NOON);
    expect(summary).toMatchObject({ available: false, played: true, completed: false });
    // KST 15:00 opens the next slot.
    expect(await getFreeThrowSummary(db as unknown as D1Database, player('siwon'), SLOT_END)).toMatchObject({ available: true });
    expect(await db.prepare('SELECT date FROM freethrow_sets').first('date')).toBe('2026-11-07');
  });

  it('settles concurrent starts with a single set', async () => {
    const results = await Promise.allSettled(['a', 'b', 'c'].map(label => startFreeThrowSet(db as unknown as D1Database, player('min'), startInput(label), NOON)));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM freethrow_sets').first('n')).toBe(1);
  });

  it('re-simulates the whole set on the server and pays half a point + 5G per goal once', async () => {
    const set = await start();
    const shots = balls(7);
    const done = await finish('min', set.id, shots);
    expect(done.replayed).toBe(false);
    expect(done.current).toMatchObject({ made: 7, completed: true, finished: true, points: 3.5, gold: 35 });
    expect(done.current!.shots).toEqual(shots.map((shot, index) => ({ index, power: shot.power, aim: shot.aim, made: index < 7, kind: simulateShot(shot, shot.t, set.slot).kind })));
    expect(done).toMatchObject({ available: false, played: true, completed: true, made: 7 });
    expect(await ledger(set.id)).toEqual([
      { currency: 'gold', amount: 35, reason: '자유투 익스트림 골', reference: `freethrow:set:${set.id}:gold`, week_start: null },
      { currency: 'score', amount: 3.5, reason: '자유투 익스트림 골', reference: `freethrow:set:${set.id}:score`, week_start: '2026-11-02' },
    ]);
    expect(scoreSource(`freethrow:set:${set.id}:score`, '')).toEqual({ game: 'freethrow', label: '자유투 익스트림' });
    const goldBefore = await db.prepare("SELECT gold FROM user_balances WHERE user_id = 'min'").first('gold');
    // A lost response is retried with the same set: no second simulation or payment.
    const retry = await finish('min', set.id, shots, NOON + 5_000);
    expect(retry.replayed).toBe(true);
    expect(await ledger(set.id)).toHaveLength(2);
    expect(await db.prepare("SELECT gold FROM user_balances WHERE user_id = 'min'").first('gold')).toBe(goldBefore);
    await rejects(finish('min', set.id, balls(8)), 409, 'SET_CONFLICT');
  });

  it('pays nothing for a set without a goal', async () => {
    const set = await start();
    expect((await finish('min', set.id, balls(0))).current).toMatchObject({ made: 0, completed: true, points: 0, gold: 0 });
    expect(await ledger(set.id)).toEqual([]);
  });

  it('takes as many balls as fit in the 30 seconds: 30 goals are 15 points', async () => {
    const set = await start();
    const done = await finish('min', set.id, balls(30));
    expect(done.current).toMatchObject({ made: 30, completed: true, points: 15, gold: 150 });
    expect(done.current!.shots).toHaveLength(30);
    expect(await db.prepare("SELECT SUM(amount) AS n FROM ledger WHERE user_id = 'min' AND currency = 'score' AND reference = ?").bind(`freethrow:set:${set.id}:score`).first('n')).toBe(15);
    // The fastest hand the server accepts fills the set; a set nobody threw in is recorded empty.
    const fastest = Array.from({ length: FREETHROW_MAX_SHOTS }, (_, i) => ({ ...MISS, t: i * FREETHROW_RULES.minGapMs }));
    const full = await start('siwon');
    expect((await finish('siwon', full.id, fastest)).current!.shots).toHaveLength(FREETHROW_MAX_SHOTS);
    const empty = await start('yeseo');
    expect((await finish('yeseo', empty.id, [])).current).toMatchObject({ made: 0, completed: true, finished: true, shots: [] });
  });

  it('refuses a set recorded sooner than its balls can have been thrown', async () => {
    const set = await start();
    // Ten balls a second apart cannot be over five seconds after the set opened.
    await rejects(finish('min', set.id, balls(10), NOON + 5_000), 400, 'INVALID_SET');
    expect((await finish('min', set.id, balls(10), NOON + 9_000)).set.made).toBe(10);
  });

  it('rejects incomplete sets, bad shots and other players\' sets', async () => {
    const set = await start();
    await rejects(finish('siwon', set.id, balls(3)), 404, 'SET_NOT_FOUND');
    await rejects(finishFreeThrowSet(db as unknown as D1Database, admin, { setId: set.id, shots: balls(3) }, NOON), 403, 'CANNOT_PLAY');
    const at = (t: number, shot: { power: number; aim: number } = MAKE) => ({ ...shot, t });
    for (const shots of [
      [at(0, { power: 101, aim: 0 })], [at(0, { power: 50, aim: 0.5 })],
      // Without a time, after the 30 seconds, out of order, faster than a hand, or more than fit.
      [MAKE as Shot], [at(FREETHROW_RULES.durationMs + 1)], [at(2000), at(1000)], [at(0), at(FREETHROW_RULES.minGapMs - 1)], [at(0.5)],
      Array.from({ length: FREETHROW_MAX_SHOTS + 1 }, (_, i) => at(i * FREETHROW_RULES.minGapMs)),
    ]) {
      await rejects(finish('min', set.id, shots), 400, 'INVALID_SET');
    }
    await rejects(finishFreeThrowSet(db as unknown as D1Database, player('min'), { setId: set.id, shots: 'ten' }, NOON), 400, 'INVALID_SET');
    await rejects(finishFreeThrowSet(db as unknown as D1Database, player('min'), { setId: 'nope', shots: balls(3) }, NOON), 400, 'INVALID_SET');
    expect(await db.prepare('SELECT shots, finished_at FROM freethrow_sets').first()).toEqual({ shots: 0, finished_at: null });
  });

  it('records simultaneous retries of one set exactly once', async () => {
    const set = await start();
    const results = await Promise.all([finish('min', set.id, balls(4)), finish('min', set.id, balls(4)), finish('min', set.id, balls(4))]);
    expect(results.filter(result => !result.replayed).length).toBeLessThanOrEqual(1);
    expect(await db.prepare('SELECT shots, made FROM freethrow_sets').first()).toEqual({ shots: 10, made: 4 });
    expect(await ledger(set.id)).toHaveLength(2);
  });

  it('lists only recorded sets on today\'s board; a set left unrecorded ends unfinished', async () => {
    const set = await start();
    await finish('min', set.id, balls(7));
    const left = await start('siwon');
    const board = await getFreeThrowState(db as unknown as D1Database, admin, NOON);
    expect(board.today).toEqual([{ username: 'min', slot: set.slot, slotStart: set.slotStart, made: 7, completed: true }]);
    expect(board.current).toBeNull();
    // The player who left still used the slot; the set closes at its deadline.
    expect(await getFreeThrowSummary(db as unknown as D1Database, player('siwon'), NOON)).toMatchObject({ available: false, played: true, completed: false, made: 0 });
    const closed = freeThrowDeadline(left.slot);
    await rejects(finish('siwon', left.id, balls(9), closed), 409, 'SET_CLOSED');
  });

  it('records a set started late within the grace time, and the next slot opens on time', async () => {
    const late = SLOT_END - 60_000;
    const set = await start('min', late);
    const afterBoundary = SLOT_END + 60_000;
    expect(await getFreeThrowSummary(db as unknown as D1Database, player('min'), afterBoundary)).toMatchObject({ available: true, played: false });
    const state = await getFreeThrowState(db as unknown as D1Database, player('min'), afterBoundary);
    expect(state.current).toMatchObject({ id: set.id, completed: false, finished: false });
    expect((await finish('min', set.id, balls(2), afterBoundary)).set).toMatchObject({ id: set.id, made: 2, completed: true });
    const next = await start('min', afterBoundary, 'next');
    expect(next.slot).toBe(set.slot + 1);
  });

  it('uses the original slot and timed swipes for both preview and server, ignoring client outcomes', async () => {
    const set = await start();
    const shots = [
      { ...MAKE, t: 15_000, made: true, kind: 'swish' },
      { ...MAKE, aim: -27, t: 19_000 },
      { ...MAKE, t: 25_500 },
      { ...MAKE, t: 29_600 },
    ];
    const afterBoundary = SLOT_END + 60_000;
    const saved = await finish('min', set.id, shots, afterBoundary);
    expect(saved.set.shots.map(shot => shot.made)).toEqual([false, true, true, true]);
    expect(saved.set).toMatchObject({ made: 3, points: 1.5, gold: 15 });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(NOON);
    try {
      const preview = createFreeThrowPreview('min');
      const local = await preview.start({ ...startInput('local'), expectedUserId: 'min', expectedSlot: preview.state().slot });
      const setId = local.current!.id;
      clock.mockReturnValue(afterBoundary);
      await expect(preview.finish({ setId, shots: [{ ...MAKE, t: 30_001 }] })).rejects.toMatchObject({ code: 'INVALID_SET' });
      expect((await preview.finish({ setId, shots })).set.shots).toEqual(saved.set.shots);
      expect((await preview.finish({ setId, shots })).replayed).toBe(true);
      expect(preview).toMatchObject({ score: 1.5, gold: 15 });
    } finally { clock.mockRestore(); }
  });

  it('finishes a pre-upgrade set on the fixed hoop and pays once', async () => {
    const set = await start();
    await db.prepare('UPDATE freethrow_sets SET engine = 2 WHERE id = ?').bind(set.id).run();
    const retry = await startFreeThrowSet(db as unknown as D1Database, player('min'), { requestId: set.requestId }, NOON);
    expect(retry.current).toMatchObject({ id: set.id, engine: 2 });
    const shots = [{ ...MAKE, t: 15_000 }];
    const saved = await finish('min', set.id, shots);
    expect(saved.set).toMatchObject({ engine: 2, made: 1, points: 0.5, gold: 5 });
    expect((await finish('min', set.id, shots)).replayed).toBe(true);
    expect((await ledger(set.id)).map(row => row.reason)).toEqual(['자유투 대결 골', '자유투 대결 골']);
  });

  it('finishes a set opened before throws leaned further with the lean it was thrown with', async () => {
    const set = await start();
    await db.prepare('UPDATE freethrow_sets SET engine = 3 WHERE id = ?').bind(set.id).run();
    const saved = await finish('min', set.id, [{ ...MAKE, aim: -64, t: 19_000 }, { ...MAKE, aim: -27, t: 20_000 }]);
    expect(saved.set).toMatchObject({ engine: 3, made: 1, gold: 5 });
    expect(saved.set.shots.map(shot => shot.made)).toEqual([true, false]);
    expect((await ledger(set.id)).map(row => row.reason)).toEqual(['자유투 익스트림 골', '자유투 익스트림 골']);
  });

  it('closes sets recorded with an unknown engine instead of re-simulating them differently', async () => {
    const set = await start();
    await db.prepare('UPDATE freethrow_sets SET engine = 0 + ? WHERE id = ?').bind(FREETHROW_RULES.engine + 1, set.id).run();
    await rejects(finish('min', set.id, balls(3)), 409, 'ENGINE_CHANGED');
  });

  it('earns the sheet\'s free-throw achievements from official sets only', async () => {
    const keys = async (now = NOON) => (await syncAchievements(db as unknown as D1Database, 'min', new Date(now)))
      .filter(item => item.key.startsWith('freethrow')).map(item => `${item.key}:${item.periodKey}`).sort();
    expect(await keys()).toEqual([]);
    const set = await start();
    expect(await keys()).toEqual(['freethrow_join:']);
    await finish('min', set.id, balls(10));
    expect(await keys()).toEqual(['freethrow_10:2026-11-07', 'freethrow_5:2026-11-07']);
    // A second qualifying set the same day earns nothing new (one per day).
    const later = SLOT_END + FREETHROW_RULES.graceMs;
    const next = await start('min', later, 'later');
    await finish('min', next.id, balls(12, 12, next.slot), later + FREETHROW_RULES.durationMs);
    expect(await keys(later)).toEqual([]);
    // Twenty goals in one set.
    const twenty = await start('min', later + FREETHROW_RULES.setIntervalMs, 'twenty');
    await finish('min', twenty.id, balls(20, 20, twenty.slot), later + FREETHROW_RULES.setIntervalMs + FREETHROW_RULES.durationMs);
    expect(await keys(later + FREETHROW_RULES.setIntervalMs)).toEqual(['freethrow_20:2026-11-07']);
    // No goal only counts when ten or more balls were thrown: sitting a set out earns nothing.
    const idle = await start('siwon', later, 'idle');
    await finish('siwon', idle.id, balls(0, 9), later + FREETHROW_RULES.durationMs);
    expect((await syncAchievements(db as unknown as D1Database, 'siwon', new Date(later))).map(item => item.key).filter(key => key.startsWith('freethrow'))).toEqual(['freethrow_join']);
    const zero = await start('min', later + 2 * FREETHROW_RULES.setIntervalMs, 'zero');
    expect(await keys(later + 2 * FREETHROW_RULES.setIntervalMs)).toEqual([]);
    await finish('min', zero.id, balls(0), later + 2 * FREETHROW_RULES.setIntervalMs + FREETHROW_RULES.durationMs);
    expect(await keys(later + 2 * FREETHROW_RULES.setIntervalMs)).toEqual(['freethrow_zero:']);
  });
});

describe('custom opening hours', () => {
  it('preserves the grace of a set created between migration and deployment', async () => {
    const binding = db as unknown as D1Database;
    const set = await start('min', SLOT_END - 60_000);
    await db.prepare('UPDATE freethrow_sets SET deadline_ms = NULL WHERE id = ?').bind(set.id).run();
    const read = (now: number) => getFreeThrowState(binding, player('min'), now);
    expect((await read(SLOT_END)).current?.id).toBe(set.id);
    expect((await read(SLOT_END + FREETHROW_RULES.graceMs)).current).toBeNull();
  });

  it('carries the last opening past midnight, rejects stale starts, and restores standard slots', async () => {
    const at = (time: string) => Date.parse(`2026-11-0${time}:00+09:00`);
    const binding = db as unknown as D1Database;
    await db.prepare(`INSERT INTO operation_settings (target, effective_from, settings_json, updated_by, updated_at) VALUES
      ('freethrow', '2026-11-07', '{"startHour":10,"intervalHours":5}', 'admin', '2026-11-06T00:00:00Z'),
      ('freethrow', '2026-11-09', '{"startHour":0,"intervalHours":3}', 'admin', '2026-11-08T00:00:00Z')`).run();
    const before = await getFreeThrowState(binding, player('min'), at('7T22:00'));
    expect(before).toMatchObject({ slotStart: at('7T20:00'), nextSlotAt: at('8T10:00'), hours: { startHour: 10, intervalHours: 5 } });
    const input = { ...startInput('next-day'), expectedSlot: before.slot, expectedUserId: 'min' };
    const set = (await startFreeThrowSet(binding, player('min'), input, at('8T02:00'))).current!;
    expect(set.slot).toBe(before.slot);
    expect(set.deadline).toBe(at('8T10:00') + FREETHROW_RULES.graceMs);
    await rejects(start('min', at('8T09:59'), 'no-duplicate'), 409, 'SET_USED');
    const done = await finish('min', set.id, balls(4, 10, set.slot), at('8T02:01'));
    expect(done.set).toMatchObject({ made: 4, points: 2, gold: 20 });
    expect(done.today).toEqual([expect.objectContaining({ slotStart: at('7T20:00') })]);
    await rejects(startFreeThrowSet(binding, player('min'), { ...startInput('stale'), expectedSlot: set.slot }, at('8T10:00')), 409, 'SLOT_CHANGED');
    expect((await getFreeThrowSummary(binding, player('min'), at('8T10:00')))).toMatchObject({ available: true, nextSlotAt: at('8T15:00') });
    const restored = await start('min', at('9T00:00'), 'restored');
    expect(restored.slot).toBe(freeThrowSlot(at('9T00:00')));
  });
});

describe('23:50 daily close', () => {
  // The 21시 slot of Sunday 2026-11-08 KST, whose grace runs past midnight.
  const at = (kst: string) => Date.parse(`${kst}+09:00`);
  it('refuses a new official set from 23:50 to midnight', async () => {
    await rejects(start('min', at('2026-11-08T23:50:00'), 'closed'), 409, 'PLAY_CLOSED');
    await rejects(start('min', at('2026-11-08T23:59:59'), 'closed-2'), 409, 'PLAY_CLOSED');
  });
  it('pays gold but no score for a set recorded after the day closed, including the grace past midnight', async () => {
    const before = await start('min', at('2026-11-08T23:40:00'), 'before');
    expect((await finish('min', before.id, balls(3), at('2026-11-08T23:45:00'))).current).toMatchObject({ made: 3, points: 1.5, gold: 15 });
    await db.prepare('DELETE FROM freethrow_sets').run();
    const late = await start('min', at('2026-11-08T23:40:00'), 'late');
    expect((await finish('min', late.id, balls(3), at('2026-11-09T00:05:00'))).set).toMatchObject({ made: 3, points: 0, gold: 15 });
    expect((await ledger(late.id)).map(row => row.currency)).toEqual(['gold']);
  });
});
