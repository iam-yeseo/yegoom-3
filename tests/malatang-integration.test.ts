import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MALATANG_RULES } from '../shared/balance';
import { MALATANG_INGREDIENTS, malatangDay } from '../shared/malatang';
import { scoreSource } from '../shared/ranking-periods';
import type { MalatangCodexResponse, MalatangHistoryResponse, MalatangResponse } from '../shared/types';
import { MalatangError, malatangRoute, readMalatangSummary, settleDueMalatang } from '../worker/malatang';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const player = (id: string) => ({ id, role: 'player' as const });
const admin = { id: 'admin', role: 'admin' as const };
// 2026-12-07 is a Monday: a guessing day.
const DATE = '2026-12-07';
const FILL = Date.parse('2026-12-07T01:00:00Z'); // 10:00 KST
const GUESS = Date.parse('2026-12-07T05:00:00Z'); // 14:00 KST
const WEIGH = Date.parse('2026-12-07T09:05:00Z'); // 18:05 KST
const LOW = () => 0;
const day = malatangDay(DATE);
/** Ingredients open on the test day, in sheet order. */
const open = MALATANG_INGREDIENTS.filter(item => !day.soldOut.includes(item.id)).map(item => item.id);
const pick = (id: string) => (open.includes(id) ? id : open.find(other => !['udon', 'sukju', 'dumpling'].includes(other))!);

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
const d1 = () => db as unknown as D1Database;
async function rejects(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(() => null, (failure: unknown) => failure);
  expect(error).toBeInstanceOf(MalatangError);
  expect(error).toMatchObject({ status, code });
}
const actor = (user: string) => (user === 'admin' ? admin : player(user));
const read = (user: string, now: number) => malatangRoute(d1(), actor(user), undefined, 'GET', undefined, new Date(now)) as Promise<MalatangResponse>;
const act = (user: string, action: string, input: Record<string, unknown>, now: number, random = LOW) =>
  malatangRoute(d1(), actor(user), action, 'POST', { date: DATE, ...input }, new Date(now), undefined, random) as Promise<MalatangResponse>;
const gold = (user: string) => db.prepare('SELECT COALESCE((SELECT gold FROM user_balances WHERE user_id = ?), 0) AS gold').bind(user).first<{ gold: number }>().then(row => row!.gold);
const give = (user: string, amount: number) => db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES (?, ?, 'gold', ?, 'test', ?, ?)")
  .bind(crypto.randomUUID(), user, amount, `test:${crypto.randomUUID()}`, new Date(FILL).toISOString()).run();

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  await migrate(db);
});
afterAll(async () => { await mf.dispose(); });
beforeEach(async () => {
  for (const table of ['malatang_bowls', 'malatang_guesses', 'malatang_hints', 'malatang_rounds', 'malatang_results', 'notifications', 'stock_events', 'achievements']) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare("DELETE FROM user_balances").run();
  for (const [id, role] of [['min', 'player'], ['siwon', 'player'], ['yeseo', 'player'], ['admin', 'admin']] as const) {
    await db.prepare('INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)').bind(id, id, id, 'x', role).run();
    await db.prepare('UPDATE users SET active = 1 WHERE id = ?').bind(id).run();
  }
});

describe('마라탕의 무게는? server', () => {
  it('keeps bowls secret while they are filled and shows only the top while guessing', async () => {
    const layers = [{ id: pick('udon'), count: 1 }, ...open.slice(0, 5).filter(id => id !== pick('udon')).slice(0, 4).map(id => ({ id, count: 1 }))];
    await act('min', 'bowl', { layers }, FILL);
    const mine = (await read('min', FILL)).malatang.today.bowls[0]!;
    expect(mine.layers).toEqual(layers);
    expect(mine.total).toBeNull();
    const theirs = (await read('siwon', FILL)).malatang.today.bowls[0]!;
    expect(theirs).toMatchObject({ layers: [], volume: null, total: null, units: null });
    const guessing = (await read('siwon', GUESS)).malatang.today.bowls[0]!;
    expect(guessing.layers).toEqual(layers.slice(-MALATANG_RULES.visibleLayers));
    expect(guessing).toMatchObject({ buried: null, taps: null, bottom: null, total: null });
    expect(guessing.volume).toBeGreaterThan(0);
    // Nothing about the weight is in any answer before the weigh-in.
    expect(JSON.stringify(await read('siwon', GUESS))).not.toContain('grams');
  });

  it('accepts bowls only before 13:00 and guesses only after', async () => {
    const layers = [{ id: open[0]!, count: 2 }];
    await rejects(act('admin', 'bowl', { layers }, FILL), 403, 'CANNOT_PLAY');
    await rejects(act('min', 'bowl', { layers: [{ id: day.soldOut[0], count: 1 }] }, FILL), 400, 'INVALID_BOWL');
    await rejects(act('min', 'bowl', { layers, date: '2026-12-06' }, FILL), 409, 'ROUND_CHANGED');
    await act('min', 'bowl', { layers }, FILL);
    await rejects(act('siwon', 'guess', { owner: 'min', grams: 100 }, FILL), 409, 'GUESS_NOT_OPEN');
    await rejects(act('siwon', 'bowl', { layers }, GUESS), 409, 'FILL_CLOSED');
    await rejects(act('min', 'guess', { owner: 'min', grams: 100 }, GUESS), 400, 'OWN_BOWL');
    await rejects(act('siwon', 'guess', { owner: 'yeseo', grams: 100 }, GUESS), 404, 'NO_BOWL');
    await rejects(act('siwon', 'guess', { owner: 'min', grams: 0 }, GUESS), 400, 'INVALID_GUESS');
    await act('siwon', 'guess', { owner: 'min', grams: 120 }, GUESS);
    await act('siwon', 'guess', { owner: 'min', grams: 130 }, GUESS);
    expect((await read('siwon', GUESS)).malatang.today.bowls[0]!.myGuess).toBe(130);
  });

  it('sells hints for gold, once each', async () => {
    const layers = open.slice(0, 6).map(id => ({ id, count: 1 }));
    await act('min', 'bowl', { layers }, FILL);
    await rejects(act('siwon', 'hint', { owner: 'min', hint: 'side' }, GUESS), 409, 'INSUFFICIENT_GOLD');
    await give('siwon', 120);
    const side = (await act('siwon', 'hint', { owner: 'min', hint: 'side' }, GUESS)).malatang.today.bowls[0]!;
    expect(side).toMatchObject({ buried: 2, taps: 6, myHints: ['side'] });
    await rejects(act('siwon', 'hint', { owner: 'min', hint: 'side' }, GUESS), 409, 'HINT_OWNED');
    const bottom = (await act('siwon', 'hint', { owner: 'min', hint: 'bottom' }, GUESS)).malatang.today.bowls[0]!;
    expect(bottom.bottom).toEqual(layers[0]);
    expect(await gold('siwon')).toBe(120 - 2 * MALATANG_RULES.hintGold);
  });

  it('weighs the bowls at 18:00 once: scores, bowl gold, the bet, notifications and 민두래곤', async () => {
    const dumpling = open.includes('dumpling') ? 'dumpling' : open[0]!;
    const a = open.find(id => id !== dumpling)!;
    // With LOW every tap weighs its ingredient's minimum.
    await act('min', 'bowl', { layers: [{ id: a, count: 3 }] }, FILL);
    await act('siwon', 'bowl', { layers: [{ id: dumpling, count: 2 }] }, FILL);
    await act('yeseo', 'bowl', { layers: [{ id: a, count: 1 }] }, FILL);
    const state = await read('admin', WEIGH - 4 * 3_600_000);
    expect(state.malatang.today.phase).toBe('guess');
    const minimum = (id: string) => MALATANG_INGREDIENTS.find(item => item.id === id)!.min;
    const extra = day.event === 'tare' ? MALATANG_RULES.tareGrams : day.event === 'service' ? MALATANG_RULES.serviceGrams[0] : 0;
    const wet = (id: string, grams: number) => (day.event === 'wet' && MALATANG_INGREDIENTS.find(item => item.id === id)!.category === 'veg' ? Math.round(grams * MALATANG_RULES.wetFactor) : grams);
    const totals = { min: wet(a, minimum(a)) * 3 + extra, siwon: wet(dumpling, minimum(dumpling)) * 2 + extra, yeseo: wet(a, minimum(a)) + extra };
    // siwon is exact on both; min misses badly on both; yeseo guesses only one.
    await act('siwon', 'guess', { owner: 'min', grams: totals.min }, GUESS);
    await act('siwon', 'guess', { owner: 'yeseo', grams: totals.yeseo }, GUESS);
    await act('min', 'guess', { owner: 'siwon', grams: totals.siwon * 3 }, GUESS);
    await act('min', 'guess', { owner: 'yeseo', grams: totals.yeseo * 3 }, GUESS);
    await act('yeseo', 'guess', { owner: 'min', grams: totals.min }, GUESS);
    await give('min', 5);
    const before = { min: await gold('min'), siwon: await gold('siwon') };
    const weighed = (await read('min', WEIGH)).malatang.today;
    expect(weighed).toMatchObject({ phase: 'weighed', status: 'settled' });
    expect(Object.fromEntries(weighed.bowls.map(bowl => [bowl.owner.id, bowl.total]))).toEqual(totals);
    const result = (id: string) => weighed.results.find(entry => entry.player.id === id)!;
    expect(result('siwon')).toMatchObject({ sight: 20, bestBp: 0 });
    expect(result('min')).toMatchObject({ sight: 0, bluff: 0 });
    expect(result('yeseo').sight).toBe(10);
    expect(result('siwon').bluff).toBe(MALATANG_RULES.bluffTiers[0].points);
    // min pays what min has (the bowl's gold included), up to the bill; siwon gets exactly that.
    const bill = Math.round((totals.min + totals.siwon + totals.yeseo) * MALATANG_RULES.bet.pricePer100g / 100);
    const paid = Math.min(bill, before.min + MALATANG_RULES.joinGold);
    expect(weighed.bet).toMatchObject({ payer: { id: 'min' }, winner: { id: 'siwon' }, amount: paid });
    expect(result('min').bet).toBe(-paid);
    expect(await gold('min')).toBe(before.min - paid + MALATANG_RULES.joinGold);
    expect(await gold('siwon')).toBe(before.siwon + paid + MALATANG_RULES.joinGold);
    // Guesses come back with their errors.
    expect(weighed.bowls.find(bowl => bowl.owner.id === 'min')!.guesses.map(guess => [guess.guesser.id, guess.bp]).sort()).toEqual([['siwon', 0], ['yeseo', 0]]);
    // Reading again pays nothing twice.
    await read('siwon', WEIGH + 60_000);
    await settleDueMalatang(d1(), new Date(WEIGH + 120_000));
    const scores = await db.prepare("SELECT user_id, amount, reference FROM ledger WHERE reference LIKE 'malatang:%:score' ORDER BY user_id").all<{ user_id: string; amount: number; reference: string }>();
    expect(scores.results.map(row => [row.user_id, row.amount])).toEqual([['siwon', result('siwon').points], ['yeseo', result('yeseo').points]]);
    expect(scoreSource(scores.results[0]!.reference, '').game).toBe('malatang');
    const notes = await db.prepare("SELECT user_id, payload_json FROM notifications WHERE reference LIKE 'notification:malatang:%' ORDER BY user_id").all<{ user_id: string; payload_json: string }>();
    expect(notes.results.map(row => row.user_id)).toEqual(['min', 'siwon', 'yeseo']);
    expect(JSON.parse(notes.results[0]!.payload_json)).toMatchObject({ kind: 'malatang', bet: -paid });
    const event = await db.prepare("SELECT ticker, effect_bp, context_json FROM stock_events WHERE id = ?").bind(`malatang:${DATE}`).first<{ ticker: string; effect_bp: number; context_json: string }>();
    expect(event).toMatchObject({ ticker: 'MDRG' });
    expect(JSON.parse(event!.context_json).dumplings).toBe(dumpling === 'dumpling' ? 2 : 0);
    // The home row has the reader's points.
    expect(await readMalatangSummary(d1(), player('siwon'), new Date(WEIGH))).toMatchObject({ status: 'settled', points: result('siwon').points, bowls: 3 });
  });

  it('is void with a single bowl but still pays for the bowl', async () => {
    // Another Monday-to-Thursday date, so its ledger references are new.
    const tuesday = malatangDay('2026-12-08'), id = MALATANG_INGREDIENTS.find(item => !tuesday.soldOut.includes(item.id))!.id;
    await malatangRoute(d1(), player('min'), 'bowl', 'POST', { date: '2026-12-08', layers: [{ id, count: 1 }] }, new Date(FILL + 86_400_000), undefined, LOW);
    const weighed = (await read('siwon', WEIGH + 86_400_000)).malatang.today;
    expect(weighed.status).toBe('void');
    expect(await gold('min')).toBe(MALATANG_RULES.joinGold);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reference LIKE 'malatang:2026-12-08:%:score'").first<{ n: number }>()).toMatchObject({ n: 0 });
  });

  it('runs Friday as a target challenge without guessing', async () => {
    const friday = malatangDay('2026-12-04'), at = Date.parse('2026-12-04T05:00:00Z');
    const id = MALATANG_INGREDIENTS.find(item => !friday.soldOut.includes(item.id))!.id;
    await malatangRoute(d1(), player('min'), 'bowl', 'POST', { date: '2026-12-04', layers: [{ id, count: 3 }] }, new Date(at), undefined, LOW);
    await rejects(malatangRoute(d1(), player('siwon'), 'guess', 'POST', { date: '2026-12-04', owner: 'min', grams: 100 }, new Date(at)), 409, 'NO_GUESSING');
    const after = (await malatangRoute(d1(), player('siwon'), undefined, 'GET', undefined, new Date(Date.parse('2026-12-04T09:01:00Z'))) as MalatangResponse).malatang.today;
    expect(after).toMatchObject({ mode: 'target', status: 'settled', target: friday.target });
    expect(after.results[0]!.bestBp).toBeGreaterThan(0);
  });

  it('unlocks the 마라탕 achievements after the weigh-in', async () => {
    const layers = [{ id: 'udon', count: 1 }, ...open.filter(id => id !== 'udon').slice(0, 4).map(id => ({ id, count: 1 }))];
    if (!open.includes('udon')) return; // 우동면 is sold out on the test day.
    await act('min', 'bowl', { layers }, FILL);
    await act('siwon', 'bowl', { layers: [{ id: open[0]!, count: 1 }] }, FILL);
    await read('min', WEIGH);
    const keys = (await db.prepare("SELECT key FROM achievements WHERE user_id = 'min' ORDER BY key").all<{ key: string }>()).results.map(row => row.key);
    expect(keys).toEqual(expect.arrayContaining(['malatang_join', 'malatang_udon']));
  });

  it('pages weighed days and builds the 도감 from them', async () => {
    await act('min', 'bowl', { layers: [{ id: open[0]!, count: 2 }] }, FILL);
    await act('siwon', 'bowl', { layers: [{ id: open[1]!, count: 1 }] }, FILL);
    const codexBefore = await malatangRoute(d1(), player('min'), 'codex', 'GET', undefined, new Date(GUESS)) as MalatangCodexResponse;
    expect(codexBefore.entries).toEqual([]);
    const history = await malatangRoute(d1(), player('min'), 'history', 'GET', undefined, new Date(WEIGH + 86_400_000)) as MalatangHistoryResponse;
    expect(history.rounds.map(round => round.date)).toEqual([DATE]);
    expect(history.rounds[0]!.bowls).toHaveLength(2);
    const codex = await malatangRoute(d1(), player('min'), 'codex', 'GET', undefined, new Date(WEIGH)) as MalatangCodexResponse;
    expect(codex.bowls).toBe(2);
    expect(codex.entries.find(entry => entry.id === open[0])).toMatchObject({ taps: 2 });
  });
});
