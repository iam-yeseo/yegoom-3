import { readFile, readdir } from 'node:fs/promises';
import { clearSettings, setSettings } from './console-settings';
import type { Miniflare } from 'miniflare';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { isToastWorthy, notificationText } from '../shared/notifications';
import { VAULT_RULES } from '../shared/balance';
import { vaultReportCursor, vaultStatsFor } from '../shared/vault';
import { readBalances } from '../worker/balances';
import { readNotificationSummary, readNotifications } from '../worker/notifications';
import { advanceVault, readVaultSummary, vaultRoute } from '../worker/vault';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
let mf: Miniflare, db: Database;
const migrations: string[][] = [];
const DAY = '2026-12-21';
const FIRST = DAY + ':1', SECOND = DAY + ':2';
const HOUR = 3_600_000;
const OPEN = Date.parse(DAY + 'T09:00:00+09:00');
const CLOSE = OPEN + HOUR, AFTERNOON = OPEN + 6 * HOUR;
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });

// Isolate the append-only ledger per test. Keep whole trigger bodies intact.
beforeAll(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8');
    const statements: string[] = [];
    let statement = '';
    for (const line of sql.split('\n').map(line => line.trim())) {
      if (!line || line.startsWith('--')) continue;
      statement += line + '\n';
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(statement) || /\bEND;$/i.test(line))) {
        statements.push(statement);
        statement = '';
      }
    }
    if (statement) throw new Error('Incomplete migration ' + file);
    migrations.push(statements);
  }
});
beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  for (const statements of migrations) await db.batch(statements.map(sql => db.prepare(sql)));
  await db.prepare(`INSERT INTO users (id, username, display_name, password_hash, role) VALUES
    ('min','min','민','x','player'), ('siwon','siwon','시원','x','player'),
    ('yeseo','yeseo','예서','x','player'), ('admin','admin','관리자','x','admin')`).run();
  await clearSettings(db);
});
afterEach(async () => { await mf.dispose(); });

// Freeze D1's conditional-write clock separately to test an in-flight submission at close.
function d1(now: number): D1Database {
  const binding = db as unknown as D1Database;
  return {
    prepare: (sql: string) => binding.prepare(sql.replaceAll("unixepoch('now') * 1000", String(now))),
    batch: binding.batch.bind(binding),
  } as D1Database;
}
const read = (id: string, now: number, before?: string) =>
  vaultRoute(d1(now), actor(id), undefined, 'GET', undefined, new Date(now), before);
const enter = (id: string, amount: unknown, now = OPEN, roundId = FIRST, dbNow = now) =>
  vaultRoute(d1(dbNow), actor(id), 'enter', 'POST', { roundId, amount }, new Date(now));
const tick = (now: number) => advanceVault(d1(now), new Date(now));
const summary = (id: string, now: number) => readVaultSummary(d1(now), actor(id), new Date(now));
const wallet = async (id: string) => (await readBalances(d1(OPEN), id)).gold;
const fund = (id: string, amount: number) => db.prepare(`INSERT INTO ledger
  (id, user_id, currency, amount, reason, reference, created_at) VALUES (?, ?, 'gold', ?, 'test', ?, ?)`)
  .bind(crypto.randomUUID(), id, amount, crypto.randomUUID(), new Date(OPEN).toISOString()).run();
const notifications = async (id: string, now: number) => (await readNotifications(d1(now), id, null, new Date(now))).notifications;
const switchVault = (enabled: boolean) => db.prepare(`INSERT INTO game_switches (game_id, enabled, updated_at, updated_by)
  VALUES ('vault', ?, ?, 'admin') ON CONFLICT(game_id) DO UPDATE SET enabled = excluded.enabled`).bind(enabled ? 1 : 0, new Date(OPEN).toISOString()).run();
const operatingHours = (date: string, { durationMinutes, ...hours }: Record<'firstHour' | 'lastHour' | 'gapHours' | 'rounds' | 'durationMinutes', number>) =>
  setSettings(db, { ...Object.fromEntries(Object.entries(hours).map(([key, value]) => [`vault.${key}`, value])), 'vault.durationMs': durationMinutes * 60_000 }, date);
const payouts = async () => (await db.prepare("SELECT user_id, amount FROM ledger WHERE reference LIKE 'vault:%' ORDER BY user_id").all()).results;
function seed(day = DAY, firstBase = 10_000, secondBase = 8_000) {
  return db.prepare(`INSERT INTO vault_rounds (id, opens_at, closes_at, base) VALUES
    (?, ?, ?, ?), (?, ?, ?, ?)`).bind(day + ':1', day + 'T00:00:00.000Z', day + 'T01:00:00.000Z', firstBase,
    day + ':2', day + 'T06:00:00.000Z', day + 'T07:00:00.000Z', secondBase).run();
}

describe('금고 털기 in D1', () => {
  it('persists one pair of secret hours per KST date, even on competing cron ticks', async () => {
    const midnight = OPEN - 9 * HOUR;
    await Promise.all([tick(midnight), tick(midnight), tick(midnight)]);
    const schedule = async () => (await db.prepare('SELECT id, opens_at, closes_at, base FROM vault_rounds WHERE id LIKE ? ORDER BY id')
      .bind(DAY + ':%').all<{ id: string; opens_at: string; closes_at: string; base: number }>()).results;
    const rounds = await schedule();
    expect(rounds.map(round => round.id)).toEqual([FIRST, SECOND]);
    expect(Date.parse(rounds[1]!.opens_at) - Date.parse(rounds[0]!.opens_at)).toBeGreaterThanOrEqual(3 * HOUR);
    for (const round of rounds) {
      expect(Date.parse(round.opens_at) % HOUR).toBe(0);
      expect(Date.parse(round.closes_at) - Date.parse(round.opens_at)).toBe(HOUR);
      expect(round.base).toBeGreaterThanOrEqual(3_000);
      expect(round.base).toBeLessThanOrEqual(10_000);
      const hour = (Date.parse(round.opens_at) - midnight) / HOUR;
      expect(hour).toBeGreaterThanOrEqual(9);
      expect(hour).toBeLessThanOrEqual(22);
    }
    const view = await read('min', midnight);
    expect(JSON.stringify(view)).not.toContain(rounds[1]!.opens_at);
    expect(await schedule()).toEqual(rounds);
  });

  it('uses only the effective day’s settings and enforces custom closing minutes through the database', async () => {
    const midday = OPEN + 3 * HOUR, closing = midday + 30 * 60_000;
    await operatingHours(DAY, { firstHour: 9, lastHour: 15, gapHours: 3, rounds: 3, durationMinutes: 30 });
    await operatingHours('2026-12-22', { firstHour: 0, lastHour: 0, gapHours: 1, rounds: 1, durationMinutes: 120 });
    await Promise.all([tick(OPEN - 9 * HOUR), tick(OPEN - 9 * HOUR)]);
    const before = await read('min', OPEN - 1);
    expect(before.hours).toEqual({ firstHour: 9, lastHour: 15, durationMs: 30 * 60_000 });
    expect(before.summary).toMatchObject({ open: null, completedToday: 0, roundsToday: 3 });
    expect(JSON.stringify(before)).not.toContain(new Date(midday).toISOString());
    const live = await read('min', midday);
    expect(live.summary).toMatchObject({ completedToday: 1, roundsToday: 3,
      open: { id: SECOND, opensAt: new Date(midday).toISOString(), closesAt: new Date(closing).toISOString() } });
    const notice = (await notifications('siwon', midday))[0]!;
    expect(notificationText(notice, name => name).body).toContain('12시 30분까지');
    await expect(enter('siwon', 10, closing - 1, SECOND, closing)).rejects.toMatchObject({ code: 'VAULT_CLOSED' });
    await enter('min', 123, closing - 1, SECOND);
    await Promise.all([tick(closing), tick(closing)]);
    expect(await wallet('min')).toBe(123);
    expect((await read('min', AFTERNOON)).summary.open?.id).toBe(DAY + ':3');
    const tomorrow = OPEN + 15 * HOUR;
    const fresh = await read('min', tomorrow);
    expect(fresh.summary).toMatchObject({ completedToday: 0, roundsToday: 1,
      open: { id: '2026-12-22:1', closesAt: new Date(tomorrow + 2 * HOUR).toISOString() } });
    expect(fresh.history.map(round => round.id)).toEqual([DAY + ':3', SECOND, FIRST]);
    expect((await read('min', tomorrow + 2 * HOUR)).summary).toMatchObject({ open: null, completedToday: 1, roundsToday: 1 });
  });

  it('catches up changed settings in play order and opens old notifications across multi-digit pages', async () => {
    await seed();
    await operatingHours('2026-12-22', { firstHour: 0, lastHour: 23, gapHours: 1, rounds: 24, durationMinutes: 50 });
    await operatingHours('2026-12-23', { firstHour: 9, lastHour: 9, gapHours: 1, rounds: 1, durationMinutes: 40 });
    const later = OPEN + 48 * HOUR;
    const current = await read('min', later);
    expect(current.summary).toMatchObject({ open: { id: '2026-12-23:1' }, roundsToday: 1 });
    expect(current.history.map(r => r.id)).toEqual(Array.from({ length: 8 }, (_, i) => '2026-12-22:' + (24 - i)));
    const history = [...current.history];
    let cursor = current.nextBefore;
    while (cursor) {
      const older = await read('min', later, cursor);
      history.push(...older.history);
      cursor = older.nextBefore;
    }
    expect(history).toHaveLength(26);
    for (const [i, round] of history.reverse().entries()) {
      expect(round.id).toBe(i < 2 ? DAY + ':' + (i + 1) : '2026-12-22:' + String(i - 1).padStart(2, '0'));
      expect(round.carry).toBe(i ? history[i - 1]!.carryOut : 0);
    }
    for (const id of [FIRST, SECOND, '2026-12-22:09', '2026-12-22:10', '2026-12-22:24']) {
      expect((await read('siwon', later, vaultReportCursor(id))).history[0]!.id).toBe(id);
    }
  });

  it('hides entries, counts and amounts until close, then reveals all choices even to spectators', async () => {
    await seed();
    expect((await read('min', OPEN - 1)).summary.open).toBeNull();
    const spectator = await read('yeseo', OPEN);
    expect(spectator.summary).toEqual({ open: { id: FIRST, opensAt: new Date(OPEN).toISOString(), closesAt: new Date(CLOSE).toISOString(),
      base: 10_000, carry: 0, carries: 0, total: 10_000 }, mine: null, completedToday: 0, roundsToday: 2, lastId: null });
    const home = await summary('yeseo', OPEN);
    expect((await enter('siwon', 0)).summary.mine).toBe(0);
    expect((await enter('min', 2_731)).summary.mine).toBe(2_731);
    expect(await read('yeseo', OPEN)).toEqual(spectator);
    expect(await summary('yeseo', OPEN)).toEqual(home);
    expect((await summary('siwon', OPEN)).mine).toBe(0);
    expect((await read('admin', CLOSE - 1)).history).toEqual([]);
    expect(await payouts()).toEqual([]);
    const report = await read('yeseo', CLOSE);
    expect(report.summary).toMatchObject({ open: null, completedToday: 1, lastId: FIRST });
    expect(report.history[0]).toMatchObject({ id: FIRST, claimed: 2_731, paid: 2_731, failed: false, carryOut: 7_269 });
    expect(report.history[0]!.entries).toHaveLength(2);
    expect(report.history[0]!.entries).toEqual(expect.arrayContaining([
      { userId: 'min', displayName: '민', amount: 2_731, payout: 2_731, arrested: false },
      { userId: 'siwon', displayName: '시원', amount: 0, payout: 0, arrested: false },
    ]));
    expect((await read('siwon', CLOSE)).stats).toMatchObject({ played: 1, zero: 1, earned: 0 });
    expect(report.stats.played).toBe(0);
    expect((await read('yeseo', AFTERNOON)).summary.open).toMatchObject({ id: SECOND, carry: 7_269, carries: 1, total: 15_269 });
  });

  it('rejects invalid choices, stale rounds and a late database write, without consuming the turn', async () => {
    await seed();
    await expect(enter('admin', 0)).rejects.toMatchObject({ status: 403, code: 'CANNOT_PLAY' });
    for (const amount of [-1, 1.5, '10', null, true, VAULT_RULES.maxAmount + 1]) {
      await expect(enter('min', amount)).rejects.toMatchObject({ status: 400, code: 'INVALID_AMOUNT' });
    }
    await expect(enter('min', 1, OPEN, SECOND)).rejects.toMatchObject({ status: 409, code: 'VAULT_CLOSED' });
    await expect(enter('siwon', 1, CLOSE - 1, FIRST, CLOSE)).rejects.toMatchObject({ status: 409, code: 'VAULT_CLOSED' });
    expect((await enter('min', 10_000, CLOSE - 1)).summary.mine).toBe(10_000);
    await expect(enter('siwon', 1, CLOSE)).rejects.toMatchObject({ status: 409, code: 'VAULT_CLOSED' });
    expect((await read('min', CLOSE)).history[0]).toMatchObject({ paid: 10_000, carryOut: 0 });
    expect(await wallet('min')).toBe(10_000);
  });

  it('seals exactly one choice, accepts a lost-response retry and rejects edits or concurrent replacements', async () => {
    await seed();
    const choices = await Promise.allSettled([enter('min', 2_500), enter('min', 5_000)]);
    expect(choices.filter(choice => choice.status === 'fulfilled')).toHaveLength(1);
    expect(choices.find(choice => choice.status === 'rejected')).toMatchObject({ reason: { code: 'ALREADY_ENTERED' } });
    const sealed = (await read('min', OPEN)).summary.mine!;
    expect([2_500, 5_000]).toContain(sealed);
    expect((await enter('min', sealed)).summary.mine).toBe(sealed);
    await expect(enter('min', 0)).rejects.toMatchObject({ status: 409, code: 'ALREADY_ENTERED' });
    expect((await read('min', CLOSE)).history[0]!.entries).toHaveLength(1);
    expect(await wallet('min')).toBe(sealed);
  });

  it('charges a 500G fine once, protects low balances and excludes arrests and fines from the pot', async () => {
    await seed();
    await fund('min', 500);
    await fund('siwon', 499);
    await expect(enter('siwon', 10_001)).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_GOLD' });
    await enter('siwon', 3_000);
    await Promise.all([enter('min', 10_001), enter('min', 10_001)]);
    expect(await wallet('min')).toBe(0);
    await enter('yeseo', 2_000);
    const result = await read('min', CLOSE);
    expect(result.history[0]).toMatchObject({ failed: false, paid: 5_000, claimed: 5_000, carryOut: 5_000 });
    expect(result.history[0]!.entries.find(entry => entry.userId === 'min')).toMatchObject({ arrested: true, amount: 10_001, payout: 0 });
    expect(result.stats).toMatchObject({ played: 1, arrests: 1, fines: 500, earned: 0 });
    expect(await payouts()).toEqual([{ user_id: 'min', amount: -500 }, { user_id: 'siwon', amount: 3_000 }, { user_id: 'yeseo', amount: 2_000 }]);
    expect(await wallet('siwon')).toBe(3_499);
  });

  it('keeps the turn available if charging a fine fails and refuses an inactive player', async () => {
    await seed();
    await fund('min', 500);
    await db.prepare(`CREATE TRIGGER fail_fine BEFORE INSERT ON ledger WHEN NEW.amount = -500
      BEGIN SELECT RAISE(ABORT, 'fail vault fine'); END;`).run();
    await expect(enter('min', 10_001)).rejects.toThrow('fail vault fine');
    expect(await wallet('min')).toBe(500);
    expect((await summary('min', OPEN)).mine).toBeNull();
    expect((await enter('min', 1)).summary.mine).toBe(1);
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    await expect(enter('siwon', 0)).rejects.toMatchObject({ status: 403, code: 'CANNOT_PLAY' });
  });

  it('fines each entrant once on a 1G excess, using their cash at settlement and keeping the charges private', async () => {
    await seed();
    await fund('min', 2_000);
    await fund('siwon', 10);
    await fund('yeseo', 599);
    await enter('min', 9_000);
    await enter('siwon', 1_001);
    await enter('yeseo', 0);
    await fund('min', -761);
    const pending = await read('min', CLOSE - 1);
    expect(pending).toMatchObject({ history: [], gold: 1_239, stats: { fines: 0 } });
    expect(await payouts()).toEqual([]);

    await Promise.all([tick(CLOSE), read('min', CLOSE), tick(CLOSE), summary('siwon', CLOSE)]);
    const charges = await db.prepare(`SELECT reference, amount, reason FROM ledger
      WHERE reference LIKE 'vault:%' ORDER BY user_id`).all();
    expect(charges.results).toEqual([
      { reference: `vault:${FIRST}:failure:min`, amount: -123, reason: '금고 털기 실패 벌금' },
      { reference: `vault:${FIRST}:failure:siwon`, amount: -1, reason: '금고 털기 실패 벌금' },
      { reference: `vault:${FIRST}:failure:yeseo`, amount: -59, reason: '금고 털기 실패 벌금' },
    ]);
    for (const [id, fine, gold] of [['min', 123, 1_116], ['siwon', 1, 9], ['yeseo', 59, 540], ['admin', 0, 0]] as const) {
      const report = await read(id, CLOSE);
      expect(report.gold).toBe(gold);
      expect(report.stats).toMatchObject({ fines: fine, earned: 0, failures: id === 'admin' ? 0 : 1 });
      expect(report.history[0]).toMatchObject({ failed: true, claimed: 10_001, paid: 0, carryOut: 10_000 });
      const visible = report.history[0]!.entries.filter(row => row.failureFine !== undefined);
      expect(visible.map(row => [row.userId, row.failureFine])).toEqual(fine ? [[id, fine]] : []);
    }
    expect((await summary('min', AFTERNOON)).open?.total).toBe(18_000);

    // Later balance changes and a page without the failure must not change the historical fine.
    await fund('min', 8_000);
    const late = Date.parse('2026-12-26T23:30:00+09:00');
    const latest = await read('min', late);
    expect(latest.stats.fines).toBe(123);
    expect(latest.history.some(row => row.id === FIRST)).toBe(false);
    const previous = await read('min', late, latest.nextBefore!);
    expect(previous.history.find(row => row.id === FIRST)!.entries.find(e => e.userId === 'min')?.failureFine).toBe(123);
    expect(previous.stats).toEqual(latest.stats);
    expect(await wallet('min')).toBe(9_116);
  });

  it('charges a separate failure fine after arrest and skips zero deductions for balances below 10G', async () => {
    await seed();
    await fund('min', 1_239);
    await fund('siwon', 9);
    await enter('min', 10_001);
    expect(await wallet('min')).toBe(739);
    await enter('siwon', 10_000);
    await enter('yeseo', 1);
    const report = await read('min', CLOSE);
    expect(report.history[0]).toMatchObject({ claimed: 10_001, paid: 0, carryOut: 10_000 });
    expect(report.history[0]!.entries.find(row => row.userId === 'min')).toMatchObject({ arrested: true, failureFine: 73 });
    expect(report.stats).toMatchObject({ arrests: 1, fines: 573 });
    expect(report.gold).toBe(666);
    const debits = await payouts();
    expect(debits).toHaveLength(2);
    expect(debits).toEqual(expect.arrayContaining([{ user_id: 'min', amount: -500 }, { user_id: 'min', amount: -73 }]));
    expect(await wallet('siwon')).toBe(9);
    expect(await wallet('yeseo')).toBe(0);
  });

  it('rolls back a failed group debit with the settlement and excludes a funded spectator on retry', async () => {
    await seed();
    for (const id of ['min', 'siwon', 'yeseo']) await fund(id, 100);
    await enter('min', 8_000);
    await enter('siwon', 9_000);
    await db.prepare(`CREATE TRIGGER fail_group_fine BEFORE INSERT ON ledger WHEN NEW.user_id = 'siwon' AND NEW.amount = -10
      BEGIN SELECT RAISE(ABORT, 'fail group debit'); END;`).run();
    await expect(tick(CLOSE)).rejects.toThrow('fail group debit');
    expect(await payouts()).toEqual([]);
    expect(await wallet('min')).toBe(100);
    expect(await notifications('min', CLOSE)).toHaveLength(1);
    await db.prepare('DROP TRIGGER fail_group_fine').run();
    const spectator = await read('yeseo', CLOSE);
    expect(spectator.gold).toBe(100);
    expect(spectator.stats).toMatchObject({ played: 0, fines: 0 });
    expect(spectator.history[0]!.entries.every(row => row.failureFine === undefined)).toBe(true);
    expect(await payouts()).toEqual([{ user_id: 'min', amount: -10 }, { user_id: 'siwon', amount: -10 }]);
  });

  it('does not backfill fines for a previously settled failure with no debit', async () => {
    await seed();
    await fund('min', 1_000);
    await enter('min', 7_000);
    await enter('siwon', 6_000);
    await db.prepare("UPDATE vault_rounds SET claimed = 13000, token = 'settled' WHERE id = ?").bind(FIRST).run();
    const report = await read('min', CLOSE);
    expect(report.history[0]!.failed).toBe(true);
    expect(report.history[0]!.entries.every(row => row.failureFine === undefined)).toBe(true);
    expect(report.stats).toMatchObject({ failures: 1, fines: 0 });
    expect(report.gold).toBe(1_000);
    expect(await payouts()).toEqual([]);
  });

  it('rolls a 1G failure and unvisited rounds across midnight three times at most, then empties the golden vault', async () => {
    await seed(DAY, 10_000, 10_000);
    await seed('2026-12-22', 10_000, 10_000);
    await seed('2026-12-23', 6_000, 10_000);
    await enter('min', 10_000);
    await enter('siwon', 1);
    // No cron or visitor from the first hour until the fourth vault opens.
    const golden = AFTERNOON + 24 * HOUR;
    await tick(golden);
    const { summary, history, stats } = await read('min', golden);
    expect(history).toMatchObject([
      { id: '2026-12-22:1', entries: [], carry: 20_000, carries: 2, total: 30_000, carryOut: 30_000, expired: 0, paid: 0 },
      { id: SECOND, entries: [], carry: 10_000, carries: 1, total: 20_000, carryOut: 20_000, expired: 0, paid: 0 },
      { id: FIRST, failed: true, claimed: 10_001, paid: 0, carry: 0, carries: 0, carryOut: 10_000, expired: 0 },
    ]);
    expect(stats).toMatchObject({ failures: 1, fines: 0, earned: 0 });
    expect(await payouts()).toEqual([]);
    expect(summary.open).toMatchObject({ id: '2026-12-22:2', base: 10_000, carry: 30_000, carries: 3, total: 40_000 });
    const notice = (await notifications('yeseo', golden))[0]!;
    expect(notice.payload).toMatchObject({ kind: 'vault', event: 'open', total: 40_000, carry: 30_000, carries: 3 });
    expect(notificationText(notice, name => name).title).toContain('황금 금고');
    // Whatever stays in the third rollover is gone: the next vault starts from its own base.
    await enter('min', 39_999, golden, summary.open!.id);
    const next = golden + 18 * HOUR;
    const winner = await read('min', next);
    expect(winner.stats).toMatchObject({ played: 2, wins: 1, best: 39_999, earned: 39_999 });
    expect(winner.history[0]).toMatchObject({ id: '2026-12-22:2', paid: 39_999, carryOut: 0, expired: 1 });
    expect(winner.summary.open).toMatchObject({ id: '2026-12-23:1', base: 6_000, carry: 0, carries: 0, total: 6_000 });
    expect(await wallet('min')).toBe(39_999);
    expect((await read('admin', next, SECOND)).history.map(round => round.id)).toEqual([FIRST]);
  });

  it('skips a vault that comes due while the game is switched off, keeping the carry for the next one', async () => {
    await seed();
    await seed('2026-12-22', 5_000);
    await enter('min', 3_000);
    await switchVault(false);
    // The open vault still settles; the afternoon one never opens.
    await tick(CLOSE);
    expect(await wallet('min')).toBe(3_000);
    await tick(AFTERNOON);
    const off = await read('yeseo', AFTERNOON);
    expect(off.summary).toEqual({ open: null, mine: null, completedToday: 1, roundsToday: 1, lastId: FIRST });
    expect(off.history.map(round => round.id)).toEqual([FIRST]);
    expect((await notifications('yeseo', AFTERNOON)).map(n => n.payload)).toMatchObject([{ event: 'open', roundId: FIRST }]);
    await expect(enter('siwon', 0, AFTERNOON, SECOND)).rejects.toMatchObject({ status: 409, code: 'VAULT_CLOSED' });
    await switchVault(true);
    // Switching back on does not reopen it. The next vault takes up the 7,000G left in the first.
    expect((await read('yeseo', AFTERNOON + 1)).summary.open).toBeNull();
    const tomorrow = OPEN + 24 * HOUR;
    const back = await read('yeseo', tomorrow);
    expect(back.summary).toMatchObject({ open: { id: '2026-12-22:1', base: 5_000, carry: 7_000, carries: 1, total: 12_000 }, completedToday: 0, lastId: FIRST });
    expect(back.history.map(round => round.id)).toEqual([FIRST]);
    expect((await db.prepare('SELECT skipped FROM vault_rounds WHERE id = ?').bind(SECOND).first<number>('skipped'))).toBe(1);
  });

  it('settles payouts and notifications atomically, including overlapping cron ticks and history reads', async () => {
    await seed();
    await Promise.all([tick(OPEN), tick(OPEN)]);
    const { recent } = (await readNotificationSummary(d1(OPEN), 'yeseo', new Date(OPEN))).notifications;
    expect(recent).toMatchObject([{ payload: { kind: 'vault', event: 'open', total: 10_000 } }]);
    expect(isToastWorthy(recent[0]!, 'yeseo', OPEN)).toBe(true);
    await fund('min', 1_000);
    await enter('min', 4_000);
    await enter('siwon', 6_000);
    await db.prepare(`CREATE TRIGGER fail_vault_notice BEFORE INSERT ON notifications WHEN NEW.user_id = 'siwon'
      BEGIN SELECT RAISE(ABORT, 'fail vault notice'); END;`).run();
    await expect(tick(CLOSE)).rejects.toThrow('fail vault notice');
    expect(await payouts()).toEqual([]);
    expect(await wallet('min')).toBe(1_000);
    expect(await notifications('min', CLOSE)).toHaveLength(1);
    await db.prepare('DROP TRIGGER fail_vault_notice').run();
    await Promise.all([tick(CLOSE), tick(CLOSE), read('yeseo', CLOSE)]);
    expect((await readNotificationSummary(d1(CLOSE), 'min', new Date(CLOSE))).notifications.recent)
      .toMatchObject([{ payload: { kind: 'vault', event: 'result', roundId: FIRST } }]);
    expect((await readNotificationSummary(d1(CLOSE), 'yeseo', new Date(CLOSE))).notifications.recent).toEqual([]);
    await tick(CLOSE + HOUR);
    expect(await payouts()).toEqual([{ user_id: 'min', amount: 4_000 }, { user_id: 'siwon', amount: 6_000 }]);
    expect(await wallet('min')).toBe(5_000);
    expect((await read('min', CLOSE + HOUR)).stats).toMatchObject({ wins: 1, earned: 4_000, best: 4_000 });
    for (const id of ['min', 'siwon', 'yeseo']) {
      const news = await notifications(id, CLOSE + HOUR);
      expect(news.map(n => n.payload)).toMatchObject(id === 'yeseo'
        ? [{ kind: 'vault', event: 'open' }]
        : [{ kind: 'vault', event: 'result' }, { kind: 'vault', event: 'open' }]);
      for (const notification of news) expect(notificationText(notification, name => name).link).toContain('#/play/vault');
    }
  });

  it('matches full personal records across pages, never counting active choices or paying for badges', async () => {
    const players = ['min', 'siwon', 'yeseo'];
    for (const id of players) await fund(id, 2_000);
    // The longest run of 0G crosses the 8-report page boundary. Absent
    // readers and the other players' arrests have distinct effects on records.
    const choices = [
      [1], [0], [], [0], [0, 0], [0, 'all'], [0, 'over'], [0], ['all', 0], ['all'], ['all', 1, 'over'], ['over', 'all', 1],
    ];
    for (const [i, group] of choices.entries()) {
      const at = OPEN + (24 * Math.floor(i / 2) + (i % 2) * 6) * HOUR;
      if (i % 2 === 0) await seed(new Date(at).toISOString().slice(0, 10));
      const { open } = await summary('min', at);
      const before = (await read('min', at)).stats;
      for (const [index, choice] of group.entries()) {
        const amount = choice === 'all' ? open!.total : choice === 'over' ? open!.total + 1 : choice;
        await enter(players[index]!, amount, at, open!.id);
      }
      expect((await read('min', at)).stats).toEqual(before);
    }
    const end = AFTERNOON + (5 * 24 + 1) * HOUR;
    for (const id of [...players, 'admin']) {
      const recent = await read(id, end), older = await read(id, end, recent.nextBefore!);
      expect(older.stats).toEqual(recent.stats);
      const expected = vaultStatsFor([...recent.history, ...older.history], id);
      expect(recent.stats).toEqual(expected);
      expect(await wallet(id)).toBe(id === 'admin' ? 0 : 2_000 + expected.earned - expected.fines);
    }
    expect((await read('min', end)).stats).toMatchObject({
      soloJackpot: 1, teamPerfect: 2, greedy: 1, tinyWin: 1, missedByOne: 1, timid: 4, zeroStreak: 6,
    });
  });

  it('recovers missed KST days in order and pages settled reports without replaying stale opening notices', async () => {
    await seed();
    const late = Date.parse('2026-12-26T23:30:00+09:00');
    const page = await read('min', late);
    expect(page.nextBefore).toBe(page.history.at(-1)!.id);
    const next = await read('min', late, page.nextBefore!);
    expect(next.nextBefore).toBeNull();
    const all = page.history.concat(next.history).reverse();
    expect(all).toHaveLength(12);
    for (const [i, round] of all.entries()) {
      expect(round.id).toBe(`2026-12-${21 + Math.floor(i / 2)}:${i % 2 + 1}`);
      expect(round.carry).toBe(i ? all[i - 1]!.carryOut : 0);
      // Unclaimed pots roll over three times, then the golden vault empties.
      expect(round.carries).toBe(i % 4);
      expect(round.expired).toBe(i % 4 === 3 ? round.total : 0);
      expect(round.entries).toEqual([]);
    }
    expect(await notifications('min', late)).toEqual([]);
  });
});
