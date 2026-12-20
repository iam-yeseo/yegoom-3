import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BINGO_RULES } from '../shared/balance';
import { CELLS, randomBingoBoard } from '../shared/bingo';
import { BINGO_CHOICES } from '../shared/bingo-plus';
import { scoreSource } from '../shared/ranking-periods';
import type { BingoItem, BingoItemInput, BingoResponse } from '../shared/types';
import { BingoError, bingoRoute, readAdminBingoConfig, readBingoSummary, saveAdminBingoConfig } from '../worker/bingo';
import type { BingoWordMaker } from '../worker/bingo-ai';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const player = (id: string) => ({ id, role: 'player' as const });
const admin = { id: 'admin', role: 'admin' as const };
// 2026-11-07 13:30 KST.
const NOW = Date.parse('2026-11-07T04:30:00Z');
const MIN = 60_000;
const WORDS = Array.from({ length: BINGO_RULES.words }, (_, i) => `단어${i + 1}`);
const made: string[] = [];
const asked: number[] = [];
const maker: BingoWordMaker = async (topic, count) => { made.push(topic); asked.push(count); return count === WORDS.length ? WORDS : Array.from({ length: count }, (_, i) => `단어${i + 1}`); };
const noAi: BingoWordMaker = async () => null;
/** A board whose top three rows are the first fifteen words; the rest starts `shift` words further on. */
const board = (shift = 0) => [...WORDS.slice(0, 15), ...Array.from({ length: 10 }, (_, i) => WORDS[15 + (i + shift) % 15]!)];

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
  expect(error).toBeInstanceOf(BingoError);
  expect(error).toMatchObject({ status, code });
}
const read = (user = 'min', now = NOW) => bingoRoute(d1(), user === 'admin' ? admin : player(user), undefined, 'GET', undefined, new Date(now), maker) as Promise<BingoResponse>;
const act = (user: string, action: string, input: Record<string, unknown>, now = NOW, words: BingoWordMaker = maker) =>
  bingoRoute(d1(), user === 'admin' ? admin : player(user), action, 'POST', input, new Date(now), words) as Promise<BingoResponse>;
const rid = (label: string) => `req-${label}-0123456789abcdef`;
const create = (user = 'min', lines = 3, now = NOW, label = 'create') => act(user, 'create', { requestId: rid(`${user}-${label}`), topic: '분식집 메뉴', lines }, now);
const submit = (user: string, gameId: string, items: BingoItem[] = ['swap', 'freeze']) =>
  act(user, 'board', { gameId, shuffleId: crypto.randomUUID(), items });
/** Only call, item and settlement tests need a specific layout. Seat the player
 * normally and replace the saved cells in this isolated test database. */
async function fixtureBoard(user: string, gameId: string, cells: string[], items?: BingoItem[], now = NOW) {
  await act(user, 'board', { gameId, shuffleId: crypto.randomUUID(), items }, now);
  await db.prepare('UPDATE bingo_boards SET cells_json = ? WHERE game_id = ? AND user_id = ?')
    .bind(JSON.stringify(cells), gameId, user).run();
}
/** Opens a three-line game led by min and seats the named players; play starts when all three are in. */
async function seated(users: string[], now = NOW, choices: Record<string, BingoItem[]> = {}) {
  const opened = await act('min', 'create', { requestId: rid(`seat-${now}`), topic: '분식집 메뉴', lines: 3 }, now);
  const gameId = opened.bingo.game!.id;
  for (const [i, user] of users.entries()) await fixtureBoard(user, gameId, board(i * 3), choices[user] ?? ['swap', 'freeze'], now);
  return gameId;
}
/** Whoever's turn it is calls the given words in order. */
async function callAll(gameId: string, words: string[], now = NOW) {
  let state = await read('admin', now);
  for (const word of words) state = await act(state.bingo.game!.turn!.id, 'call', { gameId, word }, now);
  return state;
}
// The ledger is append-only, so rows are scoped to the game under test.
const scores = (gameId: string) => db.prepare("SELECT user_id, amount, reason, week_start FROM ledger WHERE reference LIKE ? ORDER BY amount DESC").bind(`bingo:${gameId}:%`).all<{ user_id: string; amount: number; reason: string; week_start: string }>().then(result => result.results);

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  await migrate(db);
});
afterAll(async () => { await mf.dispose(); });
beforeEach(async () => {
  made.length = 0; asked.length = 0;
  await db.prepare('UPDATE bingo_state SET word_count = 50, item_count = 2, leader_id = NULL, game_id = NULL, waiting_since = NULL, token = NULL, ai_claim = NULL, ai_request = NULL, ai_claim_until = NULL WHERE id = 1').run();
  for (const table of ['bingo_boards', 'bingo_games', 'game_switches']) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare("DELETE FROM notifications").run().catch(() => {});
  await db.prepare('DELETE FROM users').run().catch(() => {});
  for (const [id, role] of [['min', 'player'], ['siwon', 'player'], ['yeseo', 'player'], ['admin', 'admin']] as const) {
    await db.prepare('INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)').bind(id, id, id, 'x', role).run();
    await db.prepare('UPDATE users SET active = 1 WHERE id = ?').bind(id).run();
  }
});

describe('bingo: opening a game', () => {
  it('rejects writes from a stale account before word generation or overwriting another board', async () => {
    await rejects(act('siwon', 'create', { requestId: rid('owner'), topic: '과일', lines: 3, expectedUserId: 'min' }), 409, 'ACCOUNT_CHANGED');
    expect(made).toEqual([]);
    const gameId = (await create()).bingo.game!.id;
    const shuffleId = crypto.randomUUID();
    const saved = await act('siwon', 'board', { gameId, shuffleId, items: ['stamp', 'lock'], expectedUserId: 'siwon' });
    await rejects(act('siwon', 'board', { gameId, shuffleId: crypto.randomUUID(), items: ['swap', 'freeze'], expectedUserId: 'min' }), 409, 'ACCOUNT_CHANGED');
    const again = await read('siwon');
    expect(again.version).toBe(saved.version);
    expect(again.bingo.game!.seats).toMatchObject([{ player: { id: 'siwon' }, cells: await randomBingoBoard(WORDS, gameId, 'siwon', shuffleId) }]);
    expect((await read('min')).bingo.game!.seats[0].cells).toBeNull();
    expect(await bingoRoute(d1(), player('siwon'), undefined, 'GET', undefined, new Date(NOW), maker, saved.version))
      .toMatchObject({ unchanged: true, viewerId: 'siwon' });
  });

  it.each([false, true])('discards a generation interrupted by the operator, already resumed: %s', async resumed => {
    const input = { requestId: rid('paused'), topic: '과일', lines: 3 };
    const before = await read();
    const resume = () => db.prepare("UPDATE game_switches SET enabled = 1, updated_at = ? WHERE game_id = 'bingo'")
      .bind(new Date(NOW + 2000).toISOString()).run();
    await rejects(act('min', 'create', input, NOW, async () => {
      await db.prepare("INSERT INTO game_switches (game_id, enabled, updated_at, updated_by) VALUES ('bingo', 0, ?, 'admin')")
        .bind(new Date(NOW + 1000).toISOString()).run();
      if (resumed) await resume();
      return WORDS;
    }), 409, 'CHANGED');
    expect(await db.prepare('SELECT version, ai_claim, ai_request, ai_claim_until FROM bingo_state').first())
      .toEqual({ version: before.version, ai_claim: null, ai_request: null, ai_claim_until: null });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM bingo_games').first('n')).toBe(0);
    if (!resumed) {
      await rejects(create(), 409, 'CHANGED');
      expect(made).toHaveLength(0);
      await resume();
    }
    const opened = await create();
    expect((await create()).bingo.game?.id).toBe(opened.bingo.game!.id);
    expect(made).toHaveLength(1);
  });

  it('releases failed generation immediately and allows recovery after an abandoned lease', async () => {
    const input = { requestId: rid('retry'), topic: '과일', lines: 3 };
    await rejects(act('min', 'create', input, NOW, noAi), 503, 'AI_UNAVAILABLE');
    expect(await db.prepare('SELECT ai_claim FROM bingo_state').first('ai_claim')).toBeNull();
    await db.prepare("UPDATE bingo_state SET ai_claim = 'orphan', ai_request = 'abandoned', ai_claim_until = unixepoch('now') * 1000 + 60000").run();
    await rejects(act('min', 'create', input), 409, 'CHANGED');
    await db.prepare("UPDATE bingo_state SET ai_claim_until = unixepoch('now') * 1000 - 1").run();
    expect((await act('min', 'create', input, NOW + MIN)).bingo.game?.source).toBe('ai');
    expect(made).toHaveLength(1);
  });

  it('starts with nobody leading: any player may open the first game, an admin only watches', async () => {
    const start = await read();
    expect(start.bingo).toMatchObject({ game: null, leader: null, canCreate: true, canFill: false, canCall: false });
    expect((await read('admin')).bingo.canCreate).toBe(false);
    await rejects(create('admin'), 403, 'CANNOT_PLAY');
    expect(await readBingoSummary(d1(), player('min'))).toMatchObject({ status: 'idle', topic: null, joined: false });
  });

  it('makes the 50 words from the leader\'s topic and lets the leader choose 3 or 5 lines', async () => {
    const opened = await create('siwon', 5);
    expect(made).toEqual(['분식집 메뉴']);
    expect(opened.bingo.game).toMatchObject({ number: 1, topic: '분식집 메뉴', lines: 5, words: WORDS, source: 'ai', status: 'filling', seats: [], calls: [], leader: { id: 'siwon' } });
    expect(opened.bingo).toMatchObject({ canCreate: false, canFill: true, canStart: false, canCancel: true });
    expect((await read('min')).bingo).toMatchObject({ canFill: true, canCancel: false, canCreate: false });
    // A retried create finds the game it opened; it does not call the AI or open another.
    const again = await create('siwon', 5);
    expect(again.bingo.game!.id).toBe(opened.bingo.game!.id);
    expect(made).toHaveLength(1);
    await rejects(create('min'), 409, 'GAME_ACTIVE');
    expect(await readBingoSummary(d1(), player('min'))).toMatchObject({ status: 'filling', topic: '분식집 메뉴', leader: { username: 'siwon' }, joined: false, players: 0 });
  });

  it('uses one word-generation slot for overlapping creates, then replays the saved board', async () => {
    let started!: () => void, release!: () => void;
    const waiting = new Promise<void>(resolve => { started = resolve; });
    const finish = new Promise<void>(resolve => { release = resolve; });
    let calls = 0;
    const generate: BingoWordMaker = async () => {
      calls++;
      started();
      await finish;
      return WORDS;
    };
    const input = { requestId: rid('one-board'), topic: '과일', lines: 3 };
    const first = act('min', 'create', input, NOW, generate);
    await waiting;
    const duplicate = act('min', 'create', input, NOW, generate);
    try {
      await rejects(act('siwon', 'create', { ...input, requestId: rid('other-board') }, NOW, generate), 409, 'CHANGED');
      await rejects(act('min', 'create', { ...input, words: WORDS }), 409, 'CREATE_PENDING');
      await rejects(act('siwon', 'skip', {}), 409, 'CREATE_PENDING');
    } finally { release(); }
    const game = (await first).bingo.game;
    expect((await duplicate).bingo.game?.id).toBe(game?.id);
    expect((await act('min', 'create', input, NOW, generate)).bingo.game?.id).toBe(game?.id);
    expect(calls).toBe(1);
  });

  it('checks the topic and the line count, and falls back to the leader\'s own words when the AI cannot answer', async () => {
    await rejects(act('min', 'create', { requestId: rid('a'), topic: '  ', lines: 3 }), 400, 'INVALID_TOPIC');
    await rejects(act('min', 'create', { requestId: rid('b'), topic: '과일', lines: 4 }), 400, 'INVALID_LINES');
    await rejects(act('min', 'create', { requestId: 'short', topic: '과일', lines: 3 }), 400, 'INVALID_REQUEST_ID');
    await rejects(act('min', 'create', { requestId: rid('c'), topic: '과일', lines: 3 }, NOW, noAi), 503, 'AI_UNAVAILABLE');
    await rejects(act('min', 'create', { requestId: rid('d'), topic: '과일', lines: 3, words: WORDS.slice(0, 49) }, NOW, noAi), 400, 'INVALID_WORDS');
    const manual = await act('min', 'create', { requestId: rid('e'), topic: '과일', lines: 3, words: WORDS.map(word => ` ${word} `) }, NOW, noAi);
    expect(manual.bingo.game).toMatchObject({ source: 'manual', words: WORDS, lines: 3 });
  });

  it('acknowledges a saved board when the next player joins before the response', async () => {
    const db = d1();
    const gameId = (await create()).bingo.game!.id;
    const interleaved = {
      prepare: (sql: string) => db.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        const result = await db.batch(statements);
        await submit('siwon', gameId, ['stamp', 'lock']);
        return result;
      },
    } as D1Database;
    const response = await bingoRoute(interleaved, player('min'), 'board', 'POST', { gameId, shuffleId: crypto.randomUUID(), items: ['swap', 'freeze'] }, new Date(NOW), noAi) as BingoResponse;
    expect(response.bingo.game!.seats.map(seat => seat.player.id).sort()).toEqual(['min', 'siwon']);
  });

  it('lets the leader call the game off while boards are being filled, passing the lead on', async () => {
    const opened = await create('min');
    const gameId = opened.bingo.game!.id;
    await rejects(act('siwon', 'cancel', { gameId }), 403, 'CANNOT_CANCEL');
    const cancelled = await act('min', 'cancel', { gameId });
    expect(cancelled.bingo.game!.status).toBe('cancelled');
    expect(cancelled.bingo).toMatchObject({ leader: { id: 'siwon' }, canCreate: false });
    expect((await read('siwon')).bingo.canCreate).toBe(true);
    await rejects(create('min', 3, NOW, 'again'), 403, 'NOT_LEADER');
    expect(await readBingoSummary(d1(), player('min'))).toMatchObject({ status: 'idle', leader: { username: 'siwon' } });
  });
});

describe('bingo: filling boards', () => {
  it('rejects manual cells, including a valid board paired with a shuffle id, and requires a UUID v4', async () => {
    const gameId = (await create()).bingo.game!.id;
    const shuffleId = crypto.randomUUID();
    for (const input of [
      {}, { shuffleId: 1 }, { shuffleId: 'short' }, { shuffleId: '87654321-abcd-1234-a567-123456789abc' },
      { cells: board() }, { shuffleId, cells: board() }, { shuffleId, cells: null }, { shuffleId, cells: [] },
    ]) await rejects(act('siwon', 'board', { gameId, items: ['swap', 'freeze'], ...input }), 400, 'INVALID_BOARD');
    await rejects(submit('siwon', 'other'), 409, 'CHANGED');
    expect((await read()).bingo.game!.seats).toEqual([]);
  });

  it('recreates each private shuffle from the stored pool, replacing only that player’s board until play starts', async () => {
    const gameId = (await create()).bingo.game!.id;
    let previous: string[] = [];
    for (let i = 0; i < 12; i++) {
      const shuffleId = crypto.randomUUID();
      const expected = await randomBingoBoard(WORDS, gameId, 'siwon', shuffleId);
      // Untrusted replacements for the pool and player must have no effect.
      const changed = await act('siwon', 'board', { gameId, shuffleId, words: [...WORDS].reverse(), userId: 'min', items: ['swap', 'freeze'] });
      const seats = changed.bingo.game!.seats;
      expect(changed.bingo.canFill).toBe(true);
      expect(seats).toHaveLength(1);
      expect(seats[0]).toMatchObject({ player: { id: 'siwon' }, cells: expected, marked: 0, lines: 0, rank: null });
      expect(new Set(expected).size).toBe(CELLS);
      expect(expected.every(word => WORDS.includes(word))).toBe(true);
      expect(expected).not.toEqual(previous);
      previous = expected;
    }
    expect((await read('siwon')).bingo.game!.seats[0]!.cells).toEqual(previous);
    for (const viewer of ['min', 'admin']) {
      expect((await read(viewer)).bingo.game!.seats[0]).toMatchObject({ player: { id: 'siwon' }, cells: null });
    }
    expect(await readBingoSummary(d1(), player('siwon'))).toMatchObject({ joined: true, players: 1 });
    expect(await readBingoSummary(d1(), player('min'))).toMatchObject({ joined: false, players: 1 });
  });

  it('starts by itself when every active player has a board; the leader calls first', async () => {
    const gameId = (await create('siwon')).bingo.game!.id;
    await submit('min', gameId);
    expect((await submit('yeseo', gameId)).bingo.game!.status).toBe('filling');
    const started = await submit('siwon', gameId);
    expect(started.bingo.game).toMatchObject({ status: 'playing', turn: { id: 'siwon' } });
    expect(started.bingo).toMatchObject({ canCall: true, canFill: false, canCancel: false });
    await rejects(submit('min', gameId), 409, 'ALREADY_STARTED');
    const turn = await db.prepare("SELECT user_id, payload_json FROM notifications WHERE reference LIKE 'notification:bingo:turn:%'").first<{ user_id: string; payload_json: string }>();
    expect(turn).toEqual({ user_id: 'siwon', payload_json: JSON.stringify({ kind: 'turn', game: 'bingo' }) });
  });

  it('lets the leader start with two boards at once, and another seated player after ten minutes', async () => {
    const gameId = (await create('min')).bingo.game!.id;
    await submit('siwon', gameId);
    await rejects(act('min', 'start', { gameId }), 409, 'NOT_ENOUGH_PLAYERS');
    await submit('yeseo', gameId);
    expect((await read('siwon')).bingo).toMatchObject({ canStart: false });
    await rejects(act('siwon', 'start', { gameId }), 403, 'CANNOT_START');
    const later = NOW + BINGO_RULES.skipAfterMs;
    expect((await read('siwon', later)).bingo.canStart).toBe(true);
    const started = await act('siwon', 'start', { gameId }, later);
    // The leader has no board: the first seated player after them calls first.
    expect(started.bingo.game).toMatchObject({ status: 'playing', turn: { id: 'siwon' } });
    expect(started.bingo.game!.seats.map(seat => seat.player.id).sort()).toEqual(['siwon', 'yeseo']);
    // The leader did not join, so they only watch.
    await rejects(act('min', 'call', { gameId, word: WORDS[0] }, later), 403, 'NOT_SEATED');
  });
});

describe('bingo: calling words', () => {
  it('ends when the sole active board earns first and awards no place to inactive boards', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    await db.prepare("UPDATE users SET active = 0 WHERE id IN ('siwon','yeseo')").run();
    const done = await callAll(gameId, WORDS.slice(0, 15));
    expect(done.bingo.game).toMatchObject({ status: 'ended', turn: null });
    expect(done.bingo).toMatchObject({ canCall: false, canCreate: true });
    expect(done.bingo.game!.seats.map(seat => seat.rank)).toEqual([1, null, null]);
    await rejects(act('min', 'call', { gameId, word: WORDS[14] }), 409, 'CHANGED');
    expect(await scores(gameId)).toMatchObject([{ user_id: 'min', amount: 5 }]);
    expect((await create('min', 5, NOW + 11 * MIN, 'new')).bingo.game!.number).toBe(2);
  });

  it('recovers a legacy ranked turn once, preserving prior scores and passing the lead only once', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    await db.prepare("UPDATE bingo_boards SET rank = 1, points = 5 WHERE game_id = ? AND user_id = 'min'").bind(gameId).run();
    await db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
      VALUES (?, 'min', 'score', 5, '빙고 1등', ?, ?, '2026-11-02')`).bind(crypto.randomUUID(), `bingo:${gameId}:min:score`, new Date(NOW).toISOString()).run();
    await db.prepare("UPDATE users SET active = 0 WHERE id IN ('siwon','yeseo')").run();
    const stale = await read();
    const input = { gameId, expectedVersion: stale.version, expectedUserId: 'min' };
    expect(stale.bingo).toMatchObject({ needsRecovery: true, canCall: false, game: { status: 'playing' } });
    await rejects(act('min', 'call', { gameId, word: WORDS[0] }), 403, 'NOT_YOUR_TURN');
    await rejects(act('min', 'recover', { ...input, expectedVersion: stale.version - 1 }), 409, 'CHANGED');
    await rejects(act('siwon', 'recover', { ...input, expectedUserId: 'siwon' }), 403, 'CANNOT_PLAY');
    const results = await Promise.allSettled([act('min', 'recover', input), act('min', 'recover', input)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const recovered = await read();
    expect(recovered.version).toBe(stale.version + 1);
    expect(recovered.bingo).toMatchObject({ needsRecovery: false, canCreate: true, game: { status: 'ended', turn: null } });
    expect(await scores(gameId)).toMatchObject([{ user_id: 'min', amount: 5 }]);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE reference = ?').bind(`notification:bingo:lead:${gameId}`).first('n')).toBe(1);
  });

  it('resumes a ranked turn on an eligible board without changing a healthy round', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    const input = { gameId, expectedVersion: (await read()).version, expectedUserId: 'siwon' };
    await rejects(act('siwon', 'recover', input), 409, 'CHANGED');
    await db.prepare("UPDATE bingo_boards SET rank = 1, points = 5 WHERE game_id = ? AND user_id = 'min'").bind(gameId).run();
    const resumed = await act('siwon', 'recover', input);
    expect(resumed.bingo).toMatchObject({ needsRecovery: false, canCall: true, game: { status: 'playing', turn: { id: 'siwon' } } });
    expect(await scores(gameId)).toEqual([]);
  });

  it('detects that every board has been deactivated even on a versioned poll, voiding the scoreless game', async () => {
    const gameId = await seated(['siwon', 'yeseo']);
    const started = await act('min', 'start', { gameId });
    await db.prepare("UPDATE users SET active = 0 WHERE id IN ('siwon','yeseo')").run();
    const poll = await bingoRoute(d1(), player('min'), undefined, 'GET', undefined, new Date(NOW), maker, started.version);
    expect(poll).toMatchObject({ version: started.version, bingo: { needsRecovery: true } });
    const recovered = await act('min', 'recover', { gameId, expectedVersion: started.version, expectedUserId: 'min' });
    expect(recovered.bingo).toMatchObject({ canCreate: true, game: { status: 'cancelled', turn: null } });
    expect(await scores(gameId)).toEqual([]);
  });

  it('crosses the confirmed word off every board that has it and passes the turn on', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    await rejects(act('siwon', 'call', { gameId, word: WORDS[0] }), 403, 'NOT_YOUR_TURN');
    await rejects(act('min', 'call', { gameId, word: '없는 단어' }), 400, 'INVALID_WORD');
    const called = await act('min', 'call', { gameId, word: WORDS[0] });
    expect(called.bingo.game!.calls).toMatchObject([{ word: WORDS[0], by: 'min' }]);
    expect(called.bingo.game!.seats.map(seat => [seat.player.id, seat.marked])).toEqual([['min', 1], ['siwon', 1], ['yeseo', 1]]);
    expect(called.bingo.game!.turn!.id).toBe('siwon');
    expect(called.bingo).toMatchObject({ canCall: false });
    await rejects(act('siwon', 'call', { gameId, word: WORDS[0] }), 409, 'ALREADY_CALLED');
    // A word only some boards hold comes off only those.
    const lone = board(3).find(word => !board(0).includes(word))!;
    expect(lone).toBeTruthy();
    const next = await act('siwon', 'call', { gameId, word: lone });
    expect(Object.fromEntries(next.bingo.game!.seats.map(seat => [seat.player.id, seat.marked]))).toMatchObject({ min: 1, siwon: 2 });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE reference LIKE 'notification:bingo:turn:%'").first('n')).toBe(3);
  });

  it('pays 5, 3 and 1 points as each place is settled, to the players who took part', async () => {
    // Everyone shares the top three rows, so their fifteenth word finishes all three at once.
    // The turns go min, siwon, yeseo: yeseo makes that call and is placed first, then the turn order.
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    const before = await callAll(gameId, WORDS.slice(0, 14));
    expect(before.bingo.game).toMatchObject({ status: 'playing', turn: { id: 'yeseo' } });
    expect(before.bingo.game!.seats.every(seat => seat.lines === 2 && seat.rank === null)).toBe(true);
    expect(await scores(gameId)).toEqual([]);
    const done = await act('yeseo', 'call', { gameId, word: WORDS[14] });
    expect(done.bingo.game).toMatchObject({ status: 'ended', turn: null });
    expect(done.bingo.game!.seats.map(seat => [seat.player.id, seat.rank, seat.points])).toEqual([['yeseo', 1, 5], ['min', 2, 3], ['siwon', 3, 1]]);
    // Once it is over every board is shown.
    expect((await read('admin')).bingo.game!.seats.every(seat => seat.cells?.length === 25)).toBe(true);
    expect(await scores(gameId)).toEqual([
      { user_id: 'yeseo', amount: 5, reason: '빙고 플러스 1등', week_start: '2026-11-02' },
      { user_id: 'min', amount: 3, reason: '빙고 플러스 2등', week_start: '2026-11-02' },
      { user_id: 'siwon', amount: 1, reason: '빙고 플러스 3등', week_start: '2026-11-02' },
    ]);
    expect(scoreSource(`bingo:${gameId}:siwon:score`, '')).toEqual({ game: 'bingo', label: '빙고 플러스' });
    // The lead passes to the player after this game's leader, and they are told.
    expect(done.bingo).toMatchObject({ leader: { id: 'siwon' }, canCreate: false });
    expect((await read('siwon')).bingo.canCreate).toBe(true);
    expect(await db.prepare("SELECT user_id FROM notifications WHERE reference = ?").bind(`notification:bingo:lead:${gameId}`).first('user_id')).toBe('siwon');
    await rejects(act('min', 'call', { gameId, word: WORDS[15] }), 409, 'CHANGED');
    expect(await readBingoSummary(d1(), player('min'))).toMatchObject({ status: 'ended', winner: { username: 'yeseo' }, leader: { username: 'siwon' } });
  });

  it('keeps playing for second place, then gives the last player the next place', async () => {
    // Only min's board has the first fifteen words as three rows; on the others they make two lines.
    const gameId = (await create('min')).bingo.game!.id;
    const others = WORDS.slice(5, 30);
    await fixtureBoard('siwon', gameId, others, ['stamp', 'box']);
    await fixtureBoard('yeseo', gameId, [...others].reverse(), ['stamp', 'box']);
    await fixtureBoard('min', gameId, board(), ['swap', 'freeze']);
    // min calls the five words only they hold; the others call the ten they share.
    const mine = WORDS.slice(0, 5), shared = WORDS.slice(5, 15);
    const order = Array.from({ length: 15 }, (_, i) => (i % 3 === 0 ? mine[i / 3]! : shared[i - Math.floor(i / 3) - 1]!));
    const first = await callAll(gameId, order);
    expect(first.bingo.game!.status).toBe('playing');
    expect(first.bingo.game!.seats[0]).toMatchObject({ player: { id: 'min' }, rank: 1, points: 5, lines: 3 });
    expect(await scores(gameId)).toHaveLength(1);
    // The winner is out of the rotation; the other two keep going.
    expect(first.bingo.game!.turn!.id).toBe('siwon');
    let state = first;
    for (let guard = 0; guard < 40 && state.bingo.game!.status === 'playing'; guard++) {
      const turn = state.bingo.game!.turn!.id, called = new Set(state.bingo.game!.calls.map(call => call.word));
      expect(turn).not.toBe('min');
      const cells = (await read(turn)).bingo.game!.seats.find(seat => seat.player.id === turn)!.cells!;
      state = await act(turn, 'call', { gameId, word: cells.find(cell => !called.has(cell))! });
    }
    expect(state.bingo.game!.status).toBe('ended');
    expect(state.bingo.game!.seats.map(seat => seat.rank)).toEqual([1, 2, 3]);
    expect((await scores(gameId)).map(row => row.amount)).toEqual([5, 3, 1]);
  });

  it('closes calling from 23:50 to midnight and scores a place in the week it was settled', async () => {
    const sunday = Date.parse('2026-11-08T23:40:00+09:00');
    const gameId = await seated(['min', 'siwon', 'yeseo'], sunday);
    await callAll(gameId, WORDS.slice(0, 14), sunday);
    await rejects(act('yeseo', 'call', { gameId, word: WORDS[14] }, Date.parse('2026-11-08T23:55:00+09:00')), 409, 'PLAY_CLOSED');
    // The game ran past midnight: the points belong to the moment the places were settled.
    await act('yeseo', 'call', { gameId, word: WORDS[14] }, Date.parse('2026-11-09T00:05:00+09:00'));
    expect((await scores(gameId)).map(row => row.week_start)).toEqual(['2026-11-09', '2026-11-09', '2026-11-09']);
  });

  it('counts a turn\'s ten minutes from when the game was switched back on', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    const resume = (at: number) => db.prepare(`INSERT INTO game_switches (game_id, enabled, updated_at, updated_by) VALUES ('bingo', 1, ?, 'admin')
      ON CONFLICT(game_id) DO UPDATE SET updated_at = excluded.updated_at`).bind(new Date(at).toISOString()).run();
    // Off for an hour, on again 61 minutes into min's turn: nobody could move meanwhile, so the wait starts over.
    const back = NOW + 61 * MIN;
    await resume(back);
    expect((await read('siwon', back)).bingo).toMatchObject({ canSkip: false, skipAvailableAt: new Date(back + BINGO_RULES.skipAfterMs).toISOString() });
    await rejects(act('siwon', 'skip', { gameId, expectedTurnId: 'min' }, back + 9 * MIN), 409, 'SKIP_NOT_READY');
    const skipped = await act('siwon', 'skip', { gameId, expectedTurnId: 'min' }, back + BINGO_RULES.skipAfterMs);
    expect(skipped.bingo.game!.turn!.id).toBe('siwon');
    // A turn that began after the switch keeps its own clock.
    expect(skipped.bingo.skipAvailableAt).toBe(new Date(back + 2 * BINGO_RULES.skipAfterMs).toISOString());
    // A game still off has no resume time: its moves are refused before they get here.
    await db.prepare("UPDATE game_switches SET enabled = 0 WHERE game_id = 'bingo'").run();
    expect((await read('min', back + BINGO_RULES.skipAfterMs)).bingo.skipAvailableAt).toBe(new Date(back + 2 * BINGO_RULES.skipAfterMs).toISOString());
  });

  it('lets another seated player pass a turn that has waited ten minutes', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    expect((await read('siwon')).bingo).toMatchObject({ canSkip: false, skipAvailableAt: new Date(NOW + BINGO_RULES.skipAfterMs).toISOString() });
    await rejects(act('siwon', 'skip', { gameId, expectedTurnId: 'min' }, NOW + 9 * MIN), 409, 'SKIP_NOT_READY');
    const late = NOW + BINGO_RULES.skipAfterMs;
    await rejects(act('min', 'skip', { gameId, expectedTurnId: 'min' }, late), 403, 'OWN_TURN');
    const skipped = await act('yeseo', 'skip', { gameId, expectedTurnId: 'min' }, late);
    expect(skipped.bingo.game!.turn!.id).toBe('siwon');
    expect(skipped.bingo.game!.calls).toEqual([]);
    // Two taps on the same waiting turn pass one turn, not two.
    await rejects(act('siwon', 'skip', { gameId, expectedTurnId: 'min' }, late + MIN), 409, 'CHANGED');
  });

  it('applies only one of two changes made from the same board', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    const results = await Promise.allSettled([act('min', 'call', { gameId, word: WORDS[0] }), act('min', 'call', { gameId, word: WORDS[1] })]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect((await read()).bingo.game!.calls).toHaveLength(1);
  });

  it('skips a deactivated player\'s turn and still lets the game finish', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    const called = await act('min', 'call', { gameId, word: WORDS[0] });
    expect(called.bingo.game!.turn!.id).toBe('yeseo');
    // A player deactivated on their own turn cannot call; the others pass it after ten minutes.
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'yeseo'").run();
    await rejects(act('yeseo', 'call', { gameId, word: WORDS[1] }), 403, 'CANNOT_PLAY');
    expect((await act('min', 'skip', { gameId, expectedTurnId: 'yeseo' }, NOW + BINGO_RULES.skipAfterMs)).bingo.game!.turn!.id).toBe('min');
  });
});

describe('bingo plus: items', () => {
  const players = ['min', 'siwon', 'yeseo'];
  const use = (user: string, state: BingoResponse, input: Omit<BingoItemInput, 'gameId' | 'expectedVersion'>, now = NOW) =>
    act(user, 'item', { gameId: state.bingo.game!.id, expectedVersion: state.version, ...input }, now);

  it('validates private starter items and lets players change their hand or shuffle independently', async () => {
    const gameId = (await create()).bingo.game!.id;
    const input = { gameId, shuffleId: crypto.randomUUID() };
    for (const items of [[], ['stamp'], ['swap', 'swap'], ['swap', 'fake'], ['box', 'peek', 'shield']]) {
      await rejects(act('min', 'board', { ...input, items }), 400, 'INVALID_ITEMS');
    }
    await rejects(act('min', 'board', input), 409, 'ITEMS_REQUIRED');
    const first = await act('min', 'board', { ...input, items: ['swap', 'freeze'] });
    expect(first.bingo.game!.plus!.mine!.hand).toEqual(['swap', 'freeze']);
    const items = ['shield', 'stamp'];
    await rejects(act('min', 'board', { gameId }), 400, 'INVALID_BOARD');
    await rejects(act('min', 'board', { gameId, items, cells: board() }), 400, 'INVALID_BOARD');
    await rejects(act('min', 'board', { gameId, items, shuffleId: 'invalid' }), 400, 'INVALID_BOARD');
    const handOnly = await act('min', 'board', { gameId, items });
    expect(handOnly.bingo.game!.seats[0]!.cells).toEqual(first.bingo.game!.seats[0]!.cells);
    expect(handOnly.bingo.game!.plus!.mine!.hand).toEqual(items);
    const edited = await act('min', 'board', { gameId, shuffleId: crypto.randomUUID() });
    expect(edited.bingo.game!.seats[0]!.cells).not.toEqual(first.bingo.game!.seats[0]!.cells);
    expect(edited.bingo.game!.plus!.mine!.hand).toEqual(['shield', 'stamp']);
    await rejects(use('min', edited, { item: 'stamp', cells: [0] }), 409, 'CHANGED');
    for (const viewer of ['siwon', 'admin']) {
      expect((await read(viewer)).bingo.game!.plus).toEqual({ mine: null, events: [] });
    }
  });

  it('validates the turn, version and item before sharing a single row with the peek user only', async () => {
    const gameId = await seated(players, NOW, { min: ['peek', 'box'] });
    const before = await read();
    const peek = { item: 'peek', targetId: 'siwon', row: 4 } as const;
    await rejects(act('min', 'item', { gameId, ...peek }), 409, 'CHANGED');
    await rejects(use('admin', before, peek), 403, 'CANNOT_PLAY');
    await rejects(use('siwon', before, peek), 403, 'NOT_YOUR_TURN');
    await rejects(use('min', before, peek, Date.parse('2026-11-07T23:50:00+09:00')), 409, 'PLAY_CLOSED');
    await rejects(use('min', before, { ...peek, row: 5 }), 400, 'INVALID_ITEM');
    await rejects(use('min', before, { ...peek, targetId: 'min' }), 400, 'INVALID_ITEM');
    await rejects(use('min', before, { item: 'stamp', cells: [0] }), 400, 'INVALID_ITEM');
    const used = await use('min', before, peek, NOW + MIN);
    expect(used.version).toBe(before.version + 1);
    expect(used.bingo.skipAvailableAt).toBe(before.bingo.skipAvailableAt);
    expect(used.bingo.game!.plus!.mine).toMatchObject({
      hand: ['box'], used: true, peek: { targetId: 'siwon', row: 4, cells: board(3).slice(20) },
    });
    expect(used.bingo.game!.seats.find(seat => seat.player.id === 'siwon')!.cells).toBeNull();
    const observer = (await read('admin', NOW + MIN)).bingo.game!;
    expect(observer.plus).toEqual({ mine: null, events: [{ by: 'min', item: 'peek', targetId: 'siwon', at: new Date(NOW + MIN).toISOString() }] });
    expect(observer.seats.every(seat => !seat.cells && !seat.protected)).toBe(true);
    await rejects(use('min', before, peek), 409, 'CHANGED');
    await rejects(act('min', 'call', { gameId, word: WORDS[0], expectedVersion: before.version }), 409, 'CHANGED');
    await rejects(use('min', used, { item: 'box' }), 400, 'INVALID_ITEM');
    const called = await act('min', 'call', { gameId, word: WORDS[0], expectedVersion: used.version }, NOW + MIN);
    expect(called.bingo.game!.turn!.id).toBe('siwon');
    expect(called.bingo.game!.plus!.mine!.peek).toBeUndefined();
  });

  it('saves a shuffle on the attacked board and keeps the gift box reward private', async () => {
    const gameId = await seated(players, NOW, { min: ['shuffle', 'stamp'], siwon: ['box', 'swap'] });
    const mixed = await use('min', await read(), { item: 'shuffle', targetId: 'siwon' });
    expect(mixed.bingo.game!.seats.find(seat => seat.player.id === 'min')!.cells).toEqual(board());
    expect(mixed.bingo.game!.seats.find(seat => seat.player.id === 'siwon')!.cells).toBeNull();
    const before = board(3);
    const after = (await read('siwon')).bingo.game!.seats.find(seat => seat.player.id === 'siwon')!.cells!;
    expect(after.filter((word, i) => word !== before[i])).toHaveLength(2);
    expect(new Set(after)).toEqual(new Set(before));
    const turn = await act('min', 'call', { gameId, word: WORDS[0] });
    const opened = await use('siwon', turn, { item: 'box' });
    expect(opened.bingo.game!.plus!.mine!.hand).toHaveLength(2);
    expect(opened.bingo.game!.plus!.mine!.hand).not.toContain('box');
    const last = (await read('admin')).bingo.game!.plus!.events.at(-1);
    expect(last).toEqual({ by: 'siwon', item: 'box', at: new Date(NOW).toISOString() });
  });

  it('consumes an offline shield, then clears attack protection and lock on the target’s skipped turn', async () => {
    const gameId = await seated(players, NOW, { min: ['lock', 'shuffle'], siwon: ['freeze', 'lock'], yeseo: ['shield', 'box'] });
    const blocked = await use('min', await read(), { item: 'shuffle', targetId: 'yeseo' });
    expect(blocked.bingo.game!.plus!.events[0]).toMatchObject({ item: 'shuffle', targetId: 'yeseo', blocked: true });
    const shielded = (await read('yeseo')).bingo.game!;
    expect(shielded.plus!.mine!.hand).toEqual(['box']);
    expect(shielded.seats.find(seat => seat.player.id === 'yeseo')!.cells).toEqual(board(6));
    const next = await act('min', 'call', { gameId, word: WORDS[0] });
    await rejects(use('siwon', next, { item: 'freeze', targetId: 'yeseo' }), 400, 'INVALID_ITEM');
    await act('siwon', 'call', { gameId, word: WORDS[1] });
    const later = NOW + BINGO_RULES.skipAfterMs;
    const skipped = await act('min', 'skip', { gameId, expectedTurnId: 'yeseo' }, later);
    await use('min', skipped, { item: 'lock', targetId: 'yeseo' }, later);
    await act('min', 'call', { gameId, word: WORDS[2] }, later);
    const locked = await act('siwon', 'call', { gameId, word: WORDS[3] }, later);
    await rejects(use('yeseo', locked, { item: 'box' }, later), 400, 'INVALID_ITEM');
    const laterAgain = later + BINGO_RULES.skipAfterMs;
    const cleared = await act('siwon', 'skip', { gameId, expectedTurnId: 'yeseo' }, laterAgain);
    const target = cleared.bingo.game!.seats.find(seat => seat.player.id === 'yeseo')!;
    expect(target.protected).toBeFalsy();
    expect((await read('yeseo', laterAgain)).bingo.game!.plus!.mine!.locked).toBeFalsy();
  });

  it('enforces a frozen word until the turn ends and keeps the chosen word private', async () => {
    const gameId = await seated(players);
    const attack = await use('min', await read(), { item: 'freeze', targetId: 'siwon' });
    expect(attack.bingo.game!.plus!.events[0]).not.toHaveProperty('word');
    const frozen = (await read('siwon')).bingo.game!.plus!.mine!.frozen!;
    expect(board(3)).toContain(frozen);
    const available = WORDS.slice(0, 15).filter(word => word !== frozen);
    await act('min', 'call', { gameId, word: available[0] });
    await rejects(act('siwon', 'call', { gameId, word: frozen }), 400, 'INVALID_WORD');
    const done = await act('siwon', 'call', { gameId, word: available[1] });
    expect(done.bingo.game!.plus!.mine!.frozen).toBeFalsy();
    expect(done.bingo.game!.plus!.mine!.protected).toBeFalsy();
    await use('yeseo', done, { item: 'freeze', targetId: 'siwon' });
  });

  it('awards an item for a line, protects it and persists a valid swap without spending a call', async () => {
    const gameId = await seated(players);
    const before = await callAll(gameId, WORDS.slice(0, 5));
    expect((await read('yeseo')).bingo.game!.plus!.mine!.hand).toHaveLength(3);
    await rejects(use('yeseo', before, { item: 'swap', cells: [0, 5] }), 400, 'INVALID_ITEM');
    await rejects(use('yeseo', before, { item: 'swap', cells: [5, 5] }), 400, 'INVALID_ITEM');
    const swapped = await use('yeseo', before, { item: 'swap', cells: [5, 6] });
    expect(swapped.bingo.game!.turn!.id).toBe('yeseo');
    const state = (await read('yeseo')).bingo.game!;
    expect(state.calls).toHaveLength(5);
    const expected = board(6);
    [expected[5], expected[6]] = [expected[6]!, expected[5]!];
    expect(state.seats.find(seat => seat.player.id === 'yeseo')).toMatchObject({ lines: 1, cells: expected });
  });

  it('settles a winning private stamp only once while the other boards can still call the word', async () => {
    const gameId = await seated(players, NOW, { yeseo: ['stamp', 'box'] });
    const before = await callAll(gameId, WORDS.slice(0, 14));
    const stamp = () => use('yeseo', before, { item: 'stamp', cells: [14] });
    const results = await Promise.allSettled([stamp(), stamp()]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const stamped = (await read('yeseo')).bingo.game!;
    expect(stamped.plus!.mine!.stamped).toEqual([WORDS[14]]);
    expect(stamped.calls).toHaveLength(14);
    expect(stamped.turn!.id).toBe('min');
    const seen = (await read()).bingo.game!;
    expect(seen.seats[0]).toMatchObject({ player: { id: 'yeseo' }, rank: 1, lines: 3, cells: null });
    expect(seen.seats[0]!.stamped).toBeUndefined();
    expect(seen.seats.slice(1).every(seat => seat.marked === 14 && seat.lines === 2)).toBe(true);
    expect(await scores(gameId)).toHaveLength(1);
    const ended = await act('min', 'call', { gameId, word: WORDS[14] });
    expect(ended.bingo.game!.status).toBe('ended');
    expect((await scores(gameId)).map(row => [row.user_id, row.amount])).toEqual([['yeseo', 5], ['min', 3], ['siwon', 1]]);
  });

  it('keeps a pre-upgrade game playable with its original plain call list and no items', async () => {
    const gameId = (await create()).bingo.game!.id;
    await db.prepare("UPDATE bingo_games SET calls_json = '[]' WHERE id = ?").bind(gameId).run();
    for (const user of players) await fixtureBoard(user, gameId, board());
    const old = await read();
    expect(old.bingo.game!.plus).toBeUndefined();
    await rejects(use('min', old, { item: 'swap', cells: [0, 1] }), 409, 'CLASSIC_GAME');
    const called = await act('min', 'call', { gameId, word: WORDS[0] });
    expect(called.bingo.game!.turn!.id).toBe('siwon');
    expect(called.bingo.game!.plus).toBeUndefined();
    expect(called.bingo.game!.calls).toMatchObject([{ by: 'min', word: WORDS[0] }]);
  });
});

describe('bingo: between games', () => {
  it('passes the lead after ten minutes of waiting, and answers an unchanged poll with one small read', async () => {
    const gameId = (await create('min')).bingo.game!.id;
    await act('min', 'cancel', { gameId });
    const waiting = await read('yeseo');
    expect(waiting.bingo).toMatchObject({ leader: { id: 'siwon' }, canCreate: false, canSkip: false });
    await rejects(act('yeseo', 'skip', { gameId: null, expectedTurnId: 'siwon' }), 409, 'SKIP_NOT_READY');
    await rejects(act('siwon', 'skip', { gameId: null, expectedTurnId: 'siwon' }, NOW + BINGO_RULES.skipAfterMs), 403, 'OWN_TURN');
    const passed = await act('min', 'skip', { gameId: null, expectedTurnId: 'siwon' }, NOW + BINGO_RULES.skipAfterMs);
    expect(passed.bingo).toMatchObject({ leader: { id: 'yeseo' } });
    const poll = await bingoRoute(d1(), player('min'), undefined, 'GET', undefined, new Date(NOW), maker, passed.version);
    expect(poll).toMatchObject({ unchanged: true, version: passed.version });
    expect('bingo' in await bingoRoute(d1(), player('min'), undefined, 'GET', undefined, new Date(NOW), maker, passed.version - 1)).toBe(true);
  });

  it('lets anyone open a game when the waiting leader has been deactivated', async () => {
    const gameId = (await create('min')).bingo.game!.id;
    await act('min', 'cancel', { gameId });
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    expect((await read('yeseo')).bingo).toMatchObject({ leader: null, canCreate: true });
    expect((await create('yeseo', 5, NOW, 'open')).bingo.game).toMatchObject({ number: 2, leader: { id: 'yeseo' }, lines: 5 });
  });
});

describe('bingo: word and starter counts set by administrators', () => {
  const grant = { id: 'admin', role: 'admin' as const, sessionHash: 'bingo-admin-session' };
  beforeEach(async () => {
    await db.prepare('INSERT OR REPLACE INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, 0)').bind(grant.sessionHash, grant.id, Date.now() + 86_400_000).run();
  });

  it('rejects a stale word edit without resetting the item count chosen in another tab', async () => {
    const previous = await readAdminBingoConfig(d1());
    await saveAdminBingoConfig(d1(), grant, { ...previous, itemCount: 4, previous }, NOW);
    await expect(saveAdminBingoConfig(d1(), grant, { ...previous, wordCount: 60, previous }, NOW))
      .rejects.toMatchObject({ status: 409, code: 'SETTING_CHANGED' });
    expect(await readAdminBingoConfig(d1())).toEqual({ ...previous, itemCount: 4 });
  });

  it('starts at the default, and a new count reaches the next game, the AI and the leader\'s own list', async () => {
    expect(await readAdminBingoConfig(d1())).toEqual({ wordCount: BINGO_RULES.words, itemCount: 2 });
    const before = await read();
    expect(before.bingo.wordCount).toBe(BINGO_RULES.words);
    expect(await saveAdminBingoConfig(d1(), grant, { wordCount: 30 }, NOW)).toEqual({ wordCount: 30, itemCount: 2 });
    const after = await read();
    // Open screens see the change on their next poll.
    expect(after.version).toBeGreaterThan(before.version);
    expect(after.bingo.wordCount).toBe(30);
    const opened = await create('min');
    expect(asked).toEqual([30]);
    expect(opened.bingo.game!.words).toHaveLength(30);
    const gameId = opened.bingo.game!.id, shuffleId = crypto.randomUUID();
    const submitted = await act('min', 'board', { gameId, shuffleId, items: ['stamp', 'peek'] });
    expect(submitted.bingo.game!.seats[0]!.cells).toEqual(await randomBingoBoard(WORDS.slice(0, 30), gameId, 'min', shuffleId));
    const change = await db.prepare("SELECT before_json, after_json FROM admin_changes WHERE target = 'bingo' ORDER BY rowid DESC LIMIT 1").first<{ before_json: string; after_json: string }>();
    expect([JSON.parse(change!.before_json), JSON.parse(change!.after_json)]).toEqual([{ wordCount: 50, itemCount: 2 }, { wordCount: 30, itemCount: 2 }]);
    await act('min', 'cancel', { gameId: opened.bingo.game!.id });
    await rejects(act('siwon', 'create', { requestId: rid('manual-30'), topic: '과일', lines: 3, words: WORDS }), 400, 'INVALID_WORDS');
    expect((await act('siwon', 'create', { requestId: rid('manual-30b'), topic: '과일', lines: 3, words: WORDS.slice(0, 30) })).bingo.game!.words).toHaveLength(30);
  });

  it('snapshots the starting hand at creation, even during generation and filling', async () => {
    await saveAdminBingoConfig(d1(), grant, { wordCount: 50, itemCount: 1 }, NOW);
    const opened = await act('min', 'create', { requestId: rid('new-config'), topic: '과일', lines: 3 }, NOW, async () => {
      await saveAdminBingoConfig(d1(), grant, { wordCount: 30, itemCount: 4 }, NOW);
      return WORDS;
    });
    expect(opened.bingo).toMatchObject({ wordCount: 30, itemCount: 4, game: { itemCount: 1, words: WORDS } });
    const gameId = opened.bingo.game!.id;
    await rejects(submit('min', gameId, ['stamp', 'peek']), 400, 'INVALID_ITEMS');
    const submitted = await submit('min', gameId, ['peek']);
    await saveAdminBingoConfig(d1(), grant, { wordCount: 50, itemCount: 8 }, NOW);
    expect((await read()).version).toBe(submitted.version);
    await submit('siwon', gameId, ['box']);
    await act('min', 'cancel', { gameId });
    const next = await create('siwon');
    expect(next.bingo.game!.itemCount).toBe(8);
    const input = { gameId: next.bingo.game!.id, shuffleId: crypto.randomUUID() };
    await rejects(act('siwon', 'board', { ...input, items: [...BINGO_CHOICES.slice(1), 'shield'] }), 400, 'INVALID_ITEMS');
    const full = await act('siwon', 'board', { ...input, items: BINGO_CHOICES });
    expect(full.bingo.game!.plus!.mine!.hand).toEqual(BINGO_CHOICES);
  });

  it('can run without items and leaves a zero count intact on older operator saves', async () => {
    await saveAdminBingoConfig(d1(), grant, { wordCount: 30, itemCount: 0 }, NOW);
    expect(await saveAdminBingoConfig(d1(), grant, { wordCount: 50 }, NOW)).toEqual({ wordCount: 50, itemCount: 0 });
    const change = await db.prepare("SELECT after_json FROM admin_changes WHERE target = 'bingo' ORDER BY rowid DESC LIMIT 1").first<string>('after_json');
    expect(JSON.parse(change!)).toEqual({ wordCount: 50, itemCount: 0 });
    const game = (await create()).bingo.game!;
    expect(game.itemCount).toBe(0);
    expect(game.plus).toBeUndefined();
    const input = { gameId: game.id, shuffleId: crypto.randomUUID() };
    await rejects(act('min', 'board', { ...input, items: ['stamp'] }), 400, 'INVALID_ITEMS');
    await fixtureBoard('min', game.id, board());
    await rejects(act('min', 'board', { gameId: game.id, items: [] }), 400, 'INVALID_BOARD');
    for (const user of ['siwon', 'yeseo']) await fixtureBoard(user, game.id, board());
    await saveAdminBingoConfig(d1(), grant, { wordCount: 50, itemCount: 8 }, NOW);
    await rejects(act('min', 'item', { gameId: game.id, item: 'stamp', expectedVersion: (await read()).version }), 409, 'CLASSIC_GAME');
    const afterLine = await callAll(game.id, WORDS.slice(0, 5));
    expect(afterLine.bingo.game!.plus).toBeUndefined();
    expect(afterLine.bingo.game!.seats.map(seat => seat.lines)).toEqual([1, 1, 1]);
  });

  it('continues pre-settings Plus games with two starters after the setting changes', async () => {
    const gameId = (await create()).bingo.game!.id;
    await db.prepare("UPDATE bingo_games SET calls_json = json_remove(calls_json, '$.plus.itemCount') WHERE id = ?").bind(gameId).run();
    await saveAdminBingoConfig(d1(), grant, { wordCount: 50, itemCount: 0 }, NOW);
    const saved = await submit('min', gameId, ['stamp', 'peek']);
    expect(saved.bingo).toMatchObject({ itemCount: 0, game: { itemCount: 2, plus: { mine: { hand: ['stamp', 'peek'] } } } });
  });

  it('leaves a game under way alone: moves made against the board before the change still count', async () => {
    const gameId = await seated(['min', 'siwon', 'yeseo']);
    const before = await read('siwon');
    expect(before.bingo.game!.status).toBe('playing');
    await saveAdminBingoConfig(d1(), grant, { wordCount: 30 }, NOW);
    const after = await read('siwon');
    expect(after.version).toBe(before.version);
    expect(after.bingo.game!.words).toHaveLength(BINGO_RULES.words);
    // A skip that names the version read before the change is not refused as stale.
    const late = NOW + BINGO_RULES.skipAfterMs;
    const skipped = await act('siwon', 'skip', { gameId, expectedTurnId: 'min', expectedVersion: before.version }, late);
    expect(skipped.bingo.game!.turn!.id).toBe('siwon');
    // The new count is in place for the next game, and every screen re-reads when this one moves on.
    expect(skipped.version).toBeGreaterThan(before.version);
    expect(skipped.bingo.wordCount).toBe(30);
  });

  it('does not move the version while words are being made for a new game', async () => {
    const before = await read();
    await db.prepare("UPDATE bingo_state SET ai_claim = 'claim', ai_request = 'request', ai_claim_until = unixepoch('now') * 1000 + 60000 WHERE id = 1").run();
    await saveAdminBingoConfig(d1(), grant, { wordCount: 30 }, NOW);
    expect((await read()).version).toBe(before.version);
    // A claim that ran out no longer holds the version.
    await db.prepare("UPDATE bingo_state SET ai_claim_until = unixepoch('now') * 1000 - 1 WHERE id = 1").run();
    await saveAdminBingoConfig(d1(), grant, { wordCount: 40 }, NOW);
    expect((await read()).version).toBe(before.version + 1);
  });

  it('accepts only whole counts in range, and only from a signed-in administrator', async () => {
    for (const itemCount of [-1, 9, 2.5, true, '3', null]) await rejects(saveAdminBingoConfig(d1(), grant, { wordCount: 30, itemCount }, NOW), 400, 'INVALID_BINGO_CONFIG');
    for (const wordCount of [24, 101, 30.5, '40', undefined]) await rejects(saveAdminBingoConfig(d1(), grant, { wordCount }, NOW), 400, 'INVALID_BINGO_CONFIG');
    await rejects(saveAdminBingoConfig(d1(), { ...grant, role: 'player' as never }, { wordCount: 40 }, NOW), 403, 'ADMIN_ONLY');
    await rejects(saveAdminBingoConfig(d1(), { ...grant, sessionHash: 'missing' }, { wordCount: 40 }, NOW), 403, 'ADMIN_ONLY');
    expect(await readAdminBingoConfig(d1())).toEqual({ wordCount: 50, itemCount: 2 });
  });
});
