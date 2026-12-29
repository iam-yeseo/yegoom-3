import { ROOM_RULES, type RoomLevel } from '../shared/balance';
import { domeOwned, isPhoto, readRecord, roomFormat, ROOM_PHOTO, withinOwned, type RoomRecord, type SavedRoom } from '../shared/myroom';
import { catalogue, faults, type Id } from '../shared/room-layout';
import type { RoomState } from '../shared/types';
import { readCatchmindGallery } from './catchmind';
import { getClawCollection } from './claw';

export interface RoomActor { id: string; role: 'player' | 'admin' }
export class RoomError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const paid = (userId: string, level: number) => `myroom:size:${userId}:${level}`;
const bought = (userId: string, item: 'dome') => `myroom:item:${userId}:${item}`;

/** Every level that was paid for is one row in the ledger, and nothing else is stored. */
async function boughtLevels(db: D1Database, user: RoomActor, levels: readonly RoomLevel[]) {
  const references = levels.slice(1).map((_, i) => paid(user.id, i + 2));
  return await db.prepare('SELECT count(*) AS n FROM ledger WHERE reference IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(references)).first<number>('n') ?? 0;
}
/** The room this account has kept. A room of the trial is not one of the released game. */
async function readSaved(db: D1Database, user: RoomActor, lab: boolean): Promise<SavedRoom | null> {
  const row = await db.prepare('SELECT revision, room_json, saved_at FROM myroom_rooms WHERE user_id = ? AND lab = ?')
    .bind(user.id, Number(lab)).first<{ revision: number; room_json: string; saved_at: string }>();
  return row && { revision: row.revision, savedAt: row.saved_at, room: JSON.parse(row.room_json) as RoomRecord };
}
/** How many of each doll are on show, in the cabinet and in the glass case, wherever the two are. */
export async function dollsOnShow(db: D1Database, user: RoomActor, { lab } = ROOM_RULES): Promise<Record<number, number>> {
  const { dolls, dome } = (await readSaved(db, user, lab))?.room.dolls ?? { dolls: [] }, shown: Record<number, number> = {};
  for (const doll of [...dolls, dome]) if (doll) shown[doll] = (shown[doll] ?? 0) + 1;
  return shown;
}
async function readRoom(db: D1Database, user: RoomActor, { lab, levels, dome }: typeof ROOM_RULES, now: Date): Promise<RoomState> {
  const [widened, receipt, saved, roomId, takenDown] = await Promise.all([
    // A trial never reads or writes the purchase ledger, even if prices are staged early.
    lab ? 0 : boughtLevels(db, user, levels),
    lab ? null : db.prepare('SELECT id FROM ledger WHERE reference = ?').bind(bought(user.id, 'dome')).first<string>('id'),
    readSaved(db, user, lab),
    // An operator has a room, but nobody visits it.
    user.role === 'player' ? db.prepare('SELECT room_id FROM myroom_addresses WHERE user_id = ? AND lab = ?').bind(user.id, Number(lab)).first<string>('room_id') : null,
    db.prepare('SELECT id FROM myroom_photos WHERE user_id = ? AND lab = ? AND removed_at > ? ORDER BY removed_at DESC LIMIT 1')
      .bind(user.id, Number(lab), now.getTime() - ROOM_PHOTO.toldDays * 86_400_000).first<string>('id'),
  ]);
  return { lab, level: 1 + widened, levels: [...levels], saved, roomId, takenDown: saved?.room.frame ? null : takenDown, dome: { gold: dome, receipt } };
}

/** What hangs in a frame, or null when it is not its owner's to hang: a drawing that is finished and
 * their own, or a photo that they have put up in this room and that nobody has taken down. */
export async function hangs(db: D1Database, ownerId: string, lab: boolean, frame: string): Promise<{ id: string; answer?: string; image?: string } | null> {
  if (!isPhoto(frame)) return (await readCatchmindGallery(db, undefined, 1, { drawerId: ownerId, roundId: frame })).rounds[0] ?? null;
  return await db.prepare('SELECT id FROM myroom_photos WHERE id = ? AND user_id = ? AND lab = ? AND data IS NOT NULL')
    .bind(frame, ownerId, Number(lab)).first<{ id: string }>();
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Refuses what cannot be in the room of this player. What was kept before these rules and has not been
 * touched since does not stand in the way of everything else: visitors are not shown it. */
async function check(db: D1Database, user: RoomActor, { lab, dome }: RoomState, { layout, dolls, frame }: RoomRecord, before: RoomRecord | null) {
  if (!lab && !dome?.receipt && ((layout?.dome && !(layout.dome as { stored?: boolean }).stored) || dolls?.dome)) {
    throw new RoomError(409, 'ROOM_ITEM', '아직 사지 않은 물건이 있어요. 화면을 새로고침해 주세요.');
  }
  if (layout) {
    const old = before?.layout, was = new Set(old ? faults(old).map(({ id }) => id) : []);
    const fault = faults(layout).find(({ id }) => !was.has(id) || !same(old![id], layout[id]));
    if (fault?.why === 'unknown') throw new RoomError(409, 'ROOM_UNKNOWN', '지금은 쓸 수 없는 물건이 있어요. 화면을 새로고침해 주세요.');
    if (fault) {
      const { name } = catalogue[fault.id as Id];
      throw new RoomError(409, 'ROOM_MISPLACED', fault.why === 'overlap' ? `‘${name}’ 자리가 다른 물건과 겹쳐요. 꾸미기에서 옮긴 뒤 다시 저장해 주세요.`
        : `‘${name}’ 자리가 방에 맞지 않아요. 꾸미기에서 옮긴 뒤 다시 저장해 주세요.`);
    }
  }
  const shown = (kept: RoomRecord['dolls'] | undefined) => [kept?.dome ?? null, ...kept?.dolls ?? []];
  if (dolls && shown(dolls).some(doll => doll !== null) && !same(shown(dolls), shown(before?.dolls))) {
    const { counts } = await getClawCollection(db, user);
    if (domeOwned(dolls.dome, counts) !== (dolls.dome ?? null)) throw new RoomError(409, 'ROOM_DOLLS', '유리 진열대에는 내가 가진 전설 인형만 넣을 수 있어요. 진열대를 다시 확인해 주세요.');
    if (!same(withinOwned(dolls.dolls, counts, dolls.dome), dolls.dolls)) throw new RoomError(409, 'ROOM_DOLLS', '가진 인형보다 많이 진열했어요. 진열장을 다시 확인해 주세요.');
  }
  if (frame !== null && frame !== before?.frame && !await hangs(db, user.id, lab, frame)) {
    throw new RoomError(409, 'ROOM_PICTURE', isPhoto(frame) ? '액자에 걸 사진을 찾을 수 없어요. 사진을 다시 골라 주세요.' : '액자에 걸 수 없는 그림이에요. 다른 그림을 골라 주세요.');
  }
}

/** Keeps the room of whoever is signed in, and of nobody else. It is only written over the
 * very room it was made from: when another device has kept one since, the player has to be asked. */
export async function saveRoom(db: D1Database, user: RoomActor, input: Record<string, unknown>, now: Date,
  rules: typeof ROOM_RULES = ROOM_RULES): Promise<RoomState> {
  const { revision } = input, room = readRecord(input.room);
  if (!room || typeof input.lab !== 'boolean' || !Number.isSafeInteger(revision) || (revision as number) < 0) {
    throw new RoomError(400, 'INVALID_ROOM', '저장할 방을 확인해 주세요.');
  }
  // The screen was opened before the release (or the trial) began. Its room belongs to the other one.
  if (input.lab !== rules.lab) throw new RoomError(409, 'ROOM_REOPENED', '내 방이 새로 열렸어요. 화면을 새로고침해 주세요.');
  const state = await readRoom(db, user, rules, now), before = state.saved, text = JSON.stringify(room);
  if ((before?.revision ?? 0) !== revision) {
    // The same room again, after an answer that was lost on its way.
    if (before && JSON.stringify(before.room) === text) return state;
    throw new RoomError(409, 'ROOM_CONFLICT', '다른 기기에서 먼저 저장한 방이 있어요.');
  }
  const sizes = (rules.lab ? rules.levels : rules.levels.slice(0, state.level)).map(({ tiles }) => tiles);
  if (room.layout && !sizes.includes(room.layout.size)) throw new RoomError(409, 'ROOM_TOO_LARGE', '아직 넓히지 않은 크기의 방이에요.');
  await check(db, user, state, room, before?.room ?? null);
  const format = roomFormat(input.format), at = now.toISOString();
  const keep = db.prepare(`INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at, format)
    SELECT u.id, ?2, ?3 + 1, ?4, ?5, ?6 FROM users u
    WHERE u.id = ?1 AND u.active = 1
      AND COALESCE((SELECT revision FROM myroom_rooms WHERE user_id = u.id AND lab = ?2), 0) = ?3
      AND COALESCE((SELECT format FROM myroom_rooms WHERE user_id = u.id AND lab = ?2), 1) <= ?6
    ON CONFLICT (user_id, lab) DO UPDATE SET revision = excluded.revision, room_json = excluded.room_json, saved_at = excluded.saved_at, format = excluded.format
    RETURNING revision, saved_at`).bind(user.id, Number(rules.lab), revision as number, text, at, format);
  // Putting a photo up and taking it down are both a use of it: the day that a spare one is kept for begins anew.
  // Both are kept or neither is, and a room that was not kept uses nothing.
  const photos = [before?.room.frame ?? null, room.frame].filter(isPhoto);
  const use = photos.length ? [db.prepare(`UPDATE myroom_photos SET used_at = ?1 WHERE user_id = ?2 AND id IN (SELECT value FROM json_each(?3))
    AND EXISTS (SELECT 1 FROM myroom_rooms WHERE user_id = ?2 AND lab = ?4 AND revision = ?5 + 1 AND room_json = ?6 AND saved_at = ?7)`)
    .bind(now.getTime(), user.id, JSON.stringify(photos), Number(rules.lab), revision as number, text, at)] : [];
  const row = (await db.batch<{ revision: number; saved_at: string }>([keep, ...use]))[0]!.results[0];
  if (row) return { ...state, saved: { revision: row.revision, savedAt: row.saved_at, room }, takenDown: room.frame ? null : state.takenDown };
  // Another device was quicker just now, or this app is older than the one that has kept the room.
  const saved = await readSaved(db, user, rules.lab);
  if (saved && JSON.stringify(saved.room) === text) return { ...state, saved };
  if ((saved?.revision ?? 0) === revision) throw new RoomError(409, 'ROOM_OUTDATED', '마이룸이 새로워졌어요. 화면을 새로고침한 다음 꾸며 주세요.');
  throw new RoomError(409, 'ROOM_CONFLICT', '다른 기기에서 먼저 저장한 방이 있어요.');
}

/** GET reads how far the room is widened. POST widens it by one level, for the price the
 * player was shown. A level without a price (`gold: null`) is not on sale yet. */
export async function roomRoute(db: D1Database, user: RoomActor, input: Record<string, unknown> | undefined, now: Date,
  rules: typeof ROOM_RULES = ROOM_RULES): Promise<RoomState> {
  if (rules.lab && input) throw new RoomError(409, 'ROOM_NOT_READY', '실험실에서는 골드를 쓰지 않고 방 크기를 바꿀 수 있어요.');
  const { levels } = rules, state = await readRoom(db, user, rules, now);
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
  const after = await readRoom(db, user, rules, now);
  if (!result.meta.changes && after.level < level) throw new RoomError(409, 'NOT_ENOUGH_GOLD', '골드가 모자라요.');
  return after;
}

/** Buys the glass case, once for each account. The row in the ledger is the payment and the right to use
 * the case at the same time, so there is never one without the other. `requestId` is the id of that row:
 * by it an app whose answer was lost finds out whether this purchase was the one that counted. */
export async function buyDome(db: D1Database, user: RoomActor, input: Record<string, unknown>, now: Date,
  rules: typeof ROOM_RULES = ROOM_RULES): Promise<RoomState> {
  const { requestId, gold } = input;
  if (typeof requestId !== 'string' || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId)) throw new RoomError(400, 'INVALID_PURCHASE', '구매 정보를 확인해 주세요.');
  if (rules.lab) throw new RoomError(409, 'ROOM_NOT_READY', '실험실에서는 유리 진열대를 골드 없이 쓸 수 있어요.');
  if (user.role !== 'player') throw new RoomError(403, 'CANNOT_PLAY', '플레이어만 유리 진열대를 살 수 있어요.');
  const state = await readRoom(db, user, rules, now), price = rules.dome;
  if (state.dome!.receipt) return state;
  if (price === null) throw new RoomError(409, 'ROOM_NOT_READY', '유리 진열대는 판매 준비 중이에요.');
  if (gold !== price) throw new RoomError(409, 'ROOM_CHANGED', '유리 진열대 가격이 바뀌었어요. 다시 확인해 주세요.');
  const result = await db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, u.id, 'gold', ?, '마이룸 유리 진열대', ?, ? FROM users u
    WHERE u.id = ? AND u.role = 'player' AND u.active = 1
      AND COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?
    ON CONFLICT DO NOTHING`)
    .bind(requestId, -price, bought(user.id, 'dome'), now.toISOString(), user.id, price).run();
  const after = await readRoom(db, user, rules, now);
  if (!result.meta.changes && !after.dome!.receipt) throw new RoomError(409, 'NOT_ENOUGH_GOLD', '골드가 모자라요.');
  return after;
}
