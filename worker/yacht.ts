import { PLAY_RULES, YACHT_RULES, playClosed } from '../shared/balance';
import { defaultCharacter, type ArtKey } from '../shared/characters';
import { closedMessage } from '../shared/guides';
import type { CatchmindPlayer } from '../shared/types';
import {
  moveYacht, startYacht, yachtResults, YachtRuleError, yachtSummary,
  type YachtGame, type YachtMove, type YachtPollResponse, type YachtState, type YachtSummary,
} from '../shared/yacht';
import { sinceResume } from './game-switches';
import { weekStart } from './rules';

interface Actor { id: string; role: 'player' | 'admin' }
interface Profile extends Actor { username: string; display_name: string; character: ArtKey | null; photo_version: number | null; active: number }
interface Row { version: number; game_json: string | null; enabled: number | null; updated_at: string | null }

export class YachtError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const changed = () => new YachtError(409, 'CHANGED', '그사이에 야추다이스 판이 바뀌었어요. 새로 불러올게요.');
const cannotPlay = () => new YachtError(403, 'CANNOT_PLAY', '활성 플레이어만 야추다이스에 참여할 수 있어요.');

const activePlayers = (profiles: Profile[]): CatchmindPlayer[] => profiles
  .filter(person => person.role === 'player' && person.active === 1)
  .map(person => ({
    id: person.id, username: person.username, displayName: person.display_name, photoVersion: person.photo_version,
    character: person.character ?? defaultCharacter(person.username),
  }));

/** Keep the original turn order and use current profiles. A departed player's
 * turn can still be taken over. If fewer than two participants remain, allow a
 * fresh game. The old one can resume if they return before anyone starts another. */
function gameOf(json: string | null, players: CatchmindPlayer[]): YachtGame | null {
  if (!json) return null;
  const game = JSON.parse(json) as YachtGame;
  const active = new Map(players.map(player => [player.id, player]));
  if (game.status === 'playing' && game.seats.filter(seat => active.has(seat.player.id)).length < YACHT_RULES.minPlayers) return null;
  for (const seat of game.seats) seat.player = active.get(seat.player.id) ?? seat.player;
  return game;
}

/** The home tile shares bootstrap's profile and switch lookups and only reads one row. */
export async function readYachtSummary(db: D1Database, user: Actor, profiles: Promise<Profile[]>, enabled: boolean): Promise<YachtSummary> {
  const [json, roster] = await Promise.all([db.prepare('SELECT game_json FROM yacht_state WHERE id = 1').first<string>('game_json'), profiles]);
  return yachtSummary(gameOf(json, activePlayers(roster)), user.id, enabled);
}

async function load(db: D1Database): Promise<YachtState> {
  const [state, people] = await db.batch([
    db.prepare(`SELECT s.version, s.game_json, g.enabled, g.updated_at FROM yacht_state s
      LEFT JOIN game_switches g ON g.game_id = 'yacht' WHERE s.id = 1`),
    db.prepare(`SELECT id, username, display_name, role, active, character,
      CASE WHEN EXISTS (SELECT 1 FROM user_photos WHERE user_id = users.id) THEN photo_version ELSE NULL END AS photo_version
      FROM users WHERE active = 1 AND role = 'player' ORDER BY username`),
  ]) as [D1Result<Row>, D1Result<Profile>];
  const { version, game_json, enabled, updated_at } = state.results[0]!;
  const players = activePlayers(people.results);
  const game = gameOf(game_json, players);
  // As in Bingo, reopening gives the current player ten uninterrupted minutes.
  // The switch never rewrites the stored roll or its actual timestamp.
  if (game?.status === 'playing' && enabled === 1) game.lastActionAt = sinceResume('yacht', game.lastActionAt, updated_at);
  return { version, enabled: enabled !== 0, players, game };
}

/** Reject the four excess byte values so all six faces are equally likely. */
export function rollDie(): number {
  const byte = new Uint8Array(1);
  do { crypto.getRandomValues(byte); } while (byte[0]! >= 252);
  return byte[0]! % 6 + 1;
}

/** One versioned write per move. The same transaction notifies the next
 * player or settles the final standings, only if this request won the race. */
async function save(db: D1Database, user: Actor, state: YachtState, game: YachtGame, scored: boolean, now: Date) {
  const token = crypto.randomUUID(), at = now.toISOString();
  const guard = 'EXISTS (SELECT 1 FROM yacht_state WHERE id = 1 AND token = ?)';
  const statements = [
    db.prepare(`UPDATE yacht_state SET version = version + 1, game_json = ?, token = ?
      WHERE id = 1 AND version = ?
        AND NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'yacht' AND enabled = 0)
        AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1)`)
      .bind(JSON.stringify(game), token, state.version, user.id),
  ];
  if (game.status === 'ended') {
    for (const entry of yachtResults(game)) {
      for (const [currency, amount] of [['score', entry.points], ['gold', entry.gold]] as const) {
        if (amount) statements.push(db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
          SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard}`)
          .bind(crypto.randomUUID(), entry.userId, currency, amount, `야추다이스 ${entry.rank}등`,
            `yacht:${game.id}:${entry.userId}:${currency}`, at, currency === 'score' ? weekStart(now) : null, token));
      }
    }
  } else if (scored && game.turnId && game.turnId !== user.id && state.players.some(player => player.id === game.turnId)) {
    // A proxy who recorded the previous card is already here for their own turn.
    statements.push(db.prepare(`INSERT INTO notifications (kind, audience, user_id, actor_id, payload_json, created_at, reference)
      SELECT 'game', 'user', ?, ?, ?, ?, ? WHERE ${guard}`)
      .bind(game.turnId, game.turnId, JSON.stringify({ kind: 'turn', game: 'yacht' }), at,
        `notification:yacht:turn:${game.id}:${state.version}`, token));
  }
  const [write] = await db.batch(statements);
  if (!write!.meta.changes) throw changed();
}

export async function yachtRoute(db: D1Database, user: Actor, action: string | undefined, method: string,
  input: Record<string, unknown> | undefined, now: Date, since?: number, roll = rollDie): Promise<YachtPollResponse> {
  const serverTime = now.toISOString(), time = now.getTime();
  if (!action && method === 'GET') {
    if (since !== undefined && since === await db.prepare('SELECT version FROM yacht_state WHERE id = 1').first<number>('version')) {
      return { unchanged: true, serverTime };
    }
    return { yacht: await load(db), serverTime };
  }
  if (action !== 'start' && action !== 'roll' && action !== 'hold' && action !== 'score' && action !== 'takeover') {
    throw new YachtError(404, 'NOT_FOUND', '요청한 야추다이스 기능이 없어요.');
  }
  if (method !== 'POST') throw new YachtError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  if (user.role !== 'player') throw cannotPlay();
  const state = await load(db);
  if (!state.players.some(player => player.id === user.id)) throw cannotPlay();
  if (!state.enabled) throw new YachtError(409, 'GAME_PAUSED', closedMessage('yacht', 'off'));
  if (playClosed(time)) throw new YachtError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  if (input?.version !== state.version) throw changed();

  let game: YachtGame;
  try {
    if (action === 'start') {
      if (state.game?.status === 'playing') throw new YachtError(409, 'GAME_ACTIVE', '이미 진행 중인 판이 있어요.');
      game = startYacht(crypto.randomUUID(), state.players, user.id, time);
    } else {
      if (state.game?.status !== 'playing') throw changed();
      if (!state.game.seats.some(seat => seat.player.id === user.id)) throw new YachtError(403, 'NOT_SEATED', '이번 판의 참가자만 할 수 있어요.');
      if (action !== 'takeover' && state.game.controllerId !== user.id) throw new YachtError(403, 'NOT_YOUR_TURN', '지금은 내 차례가 아니에요.');
      // The shared engine validates the index/category, rolls the dice and
      // computes the score for the turn owner, even when someone else plays.
      game = moveYacht(state.game, user.id, { ...input, action } as YachtMove, time, roll);
    }
  } catch (error) {
    if (error instanceof YachtRuleError) throw new YachtError(409, 'INVALID_MOVE', error.message);
    throw error;
  }
  if (game.status === 'ended') {
    // Freeze eligibility with the results. Returning later cannot change a payout.
    for (const seat of game.seats) if (!state.players.some(player => player.id === seat.player.id)) seat.inactive = true;
  }
  await save(db, user, state, game, action === 'score', now);
  return { yacht: { version: state.version + 1, enabled: true, game, players: state.players }, serverTime };
}
