import { seedPushDatabase } from './push-database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { BINGO_RULES } from '../shared/balance';
import type { BingoResponse, ToiletResponse } from '../shared/types';
import type { YachtResponse } from '../shared/yacht';
import { bingoRoute } from '../worker/bingo';
import { catchmindRoute } from '../worker/catchmind';
import { isCurrentTurn } from '../worker/push-turn';
import { toiletRoute } from '../worker/toilet';
import { yachtRoute } from '../worker/yacht';

const players = ['min', 'siwon', 'yeseo'];
const player = (id: string) => ({ id, role: 'player' as const });
// A past round: Catchmind also checks D1's own clock on a skip.
const now = new Date('2024-11-23T10:00:00+09:00');
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const mf = createLocalD1();
let db: D1Database;
beforeAll(async () => {
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
});
afterAll(async () => { await mf.dispose(); });

async function latestTurn(game: 'yacht' | 'catchmind') {
  const row = await db.prepare(`SELECT reference FROM notifications
    WHERE payload_json->>'kind' = 'turn' AND payload_json->>'game' = ? ORDER BY id DESC LIMIT 1`)
    .bind(game).first<{ reference: string }>();
  if (!row) throw new Error(`Missing ${game} turn notification`);
  return row.reference;
}

async function openDrawing(roundId: string) {
  await db.batch([
    db.prepare(`INSERT INTO catchmind_rounds (id, number, drawer_id, word, normalized_word, word_history, status, round_date, created_at)
      SELECT ?, COALESCE(MAX(number), 0) + 1, 'min', '사과', '사과', '[]', 'open', '2024-11-23', ? FROM catchmind_rounds`)
      .bind(roundId, now.toISOString()),
    db.prepare("UPDATE catchmind_turn SET drawer_id = 'min', round_id = ?").bind(roundId),
  ]);
}

describe('turn push eligibility at dispatch', () => {
  it('keeps the Yacht invitation only until the new player or a proxy acts', async () => {
    const act = async (id: string, action: string, version: number, at = now) =>
      (await yachtRoute(db, player(id), action, 'POST', { version, category: 'choice' }, at) as YachtResponse).yacht.version;
    let version = (await yachtRoute(db, player('min'), undefined, 'GET', undefined, now) as YachtResponse).yacht.version;
    version = await act('min', 'start', version);
    version = await act('min', 'roll', version);
    version = await act('min', 'score', version);
    const reference = await latestTurn('yacht');
    expect(await isCurrentTurn(db, 'siwon', 'yacht', reference, now)).toBe(true);
    expect(await isCurrentTurn(db, 'min', 'yacht', reference, now)).toBe(false);
    expect(await isCurrentTurn(db, 'siwon', 'yacht', reference, later(830))).toBe(false); // 23:50 KST
    version = await act('min', 'takeover', version, later(10));
    expect(await isCurrentTurn(db, 'siwon', 'yacht', reference, later(10))).toBe(false);
    version = await act('min', 'roll', version, later(10));
    version = await act('min', 'score', version, later(10));
    const next = await latestTurn('yacht');
    expect(await isCurrentTurn(db, 'yeseo', 'yacht', next, later(10))).toBe(true);
    await act('yeseo', 'roll', version, later(10));
    expect(await isCurrentTurn(db, 'yeseo', 'yacht', next, later(10))).toBe(false);
  });

  it('checks the half-day, exact push number, seat and active account for 변기 폭파', async () => {
    let round = (await toiletRoute(db, player('min'), undefined, 'GET', undefined, now) as ToiletResponse).toilet.current!;
    const push = async () => {
      round = (await toiletRoute(db, player(round.turn!.id), 'push', 'POST', { roundId: round.id, pushes: round.pushes.length },
        now, undefined, () => 0.999) as ToiletResponse).toilet.current!;
    };
    await push();
    const who = round.turn!.id, reference = `notification:toilet:turn:${round.id}:1`;
    expect(await isCurrentTurn(db, who, 'toilet', reference, now)).toBe(true);
    expect(await isCurrentTurn(db, who, 'toilet', reference, later(120))).toBe(false); // Noon ends the morning round.
    for (let i = 0; i < players.length; i++) await push();
    expect(round.turn!.id).toBe(who);
    expect(await isCurrentTurn(db, who, 'toilet', reference, now)).toBe(false);
    const latest = `notification:toilet:turn:${round.id}:4`;
    expect(await isCurrentTurn(db, who, 'toilet', latest, now)).toBe(true);
    await db.prepare('UPDATE users SET active = 0 WHERE id = ?').bind(who).run();
    expect(await isCurrentTurn(db, who, 'toilet', latest, now)).toBe(false);
    await db.prepare('UPDATE users SET active = 1 WHERE id = ?').bind(who).run();
  });

  it('tells Bingo calls, private item wins, skips and the next lead apart', async () => {
    const words = Array.from({ length: BINGO_RULES.words }, (_, i) => `단어${i}`);
    const act = (id: string, action: string, input: Record<string, unknown>, at = now) =>
      bingoRoute(db, player(id), action, 'POST', input, at, async () => null) as Promise<BingoResponse>;
    const opened = await act('min', 'create', { requestId: crypto.randomUUID(), topic: '분식', lines: 3, words });
    const gameId = opened.bingo.game!.id;
    for (const id of players) await act(id, 'board', { gameId, shuffleId: crypto.randomUUID(), items: ['stamp', 'box'] });
    // A deterministic board for a win by a private stamp, without another public call.
    await db.prepare('UPDATE bingo_boards SET cells_json = ? WHERE game_id = ?').bind(JSON.stringify(words.slice(0, 25)), gameId).run();
    const first = `notification:bingo:turn:${gameId}:0`;
    expect(await isCurrentTurn(db, 'min', 'bingo', first, now)).toBe(true);
    let state = opened;
    for (let i = 0; i < 14; i++) state = await act(players[i % 3]!, 'call', { gameId, word: words[i] });
    const call = `notification:bingo:turn:${gameId}:14`;
    expect(await isCurrentTurn(db, 'yeseo', 'bingo', call, now)).toBe(true);
    const item = `notification:bingo:item:${gameId}:${state.version}`;
    state = await act('yeseo', 'item', { gameId, expectedVersion: state.version, item: 'stamp', cells: [14] });
    expect(await isCurrentTurn(db, 'min', 'bingo', first, now)).toBe(false);
    expect(await isCurrentTurn(db, 'min', 'bingo', item, now)).toBe(true);
    const skip = `notification:bingo:skip:${gameId}:${state.version}`;
    await act('siwon', 'skip', { gameId, expectedTurnId: 'min' }, later(10));
    expect(await isCurrentTurn(db, 'siwon', 'bingo', skip, later(10))).toBe(true);
    state = await act('siwon', 'call', { gameId, word: words[14] }, later(10));
    expect(await isCurrentTurn(db, 'siwon', 'bingo', skip, later(10))).toBe(false);
    const lead = `notification:bingo:lead:${gameId}`;
    expect(await isCurrentTurn(db, 'siwon', 'bingo-lead', lead, later(10))).toBe(true);
    await act('min', 'skip', { gameId: null, expectedTurnId: 'siwon' }, later(20));
    expect(await isCurrentTurn(db, 'siwon', 'bingo-lead', lead, later(20))).toBe(false);
    const next = `notification:bingo:lead:${state.version}`;
    expect(await isCurrentTurn(db, 'yeseo', 'bingo-lead', next, later(20))).toBe(true);
    await db.prepare("INSERT INTO game_switches VALUES ('bingo', 0, ?, 'admin')").bind(later(21).toISOString()).run();
    expect(await isCurrentTurn(db, 'yeseo', 'bingo-lead', next, later(21))).toBe(false);
    await db.prepare("UPDATE game_switches SET enabled = 1, updated_at = ? WHERE game_id = 'bingo'").bind(later(22).toISOString()).run();
    expect(await isCurrentTurn(db, 'yeseo', 'bingo-lead', next, later(22))).toBe(false);
  });

  it('notifies the next drawer on a winning guess, once, unless they made that guess themselves', async () => {
    const guess = (id: string, roundId: string, answer: string) => catchmindRoute(db, player(id), 'guess', 'POST',
      { roundId, requestId: roundId + (answer === '사과' ? '-correct' : '-wrong'), answer }, now);
    const count = () => db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE payload_json->>'game' = 'catchmind'").first<number>('n');
    const initial = (await count())!;
    await openDrawing('other');
    await guess('yeseo', 'other', '배');
    expect(await count()).toBe(initial);
    await guess('yeseo', 'other', '사과');
    await guess('yeseo', 'other', '사과'); // Lost response, same request.
    expect(await count()).toBe(initial + 1);
    const reference = await latestTurn('catchmind');
    expect(await isCurrentTurn(db, 'siwon', 'catchmind', reference, now)).toBe(true);
    await openDrawing('own');
    await guess('siwon', 'own', '사과');
    expect(await count()).toBe(initial + 1);
    expect(await isCurrentTurn(db, 'siwon', 'catchmind', reference, now)).toBe(false);
  });

  it('uses the last accepted Catchmind receipt even on successive skips with equal timestamps', async () => {
    await openDrawing('round');
    const act = (id: string, action: string, expectedTurnId?: string) => catchmindRoute(db, player(id), action, 'POST',
      { roundId: 'round', requestId: crypto.randomUUID(), expectedTurnId }, action === 'end' ? now : later(10));
    await act('min', 'end');
    const ended = await latestTurn('catchmind');
    expect(await isCurrentTurn(db, 'siwon', 'catchmind', ended, now)).toBe(true);
    await act('yeseo', 'skip', 'siwon'); // A skip can assign the turn to the player who requested it.
    const first = await latestTurn('catchmind');
    expect(await isCurrentTurn(db, 'yeseo', 'catchmind', first, later(10))).toBe(true);
    await act('siwon', 'skip', 'yeseo');
    await act('yeseo', 'skip', 'min');
    expect(await isCurrentTurn(db, 'siwon', 'catchmind', ended, later(10))).toBe(false);
    await act('min', 'skip', 'siwon');
    expect(await isCurrentTurn(db, 'yeseo', 'catchmind', first, later(10))).toBe(false);
    const last = await latestTurn('catchmind');
    expect(await isCurrentTurn(db, 'yeseo', 'catchmind', last, later(10))).toBe(true);
    await act('yeseo', 'next');
    expect(await isCurrentTurn(db, 'yeseo', 'catchmind', last, later(10))).toBe(false);
  });
});
