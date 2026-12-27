import { ROOM_RULES, type RoomLevel } from '../shared/balance';
import { readRecord, type RoomRecord, type SavedRoom } from '../shared/myroom';
import type { RoomState } from '../shared/types';

interface Actor { id: string; role: 'player' | 'admin' }
export class RoomError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const paid = (userId: string, level: number) => `myroom:size:${userId}:${level}`;

/** Every level that was paid for is one row in the ledger, and nothing else is stored. */
async function boughtLevels(db: D1Database, user: Actor, levels: readonly RoomLevel[]) {
  const references = levels.slice(1).map((_, i) => paid(user.id, i + 2));
  return await db.prepare('SELECT count(*) AS n FROM ledger WHERE reference IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(references)).first<number>('n') ?? 0;
}
/** The room this account has kept. A room of the trial is not one of the released game. */
async function readSaved(db: D1Database, user: Actor, lab: boolean): Promise<SavedRoom | null> {
  const row = await db.prepare('SELECT revision, room_json, saved_at FROM myroom_rooms WHERE user_id = ? AND lab = ?')
    .bind(user.id, Number(lab)).first<{ revision: number; room_json: string; saved_at: string }>();
  return row && { revision: row.revision, savedAt: row.saved_at, room: JSON.parse(row.room_json) as RoomRecord };
}
async function readRoom(db: D1Database, user: Actor, { lab, levels }: typeof ROOM_RULES): Promise<RoomState> {
  // A trial never reads or writes the purchase ledger, even if prices are staged early.
  const [bought, saved] = await Promise.all([lab ? 0 : boughtLevels(db, user, levels), readSaved(db, user, lab)]);
  return { lab, level: 1 + bought, levels: [...levels], saved };
}

/** Keeps the room of whoever is signed in, and of nobody else. It is only written over the
 * very room it was made from: when another device has kept one since, the player has to be asked. */
export async function saveRoom(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date,
  rules: typeof ROOM_RULES = ROOM_RULES): Promise<RoomState> {
  const { revision } = input, room = readRecord(input.room);
  if (!room || typeof input.lab !== 'boolean' || !Number.isSafeInteger(revision) || (revision as number) < 0) {
    throw new RoomError(400, 'INVALID_ROOM', '저장할 방을 확인해 주세요.');
  }
  // The screen was opened before the release (or the trial) began. Its room belongs to the other one.
  if (input.lab !== rules.lab) throw new RoomError(409, 'ROOM_REOPENED', '내 방이 새로 열렸어요. 화면을 새로고침해 주세요.');
  const state = await readRoom(db, user, rules);
  const sizes = (rules.lab ? rules.levels : rules.levels.slice(0, state.level)).map(({ tiles }) => tiles);
  if (room.layout && !sizes.includes(room.layout.size)) throw new RoomError(409, 'ROOM_TOO_LARGE', '아직 넓히지 않은 크기의 방이에요.');
  const text = JSON.stringify(room);
  const row = await db.prepare(`INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at)
    SELECT u.id, ?2, ?3 + 1, ?4, ?5 FROM users u
    WHERE u.id = ?1 AND u.active = 1
      AND COALESCE((SELECT revision FROM myroom_rooms WHERE user_id = u.id AND lab = ?2), 0) = ?3
    ON CONFLICT (user_id, lab) DO UPDATE SET revision = excluded.revision, room_json = excluded.room_json, saved_at = excluded.saved_at
    RETURNING revision, saved_at`)
    .bind(user.id, Number(rules.lab), revision as number, text, now.toISOString()).first<{ revision: number; saved_at: string }>();
  if (row) return { ...state, saved: { revision: row.revision, savedAt: row.saved_at, room } };
  // The same room again, after an answer that was lost on its way.
  const saved = await readSaved(db, user, rules.lab);
  if (saved && JSON.stringify(saved.room) === text) return { ...state, saved };
  throw new RoomError(409, 'ROOM_CONFLICT', '다른 기기에서 먼저 저장한 방이 있어요.');
}

/** GET reads how far the room is widened. POST widens it by one level, for the price the
 * player was shown. A level without a price (`gold: null`) is not on sale yet. */
export async function roomRoute(db: D1Database, user: Actor, input: Record<string, unknown> | undefined, now: Date,
  rules: typeof ROOM_RULES = ROOM_RULES): Promise<RoomState> {
  if (rules.lab && input) throw new RoomError(409, 'ROOM_NOT_READY', '실험실에서는 골드를 쓰지 않고 방 크기를 바꿀 수 있어요.');
  const { levels } = rules, state = await readRoom(db, user, rules);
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
  const after = await readRoom(db, user, rules);
  if (!result.meta.changes && after.level < level) throw new RoomError(409, 'NOT_ENOUGH_GOLD', '골드가 모자라요.');
  return after;
}
