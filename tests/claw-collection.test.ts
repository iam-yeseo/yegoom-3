import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { CLAW_RULES } from '../shared/balance';
import { createBoard, DOLL_WEIGHT, simulateAttempt, type Board } from '../shared/claw-physics';
import { DOLLS, GRADED } from '../shared/dolls';
import type { ClawResponse } from '../shared/types';
import { simulateReplay } from '../src/claw/replay-simulation';
import { getClawCollection, getClawState, playClaw, purchaseClawCoins } from '../worker/claw';
import { seedPushDatabase } from './push-database';

// The machine as it will be once its dolls have grades: these are the ones of the proposal.
vi.mock('../shared/doll-list.json', async () => ({ default: (await import('./fixtures/doll-list.proposed.json')).default }));

let mf: Miniflare, db: D1Database;
const min = { id: 'min', role: 'player' as const }, admin = { id: 'admin', role: 'admin' as const };
const start = Date.parse('2026-12-29T03:00:00.000Z');
/** Two dolls that come out together: the claw takes the first past the second, which leans on the glass above the chute. */
const pair = (a: number, b: number): Board => [{ id: '1-1', type: a, x: .5, y: 360 / 420, radius: 32, weight: 1, angle: 0 }, { id: '1-2', type: b, x: 130 / 600, y: 96 / 420, radius: 32, weight: 1, angle: 0 }];
const single = (type: number, id = '1-1'): Board => [{ id, type, x: .5, y: 360 / 420, radius: 32, angle: 0 }];
const far: Board = [{ id: '1-30', type: 1, x: .9, y: 360 / 420, radius: 32, angle: 0 }];
async function put(board: Board, user = 'min') {
  await db.prepare('UPDATE claw_accounts SET board_json = ?, next_play_at = 0 WHERE user_id = ?').bind(JSON.stringify(board), user).run();
}
const play = async (board: Board, { user = min as typeof min | typeof admin, now = start, x = .5, requestId = crypto.randomUUID() as string } = {}) => {
  const { version } = await getClawState(db, user, now);
  await put(board, user.id);
  return playClaw(db, user, { requestId, version, x, stop: null }, now);
};
const ledger = async () => (await db.prepare('SELECT currency, SUM(amount) AS sum, COUNT(*) AS n FROM ledger WHERE user_id = ? GROUP BY currency ORDER BY currency').bind('min').all()).results;

beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
  await getClawState(db, min, start);
  await getClawState(db, admin, start);
  await db.batch([db.prepare("UPDATE claw_accounts SET purchased_coins = 9 WHERE user_id = 'min'"), db.prepare('UPDATE claw_config SET payout_every = 1 WHERE id = 1')]);
});
afterEach(async () => { await mf.dispose(); });

describe('machines with graded dolls', () => {
  it('fills the first machine once, and every doll carries what it falls with', async () => {
    expect(GRADED).toBe(true);
    const { board } = await getClawState(db, min, start), kinds = new Map(DOLLS.map(doll => [doll.id, doll]));
    expect(new Set(board.map(({ id }) => id)).size).toBe(30);
    for (const { type, radius, weight } of board) expect({ radius, weight }).toEqual({ radius: kinds.get(type)!.radius, weight: kinds.get(type)!.weight });
    // Another device, a later visit, a miss and a catch: only what was caught is gone.
    expect((await getClawState(db, min, start + 86_400_000)).board).toEqual(board);
    const missed = await playClaw(db, min, { requestId: crypto.randomUUID(), version: 0, x: .05, stop: null }, start);
    expect(missed.result!.caught).toBe(false);
    expect(missed.board.map(({ id }) => id)).toEqual(board.map(({ id }) => id));
    let now = start, state: ClawResponse = missed;
    for (let i = 0; i < 6; i++) {
      now += CLAW_RULES.playDurationMs;
      const before = state.board;
      state = await playClaw(db, min, { requestId: crypto.randomUUID(), version: state.version, x: .3 + i * .1, stop: null }, now);
      const gone = new Set(state.result!.prizes.map(({ id }) => id));
      expect(state.board.map(({ id }) => id).sort()).toEqual(before.map(({ id }) => id).filter(id => !gone.has(id)).sort());
      expect(state.generation).toBe(1);
      // The browser comes to the very same machine.
      expect(() => simulateReplay(before, state.result!, state.board)).not.toThrow();
    }
  });
  it('plays a machine from before the grades to its end with the weights of then', async () => {
    const old = createBoard(1, 11), played = await play(old, { x: .83 });
    const { grip } = played.result!, simulated = simulateAttempt(old, { x: .83, stop: null, ...grip });
    expect(played.board).toEqual(simulated.board);
    expect(played.board.some(doll => 'weight' in doll)).toBe(false);
    const last = await play([{ ...single(7)[0]!, weight: undefined }]);
    expect(last).toMatchObject({ generation: 2, result: { cleared: true } });
    expect(last.board.every(({ type, weight }) => weight === DOLL_WEIGHT[type])).toBe(true);
  });
  it('gives the last two together their points, the bonus and one new machine', async () => {
    const requestId = crypto.randomUUID(), before = await getClawState(db, min, start);
    const played = await play(pair(15, 1), { requestId });
    expect(played.result).toMatchObject({ points: 7, gold: 320, clearBonus: 5, clearGold: 300, cleared: true, before: { 15: 0, 1: 0 } });
    expect(played.result!.prizes.map(({ id }) => id)).toEqual(['1-2', '1-1']);
    expect(played).toMatchObject({ coins: before.coins - 1, generation: 2, version: before.version + 1 });
    expect(played.board).toHaveLength(30);
    // The same request again, twice at once: one receipt, one machine, one reward.
    const again = await Promise.all([1, 2].map(() => playClaw(db, min, { requestId, version: before.version, x: .5, stop: null }, start + 60_000)));
    for (const answer of again) expect(answer).toMatchObject({ replayed: true, result: played.result, board: played.board, generation: 2, coins: before.coins - 1 });
    expect(await ledger()).toEqual([{ currency: 'gold', sum: 320, n: 2 }, { currency: 'score', sum: 7, n: 2 }]);
    expect((await getClawCollection(db, min)).counts).toEqual({ 1: 1, 15: 1 });
  });
  it('takes one of two plays from the same machine', async () => {
    const { version } = await getClawState(db, min, start);
    await put([...pair(9, 9), ...far]);
    const answers = await Promise.allSettled([1, 2].map(() => playClaw(db, min, { requestId: crypto.randomUUID(), version, x: .5, stop: null }, start)));
    expect(answers.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await getClawState(db, min, start)).toMatchObject({ coins: 8, version: version + 1, generation: 1 });
    expect((await getClawCollection(db, min)).counts).toEqual({ 9: 2 });
  });
  it('costs and rewards the same for every grade', async () => {
    let now = start;
    for (const type of [1, 7, 12, 15]) {
      const { coins } = await getClawState(db, min, now), played = await play([...single(type), ...far], { now });
      expect(played.result).toMatchObject({ points: 1, gold: 10, clearBonus: 0, clearGold: 0, cleared: false, prizes: [{ type }] });
      expect(played.coins).toBe(coins - 1);
      now += CLAW_RULES.playDurationMs;
    }
    expect(await ledger()).toEqual([{ currency: 'gold', sum: 40, n: 4 }, { currency: 'score', sum: 4, n: 4 }]);
  });
});

describe('what a player has caught', () => {
  it('says once for each kind that it is new, and what there was before', async () => {
    let now = start;
    const catching = async (board: Board) => (await play([...board, ...far], { now: now += CLAW_RULES.playDurationMs })).result!;
    const twice = await catching(pair(12, 12));
    expect([twice.prizes.map(({ type }) => type), twice.before]).toEqual([[12, 12], { 12: 0 }]);
    const mixed = await catching(pair(12, 15));
    expect(mixed.before).toEqual({ 12: 2, 15: 0 });
    expect((await catching(single(15))).before).toEqual({ 15: 1 });
    expect((await getClawCollection(db, min)).counts).toEqual({ 12: 3, 15: 2 });
    const { result } = await play(far, { x: .3, now: now + CLAW_RULES.playDurationMs });
    expect(result).toMatchObject({ caught: false });
    expect(result).not.toHaveProperty('before');
  });
  it('knows the first of each kind, and dolls from the time of a single prize', async () => {
    const receipt = (version: number, at: string, result: unknown) => db.prepare(`INSERT INTO claw_plays
        (id, user_id, request_id, generation, version, claw_x, caught, score, gold, clear_bonus, result_json, created_at) VALUES (?1, 'min', ?1, 1, ?2, .5, 1, 1, 10, 0, ?3, ?4)`)
      .bind(crypto.randomUUID(), version, JSON.stringify(result), at);
    await db.batch([
      receipt(-3, '2026-11-02T15:00:00.000Z', { doll: { type: 4 } }),
      receipt(-2, '2026-11-02T14:59:59.999Z', { prizes: [{ type: 4 }], doll: { type: 4 } }),
      receipt(-1, '2026-12-01T00:00:00.000Z', { prizes: [{ type: 4 }, { type: 5 }] }),
    ]);
    const had = await getClawCollection(db, min);
    expect(had).toEqual({ counts: { 4: 3, 5: 1 }, first: { 4: '2026-11-02T14:59:59.999Z', 5: '2026-12-01T00:00:00.000Z' } });
    expect((await play([...single(4), ...far])).result!.before).toEqual({ 4: 3 });
    expect(await getClawCollection(db, min)).toEqual({ counts: { 4: 4, 5: 1 }, first: had.first });
  });
  it('leaves what an administrator tries out of everything', async () => {
    const { result } = await play(pair(15, 15), { user: admin });
    expect(result).toMatchObject({ caught: true, points: 0, gold: 0 });
    expect(result).not.toHaveProperty('before');
    expect(await getClawCollection(db, admin)).toEqual({ counts: {}, first: {} });
    expect((await db.prepare('SELECT COUNT(*) AS n FROM ledger').first('n'))).toBe(0);
  });
  it('sells plays for what they cost', async () => {
    await db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('g', 'min', 'gold', 6000, 'test', 'g', '2026-12-01T00:00:00.000Z')").run();
    for (const { plays, gold } of CLAW_RULES.packs) expect((await purchaseClawCoins(db, min, { requestId: crypto.randomUUID(), quantity: plays }, start)).purchase).toMatchObject({ quantity: plays, cost: gold });
    expect((await ledger())[0]).toMatchObject({ currency: 'gold', sum: 0 });
  });
});
