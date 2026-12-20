import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FREETHROW_RULES, freeThrowDeadline, freeThrowSlot } from '../shared/balance';
import { getFreeThrowState, startFreeThrowSet } from '../worker/freethrow';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const TIMED = '0036_freethrow_timed_notices.sql';
const REPAIR = '0058_freethrow_transition.sql';
async function apply(database: Database, names: string[]) {
  for (const name of names) {
    const statements: string[] = [];
    let statement = '';
    for (const sourceLine of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = sourceLine.trim();
      if (!line || line.startsWith('--')) continue;
      statement += `${line}\n`;
      const trigger = /^CREATE TRIGGER\b/i.test(statement);
      if (line.endsWith(';') && (!trigger || /\bEND;$/i.test(line))) { statements.push(statement); statement = ''; }
    }
    if (statement.trim()) throw new Error(`Incomplete SQL in ${name}`);
    await database.batch(statements.map(sql => database.prepare(sql)));
  }
}
// The earliest Worker (ef91d04) synchronized after each shot. A fifth
// goal could qualify before the set finished, or before the player left.
async function seedPerBall(db: Database, user: string, shots: number, fifthUnlock: string) {
  const id = crypto.randomUUID(), start = Date.parse('2026-11-15T03:00:00Z');
  const at = (ms: number) => new Date(start + ms).toISOString();
  await db.batch([
    db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, 'x', 'player')").bind(user, user, user),
    db.prepare(`INSERT INTO freethrow_sets (id, user_id, request_id, slot, date, engine, shots, made, created_at)
      VALUES (?, ?, 'per-ball', ?, '2026-11-15', 1, ?, 5, ?)`).bind(id, user, freeThrowSlot(start), shots, at(0)),
    ...Array.from({ length: shots }, (_, i) => db.prepare(`INSERT INTO freethrow_shots
      (id, set_id, shot_index, power, aim, made, kind, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)`)
      .bind(`${user}-ball-${i}`, id, i, i < 5 ? 55 : 10, i < 5 ? 1 : 0, i < 5 ? 'swish' : 'short', at((i + 1) * 1000))),
    ...Array.from({ length: 5 }, (_, i) => db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      VALUES (?, ?, 'gold', 5, '자유투 대결 골', ?, ?)`)
      .bind(`${user}-goal-${i}`, user, `freethrow:goal:${id}:${i}:gold`, at((i + 1) * 1000))),
    db.prepare(`INSERT INTO achievements (user_id, key, period_key, unlocked_at) VALUES
      (?, 'freethrow_3', '2026-11-15', ?), (?, 'freethrow_5', '2026-11-15', ?)`).bind(user, at(3001), user, fifthUnlock),
  ]);
}

async function seedTenBallSets(db: Database) {
  for (const id of ['min', 'siwon']) await db.prepare('INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)').bind(id, id, id, 'x', 'player').run();
  const at = '2026-11-19T03:10:00.000Z';
  // A recorded 10-ball set (7 goals), a set that was left, and one recorded ball by ball under the first rule.
  await db.batch([
    db.prepare("INSERT INTO freethrow_sets (id, user_id, request_id, slot, date, engine, shots, made, created_at) VALUES ('11111111-1111-4111-8111-111111111111', 'min', 'r1', 165050, '2026-11-19', 1, 10, 7, ?), ('22222222-2222-4222-8222-222222222222', 'siwon', 'r2', 165050, '2026-11-19', 1, 0, 0, ?), ('33333333-3333-4333-8333-333333333333', 'siwon', 'r3', 165000, '2026-11-13', 1, 3, 1, ?)").bind(at, at, at),
    ...Array.from({ length: 10 }, (_, i) => db.prepare("INSERT INTO freethrow_shots (id, set_id, shot_index, power, aim, made, kind, created_at) VALUES (?, '11111111-1111-4111-8111-111111111111', ?, ?, 0, ?, ?, ?)")
      .bind(`shot-${i}`, i, i < 7 ? 55 : 10, i < 7 ? 1 : 0, i < 7 ? 'swish' : 'short', '2026-11-19T03:12:00.000Z')),
    ...Array.from({ length: 3 }, (_, i) => db.prepare("INSERT INTO freethrow_shots (id, set_id, shot_index, power, aim, made, kind, created_at) VALUES (?, '33333333-3333-4333-8333-333333333333', ?, 55, 0, ?, 'swish', ?)").bind(`old-${i}`, i, i === 0 ? 1 : 0, at)),
    db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start) VALUES ('l1', 'min', 'score', 7, '자유투 대결 골', 'freethrow:set:11111111-1111-4111-8111-111111111111:score', ?, '2026-11-16'), ('l2', 'min', 'gold', 35, '자유투 대결 골', 'freethrow:set:11111111-1111-4111-8111-111111111111:gold', ?, NULL), ('l3', 'siwon', 'score', 1, '자유투 대결 골', 'freethrow:goal:33333333-3333-4333-8333-333333333333:0:score', ?, '2026-11-09'), ('l4', 'siwon', 'gold', 5, '자유투 대결 골', 'freethrow:goal:33333333-3333-4333-8333-333333333333:0:gold', ?, NULL)").bind(at, at, at, at),
    db.prepare(`INSERT INTO achievements (user_id, key, period_key, unlocked_at, claimed_at) VALUES
      ('min', 'freethrow_3', '2026-11-19', '2026-11-19T01:00:00.000Z', NULL),
      ('min', 'freethrow_5', '2026-11-19', '2026-11-19T03:12:00.005Z', NULL),
      ('min', 'freethrow_3', '2026-11-18', '2026-11-18T03:00:00Z', '2026-11-18T03:10:00Z'),
      ('min', 'freethrow_5', '2026-11-18', '2026-11-18T03:00:00Z', '2026-11-18T03:10:00Z'),
      ('min', 'freethrow_10', '2026-11-18', '2026-11-18T03:00:00Z', NULL),
      ('siwon', 'freethrow_3', '2026-11-18', '2026-11-18T03:00:00Z', NULL),
      ('siwon', 'freethrow_5', '2026-11-18', '2026-11-18T03:00:00Z', NULL),
      ('siwon', 'freethrow_10', '2026-11-18', '2026-11-18T03:00:00Z', NULL)`),
    db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES
      ('paid-3', 'min', 'gold', 50, '도전과제', 'achievement:freethrow_3:2026-11-18:min', '2026-11-18T03:10:00Z'),
      ('paid-5', 'min', 'gold', 100, '도전과제', 'achievement:freethrow_5:2026-11-18:min', '2026-11-18T03:10:00Z')`),
  ]);
}


let mf: Miniflare; let db: Database;
beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  const all = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  await apply(db, all.filter(name => name < TIMED));
  await seedTenBallSets(db);
  await seedPerBall(db, 'stopped', 5, '2026-11-15T03:00:05.001Z');
  await seedPerBall(db, 'later', 10, '2026-11-15T03:00:05.001Z');
  await seedPerBall(db, 'early', 5, '2026-11-15T03:00:04.999Z'); // only four payments at unlock
  await seedPerBall(db, 'mixed', 5, '2026-11-15T06:00:31Z');
  await apply(db, all.filter(name => name >= TIMED && name < REPAIR));

  // 0036 dropped the shots and paid just the retired 3-goal tier. Simulate
  // receipts written by the timed Worker on that schema through 0057.
  expect(await db.prepare("SELECT name FROM sqlite_master WHERE name IN ('freethrow_shots', 'freethrow_sets_next')").first()).toBeNull();
  expect(await db.prepare("SELECT COUNT(*) AS n FROM achievements WHERE key = 'freethrow_3' AND claimed_at IS NULL").first('n')).toBe(0);
  expect(await db.prepare("SELECT claimed_at FROM achievements WHERE user_id = 'min' AND key = 'freethrow_5' AND period_key = '2026-11-19'").first())
    .toEqual({ claimed_at: null });
  await db.batch([
    db.prepare("UPDATE achievements SET claimed_at = '2026-11-20T00:10:00Z' WHERE user_id IN ('min', 'later') AND claimed_at IS NULL"),
    db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES
      ('low-later', 'later', 'gold', 50, '도전과제', 'achievement:freethrow_5:2026-11-15:later', '2026-11-20T00:10:00Z'),
      ('low-5', 'min', 'gold', 50, '도전과제', 'achievement:freethrow_5:2026-11-19:min', '2026-11-20T00:10:00Z'),
      ('low-10', 'min', 'gold', 100, '도전과제', 'achievement:freethrow_10:2026-11-18:min', '2026-11-20T00:10:00Z')`),
    // This 10-goal receipt belongs to the timed rule. The 5-goal grant
    // without any matching set or contemporary 3-goal unlock is ambiguous.
    // Both rules qualified for 'mixed' before unlock. Do not infer the old
    // amount from the earlier 10-ball set at the expense of the newer one.
    db.prepare(`INSERT INTO freethrow_sets (id, user_id, request_id, slot, date, engine, shots, made, created_at, finished_at) VALUES
      ('timed', 'min', 'new', ?, '2026-11-20', 2, 12, 10, '2026-11-20T09:58:00Z', '2026-11-20T09:59:00Z'),
      ('both', 'mixed', 'new', ?, '2026-11-15', 2, 8, 5, '2026-11-15T06:00:00Z', '2026-11-15T06:00:30Z')`)
      .bind(freeThrowSlot(Date.parse('2026-11-20T09:58:00Z')), freeThrowSlot(Date.parse('2026-11-15T06:00:00Z'))),
    db.prepare(`INSERT INTO achievements (user_id, key, period_key, unlocked_at, claimed_at) VALUES
      ('min', 'freethrow_10', '2026-11-20', '2026-11-20T10:00:00Z', '2026-11-20T10:10:00Z'),
      ('siwon', 'freethrow_5', '2026-11-20', '2026-11-20T10:00:00Z', NULL)`),
    db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      VALUES ('new-10', 'min', 'gold', 100, '도전과제', 'achievement:freethrow_10:2026-11-20:min', '2026-11-20T10:10:00Z')`),
  ]);
  await apply(db, all.filter(name => name >= REPAIR));
});
afterAll(async () => { await mf.dispose(); });

describe('free-throw migration from 0036 to 0058', () => {
  it('retains the 10-ball set and reconstructs its saved balls without fabricating partial or timed shots', async () => {
    const rows = (await db.prepare("SELECT shot_index, power, made, kind FROM freethrow_shots WHERE set_id = '11111111-1111-4111-8111-111111111111' ORDER BY shot_index").all()).results;
    expect(rows).toHaveLength(10);
    expect(rows[0]).toEqual({ shot_index: 0, power: 55, made: 1, kind: 'swish' });
    expect(rows[9]).toEqual({ shot_index: 9, power: 10, made: 0, kind: 'short' });
    expect(await db.prepare(`SELECT COUNT(*) AS n FROM freethrow_shots sh JOIN freethrow_sets s ON s.id = sh.set_id
      WHERE s.engine != 1 OR s.shots != 10`).first('n')).toBe(0);
    const done = await db.prepare("SELECT shots, made, points, gold, inputs_json, results_json, finished_at, finish_token FROM freethrow_sets WHERE id = '11111111-1111-4111-8111-111111111111'").first<Record<string, string | number | null>>();
    expect(done).toMatchObject({ shots: 10, made: 7, points: 7, gold: 35, finished_at: '2026-11-19T03:12:00.000Z', finish_token: null });
    const results = JSON.parse(done!.results_json as string) as unknown[];
    expect(results).toHaveLength(10);
    expect(results[0]).toEqual({ index: 0, power: 55, aim: 0, made: true, kind: 'swish' });
    expect(results[9]).toEqual({ index: 9, power: 10, aim: 0, made: false, kind: 'short' });
    expect(JSON.parse(done!.inputs_json as string)[0]).toEqual({ power: 55, aim: 0 });
    // The day's board reads the old set like any other.
    const state = await getFreeThrowState(db as unknown as D1Database, { id: 'min', role: 'player' }, Date.parse('2026-11-19T03:30:00Z'));
    expect(state.today).toEqual([expect.objectContaining({ username: 'min', made: 7, completed: true })]);
  });

  it('leaves unrecorded sets unfinished, including the ones recorded ball by ball', async () => {
    expect(await db.prepare("SELECT shots, made, points, gold, results_json, finished_at FROM freethrow_sets WHERE id = '22222222-2222-4222-8222-222222222222'").first())
      .toEqual({ shots: 0, made: 0, points: 0, gold: 0, results_json: null, finished_at: null });
    expect(await db.prepare("SELECT shots, made, points, gold, finished_at FROM freethrow_sets WHERE id = '33333333-3333-4333-8333-333333333333'").first())
      .toEqual({ shots: 3, made: 1, points: 1, gold: 5, finished_at: null });
  });

  it('pays all three earned tiers and only the missing part of reduced receipts', async () => {
    expect((await db.prepare("SELECT amount, reference FROM ledger WHERE user_id = 'siwon' AND reference LIKE 'achievement:%' ORDER BY amount").all()).results)
      .toEqual([
        { amount: 50, reference: 'achievement:freethrow_3:2026-11-18:siwon' },
        { amount: 100, reference: 'achievement:freethrow_5:2026-11-18:siwon' },
        { amount: 150, reference: 'achievement:freethrow_10:2026-11-18:siwon' },
      ]);
    expect((await db.prepare("SELECT amount, reference FROM ledger WHERE reference LIKE '%:adjustment:0038' ORDER BY reference").all()).results)
      .toEqual([
        { amount: 50, reference: 'achievement:freethrow_10:2026-11-18:min:adjustment:0038' },
        { amount: 50, reference: 'achievement:freethrow_5:2026-11-15:later:adjustment:0038' },
        { amount: 50, reference: 'achievement:freethrow_5:2026-11-19:min:adjustment:0038' },
      ]);
    expect(await db.prepare("SELECT gold FROM user_balances WHERE user_id = 'min'").first('gold')).toBe(35 + 300 + 150 + 100);
    expect(await db.prepare("SELECT gold FROM user_balances WHERE user_id = 'siwon'").first('gold')).toBe(5 + 300);
  });

  it('requires evidence of five goals by unlock even when the player left or finished later', async () => {
    const rows = (await db.prepare(`SELECT s.user_id, s.finished_at, b.gold, a.claimed_at IS NOT NULL AS claimed
      FROM freethrow_sets s JOIN user_balances b ON b.user_id = s.user_id
      JOIN achievements a ON a.user_id = s.user_id AND a.period_key = s.date AND a.key = 'freethrow_5'
      WHERE s.request_id = 'per-ball' ORDER BY s.user_id`).all()).results;
    expect(rows).toEqual([
      { user_id: 'early', finished_at: null, gold: 25 + 50, claimed: 0 },
      { user_id: 'later', finished_at: '2026-11-15T03:00:10.000Z', gold: 25 + 50 + 100, claimed: 1 },
      { user_id: 'mixed', finished_at: null, gold: 25 + 50, claimed: 0 },
      { user_id: 'stopped', finished_at: null, gold: 25 + 50 + 100, claimed: 1 },
    ]);
  });

  it('0060 backfills verified original or corrected receipts and leaves timed or ambiguous grants alone', async () => {
    const rows = (await db.prepare(`SELECT key, period_key, reward_gold FROM achievements
      WHERE user_id = 'min' AND key IN ('freethrow_5', 'freethrow_10') ORDER BY period_key, key`).all()).results;
    expect(rows).toEqual([
      { key: 'freethrow_10', period_key: '2026-11-18', reward_gold: 150 },
      { key: 'freethrow_5', period_key: '2026-11-18', reward_gold: 100 },
      { key: 'freethrow_5', period_key: '2026-11-19', reward_gold: 100 },
      { key: 'freethrow_10', period_key: '2026-11-20', reward_gold: null },
    ]);
    expect((await db.prepare('SELECT user_id, key, period_key, reward_gold FROM achievements WHERE claimed_at IS NULL ORDER BY user_id').all()).results)
      .toEqual([
        { user_id: 'early', key: 'freethrow_5', period_key: '2026-11-15', reward_gold: null },
        { user_id: 'mixed', key: 'freethrow_5', period_key: '2026-11-15', reward_gold: null },
        { user_id: 'siwon', key: 'freethrow_5', period_key: '2026-11-20', reward_gold: null },
      ]);
  });

  it('repeating 0058 leaves payments, balances, unlocks and shot history unchanged', async () => {
    const snapshot = async () => (await db.batch([
      db.prepare('SELECT * FROM ledger ORDER BY reference'),
      db.prepare('SELECT * FROM user_balances ORDER BY user_id'),
      db.prepare('SELECT * FROM achievements ORDER BY user_id, key, period_key'),
      db.prepare('SELECT * FROM freethrow_shots ORDER BY id'),
    ])).map(result => result.results);
    const before = await snapshot();
    await apply(db, [REPAIR]);
    expect(await snapshot()).toEqual(before);
    expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });

  it('blocks stale writes without consuming the slot or blocking the current Worker', async () => {
    const now = Date.parse('2026-11-24T03:00:00Z'), slot = freeThrowSlot(now);
    // The old Worker checks for a receipt and for inserted shot IDs before paying.
    await db.prepare(`INSERT OR IGNORE INTO freethrow_sets (id, user_id, request_id, slot, date, engine, created_at)
      SELECT 'old-start', u.id, 'old-request', ?, '2026-11-24', 1, ? FROM users u WHERE u.id = 'min' AND u.role = 'player' AND u.active = 1`)
      .bind(slot, new Date(now).toISOString()).run();
    expect(await db.prepare("SELECT slot FROM freethrow_sets WHERE user_id = 'min' AND request_id = 'old-request'").first()).toBeNull();
    await db.prepare(`INSERT OR IGNORE INTO freethrow_shots (id, set_id, shot_index, power, aim, made, kind, created_at)
      SELECT 'old-' || id, id, shots, 55, 0, 1, 'swish', ? FROM freethrow_sets WHERE engine = 1 AND shots < 10`)
      .bind(new Date(now).toISOString()).run();
    expect(await db.prepare("SELECT id FROM freethrow_shots WHERE id LIKE 'old-%'").first()).toBeNull();
    const input = { requestId: 'timed-start-request', expectedSlot: slot, expectedEngine: FREETHROW_RULES.engine };
    const state = await startFreeThrowSet(db as unknown as D1Database, { id: 'min', role: 'player' }, input, now);
    expect(state.current).toMatchObject({ requestId: input.requestId, slot, engine: FREETHROW_RULES.engine, deadline: freeThrowDeadline(slot) });
  });
});
