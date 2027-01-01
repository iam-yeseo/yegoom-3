import { HIDDEN_LISTED_DAYS, isReportReason, type Report, type ReportAction, type ReportKind, type ReportReason } from '../shared/reports';
import { ADMIN_GRANT_SQL, grantBindings, requireAdminGrant, type AdminGrant } from './admin-grant';
import { auditRow } from './console';
import { RoomError } from './myroom';

const NEXT_VERSION = '(SELECT COALESCE(MAX(version), 0) + 1 FROM chat_messages)';
/** Each kind: what was written and by whom. A note is there while its words are. */
const ITEMS = `SELECT 'chat' AS kind, m.id, m.user_id, m.text, m.photo_until IS NOT NULL AS photo, m.hidden_at, 1 AS here FROM chat_messages m
  UNION ALL SELECT 'guestbook', g.id, a.user_id, g.message, 0, g.hidden_at, g.message IS NOT NULL FROM myroom_guestbook g JOIN myroom_addresses a ON a.room_id = g.author_room_id`;

/** Told once by each person. Nobody reports what they wrote themselves, or what cannot be seen. */
export async function tellOperators(db: D1Database, user: { id: string }, kind: ReportKind, id: number, input: Record<string, unknown>, now: number): Promise<{ ok: true }> {
  if (!isReportReason(input.reason)) throw new RoomError(400, 'INVALID_REPORT', '어떤 점이 걱정되는지 골라 주세요.');
  const item = await db.prepare(`SELECT user_id, hidden_at, here FROM (${ITEMS}) WHERE kind = ? AND id = ?`).bind(kind, id).first<{ user_id: string; hidden_at: number | null; here: number }>();
  if (!item || !item.here || item.hidden_at !== null || item.user_id === user.id) throw new RoomError(404, 'REPORT_NOT_FOUND', '이미 사라진 글이에요.');
  await db.prepare('INSERT OR IGNORE INTO reports (kind, item_id, user_id, reason, created_at) VALUES (?, ?, ?, ?, ?)').bind(kind, id, user.id, input.reason, now).run();
  return { ok: true };
}

/** What waits for an operator, the longest wait first, then what was hidden lately. */
export async function readReports(db: D1Database, now: number): Promise<Report[]> {
  const { results } = await db.prepare(`SELECT i.kind, i.id, u.display_name AS name, i.text, i.photo, i.hidden_at AS hiddenAt, COUNT(*) AS people, MIN(r.created_at) AS firstAt, json_group_array(DISTINCT r.reason) AS reasons
    FROM reports r JOIN (${ITEMS}) i ON i.kind = r.kind AND i.id = r.item_id JOIN users u ON u.id = i.user_id
    WHERE i.here AND CASE WHEN i.hidden_at IS NULL THEN r.settled_at IS NULL ELSE i.hidden_at > ? END
    GROUP BY i.kind, i.id ORDER BY i.hidden_at IS NOT NULL, i.hidden_at DESC, firstAt, i.id LIMIT 100`).bind(now - HIDDEN_LISTED_DAYS * 86_400_000)
    .all<Omit<Report, 'reasons' | 'photo'> & { reasons: string; photo: number }>();
  return results.map(row => ({ ...row, photo: !!row.photo, reasons: JSON.parse(row.reasons) as ReportReason[] }));
}

/** Hides what was told about, leaves it, or shows it again. The words stay in the database either way. */
export async function settleReport(db: D1Database, admin: AdminGrant, kind: ReportKind, id: number, input: Record<string, unknown>, now: number): Promise<Report[]> {
  const action = input.action as ReportAction;
  if (!['hide', 'keep', 'show'].includes(action)) throw new RoomError(400, 'INVALID_SETTING', '글을 어떻게 할지 골라 주세요.');
  await requireAdminGrant(db, admin);
  const table = kind === 'chat' ? 'chat_messages' : 'myroom_guestbook';
  const item = await db.prepare(`SELECT i.hidden_at, u.display_name AS name FROM (${ITEMS}) i JOIN users u ON u.id = i.user_id WHERE i.kind = ? AND i.id = ?`).bind(kind, id).first<{ hidden_at: number | null; name: string }>();
  if (!item) throw new RoomError(404, 'REPORT_NOT_FOUND', '이미 사라진 글이에요.');
  if (action === 'keep' || (action === 'hide') === (item.hidden_at !== null)) {
    await db.prepare(`UPDATE reports SET settled_at = ? WHERE kind = ? AND item_id = ? AND settled_at IS NULL AND ${ADMIN_GRANT_SQL}`).bind(now, kind, id, ...grantBindings(admin)).run();
    return readReports(db, now);
  }
  const change = crypto.randomUUID(), done = 'EXISTS (SELECT 1 FROM admin_changes WHERE id = ?)';
  // Every screen in the room asks by version, so the message and each answer that quotes it count as changed.
  const answers = kind === 'chat' ? (await db.prepare('SELECT id FROM chat_messages WHERE id = ?1 OR reply_to = ?1 ORDER BY id LIMIT 60').bind(id).all<{ id: number }>()).results : [];
  await db.batch([
    auditRow(db, admin, { id: change, target: `report:${kind}`, before: { name: item.name, hidden: action === 'show' }, after: { name: item.name, hidden: action === 'hide' }, note: '', now }),
    db.prepare(`UPDATE ${table} SET hidden_at = ? WHERE id = ? AND ${done}`).bind(action === 'hide' ? now : null, id, change),
    ...answers.map(answer => db.prepare(`UPDATE chat_messages SET version = ${NEXT_VERSION} WHERE id = ? AND ${done}`).bind(answer.id, change)),
    db.prepare(`UPDATE reports SET settled_at = ? WHERE kind = ? AND item_id = ? AND settled_at IS NULL AND ${done}`).bind(now, kind, id, change),
  ]);
  return readReports(db, now);
}
