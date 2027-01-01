import { CHAT_RULES, chatLength, chatText, isChatReaction, type ChatMessage, type ChatPage, type ChatPerson, type ChatReceipt, type ChatUpdate } from '../shared/chat';
import { photoResponse, validatePhoto, type PhotoMime, type StoredPhotoData } from './photos';

interface Actor { id: string }
interface MessageRow {
  id: number; user_id: string; request_id: string; text: string | null;
  photo_width: number | null; photo_height: number | null; photo_until: number | null;
  created_at: number; hidden_at: number | null; reply_id: number | null; reply_user: string | null; reply_text: string | null; reply_hidden: number; reactions: string;
}

export class ChatError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const DAY = 86_400_000;
/** As much of the quoted message as its two lines can show. */
const QUOTE_LENGTH = 120;

const MESSAGE = `SELECT m.id, m.user_id, m.request_id, m.text, m.photo_width, m.photo_height, m.photo_until, m.created_at, m.hidden_at,
    r.id AS reply_id, r.user_id AS reply_user, CASE WHEN r.hidden_at IS NULL THEN substr(r.text, 1, ${QUOTE_LENGTH}) END AS reply_text, r.hidden_at IS NOT NULL AS reply_hidden,
    (SELECT json_group_array(json_object('userId', x.user_id, 'kind', x.kind))
      FROM (SELECT user_id, kind FROM chat_reactions WHERE message_id = m.id ORDER BY created_at, user_id) x) AS reactions
  FROM chat_messages m LEFT JOIN chat_messages r ON r.id = m.reply_to`;
const NEXT_VERSION = '(SELECT COALESCE(MAX(version), 0) + 1 FROM chat_messages)';

const message = (row: MessageRow, reader: string): ChatMessage => ({
  id: row.id, userId: row.user_id, text: row.hidden_at === null ? row.text : null,
  // What an operator has hidden leaves only its place.
  ...(row.hidden_at === null ? {} : { hidden: true as const }),
  ...(row.user_id === reader ? { requestId: row.request_id } : {}),
  photo: row.photo_until === null || row.hidden_at !== null ? null : { width: row.photo_width!, height: row.photo_height!, until: row.photo_until },
  replyTo: row.reply_id === null ? null : { id: row.reply_id, userId: row.reply_user!, text: row.reply_text, ...(row.reply_hidden ? { hidden: true as const } : {}) },
  reactions: row.hidden_at === null ? JSON.parse(row.reactions) : [], createdAt: row.created_at,
});
/** Everyone who may have written, those who have left included: names only. */
async function people(db: D1Database): Promise<ChatPerson[]> {
  return (await db.prepare('SELECT id, username, display_name AS displayName FROM users').all<ChatPerson>()).results;
}
const number = (value: string | null, name: string): number | null => {
  if (value === null) return null;
  if (!/^\d{1,15}$/.test(value)) throw new ChatError(400, 'INVALID_CHAT', `수다방의 ${name}를 확인해 주세요.`);
  return Number(value);
};

/** The newest page, the page before `before`, or what changed after `since`.
 * A room where nothing happened answers from one index entry. */
export async function readChat(db: D1Database, user: Actor, query: URLSearchParams, now = Date.now()): Promise<ChatUpdate> {
  const since = number(query.get('since'), '버전'), before = number(query.get('before'), '위치');
  // Read before the messages: one that arrives in between is sent twice, never missed.
  const version = (await db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM chat_messages').first<{ version: number }>())!.version;
  if (since === version) return { unchanged: true, version, serverNow: now };
  const page = async (rows: MessageRow[]): Promise<Pick<ChatPage, 'messages' | 'people' | 'version' | 'serverNow'>> => ({
    messages: rows.map(row => message(row, user.id)).sort((a, b) => a.id - b.id), people: await people(db), version, serverNow: now,
  });
  // A version from the future belongs to another database: start over.
  if (since !== null && since < version) {
    const changed = (await db.prepare(`${MESSAGE} WHERE m.version > ? ORDER BY m.version LIMIT ?`)
      .bind(since, CHAT_RULES.changes + 1).all<MessageRow>()).results;
    if (changed.length <= CHAT_RULES.changes) return page(changed);
  }
  const rows = (await db.prepare(`${MESSAGE} WHERE m.id < ? ORDER BY m.id DESC LIMIT ?`)
    .bind(before ?? Number.MAX_SAFE_INTEGER, CHAT_RULES.page + 1).all<MessageRow>()).results;
  return { ...await page(rows.slice(0, CHAT_RULES.page)), older: rows.length > CHAT_RULES.page, ...(since !== null ? { reset: true as const } : {}) };
}

export async function sendChat(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<ChatReceipt> {
  const { requestId } = input;
  if (typeof requestId !== 'string' || !/^[\w-]{8,64}$/.test(requestId)) throw new ChatError(400, 'INVALID_CHAT', '메시지를 다시 보내 주세요.');
  const photo = input.image === undefined ? null : validatePhoto(input.image, CHAT_RULES.photo);
  // A photo goes on its own; only words answer a message.
  const replyTo = photo ? null : input.replyTo ?? null;
  if (replyTo !== null && !(Number.isSafeInteger(replyTo) && (replyTo as number) > 0)) throw new ChatError(400, 'INVALID_CHAT', '답장할 메시지를 다시 골라 주세요.');
  const text = photo ? null : typeof input.text === 'string' ? chatText(input.text) : '';
  if (text === '') throw new ChatError(400, 'EMPTY_CHAT', '보낼 말을 적어 주세요.');
  if (text && chatLength(text) > CHAT_RULES.textMax) throw new ChatError(400, 'CHAT_TOO_LONG', `한 번에 ${CHAT_RULES.textMax.toLocaleString('ko-KR')}자까지 보낼 수 있어요.`);
  const until = photo && now + CHAT_RULES.photoDays * DAY;
  // Nothing else keeps one account from filling the room or the database. A message sent again after a lost answer is not counted twice.
  const { burst } = CHAT_RULES;
  const newest = (await db.prepare('SELECT user_id AS userId, request_id AS requestId, created_at AS createdAt FROM chat_messages ORDER BY id DESC LIMIT ?')
    .bind(burst.among).all<{ userId: string; requestId: string; createdAt: number }>()).results.filter(row => row.userId === user.id);
  if (!newest.some(row => row.requestId === requestId)) {
    if (newest.filter(row => row.createdAt > now - burst.withinMs).length >= burst.messages)
      throw new ChatError(429, 'CHAT_TOO_FAST', '너무 빨리 보내고 있어요. 잠시 뒤에 다시 보내 주세요.');
    const kept = photo && await db.prepare(`SELECT COUNT(*) AS photos FROM chat_photos p JOIN chat_messages m ON m.id = p.message_id
      WHERE m.user_id = ? AND p.expires_at > ?`).bind(user.id, now).first<{ photos: number }>();
    if (kept && kept.photos >= CHAT_RULES.photosKept)
      throw new ChatError(429, 'CHAT_PHOTOS_FULL', `사진은 ${CHAT_RULES.photoDays}일 동안 ${CHAT_RULES.photosKept}장까지 보낼 수 있어요. 먼저 보낸 사진이 지워지면 다시 보낼 수 있어요.`);
  }
  const results = await db.batch([
    db.prepare(`INSERT INTO chat_messages (user_id, request_id, text, reply_to, photo_width, photo_height, photo_until, version, created_at)
      SELECT u.id, ?2, ?3, ?4, ?5, ?6, ?7, ${NEXT_VERSION}, ?8 FROM users u
      WHERE u.id = ?1 AND u.active = 1 AND (?4 IS NULL OR EXISTS (SELECT 1 FROM chat_messages WHERE id = ?4))
      ON CONFLICT (user_id, request_id) DO NOTHING`)
      .bind(user.id, requestId, text, replyTo, photo?.width ?? null, photo?.height ?? null, until, now),
    ...(photo ? [db.prepare(`INSERT INTO chat_photos (message_id, mime, data, expires_at)
      SELECT id, ?3, ?4, photo_until FROM chat_messages WHERE user_id = ?1 AND request_id = ?2 AND photo_until > ?5
      ON CONFLICT (message_id) DO NOTHING`).bind(user.id, requestId, photo.mime, photo.data, now)] : []),
    db.prepare(`${MESSAGE} WHERE m.user_id = ? AND m.request_id = ?`).bind(user.id, requestId),
  ]);
  const row = results.at(-1)!.results[0] as unknown as MessageRow | undefined;
  if (!row) throw new ChatError(409, 'CHAT_NOT_FOUND', '답장할 메시지를 찾을 수 없어요. 화면을 새로고침해 주세요.');
  return { message: message(row, user.id), serverNow: now };
}

/** Leaves this reaction, in place of the one this person left before. null takes it back. */
export async function reactToChat(db: D1Database, user: Actor, id: number, input: Record<string, unknown>, now = Date.now()): Promise<ChatReceipt> {
  const { kind } = input;
  if (kind !== null && !isChatReaction(kind)) throw new ChatError(400, 'INVALID_CHAT', '남길 반응을 다시 골라 주세요.');
  const results = await db.batch([
    kind === null
      ? db.prepare('DELETE FROM chat_reactions WHERE message_id = ? AND user_id = ?').bind(id, user.id)
      : db.prepare(`INSERT INTO chat_reactions (message_id, user_id, kind, created_at) SELECT id, ?2, ?3, ?4 FROM chat_messages WHERE id = ?1 AND hidden_at IS NULL
        ON CONFLICT (message_id, user_id) DO UPDATE SET kind = excluded.kind, created_at = excluded.created_at`).bind(id, user.id, kind, now),
    // Every screen in the room asks by version, so the message counts as changed.
    db.prepare(`UPDATE chat_messages SET version = ${NEXT_VERSION} WHERE id = ?`).bind(id),
    db.prepare(`${MESSAGE} WHERE m.id = ?`).bind(id),
  ]);
  const row = results[2]!.results[0] as unknown as MessageRow | undefined;
  if (!row) throw new ChatError(404, 'CHAT_NOT_FOUND', '메시지를 찾을 수 없어요. 화면을 새로고침해 주세요.');
  return { message: message(row, user.id), serverNow: now };
}

/** Only for those signed in, and only until its seven days are over. A hidden one is for the operators alone. */
export async function readChatPhoto(db: D1Database, id: number, now = Date.now(), hiddenToo = false): Promise<Response> {
  const row = await db.prepare(`SELECT mime, data, expires_at FROM chat_photos WHERE message_id = ?1 AND expires_at > ?2
    AND (?3 OR EXISTS (SELECT 1 FROM chat_messages WHERE id = ?1 AND hidden_at IS NULL))`)
    .bind(id, now, Number(hiddenToo)).first<{ mime: PhotoMime; data: StoredPhotoData; expires_at: number }>();
  if (!row) throw new ChatError(404, 'PHOTO_NOT_FOUND', '사라진 사진이에요.');
  const response = photoResponse(row.data, row.mime);
  response.headers.set('Cache-Control', hiddenToo ? 'private, no-store' : `private, max-age=${Math.floor((row.expires_at - now) / 1000)}, immutable`);
  return response;
}

export function expiredChatPhotos(db: D1Database, now: Date, limit: number) {
  return db.prepare(`DELETE FROM chat_photos WHERE message_id IN (
    SELECT message_id FROM chat_photos WHERE expires_at <= ? ORDER BY expires_at LIMIT ?
  )`).bind(now.getTime(), limit);
}
