import { ROOM_RULES } from '../shared/balance';
import { isPhoto, PHOTO_REPORTS, ROOM_PHOTO, type PhotoReport, type ReportedPhoto, type RoomRecord } from '../shared/myroom';
import { visible } from '../shared/room-layout';
import { ADMIN_GRANT_SQL, grantBindings, requireAdminGrant, type AdminGrant } from './admin-grant';
import { auditRow } from './console';
import { RoomError, type RoomActor } from './myroom';
import { notify } from './notifications';
import { onlyPicture, photoResponse, validatePhoto, type PhotoMime, type StoredPhotoData } from './photos';

const DAY = 86_400_000;
/** `p` hangs in its owner's room `r`. */
const HANGS = "r.user_id = p.user_id AND r.lab = p.lab AND json_extract(r.room_json, '$.frame') = p.id";
const gone = () => new RoomError(404, 'PHOTO_NOT_FOUND', '지금은 볼 수 없는 사진이에요.');

/** Takes a photo in, without hanging it: that is done by keeping the room with this id in its frame. The same
 * request again is the same photo. */
export async function uploadRoomPhoto(db: D1Database, user: RoomActor, input: Record<string, unknown>, now: number, { lab } = ROOM_RULES) {
  const { requestId } = input;
  if (typeof requestId !== 'string' || !/^[\w-]{8,64}$/.test(requestId)) throw new RoomError(400, 'INVALID_PHOTO', '사진을 다시 골라 주세요.');
  if (input.lab !== lab) throw new RoomError(409, 'ROOM_REOPENED', '내 방이 새로 열렸어요. 화면을 새로고침해 주세요.');
  const photo = validatePhoto(input.photo, ROOM_PHOTO), id = 'photo-' + requestId;
  await db.batch([
    db.prepare(`INSERT INTO myroom_photos (id, user_id, lab, mime, data, created_at, used_at)
      SELECT ?1, u.id, ?3, ?4, ?5, ?6, ?6 FROM users u WHERE u.id = ?2 AND u.active = 1
        AND (SELECT COUNT(*) FROM myroom_photos WHERE user_id = ?2 AND created_at > ?6 - ${DAY}) < ${ROOM_PHOTO.perDay}
      ON CONFLICT (id) DO NOTHING`).bind(id, user.id, Number(lab), photo.mime, onlyPicture(photo), now),
    // Of those that hang nowhere only the last few are kept.
    db.prepare(`UPDATE myroom_photos SET data = NULL WHERE id IN (SELECT p.id FROM myroom_photos p
      WHERE p.user_id = ? AND p.data IS NOT NULL AND NOT EXISTS (SELECT 1 FROM myroom_rooms r WHERE ${HANGS})
      ORDER BY p.used_at DESC, p.created_at DESC, p.rowid DESC LIMIT -1 OFFSET ${ROOM_PHOTO.spare})`).bind(user.id),
  ]);
  const row = await db.prepare('SELECT data IS NOT NULL AS here FROM myroom_photos WHERE id = ? AND user_id = ? AND lab = ?')
    .bind(id, user.id, Number(lab)).first<{ here: number }>();
  if (row?.here) return { id };
  if (row) throw new RoomError(409, 'ROOM_PICTURE', '액자에 걸 사진을 찾을 수 없어요. 사진을 다시 골라 주세요.');
  throw new RoomError(429, 'TOO_MANY_PHOTOS', '오늘은 사진을 더 올릴 수 없어요. 내일 다시 걸어 주세요.');
}

interface PhotoRow { user_id: string; mime: PhotoMime; data: StoredPhotoData; created_at?: number }
/** Whether this photo hangs in the room of a player for everyone to see right now. It is asked for every
 * single time: the address of a photo that was taken down is worth nothing. */
async function onShow(db: D1Database, viewer: RoomActor, id: string, lab: boolean): Promise<PhotoRow | null> {
  const row = await db.prepare(`SELECT p.user_id, p.mime, p.data, r.room_json FROM myroom_photos p
    JOIN myroom_rooms r ON ${HANGS} JOIN users u ON u.id = p.user_id
    WHERE p.id = ?1 AND p.lab = ?2 AND p.data IS NOT NULL AND u.active = 1 AND u.role = 'player'
      AND NOT EXISTS (SELECT 1 FROM myroom_photo_reports WHERE photo_id = p.id AND user_id = ?3)`)
    .bind(id, Number(lab), viewer.id).first<PhotoRow & { room_json: string }>();
  // It is not on show while the frame waits in the cabinet.
  return row && !visible((JSON.parse(row.room_json) as RoomRecord).layout).drawing.stored ? row : null;
}
export async function readRoomPhoto(db: D1Database, user: RoomActor, id: string, { lab } = ROOM_RULES): Promise<Response> {
  if (!isPhoto(id)) throw gone();
  // Its owner sees it also before it hangs. An operator sees one that somebody has told them about.
  const row = await db.prepare(`SELECT user_id, mime, data, created_at FROM myroom_photos p WHERE id = ?1 AND lab = ?2 AND data IS NOT NULL
      AND (user_id = ?3 OR (?4 AND EXISTS (SELECT 1 FROM myroom_photo_reports WHERE photo_id = p.id)))`)
    .bind(id, Number(lab), user.id, Number(user.role === 'admin')).first<PhotoRow>() ?? await onShow(db, user, id, lab);
  if (!row) throw gone();
  const response = photoResponse(row.data, row.mime);
  response.headers.set('Cache-Control', 'private, no-store');
  // Only its owner is told since when it has been there.
  if (row.created_at && row.user_id === user.id) response.headers.set('Last-Modified', new Date(row.created_at).toUTCString());
  return response;
}
export async function reportRoomPhoto(db: D1Database, user: RoomActor, id: string, input: Record<string, unknown>, now: number, { lab } = ROOM_RULES) {
  const { reason } = input;
  if (typeof reason !== 'string' || !Object.hasOwn(PHOTO_REPORTS, reason)) throw new RoomError(400, 'INVALID_REPORT', '어떤 점이 걱정되는지 골라 주세요.');
  const told = await db.prepare('SELECT 1 FROM myroom_photo_reports WHERE photo_id = ? AND user_id = ?').bind(id, user.id).first();
  if (told) return { ok: true };
  const row = isPhoto(id) ? await onShow(db, user, id, lab) : null;
  if (!row || row.user_id === user.id) throw gone();
  await db.prepare('INSERT OR IGNORE INTO myroom_photo_reports (photo_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, user.id, reason, now).run();
  return { ok: true };
}

/** The photos that hang somewhere and that somebody has told the operators about, those that have waited longest first. */
export async function readReportedPhotos(db: D1Database, { lab } = ROOM_RULES): Promise<{ photos: ReportedPhoto[] }> {
  const { results } = await db.prepare(`SELECT p.id, u.display_name AS name, COUNT(*) AS people, MIN(q.created_at) AS firstAt, json_group_array(DISTINCT q.reason) AS reasons
    FROM myroom_photo_reports q JOIN myroom_photos p ON p.id = q.photo_id JOIN users u ON u.id = p.user_id JOIN myroom_rooms r ON ${HANGS}
    WHERE q.settled_at IS NULL AND p.data IS NOT NULL AND p.lab = ? AND u.active = 1 GROUP BY p.id ORDER BY firstAt, p.id LIMIT 50`)
    .bind(Number(lab)).all<Omit<ReportedPhoto, 'reasons'> & { reasons: string }>();
  return { photos: results.map(row => ({ ...row, reasons: JSON.parse(row.reasons) as PhotoReport[] })) };
}
/** An operator leaves the photo where it is, or takes it down: then its address is shut at once, the frame shows
 * the picture it began with, and its owner is told. The rest of the room stays as it is. */
export async function settlePhoto(db: D1Database, admin: AdminGrant, id: string, input: Record<string, unknown>, now: Date, rules = ROOM_RULES) {
  if (typeof input.remove !== 'boolean') throw new RoomError(400, 'INVALID_SETTING', '사진을 어떻게 할지 골라 주세요.');
  await requireAdminGrant(db, admin);
  const photo = await db.prepare(`SELECT p.user_id, p.data IS NOT NULL AS here, u.display_name AS name FROM myroom_photos p JOIN users u ON u.id = p.user_id WHERE p.id = ?`)
    .bind(id).first<{ user_id: string; here: number; name: string }>();
  if (!photo) throw gone();
  const at = now.getTime();
  await db.batch([
    auditRow(db, admin, { id: crypto.randomUUID(), target: 'report:photo', before: { name: photo.name, hidden: false }, after: { name: photo.name, hidden: input.remove }, now: at },
      `EXISTS (SELECT 1 FROM myroom_photo_reports WHERE photo_id = ? AND settled_at IS NULL)`, [id]),
    ...(input.remove && photo.here ? [
      db.prepare(`UPDATE myroom_photos SET data = NULL, removed_at = ? WHERE id = ? AND removed_at IS NULL AND ${ADMIN_GRANT_SQL}`).bind(at, id, ...grantBindings(admin)),
      db.prepare(`UPDATE myroom_rooms SET room_json = json_set(room_json, '$.frame', NULL), revision = revision + 1
        WHERE json_extract(room_json, '$.frame') = ?1 AND user_id = ?2 AND EXISTS (SELECT 1 FROM myroom_photos WHERE id = ?1 AND removed_at = ?3)`).bind(id, photo.user_id, at),
      notify(db, { kind: 'game', audience: 'user', userId: photo.user_id, payload: { kind: 'room', event: 'photo' },
        reference: 'notification:myroom:' + id, createdAt: now.toISOString() }),
    ] : []),
    db.prepare(`UPDATE myroom_photo_reports SET settled_at = ? WHERE photo_id = ? AND settled_at IS NULL AND ${ADMIN_GRANT_SQL}`).bind(at, id, ...grantBindings(admin)),
  ]);
  return readReportedPhotos(db, rules);
}

/** Photos that hang nowhere any more, those of a trial that is over and those of accounts that are closed. The
 * released game can go back to the trial for a while: its photos, and what was said about them, wait for it. */
export function expiredRoomPhotos(db: D1Database, now: Date, limit: number, { lab } = ROOM_RULES): D1PreparedStatement[] {
  const at = now.getTime(), over = `SELECT p.id FROM myroom_photos p WHERE ${lab ? '' : 'p.lab = 1 OR '}EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id AND u.active = 0)
    OR (p.used_at < ${at - ROOM_PHOTO.spareMs} AND COALESCE(p.removed_at, 0) < ${at - ROOM_PHOTO.toldDays * DAY}
      AND NOT EXISTS (SELECT 1 FROM myroom_rooms r WHERE ${HANGS}))
    ORDER BY p.used_at, p.id LIMIT ${limit}`;
  return [db.prepare(`DELETE FROM myroom_photo_reports WHERE photo_id IN (${over})`), db.prepare(`DELETE FROM myroom_photos WHERE id IN (${over})`)];
}
