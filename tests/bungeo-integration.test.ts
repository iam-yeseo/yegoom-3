import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { DURATION, HEATS, ITEMS, newProfile, SLOT_MS, slotAt, type Action } from '../shared/bungeo';
import worker, { type Env } from '../worker';
import { bungeoRoute } from '../worker/bungeo';
import { hashToken } from '../worker/crypto';

const player = { id: 'min', role: 'player' } as const;
const admin = { id: 'admin', role: 'admin' } as const;
const now = Date.parse('2026-12-10T19:00:00+09:00');
const slot = slotAt(now), next = slot + SLOT_MS;
const token = 'ab'.repeat(32);
const start = { op: 'start', requestId: 'start', revision: 0, expectedSlot: slot };
const bake = { type: 'bake', mold: 0, flavor: 0 };
const finish = { op: 'sync', requestId: 'finish', revision: 1, elapsed: DURATION };
let mf: Miniflare, db: D1Database, metrics: string;
const play = (input?: Record<string, unknown>, time = now) => bungeoRoute(db, player, input, time);
const report = (time: number) => db.prepare(metrics.replace("unixepoch('now') * 1000", String(time))).first();

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  for (const name of (await readdir(new URL('../migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()) {
    const statements: D1PreparedStatement[] = [];
    let sql = '';
    for (const source of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = source.trim();
      if (!line || line.startsWith('--')) continue;
      sql += line + '\n';
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(sql) || /\bEND;$/i.test(line))) {
        statements.push(db.prepare(sql));
        sql = '';
      }
    }
    await db.batch(statements);
  }
  await db.prepare(`INSERT INTO users(id, username, display_name, password_hash, role) VALUES
    ('min','min','민','x','player'), ('admin','admin','관리자','x','admin')`).run();
  await db.prepare("INSERT INTO sessions VALUES (?, 'min', ?, ?)").bind(await hashToken(token), Date.parse('2099-01-01'), now).run();
  metrics = await readFile(new URL('../docs/bungeo-metrics.sql', import.meta.url), 'utf8');
});
beforeEach(async () => {
  await db.batch(['bungeo_shops', 'bungeo_runs', 'game_switches', 'operation_settings'].map(table => db.prepare(`DELETE FROM ${table}`)));
});
afterAll(async () => { await mf.dispose(); });

describe('[실험실] 붕어빵 타이쿤', () => {
  it('checks the session, account, origin and switch, but permits an existing wave to save', async () => {
    const waitUntil = vi.fn();
    const request = (payload?: unknown, expected = 'min', cookie = token, origin = 'https://example.org') =>
      worker.fetch(new Request('https://example.org/api/bungeo', {
        method: payload ? 'POST' : 'GET',
        headers: { 'X-Expected-User-Id': expected, Cookie: `yegoom_session=${cookie}`, Origin: origin, 'Content-Type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
      }), { DB: db } as Env, { waitUntil } as unknown as ExecutionContext);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect((await request(undefined, 'min', '')).status).toBe(401);
      expect((await request(start, 'admin')).status).toBe(409);
      expect((await request(start, 'min', token, 'https://example.net')).status).toBe(403);
      expect((await request({ ...start, extra: 'a'.repeat(65536) })).status).toBe(413);
      expect(await (await request()).json()).toMatchObject({ revision: 0, run: null, history: [] });
      expect((await request(start)).status).toBe(200);
      await db.prepare("INSERT INTO game_switches VALUES ('bungeo', 0, '2026-12-10', 'admin')").run();
      expect(await (await request(start)).json()).toMatchObject({ error: { code: 'GAME_PAUSED' } });
      clock.mockReturnValue(now + DURATION);
      expect(await (await request(finish)).json()).toMatchObject({ revision: 2, run: { finished: true } });
      expect(waitUntil).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });

  it('commits one checkpoint per revision, recovering lost replies and rejecting conflicting actions', async () => {
    const [first, retry] = await Promise.all([play(start), play(start)]);
    expect(retry).toEqual(first);
    expect(first).toMatchObject({ revision: 1, run: { slot, elapsed: 0, finished: false } });
    await expect(play({ ...start, requestId: 'again', revision: 1 })).rejects.toMatchObject({ code: 'BUNGEO_CONFLICT' });
    await expect(play({ ...start, expectedSlot: next })).rejects.toMatchObject({ code: 'BUNGEO_CONFLICT' });
    const sync = { op: 'sync', revision: 1, requestId: 'save', elapsed: 2000, actions: [{ at: 1000, action: bake }] };
    const both = await Promise.allSettled([play(sync, now + 2000), play({ ...sync, requestId: 'other' }, now + 2000)]);
    expect(both.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(both.find(r => r.status === 'rejected')).toMatchObject({ reason: { code: 'BUNGEO_CONFLICT' } });
    const loaded = await play(undefined, now + 90_000);
    expect(loaded).toMatchObject({ revision: 2, run: { elapsed: 2000 } });
    expect(loaded.run!.molds[0]).toMatchObject({ flavor: 0, side: 1, started: 1000 });
    expect((await bungeoRoute(db, admin, undefined, now)).run).toBeNull();
  });

  it('rejects fabricated times, malformed or impossible actions and in-wave setup without partial writes', async () => {
    await expect(play({ op: 'setup', revision: 0, requestId: 'name', setup: { type: 'name', name: '아홉글자가넘는가게' } }))
      .rejects.toMatchObject({ status: 400 });
    await expect(play({ ...start, expectedSlot: next })).rejects.toMatchObject({ status: 409 });
    const first = await play(start);
    await expect(play(finish)).rejects.toMatchObject({ status: 400 });
    for (const actions of [
      [{ at: 1, action: bake }, { at: 0, action: { ...bake, mold: 1 } }],
      [{ at: 1, action: bake }, { at: 2, action: bake }],
      [{ at: 1, action: { ...bake, flavor: -1 } }], [{ at: 1, action: { type: 'flip', mold: 0 } }],
      [{ at: 501, action: bake }], [{ at: 0.5, action: bake }], [null], Array(513).fill({ at: 1, action: bake }),
    ]) await expect(play({ ...finish, actions, elapsed: 500 })).rejects.toMatchObject({ code: 'INVALID_BUNGEO' });
    await expect(play({ op: 'setup', revision: 1, requestId: 'a', setup: { type: 'heat', index: 4 } })).rejects.toMatchObject({ status: 409 });
    expect(await play()).toEqual(first);
  });

  it('replays a sale, settles once and stores lab data only, even for identical concurrent finishes', async () => {
    const { run } = await play(start);
    const customer = run!.customers[0]!;
    const side = HEATS[run!.heat].seconds * 1000;
    const save = await play({
      ...finish, elapsed: side * 2, requestId: 'bake',
      actions: [
        { at: 0, action: { ...bake, flavor: customer.flavor } },
        { at: side, action: { type: 'flip', mold: 0 } },
        { at: side * 2, action: { type: 'take', mold: 0 } },
      ],
    }, now + side * 2);
    const input = {
      ...finish, revision: save.revision, profile: { gold: 999999 }, stats: { sold: 999 },
      actions: [{ at: side * 2, action: { type: 'serve', customer: customer.id, fish: save.run!.rack[0]!.id } }],
    };
    const [done, duplicate] = await Promise.all([play(input, now + DURATION), play(input, now + DURATION)]);
    expect(duplicate).toEqual(done);
    expect(done.run!.stats.sold).toBe(1);
    expect(done.profile).toMatchObject({ plays: 1, xp: done.run!.stats.xp, gold: newProfile().gold + done.run!.stats.profit });
    expect(done.history).toEqual([{ slot, elapsed: done.run!.elapsed, expired: false, stats: done.run!.stats }]);
    expect(await play(input, now + DURATION)).toEqual(done);
    await bungeoRoute(db, admin, start, now);
    await bungeoRoute(db, admin, finish, now + DURATION);
    expect(await report(next)).toMatchObject({ players: 1, waves: 1, completed: 1, expired: 0, sold: 1, mean_actions: 4 });
    for (const name of ['ledger', 'inventory_ledger', 'achievements', 'notifications', 'achievement_scans']) {
      expect(await db.prepare(`SELECT COUNT(*) AS n FROM ${name}`).first('n'), name).toBe(0);
    }
  });

  it('closes early on a sell-out and spends only simulated funds when buying a newly unlocked item', async () => {
    const buy = { op: 'setup', revision: 0, requestId: 'buy', setup: { type: 'buy', id: 'mint' } };
    await expect(play(buy)).rejects.toMatchObject({ code: 'BUNGEO_SETUP' });
    const run = (await play(start)).run!;
    const customers = [...run.customers, ...run.queue];
    const side = HEATS[run.heat].seconds * 1000;
    const actions: { at: number; action: Action }[] = [];
    let elapsed = 0;
    for (let i = 0; i < customers.length; i += run.molds.length) {
      const group = customers.slice(i, i + run.molds.length);
      group.forEach(({ flavor }, mold) => actions.push({ at: elapsed, action: { type: 'bake', mold, flavor } }));
      elapsed += side;
      group.forEach((_, mold) => actions.push({ at: elapsed, action: { type: 'flip', mold } }));
      elapsed += side;
      group.forEach(({ id }, mold) => actions.push({ at: elapsed, action: { type: 'take', mold, customer: id } }));
    }
    const done = await play({ ...finish, actions, elapsed }, now + elapsed);
    expect(elapsed).toBeLessThan(DURATION);
    expect(done.run).toMatchObject({ finished: true, elapsed, stats: { served: customers.length } });
    const purchase = { ...buy, revision: done.revision };
    const [first, retry] = await Promise.all([play(purchase, now + elapsed), play(purchase, now + elapsed)]);
    expect(first).toEqual(retry);
    expect(first.profile).toMatchObject({
      gold: done.profile.gold - ITEMS.find(item => item.id === 'mint')!.cost, owned: ['mint'], equipped: ['mint'],
    });
    expect(first.history).toEqual(done.history);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM ledger').first('n')).toBe(0);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM user_balances').first('n')).toBe(0);
  });

  it('settles only saved time when the slot rolls over, and accounts for players who never return', async () => {
    await play(start);
    const saved = await play({ ...finish, elapsed: 4_000, actions: [{ at: 250, action: bake }] }, now + 4_000);
    // Existing checkpoints predate the stored closing time.
    await db.prepare("UPDATE bungeo_shops SET run_json = json_remove(run_json, '$.endsAt') WHERE user_id = 'min'").run();
    expect(await report(next - 1)).toBeNull();
    expect(await report(next)).toMatchObject({ players: 1, waves: 1, expired: 1, mean_play_seconds: 4 });
    const [one, two] = await Promise.all([play(undefined, next), play(undefined, next)]);
    expect(one).toEqual(two);
    expect(one.run).toBeNull();
    expect(one.history).toEqual([{ slot, elapsed: 4000, stats: saved.run!.stats, expired: true }]);
    expect(one.profile.plays).toBe(1);
    expect(await report(next)).toMatchObject({ players: 1, waves: 1, expired: 1 });
    await expect(play({ ...finish, revision: 3, requestId: 'late' }, next)).rejects.toMatchObject({ status: 409 });
    const later = await play({ ...start, revision: one.revision, requestId: 'new', expectedSlot: next }, next);
    expect(later.run?.slot).toBe(next);
  });

  it('honors custom openings, archives the original wave end across midnight and restores default hours', async () => {
    const hour = 3_600_000, first = now - 10 * hour, second = first + 5 * hour;
    const midnight = now + 5 * hour, close = midnight - 600_000;
    const hours = { startHour: 9, intervalHours: 5 };
    await db.prepare(`INSERT INTO operation_settings VALUES
      ('bungeo','2026-12-10',?,'admin','2026-12-09'),
      ('bungeo','2026-12-11',?,'admin','2026-12-10'),
      ('bungeo','2026-12-12',?,'admin','2026-12-11')`)
      .bind(JSON.stringify(hours), JSON.stringify({ startHour: 8, intervalHours: 1 }),
        JSON.stringify({ startHour: 0, intervalHours: 2 })).run();
    expect(await play(undefined, first - 1)).toMatchObject({ hours, closed: true, slot: first, nextSlotAt: first });
    await expect(play({ ...start, expectedSlot: first }, first - 1)).rejects.toMatchObject({ code: 'BUNGEO_CLOSED' });
    expect(await play({ ...start, expectedSlot: first }, first)).toMatchObject({
      closed: false, slot: first, nextSlotAt: second, run: { endsAt: second },
    });
    expect(await play({ ...finish, elapsed: 4_000 }, second - 1)).toMatchObject({ run: { slot: first, finished: false } });
    expect(await report(second - 1)).toBeNull();
    expect(await report(second)).toMatchObject({ waves: 1, expired: 1 });
    const later = await play(undefined, second);
    expect(later).toMatchObject({ slot: second, nextSlotAt: now, run: null, history: [{ slot: first, expired: true }] });
    await expect(play({ ...start, requestId: 'stale', expectedSlot: first, revision: later.revision }, second))
      .rejects.toMatchObject({ code: 'BUNGEO_CONFLICT' });
    const tomorrow = midnight + 8 * hour;
    expect(await play({ ...start, requestId: 'last', expectedSlot: now, revision: later.revision }, now))
      .toMatchObject({ slot: now, nextSlotAt: tomorrow, run: { endsAt: close } });
    expect(await report(close - 1)).toMatchObject({ waves: 1 });
    expect(await report(close)).toMatchObject({ waves: 2 });
    const morning = await play(undefined, midnight);
    expect(morning).toMatchObject({ closed: true, slot: tomorrow, nextSlotAt: tomorrow, run: null });
    expect(await db.prepare('SELECT finished_at FROM bungeo_runs ORDER BY slot').all())
      .toMatchObject({ results: [{ finished_at: second }, { finished_at: close }] });
    expect(await play(undefined, tomorrow)).toMatchObject({ closed: false, slot: tomorrow, nextSlotAt: tomorrow + hour });
    const restored = midnight + 24 * hour;
    expect(await play(undefined, restored)).toMatchObject({ closed: false, slot: restored, nextSlotAt: restored + SLOT_MS });
  });

  it('locks the first name, closes at 23:50 KST and reopens with naming available at midnight', async () => {
    const close = Date.parse('2026-12-10T23:50:00+09:00');
    const midnight = close + 600_000;
    const name = { op: 'setup', setup: { type: 'name', name: '첫날' }, requestId: 'title', revision: 0 };
    await play(name);
    await play({ ...start, revision: 1 });
    const after = await play(undefined, next);
    await expect(play({ ...name, requestId: 'again', revision: after.revision }, next)).rejects.toMatchObject({ status: 409 });
    await play({ ...start, expectedSlot: slotAt(close), revision: after.revision, requestId: 'late' }, close - 1);
    expect(await report(close - 1)).toMatchObject({ waves: 1 });
    expect(await report(close)).toMatchObject({ waves: 2 });
    const shut = await play(undefined, close);
    expect(shut).toMatchObject({ closed: true, run: { finished: true }, profile: { name: '첫날' } });
    await expect(play({ ...name, requestId: 'closed', revision: shut.revision }, midnight - 1)).rejects.toMatchObject({ code: 'BUNGEO_CLOSED' });
    expect(await play({ ...name, requestId: 'new', revision: shut.revision, setup: { type: 'name', name: '둘째날' } }, midnight))
      .toMatchObject({ closed: false, run: null, profile: { name: '둘째날' } });
  });

  it('rolls back the checkpoint if its report cannot be inserted', async () => {
    const first = await play(start);
    await db.prepare("CREATE TRIGGER fail_report BEFORE INSERT ON bungeo_runs BEGIN SELECT RAISE(ABORT,'report failed'); END;").run();
    try {
      await expect(play(finish, now + DURATION)).rejects.toThrow('report failed');
      expect(await play()).toEqual(first);
    } finally {
      await db.prepare('DROP TRIGGER fail_report').run();
    }
  });
});
