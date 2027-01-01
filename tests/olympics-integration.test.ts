import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { judgeOlympic, olympicSeed } from '../shared/olympics/judge';
import { ARCHERY_TOTAL, shootArrow } from '../shared/olympics/archery';
import { OLYMPICS, OLYMPIC_SPORTS, type OlympicHalf, type OlympicSport } from '../shared/olympics/rules';
import { gunAt } from '../shared/olympics/sprint';
import { finishOlympicGame, getOlympicDay, getOlympicsState, OlympicsError, readOlympicsSummary, saveOlympicGame, settleOlympics, startOlympicGame } from '../worker/olympics';
import { readTagState, discardTag, evolveTag } from '../worker/nickname-tags';
import { readAchievements } from '../worker/achievements';
import { readNotificationSummary } from '../worker/notifications';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const player = (id: string) => ({ id, role: 'player' as const });
const at = (day: number, time: string) => Date.parse(`2027-01-${String(day).padStart(2, '0')}T${time}+09:00`);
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
  expect(error).toBeInstanceOf(OlympicsError);
  expect(error).toMatchObject({ status, code });
}
let serial = 0;
const start = (user: string, sport: OlympicSport, now: number, extra: Record<string, unknown> = {}) =>
  startOlympicGame(d1(), player(user), { sport, requestId: `request-${String(++serial).padStart(16, '0')}`, expectedUserId: user, expectedEngine: OLYMPICS.engine, ...extra }, now);
const finish = (user: string, attemptId: string, inputs: unknown[], now: number) => finishOlympicGame(d1(), player(user), { attemptId, inputs }, now);
const MINUTES = 60_000;
const arrows = (y: number) => Array.from({ length: ARCHERY_TOTAL }, (_, i) => ({ x: 0, y, hold: 1_000, elapsedMs: (i + 1) * 3_000 }));
/** Puts a finished game straight into the table, for medal arithmetic. */
async function put(user: string, day: number, half: OlympicHalf, sport: OlympicSport, score: number | null, tie = 0) {
  const date = `2027-01-${String(day).padStart(2, '0')}`, id = crypto.randomUUID();
  await db.prepare('INSERT INTO olympic_attempts (id, user_id, request_id, date, half, sport, engine, detail_json, score, tie, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user, id, date, half, sport, OLYMPICS.engine, JSON.stringify({ sport }), score, score === null ? null : tie, new Date(at(day, '09:00:00')).toISOString(), new Date(at(day, '09:10:00')).toISOString()).run();
}
const gold = async (user: string) => (await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(user).first<number>('gold')) ?? 0;

beforeAll(async () => { mf = createLocalD1(); db = await mf.getD1Database('DB'); await migrate(db); });
afterAll(async () => { await mf.dispose(); });
beforeEach(async () => {
  // Every test gets its own four players: ledger and notification rows cannot be deleted.
  for (const table of ['olympic_medals', 'olympic_ceremonies', 'olympic_finals', 'olympic_attempts']) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare("UPDATE users SET active = 0").run();
  serial += 100;
  for (const name of ['min', 'siwon', 'yeseo', 'soeun']) await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, 'x', 'player')").bind(`${name}${serial}`, `${name}${serial}`, name).run();
  ids = Object.fromEntries(['min', 'siwon', 'yeseo', 'soeun'].map(name => [name, `${name}${serial}`]));
});
let ids: Record<string, string> = {};

describe('a game of the Olympics', () => {
  it('identifies administrators before opening without letting them start an official game', async () => {
    const { min } = ids as { min: string };
    const admin = { id: 'admin', role: 'admin' } as const;
    const before = at(1, '00:00:00') - 1;
    for (const user of [admin, player(min)]) {
      const expected = { phase: 'before', isAdmin: user.role === 'admin', left: 0 };
      expect(await readOlympicsSummary(d1(), user, before)).toMatchObject(expected);
      expect(await getOlympicsState(d1(), user, before)).toMatchObject(expected);
    }
    await rejects(startOlympicGame(d1(), admin, {
      sport: 'golf', requestId: 'admin-before-001', expectedUserId: admin.id, expectedEngine: OLYMPICS.engine,
    }, before), 403, 'CANNOT_PLAY');
  });

  it('opens at midnight on January 1 and closes at 22:00 each day through January 10', async () => {
    const { min } = ids as { min: string };
    await rejects(start(min, 'archery', at(1, '00:00:00') - 1), 409, 'SESSION_CLOSED');
    expect((await start(min, 'archery', at(1, '00:00:00'))).attempt).toMatchObject({ half: 'am', date: '2027-01-01', sport: 'archery', finished: false });
    await rejects(start(min, 'archery', at(1, '11:59:59')), 409, 'GAME_USED');
    expect((await start(min, 'archery', at(1, '12:00:00'))).attempt.half).toBe('pm');
    await rejects(start(min, 'golf', at(1, '22:00:00')), 409, 'SESSION_CLOSED');
    expect((await start(min, 'golf', at(10, '21:59:59'))).attempt).toMatchObject({ date: '2027-01-10', half: 'pm' });
    await rejects(start(min, 'golf', at(10, '22:00:00')), 409, 'SESSION_CLOSED');
    await rejects(start(min, 'golf', at(5, '13:00:00'), { half: 'am' }), 409, 'SESSION_CHANGED');
    await rejects(startOlympicGame(d1(), { id: min, role: 'admin' }, { sport: 'golf' }, at(5, '13:00:00')), 403, 'CANNOT_PLAY');
  });

  it('returns the same game when a start is sent again', async () => {
    const { min } = ids as { min: string };
    const requestId = 'request-again-0123456789';
    const first = await start(min, 'curling', at(4, '09:00:00'), { requestId }), again = await start(min, 'curling', at(4, '09:00:05'), { requestId });
    expect(again.attempt.id).toBe(first.attempt.id);
    expect(again.state.left).toBe(8);
  });

  it('judges the inputs again and never takes a different record afterwards', async () => {
    const { min } = ids as { min: string };
    await rejects(start(min, 'archery', at(4, '09:00:00'), { expectedEngine: OLYMPICS.engine - 1 }), 409, 'ENGINE_CHANGED');
    const { attempt } = await start(min, 'archery', at(4, '09:00:00'));
    const inputs = arrows(20);
    await rejects(finish(min, attempt.id, inputs, at(4, '09:00:40')), 400, 'INVALID_GAME');
    await rejects(finish(min, attempt.id, inputs.slice(0, 14), at(4, '09:02:00')), 400, 'NOT_FINISHED');
    const saved = await finish(min, attempt.id, inputs, at(4, '09:02:00'));
    const judged = judgeOlympic('archery', inputs, olympicSeed('archery', '2027-01-04', 'am', attempt.id));
    if (typeof judged === 'string') throw new Error(judged);
    expect(saved.attempt.detail).toEqual(judged.detail);
    expect(saved.replayed).toBe(false);
    expect((await finish(min, attempt.id, inputs, at(4, '09:03:00'))).replayed).toBe(true);
    await rejects(finish(min, attempt.id, arrows(0), at(4, '09:03:00')), 409, 'GAME_CONFLICT');
  });

  it('gives an equal score to the archer with more X10s even with a larger average distance', async () => {
    const { min, siwon } = ids as { min: string; siwon: string };
    for (const user of [min, siwon]) {
      const { attempt } = await start(user, 'archery', at(4, '09:00:00'));
      const seed = olympicSeed('archery', attempt.date, attempt.half, attempt.id);
      const inputs = arrows(0).map((arrow, index) => {
        const drift = shootArrow(arrow, index, seed);
        const target = user === min ? (index === 0 ? 0 : 60) : 32;
        return { ...arrow, x: target - drift.x, y: -drift.y };
      });
      await finish(user, attempt.id, inputs, at(4, '09:01:00'));
    }
    const day = await getOlympicDay(d1(), '2027-01-04', at(4, '22:00:00'));
    expect(day.sports.find(row => row.sport === 'archery')!.rows).toMatchObject([
      { userId: min, place: 1, gold: 1000, detail: { points: 150, tens: 15, x10: 1, average: 56 } },
      { userId: siwon, place: 2, gold: 500, detail: { points: 150, tens: 15, x10: 0, average: 32 } },
    ]);
  });

  it('keeps a resumable game shot by shot, and never takes a shot back', async () => {
    const { min } = ids as { min: string };
    const { attempt } = await start(min, 'archery', at(4, '11:50:00'));
    const inputs = arrows(10);
    await saveOlympicGame(d1(), player(min), { attemptId: attempt.id, inputs: inputs.slice(0, 3) }, at(4, '11:51:00'));
    expect((await getOlympicsState(d1(), player(min), at(4, '11:52:00'))).mine[0]!.inputs).toEqual(inputs.slice(0, 3));
    await rejects(saveOlympicGame(d1(), player(min), { attemptId: attempt.id, inputs: [{ x: 5, y: 5, hold: 900 }, ...inputs.slice(1, 4)] }, at(4, '11:52:00')), 400, 'INVALID_GAME');
    await rejects(saveOlympicGame(d1(), player(min), { attemptId: attempt.id, inputs: [{ ...inputs[0], elapsedMs: 2_900 }, ...inputs.slice(1, 4)] }, at(4, '11:52:00')), 409, 'GAME_CONFLICT');
    // A slower request with fewer shots changes nothing.
    await rejects(saveOlympicGame(d1(), player(min), { attemptId: attempt.id, inputs: inputs.slice(0, 2) }, at(4, '11:52:00')), 409, 'GAME_CONFLICT');
    // Started in the morning: it is a morning record even when it ends after noon.
    expect((await finish(min, attempt.id, inputs, at(4, '12:05:00'))).attempt.half).toBe('am');
    const run = await start(min, 'sprint', at(4, '12:10:00'));
    await rejects(saveOlympicGame(d1(), player(min), { attemptId: run.attempt.id, inputs: [] }, at(4, '12:11:00')), 400, 'NOT_RESUMABLE');
  });

  it('keeps the record of a game with a long break in it, and none of one nobody played', async () => {
    const { min } = ids as { min: string };
    const shooting = await start(min, 'shooting', at(4, '09:00:00')), kicks = await start(min, 'penalty', at(4, '09:00:00'));
    const away = 40 * MINUTES;
    const shots = [1_500, 2_500, away, away + 1_100].map((t, i) => ({ x: 40, y: -25, t, ...(i < 2 ? { b: 600 } : null) }));
    expect((await finish(min, shooting.attempt.id, shots, at(4, '09:50:00'))).attempt.detail).toMatchObject({ sport: 'shooting', shots: 4 });
    expect((await finish(min, kicks.attempt.id, [{ power: 60, aim: 20, t: away }], at(4, '09:50:00'))).attempt.detail).toMatchObject({ sport: 'penalty', kicks: 1 });
    const free = await start(min, 'freethrow', at(4, '10:00:00'));
    await finish(min, free.attempt.id, [], at(4, '10:00:05'));
    await settleOlympics(d1(), at(4, '22:00:00'));
    const day = await getOlympicDay(d1(), '2027-01-04', at(4, '22:01:00'));
    expect(['shooting', 'penalty', 'freethrow'].map(sport => day.sports.find(entry => entry.sport === sport)!.rows.length)).toEqual([1, 1, 0]);
  });

  it('ends a sprint after two false starts, without a record', async () => {
    const { min } = ids as { min: string };
    const { attempt } = await start(min, 'sprint', at(4, '09:00:00'));
    const seed = olympicSeed('sprint', '2027-01-04', 'am', attempt.id);
    const saved = await finish(min, attempt.id, [[gunAt(seed, 0) - 5], [gunAt(seed, 1) - 5]], at(4, '09:01:00'));
    expect(saved.attempt).toMatchObject({ finished: true, detail: { status: 'out', cs: null, warnings: 2 } });
    await settleOlympics(d1(), at(4, '22:00:00'));
    expect((await getOlympicDay(d1(), '2027-01-04', at(4, '22:01:00'))).sports.find(entry => entry.sport === 'sprint')!.rows).toEqual([]);
  });

  it('shows who has played but no scores before 22:00', async () => {
    const { min, siwon } = ids as { min: string; siwon: string };
    const { attempt } = await start(min, 'archery', at(4, '09:00:00'));
    await finish(min, attempt.id, arrows(5), at(4, '09:03:00'));
    const seen = await getOlympicsState(d1(), player(siwon), at(4, '21:59:59'));
    expect(seen.entries.find(entry => entry.userId === min)).toEqual({ userId: min, am: ['archery'], pm: [] });
    expect(JSON.stringify(seen)).not.toContain('average');
    await rejects(getOlympicDay(d1(), '2027-01-04', at(4, '21:59:59')), 409, 'NOT_SETTLED');
    await rejects(getOlympicDay(d1(), '2027-02-04', at(4, '21:59:59')), 400, 'INVALID_DATE');
  });

  it('refuses a record that arrives after the ceremony', async () => {
    const { min } = ids as { min: string };
    const { attempt } = await start(min, 'archery', at(4, '21:55:00'));
    await rejects(finish(min, attempt.id, arrows(5), at(4, '22:00:00')), 409, 'GAME_CLOSED');
    // A request read just before 22:00 but written after the medals were given.
    await settleOlympics(d1(), at(4, '22:00:00'));
    await rejects(finish(min, attempt.id, arrows(5), at(4, '21:59:59')), 409, 'GAME_CLOSED');
  });
});

describe('the ceremony', () => {
  it('gives each evening once: medals, points and gold, with shared places', async () => {
    const { min, siwon, yeseo, soeun } = ids as { min: string; siwon: string; yeseo: string; soeun: string };
    await put(min, 4, 'am', 'bowling', 120); await put(min, 4, 'pm', 'bowling', 180);
    await put(siwon, 4, 'am', 'bowling', 180); await put(yeseo, 4, 'am', 'bowling', 90); await put(soeun, 4, 'pm', 'bowling', 60);
    await put(min, 4, 'am', 'archery', 131, -86); await put(yeseo, 4, 'pm', 'archery', 131, -79);
    await put(soeun, 4, 'am', 'sprint', null);
    const before = await gold(min);
    await Promise.all([settleOlympics(d1(), at(4, '22:00:00')), settleOlympics(d1(), at(4, '22:00:00')), getOlympicsState(d1(), player(min), at(4, '22:00:01'))]);
    const day = await getOlympicDay(d1(), '2027-01-04', at(4, '22:05:00'));
    const rows = (sport: OlympicSport) => day.sports.find(entry => entry.sport === sport)!.rows.map(row => [row.userId, row.place, row.points, row.gold, row.half]);
    expect(rows('bowling')).toEqual([[min, 1, 4, 1000, 'pm'], [siwon, 1, 4, 1000, 'am'], [yeseo, 3, 2, 300, 'am'], [soeun, 4, 1, 100, 'pm']].sort((a, b) => Number(a[1]) - Number(b[1]) || String(a[0]).localeCompare(String(b[0]))));
    expect(rows('archery')).toEqual([[yeseo, 1, 4, 1000, 'pm'], [min, 2, 3, 500, 'am']]);
    expect(rows('sprint')).toEqual([]);
    expect(await gold(min) - before).toBe(1500);
    const state = await getOlympicsState(d1(), player(min), at(4, '22:10:00'));
    expect(state).toMatchObject({ phase: 'ceremony', left: 0, tonight: { gold: 1, silver: 1, bronze: 0, reward: 1500 }, settled: OLYMPICS.dates.slice(0, 4) });
    expect(state.standings.map(entry => [entry.userId, entry.place, entry.points])).toEqual([[min, 1, 7], [yeseo, 2, 6], [siwon, 3, 4], [soeun, 4, 1]]);
    expect(state.daily.find(entry => entry.userId === min && entry.date === '2027-01-04')).toMatchObject({ points: 7 });
    // No score rows: the weekly ranking never sees the Olympics.
    expect(await db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reference LIKE 'olympics:%' AND currency = 'score'").first('n')).toBe(0);
    const news = (await readNotificationSummary(d1(), min, new Date(at(4, '22:01:00')))).notifications;
    expect(news.recent.map(entry => entry.payload)).toContainEqual({ kind: 'olympics', event: 'ceremony', date: '2027-01-04', medals: [1, 1, 0], gold: 1500 });
  });

  it('counts a record that lands while the medals are being worked out', async () => {
    const { min, siwon } = ids as { min: string; siwon: string };
    await put(min, 4, 'pm', 'golf', -30);
    await settleOlympics(d1(), at(4, '21:59:59'));
    let late = true;
    // The first write waits for one more record, as a finish sent just before 22:00 would.
    const slow = { prepare: (sql: string) => db.prepare(sql), batch: async (statements: Parameters<Database['batch']>[0]) => {
      if (late) { late = false; await put(siwon, 4, 'pm', 'golf', -27); }
      return db.batch(statements);
    } } as unknown as D1Database;
    await settleOlympics(slow, at(4, '22:00:00'));
    const rows = (await getOlympicDay(d1(), '2027-01-04', at(4, '22:01:00'))).sports.find(entry => entry.sport === 'golf')!.rows;
    expect(rows.map(row => [row.userId, row.place, row.gold])).toEqual([[siwon, 1, 1000], [min, 2, 500]]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reference LIKE 'olympics:medal:2027-01-04:golf:%' AND user_id IN (?, ?)").bind(min, siwon).first('n')).toBe(2);
  });

  it('gives the evenings that were missed, oldest first', async () => {
    const { min } = ids as { min: string };
    await put(min, 1, 'am', 'golf', -30); await put(min, 3, 'am', 'golf', -30);
    await settleOlympics(d1(), at(3, '22:20:00'));
    expect((await getOlympicsState(d1(), player(min), at(3, '22:21:00'))).settled).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
  });

  it('counts all 80 medals over ten days and pays the final prize only once', async () => {
    const { min } = ids as { min: string };
    const before = await gold(min);
    for (let day = 1; day <= 10; day++) {
      for (const sport of OLYMPIC_SPORTS) await put(min, day, 'am', sport, 1);
    }
    const playing = await getOlympicsState(d1(), player(min), at(10, '21:59:59'));
    expect(playing).toMatchObject({ phase: 'play', day: 10, finals: null, settled: OLYMPICS.dates.slice(0, 9) });
    expect(playing.standings[0]).toMatchObject({ userId: min, points: 288, gold: 72 });
    expect(await gold(min) - before).toBe(72_000);

    await settleOlympics(d1(), at(10, '22:00:00'));
    await settleOlympics(d1(), at(10, '22:10:00'));
    const ended = await getOlympicsState(d1(), player(min), at(11, '00:00:00'));
    expect(ended.settled).toHaveLength(10);
    expect(ended.finals).toMatchObject([{ userId: min, place: 1, points: 320, gold: 80, reward: 50_000, tag: '우승자' }]);
    expect(await gold(min) - before).toBe(80_000 + 50_000);
  });

  it('closes the event with places, gold and tags that cannot be drawn, evolved or thrown away', async () => {
    const { min, siwon, yeseo, soeun } = ids as { min: string; siwon: string; yeseo: string; soeun: string };
    // Points 8, 8, 8: min has two golds, siwon and yeseo one each and more silver.
    for (const [sport, order] of [['golf', [min, siwon, yeseo]], ['archery', [min, yeseo, siwon]], ['curling', [siwon, yeseo]], ['bowling', [yeseo, siwon]]] as const) {
      for (const [index, user] of order.entries()) await put(user, 10, 'am', sport, 100 - index);
    }
    const before = await Promise.all([min, siwon, yeseo, soeun].map(gold));
    await settleOlympics(d1(), at(10, '22:00:00')); await settleOlympics(d1(), at(10, '22:10:00'));
    const state = await getOlympicsState(d1(), player(min), at(10, '22:11:00'));
    expect(state).toMatchObject({ phase: 'ended', settled: [...OLYMPICS.dates] });
    // siwon and yeseo: 12 points each with one gold, two silver and one bronze: they share first place.
    expect(state.finals!.map(final => [final.userId, final.place, final.points, final.reward, final.tag])).toEqual([
      [siwon, 1, 12, 50_000, '우승자'], [yeseo, 1, 12, 50_000, '우승자'], [min, 3, 8, 10_000, '삼삼한'],
    ]);
    expect([...state.champions].sort()).toEqual([siwon, yeseo].sort());
    const after = await Promise.all([min, siwon, yeseo, soeun].map(gold));
    expect(after.map((value, index) => value - before[index]!)).toEqual([10_000 + 2_000, 50_000 + 1_000 + 500 + 500 + 300, 50_000 + 1_000 + 500 + 500 + 300, 0]);
    const now = new Date(at(10, '22:30:00')), tags = await readTagState(d1(), player(siwon), now);
    expect(tags).toMatchObject({ drawsToday: 0, tags: [{ grade: 'S', text: '우승자', equipped: false, payment: 'olympics' }] });
    const tag = tags.tags[0]!;
    await expect(discardTag(d1(), player(siwon), { tagId: tag.id }, now)).rejects.toMatchObject({ code: 'TAG_KEPT' });
    await db.prepare("INSERT INTO nickname_tags (id, user_id, request_id, grade, text, equipped, date, created_at, payment) VALUES (?, ?, ?, 'C', '우승자', 0, '2027-01-01', '2027-01-01', 'gold')").bind(`fake-${siwon}`, siwon, `fake-${siwon}`).run();
    await expect(evolveTag(d1(), player(siwon), { requestId: 'evolve-0123456789abcdef', tagId: `fake-${siwon}`, materialId: tag.id }, now)).rejects.toMatchObject({ code: 'TAG_KEPT' });
    // A prize tag is not an achievement.
    const unlocked = (await readAchievements(d1(), player(yeseo), now)).progress.map(entry => entry.key);
    expect(unlocked.filter(key => key.startsWith('tag_'))).toEqual([]);
  });

  it('keeps a home card until a day after the end', async () => {
    const { min } = ids as { min: string };
    const read = (now: number) => readOlympicsSummary(d1(), player(min), now);
    expect(await read(at(1, '00:00:00') - 1)).toMatchObject({ phase: 'before', left: 0 });
    expect(await read(at(1, '00:00:00'))).toMatchObject({ phase: 'play', half: 'am', day: 1, left: 8 });
    expect(await read(at(5, '09:00:00'))).toMatchObject({ phase: 'play', half: 'am', day: 5, left: 8 });
    await settleOlympics(d1(), at(10, '22:00:00'));
    expect(await read(at(11, '21:00:00'))).toMatchObject({ phase: 'ended', champions: [] });
    expect(await read(at(11, '22:00:00'))).toBeNull();
  });

  it('knows every sport', () => { expect(OLYMPIC_SPORTS).toHaveLength(8); expect(MINUTES).toBe(60_000); });
});
