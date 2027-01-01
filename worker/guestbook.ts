import { ROOM_RULES } from '../shared/balance';
import { GUESTBOOK_LIMIT, guestText, validGuestText, type GuestEntry, type GuestPage } from '../shared/guestbook';
import { visible } from '../shared/room-layout';
import { RoomError, type RoomActor } from './myroom';
import { tellOperators } from './reports';

const PAGE = 20;
const missing = () => new RoomError(404, 'ROOM_NOT_FOUND', '지금은 들어갈 수 없는 방이에요.');

// Resolve both ends on the server. A room need not have been furnished to have a guestbook.
async function parties(db: D1Database, user: RoomActor, room: string) {
  const row = await db.prepare(`SELECT me.room_id AS viewer FROM myroom_addresses target
    JOIN users owner ON owner.id = target.user_id AND owner.active = 1 AND owner.role = 'player'
    JOIN myroom_addresses me ON me.user_id = ? AND me.lab = target.lab
    WHERE target.room_id = ? AND target.lab = ?`).bind(user.id, room, Number(ROOM_RULES.lab)).first<{ viewer: string }>();
  if (!row) throw missing();
  return row.viewer;
}

// The dot on the owner's door needs just one number, not a page of messages or portraits.
export async function guestbookBadge(db: D1Database, user: RoomActor) {
  const latest = await db.prepare(`SELECT g.id FROM myroom_addresses mine
    JOIN myroom_guestbook g ON g.room_id = mine.room_id
    JOIN myroom_addresses a ON a.room_id = g.author_room_id AND a.lab = mine.lab
    JOIN users u ON u.id = a.user_id AND u.active = 1 AND u.role = 'player'
    WHERE mine.user_id = ? AND mine.lab = ? AND g.message IS NOT NULL AND g.hidden_at IS NULL ORDER BY g.id DESC LIMIT 1`)
    .bind(user.id, Number(ROOM_RULES.lab)).first<number>('id');
  return { latest };
}

interface NoteRow<Text = string> {
  id: number; room_id: string; author_room_id: string; display_name: string;
  look: string | null; message: Text; created_at: number;
}
const note = (row: NoteRow, viewer: string): GuestEntry => ({
  id: row.id, mine: row.author_room_id === viewer, text: row.message, createdAt: new Date(row.created_at).toISOString(),
  author: { roomId: row.author_room_id, name: row.display_name,
    look: row.look ? visible({ look: JSON.parse(row.look) }).look : null },
});

const NOTES = `SELECT g.id, g.room_id, g.author_room_id, u.display_name, json_extract(r.room_json, '$.layout.look') AS look,
    g.message, g.created_at FROM myroom_guestbook g
  JOIN myroom_addresses a ON a.room_id = g.author_room_id
  JOIN users u ON u.id = a.user_id AND u.active = 1 AND u.role = 'player'
  LEFT JOIN myroom_rooms r ON r.user_id = a.user_id AND r.lab = a.lab`;

export async function readGuestbook(db: D1Database, user: RoomActor, room: string, before: string | null): Promise<GuestPage> {
  const viewer = await parties(db, user, room);
  if (before !== null && !/^[1-9]\d{0,14}$/.test(before)) throw new RoomError(400, 'INVALID_CURSOR', '글 위치를 확인해 주세요.');
  // A new note should not shift the next page, even when two notes arrived in the same millisecond.
  const { results } = await db.prepare(`${NOTES} WHERE g.room_id = ? AND a.lab = ? AND g.message IS NOT NULL AND g.hidden_at IS NULL AND g.id < ? ORDER BY g.id DESC LIMIT ?`)
    .bind(room, Number(ROOM_RULES.lab), before ? Number(before) : Number.MAX_SAFE_INTEGER, PAGE + 1).all<NoteRow>();
  return { entries: results.slice(0, PAGE).map(row => note(row, viewer)), more: results.length > PAGE };
}

export async function leaveNote(db: D1Database, user: RoomActor, room: string, input: Record<string, unknown>, now: number): Promise<GuestEntry> {
  const viewer = await parties(db, user, room);
  if (viewer === room || user.role !== 'player') throw new RoomError(403, 'GUEST_ONLY', '친구 방에만 글을 남길 수 있어요.');
  const { text, requestId } = input;
  if (typeof text !== 'string' || !validGuestText(text) || typeof requestId !== 'string' || !/^[\w-]{8,64}$/.test(requestId)) {
    throw new RoomError(400, 'INVALID_NOTE', `한 글자부터 ${GUESTBOOK_LIMIT}자까지 적어 주세요.`);
  }
  const message = guestText(text);
  // Limit bursts in a single statement. A retry after a lost response still gets its original receipt.
  const [, receipt] = await db.batch([
    db.prepare(`INSERT INTO myroom_guestbook (room_id, author_room_id, request_id, message, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5 WHERE
        (SELECT count(*) FROM myroom_guestbook WHERE author_room_id = ?2 AND created_at > ?5 - 60000) < 10
      ON CONFLICT(author_room_id, request_id) DO NOTHING`).bind(room, viewer, requestId, message, now),
    db.prepare(`${NOTES} WHERE g.author_room_id = ? AND g.request_id = ?`).bind(viewer, requestId),
  ]);
  const row = receipt.results[0] as NoteRow<string | null> | undefined;
  if (!row) throw new RoomError(429, 'GUESTBOOK_BUSY', '잠시 후에 다시 글을 남겨 주세요.');
  if (row.room_id !== room || row.message !== message) throw new RoomError(409, 'NOTE_CONFLICT', '이미 등록한 글이에요. 방명록을 다시 열어 주세요.');
  return note({ ...row, message }, viewer);
}

export async function removeNote(db: D1Database, user: RoomActor, room: string, id: number) {
  const viewer = await parties(db, user, room);
  const result = await db.prepare(`UPDATE myroom_guestbook SET message = NULL
    WHERE room_id = ?1 AND id = ?2 AND message IS NOT NULL AND (room_id = ?3 OR author_room_id = ?3)`)
    .bind(room, id, viewer).run();
  if (!result.meta.changes) throw new RoomError(404, 'NOTE_NOT_FOUND', '삭제할 수 없는 글이에요.');
  return { ok: true };
}

/** Only for somebody who can read the note where it is. */
export async function reportNote(db: D1Database, user: RoomActor, room: string, id: number, input: Record<string, unknown>, now: number) {
  await parties(db, user, room);
  if (!await db.prepare('SELECT 1 FROM myroom_guestbook WHERE id = ? AND room_id = ?').bind(id, room).first()) throw new RoomError(404, 'REPORT_NOT_FOUND', '이미 사라진 글이에요.');
  return tellOperators(db, user, 'guestbook', id, input, now);
}
