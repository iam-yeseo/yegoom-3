import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SUBWAY_RULES, subwayDeadline, subwaySlot, subwaySlotStart } from '../shared/balance';
import { SUBWAY_TICK_MS, simulateRun, subwayCourse, type SubwayInput } from '../shared/subway-engine';
import { achievementScopesFor, syncAchievements } from '../worker/achievements';
import { readHomeSchedule } from '../worker/solo-hours';
import { SubwayError, finishSubwayRun, getSubwayState, getSubwaySummary, startSubwayRun } from '../worker/subway';
import { findStop, planStop } from './subway-plan';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const player = (id: string) => ({ id, role: 'player' as const });
const admin = { id: 'admin', role: 'admin' as const };
// 2026-12-01 09:30 KST.
const START = Date.parse('2026-12-01T09:30:00+09:00');
const SLOT = subwaySlot(START);
const NEXT = subwaySlotStart(SLOT + 1);
const COURSE = subwayCourse(SLOT);
/** Long enough after the start for any run to have been driven. */
const LATER = START + 5 * 60_000;

let mf: Miniflare; let db: Database;
const d1 = () => db as unknown as D1Database;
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
  expect(error).toBeInstanceOf(SubwayError);
  expect(error).toMatchObject({ status, code });
}
const rid = (label: string) => `req-${label}-0123456789abcdef`;
async function start(user = 'min', now = START, label = 'start') {
  const state = await startSubwayRun(d1(), player(user), { requestId: rid(`${user}-${label}`) }, now);
  return state.current!;
}
const finish = (user: string, runId: string, inputs: SubwayInput[], now = LATER) => finishSubwayRun(d1(), player(user), { runId, inputs }, now);
/** The ledger is append-only, so each test reads the rows of its own runs. */
const ledger = async (...runIds: string[]) => (await db.prepare('SELECT currency, amount, reason, reference, week_start FROM ledger WHERE reference IN (SELECT value FROM json_each(?)) ORDER BY created_at')
  .bind(JSON.stringify(runIds.map(id => `subway:run:${id}:gold`))).all<{ currency: string; amount: number; reason: string; reference: string; week_start: string | null }>()).results;

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  await migrate(db);
});
afterAll(async () => { await mf.dispose(); });
beforeEach(async () => {
  for (const table of ['subway_runs', 'achievements', 'notifications', 'operation_settings']) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare('DELETE FROM users').run().catch(() => {});
  for (const [id, role] of [['min', 'player'], ['siwon', 'player'], ['admin', 'admin']] as const) {
    await db.prepare('INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)').bind(id, id, id, 'x', role).run();
  }
});

describe('operator-defined subway hours', () => {
  const at = (day: number, hour: number) => Date.parse(`2026-12-0${day}T${String(hour).padStart(2, '0')}:00:00+09:00`);
  const schedule = (day: number, startHour: number, intervalHours: number) =>
    db.prepare(`INSERT INTO operation_settings (target, effective_from, settings_json, updated_by, updated_at)
      VALUES ('subway', ?, ?, 'admin', '2026-11-30T00:00:00Z')`)
      .bind(`2026-12-0${day}`, JSON.stringify({ startHour, intervalHours })).run();

  it('shares actual openings and UTC hour IDs between bootstrap, departures and starts', async () => {
    await schedule(1, 9, 5);
    await schedule(2, 12, 24);
    const min = player('min');
    const now = at(1, 16);
    const { windows } = await readHomeSchedule(d1(), now);
    const state = await getSubwayState(d1(), min, now);
    expect(state).toMatchObject({ ...windows.subway, slot: subwaySlot(at(1, 14)), nextSlotAt: at(1, 19) });
    expect((await getSubwaySummary(d1(), min, now, windows)).nextSlotAt).toBe(state.nextSlotAt);
    // The next two noons repeat the 14:00 and 19:00 lines. Preview only new lines.
    expect(state.departures!.slice(0, 3).map(d => subwaySlotStart(d.slot))).toEqual([at(1, 14), at(1, 19), at(4, 12)]);
    await rejects(startSubwayRun(d1(), min, { requestId: rid('stale'), expectedSlot: subwaySlot(now) }, now), 409, 'SLOT_CHANGED');
    const current = await start('min', now);
    expect(current).toMatchObject({ ...state.departures![0], deadline: at(1, 19) + SUBWAY_RULES.graceMs });
    await rejects(startSubwayRun(d1(), min, { requestId: rid('again') }, at(1, 18)), 409, 'RUN_USED');
    const next = await start('min', at(2, 1), 'late');
    expect(next).toMatchObject({ ...state.departures![1], deadline: at(2, 12) + SUBWAY_RULES.graceMs });
    expect((await finish('min', next.id, [], at(2, 2))).today).toMatchObject([{ username: 'min', slot: next.slot }]);
    expect((await getSubwayState(d1(), min, at(2, 11))).available).toBe(false);
    expect((await getSubwayState(d1(), min, at(2, 12))).available).toBe(true);
  });

  it('keeps the deadline and line of a run started before tomorrow was rescheduled', async () => {
    await schedule(1, 12, 24);
    const run = await start('min', at(1, 19));
    expect(run.deadline).toBe(at(2, 12) + SUBWAY_RULES.graceMs);
    await schedule(2, 5, 3);
    const state = await getSubwayState(d1(), player('min'), at(2, 9));
    expect(state).toMatchObject({ slotStart: at(2, 8), nextSlotAt: at(2, 11), available: true, current: run });
    expect((await finish('min', run.id, [], run.deadline - 1)).run).toMatchObject({ line: run.line, completed: true });
    expect(await ledger(run.id)).toHaveLength(1);
  });

  it('recovers a run started by the hourly Worker after migration, only until the legacy deadline', async () => {
    const run = await start();
    await db.prepare('UPDATE subway_runs SET deadline_ms = NULL, line = NULL WHERE id = ?').bind(run.id).run();
    expect((await getSubwayState(d1(), player('min'), NEXT)).current).toEqual(run);
    expect((await getSubwayState(d1(), player('min'), run.deadline)).current).toBeNull();
    await rejects(finish('min', run.id, [], run.deadline), 409, 'RUN_CLOSED');
  });
});

describe('subway runs', () => {
  it('derives availability without writing and keeps admins out', async () => {
    expect(await getSubwaySummary(d1(), player('min'), START)).toEqual({
      available: true, played: false, completed: false, kind: null, errorCm: null, gold: 0, nextSlotAt: NEXT, serverNow: START, isAdmin: false });
    expect(await getSubwaySummary(d1(), admin, START)).toMatchObject({ available: false, isAdmin: true });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM subway_runs').first('n')).toBe(0);
    await rejects(startSubwayRun(d1(), admin, { requestId: rid('admin') }, START), 403, 'CANNOT_PLAY');
  });

  it('opens one run per hour, and a retried start returns the same run', async () => {
    const run = await start();
    expect(run).toMatchObject({ completed: false, finished: false, kind: null, errorCm: null, gold: 0, slotStart: subwaySlotStart(SLOT), deadline: NEXT + SUBWAY_RULES.graceMs, engine: SUBWAY_RULES.engine });
    expect((await start()).id).toBe(run.id);
    await rejects(startSubwayRun(d1(), player('min'), { requestId: rid('again') }, START + 60_000), 409, 'RUN_USED');
    expect(await getSubwaySummary(d1(), player('min'), START)).toMatchObject({ available: false, played: true, completed: false });
    expect(await db.prepare('SELECT date FROM subway_runs').first('date')).toBe('2026-12-01');
    // The next hour opens a new one.
    expect((await start('min', NEXT + 1000, 'next')).id).not.toBe(run.id);
  });

  it('records a run by simulating its brake moves again, and pays gold only', async () => {
    const run = await start();
    const { inputs, result } = planStop(COURSE);
    const done = await finish('min', run.id, inputs);
    expect(done.replayed).toBe(false);
    expect(done.run).toMatchObject({ completed: true, finished: true, kind: 'stop', errorCm: result.errorCm });
    expect(done.run.gold).toBeGreaterThanOrEqual(1500);
    expect(done).toMatchObject({ available: false, played: true, completed: true, kind: 'stop', errorCm: result.errorCm, gold: done.run.gold });
    const rows = await ledger(run.id);
    expect(rows).toEqual([{ currency: 'gold', amount: done.run.gold, reason: expect.stringMatching(/^초속 0cm · 정지위치 /), reference: `subway:run:${run.id}:gold`, week_start: null }]);
    // A lost response is retried with the same record: no second payment; a different one is refused.
    expect((await finish('min', run.id, inputs, LATER + 5000)).replayed).toBe(true);
    expect(await ledger(run.id)).toHaveLength(1);
    await rejects(finish('min', run.id, [[0, 7]]), 409, 'RUN_CONFLICT');
  });

  it('refuses a run recorded sooner than its last brake move can have happened', async () => {
    const run = await start();
    const { inputs } = planStop(COURSE), lastMove = inputs.at(-1)![0] * SUBWAY_TICK_MS;
    expect(lastMove).toBeGreaterThan(10_000);
    await rejects(finish('min', run.id, inputs, START + 3_000), 400, 'INVALID_RUN');
    expect((await finish('min', run.id, inputs, START + lastMove)).run.completed).toBe(true);
  });

  it('pays every tier, and 50G for a train that runs through', async () => {
    const tiers: [number, (cm: number) => boolean][] = [[1000, cm => Math.abs(cm) > 10 && Math.abs(cm) <= 30], [500, cm => Math.abs(cm) > 30 && Math.abs(cm) <= 100],
      [100, cm => Math.abs(cm) > 100 && Math.abs(cm) <= 300], [50, cm => cm < -300]];
    let now = START;
    const ids: string[] = [];
    for (const [gold, accept] of tiers) {
      const run = await start('min', now, `tier-${gold}`);
      const course = subwayCourse(run.slot);
      const done = await finish('min', run.id, findStop(course, 6, result => result.kind === 'stop' && accept(result.errorCm)), now + 5 * 60_000);
      expect(done.run).toMatchObject({ kind: 'stop', gold });
      ids.push(run.id);
      now += SUBWAY_RULES.slotMs;
    }
    const through = await start('min', now, 'through');
    expect((await finish('min', through.id, [], now + 5 * 60_000)).run).toMatchObject({ kind: 'pass', gold: 50 });
    const rows = await ledger(...ids, through.id);
    expect(rows.map(row => row.amount)).toEqual([1000, 500, 100, 50, 50]);
    expect(rows.at(-1)!.reason).toBe('초속 0cm · 무정차 통과');
  });

  it('refuses invalid records and other players\' runs', async () => {
    const run = await start();
    for (const inputs of [null, [[0, 9]], [[5, 1], [5, 2]], [[1.5, 1]]]) {
      await rejects(finishSubwayRun(d1(), player('min'), { runId: run.id, inputs }, LATER), 400, 'INVALID_RUN');
    }
    await rejects(finishSubwayRun(d1(), player('min'), { runId: 'nope', inputs: [] }, LATER), 400, 'INVALID_RUN');
    const { inputs } = planStop(COURSE);
    await rejects(finish('siwon', run.id, inputs), 404, 'RUN_NOT_FOUND');
    await rejects(finishSubwayRun(d1(), admin, { runId: run.id, inputs }, LATER), 403, 'CANNOT_PLAY');
    expect(await db.prepare('SELECT finished_at FROM subway_runs').first('finished_at')).toBeNull();
    expect(await ledger(run.id)).toEqual([]);
  });

  it('records simultaneous retries of one run exactly once', async () => {
    const run = await start();
    const { inputs } = planStop(COURSE);
    const results = await Promise.all([finish('min', run.id, inputs), finish('min', run.id, inputs), finish('min', run.id, inputs)]);
    expect(results.filter(result => !result.replayed).length).toBeLessThanOrEqual(1);
    expect(await ledger(run.id)).toHaveLength(1);
  });

  it('a run left unrecorded ends unfinished; a late start may be recorded within the grace time', async () => {
    const late = await start('min', NEXT - 30_000);
    // In the next hour a new run may start while the late one can still be recorded.
    expect(await getSubwaySummary(d1(), player('min'), NEXT + 1000)).toMatchObject({ available: true, played: false });
    expect((await finish('min', late.id, [], NEXT + 60_000)).run).toMatchObject({ id: late.id, completed: true, kind: 'pass' });
    const left = await start('siwon', START);
    await rejects(finish('siwon', left.id, [], subwayDeadline(SLOT)), 409, 'RUN_CLOSED');
    expect((await getSubwayState(d1(), player('siwon'), START + 60_000)).current).toMatchObject({ id: left.id, completed: false, finished: false });
  });

  it('takes no new run during the 23:50 close, but still records one that was already running', async () => {
    const closed = Date.parse('2026-12-01T23:55:00+09:00');
    expect(await getSubwaySummary(d1(), player('min'), closed)).toMatchObject({ available: false, played: false });
    await rejects(startSubwayRun(d1(), player('min'), { requestId: rid('closed') }, closed), 409, 'PLAY_CLOSED');
    const evening = Date.parse('2026-12-01T23:49:30+09:00');
    const run = await start('min', evening, 'evening');
    expect((await finish('min', run.id, [], evening + 2 * 60_000)).run).toMatchObject({ completed: true, gold: 50 });
  });

  it('shows only recorded runs on today\'s board', async () => {
    const mine = await start();
    const { inputs, result } = planStop(COURSE);
    const done = await finish('min', mine.id, inputs);
    await start('siwon');
    const state = await getSubwayState(d1(), admin, LATER);
    expect(state.today).toEqual([{ username: 'min', slot: SLOT, slotStart: subwaySlotStart(SLOT), kind: 'stop', errorCm: result.errorCm, gold: done.run.gold }]);
    expect(state.current).toBeNull();
  });
});

describe('subway achievements', () => {
  const keys = async (user = 'min') => (await db.prepare("SELECT key FROM achievements WHERE user_id = ? AND key LIKE 'subway_%' ORDER BY key").bind(user).all<{ key: string }>()).results.map(row => row.key);
  const sync = (user = 'min') => syncAchievements(d1(), user, new Date(LATER), [], achievementScopesFor('/api/subway/finish'));
  const record = (id: string, slot: number, kind: string | null, errorCm: number | null) => db.prepare(`INSERT INTO subway_runs (id, user_id, request_id, slot, date, engine, kind, error_cm, gold, created_at, finished_at)
    VALUES (?, 'min', ?, ?, '2026-12-01', 1, ?, ?, 0, '2026-12-01T00:00:00Z', ?)`).bind(id, id, slot, kind, errorCm, kind ? '2026-12-01T00:01:00Z' : null).run();

  it('checks only the subway facts after a subway write', () => {
    expect(achievementScopesFor('/api/subway/runs')).toEqual(['subway']);
    expect(achievementScopesFor('/api/subway/finish')).toEqual(['subway']);
  });
  it('credits the first run as soon as it starts, and nothing else until a stop is recorded', async () => {
    await record('a', 1, null, null);
    await sync();
    expect(await keys()).toEqual(['subway_join']);
  });
  it('credits stops by how far from the mark they are, once each', async () => {
    await record('a', 1, 'stop', 11);
    await record('b', 2, 'stop', 300);
    await record('c', 3, 'pass', 0);
    await sync();
    expect(await keys()).toEqual(['subway_join', 'subway_pass']);
    await record('d', 4, 'late', -10);
    await record('e', 5, 'stop', 301);
    await sync();
    expect(await keys()).toEqual(['subway_10', 'subway_join', 'subway_overrun', 'subway_pass']);
    await record('f', 6, 'stop', 0);
    await record('g', 7, 'stop', -5000);
    await sync(); await sync();
    expect(await keys()).toEqual(['subway_0', 'subway_10', 'subway_join', 'subway_overrun', 'subway_pass']);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM achievements WHERE user_id = 'min' AND key LIKE 'subway_%'").first('n')).toBe(5);
  });
  it('a real recorded stop within 10cm unlocks through the same path', async () => {
    const run = await start();
    const { inputs } = planStop(COURSE);
    expect(Math.abs(simulateRun(COURSE, inputs).errorCm)).toBeLessThanOrEqual(10);
    await finish('min', run.id, inputs);
    await sync();
    expect(await keys()).toContain('subway_10');
  });
});
