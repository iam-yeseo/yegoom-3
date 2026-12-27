import { ROOM_RULES, type RoomLevel } from '../shared/balance';
import type { RoomState } from '../shared/types';

interface Actor { id: string; role: 'player' | 'admin' }
export class RoomError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const paid = (userId: string, level: number) => `myroom:size:${userId}:${level}`;

/** Every level that was paid for is one row in the ledger, and nothing else is stored. */
async function readRoom(db: D1Database, user: Actor, levels: readonly RoomLevel[]): Promise<RoomState> {
  const references = levels.slice(1).map((_, i) => paid(user.id, i + 2));
  const bought = await db.prepare('SELECT count(*) AS n FROM ledger WHERE reference IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(references)).first<number>('n');
  return { lab: false, level: 1 + (bought ?? 0), levels: [...levels] };
}

/** GET reads how far the room is widened. POST widens it by one level, for the price the
 * player was shown. A level without a price (`gold: null`) is not on sale yet. */
export async function roomRoute(db: D1Database, user: Actor, input: Record<string, unknown> | undefined, now: Date,
  { levels, lab }: typeof ROOM_RULES = ROOM_RULES): Promise<RoomState> {
  // A trial never reads or writes the purchase ledger, even if prices are staged early.
  if (lab) {
    if (input) throw new RoomError(409, 'ROOM_NOT_READY', '실험실에서는 골드를 쓰지 않고 방 크기를 바꿀 수 있어요.');
    return { lab: true, level: 1, levels: [...levels] };
  }
  const state = await readRoom(db, user, levels);
  if (!input) return state;
  if (user.role !== 'player') throw new RoomError(403, 'CANNOT_PLAY', '플레이어만 방을 넓힐 수 있어요.');
  // The same request again, after an answer that was lost on its way.
  if (input.level === state.level && state.level > 1) return state;
  const next = levels[state.level];
  if (!next) throw new RoomError(409, 'ROOM_LARGEST', '이미 가장 넓은 방이에요.');
  if (next.gold === null) throw new RoomError(409, 'ROOM_NOT_READY', '방 넓히기는 준비 중이에요.');
  const level = state.level + 1;
  if (input.level !== level || input.gold !== next.gold) throw new RoomError(409, 'ROOM_CHANGED', '방 넓히기 안내가 바뀌었어요. 다시 확인해 주세요.');
  const reference = paid(user.id, level);
  const result = await db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, u.id, 'gold', ?, '마이룸 넓히기', ?, ? FROM users u
    WHERE u.id = ? AND u.role = 'player' AND u.active = 1
      AND COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?
    ON CONFLICT (reference) DO NOTHING`)
    .bind(crypto.randomUUID(), -next.gold, reference, now.toISOString(), user.id, next.gold).run();
  const after = await readRoom(db, user, levels);
  if (!result.meta.changes && after.level < level) throw new RoomError(409, 'NOT_ENOUGH_GOLD', '골드가 모자라요.');
  return after;
}
