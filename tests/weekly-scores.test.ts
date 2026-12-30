import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { forgetWeeklyScores, weeklyScores } from '../worker/weekly-scores';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
// The ledger refuses updates and deletes, so each test adds up a week of its own.
let WEEK = '2026-12-28';
const NOW = Date.parse('2026-12-30T03:00:00Z');
let mf: Miniflare; let db: Database;
const d1 = () => db as unknown as D1Database;
let serial = 0;
const add = (user: string, amount: number, { currency = 'score', week = WEEK as string | null, to = db } = {}) =>
  to.prepare('INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(`row-${++serial}`, user, currency, amount, 'test', `test:${serial}`, new Date(NOW).toISOString(), currency === 'score' ? week : null).run();
const summed = async () => Object.fromEntries((await db.prepare("SELECT user_id, SUM(amount) AS score FROM ledger WHERE currency = 'score' AND week_start = ? GROUP BY user_id")
  .bind(WEEK).all<{ user_id: string; score: number }>()).results.map(row => [row.user_id, row.score]));
/** Counts rows read by the statements of one call. */
async function reading<T>(work: (database: D1Database) => Promise<T>): Promise<{ value: T; rows: number; statements: number }> {
  let rows = 0, statements = 0;
  const real = d1();
  const counted = { prepare: (sql: string) => {
    const wrap = (statement: D1PreparedStatement): D1PreparedStatement => new Proxy(statement, { get(target, key) {
      if (key === 'bind') return (...values: unknown[]) => wrap(target.bind(...values));
      if (key === 'all') return async () => { const result = await target.all(); rows += result.meta.rows_read; statements++; return result; };
      return Reflect.get(target, key);
    } });
    return wrap(real.prepare(sql));
  } } as unknown as D1Database;
  return { value: await work(counted), rows, statements };
}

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
beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  await migrate(db);
});
afterAll(async () => { await mf.dispose(); });
const people = async (database: Database) => {
  for (const id of ['min', 'siwon']) await database.prepare('INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)').bind(id, id, id, 'x', 'player').run();
};
let test = 0;
beforeEach(async () => {
  forgetWeeklyScores();
  WEEK = `2026-0${++test}-05`;
  await people(db);
});

describe('this week\'s scores kept between requests', () => {
  it('matches the sum of the ledger after rows are added, and ignores gold and other weeks', async () => {
    expect(Object.fromEntries(await weeklyScores(d1(), WEEK, NOW))).toEqual({});
    await add('min', 3); await add('siwon', 1); await add('min', 0.5);
    await add('min', 500, { currency: 'gold' }); await add('siwon', 9, { week: '2025-12-21' });
    expect(Object.fromEntries(await weeklyScores(d1(), WEEK, NOW + 30_000))).toEqual({ min: 3.5, siwon: 1 });
    await add('siwon', 2); await add('min', -1);
    const scores = Object.fromEntries(await weeklyScores(d1(), WEEK, NOW + 60_000));
    expect(scores).toEqual({ min: 2.5, siwon: 3 });
    expect(scores).toEqual(await summed());
  });

  it('reads only the rows added since the last request', async () => {
    for (let i = 0; i < 40; i++) await add(i % 2 ? 'min' : 'siwon', 1);
    const first = await reading(database => weeklyScores(database, WEEK, NOW));
    expect(first.rows).toBeGreaterThanOrEqual(40);
    expect(first.statements).toBe(1);
    // Nothing new: one row, to see that the newest one is still the newest.
    const idle = await reading(database => weeklyScores(database, WEEK, NOW + 30_000));
    expect([idle.statements, idle.rows]).toEqual([1, 1]);
    await add('min', 2); await add('min', 100, { currency: 'gold' });
    const next = await reading(database => weeklyScores(database, WEEK, NOW + 60_000));
    expect([next.statements, next.rows]).toEqual([1, 3]);
    expect(Object.fromEntries(next.value)).toEqual(await summed());
  });

  it('starts over in a new week, after ten minutes, and when the ledger is not the one it knew', async () => {
    await add('min', 4);
    expect(Object.fromEntries(await weeklyScores(d1(), WEEK, NOW))).toEqual({ min: 4 });
    expect(Object.fromEntries(await weeklyScores(d1(), '2027-01-04', NOW + 1000))).toEqual({});
    expect(Object.fromEntries(await weeklyScores(d1(), WEEK, NOW + 2000))).toEqual({ min: 4 });
    // Ten minutes on, the whole week is read again.
    expect((await reading(database => weeklyScores(database, WEEK, NOW + 3000))).rows).toBe(1);
    expect((await reading(database => weeklyScores(database, WEEK, NOW + 11 * 60_000))).rows).toBeGreaterThanOrEqual(2);
    // Another database (a reset, or another test's): its newest row is not the one remembered.
    const other = createLocalD1(), second = await other.getD1Database('DB');
    try {
      await migrate(second);
      await people(second);
      await add('siwon', 7, { to: second });
      expect(Object.fromEntries(await weeklyScores(second as unknown as D1Database, WEEK, NOW + 12 * 60_000))).toEqual({ siwon: 7 });
      expect(Object.fromEntries(await weeklyScores(d1(), WEEK, NOW + 12 * 60_000 + 1))).toEqual({ min: 4 });
    } finally { await other.dispose(); }
  });
});
