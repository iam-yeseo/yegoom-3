import type { AdminGrant } from './admin-grant';
import { requireAdminGrant } from './admin-grant';
import { auditRow } from './console';
import { NotificationError, notify } from './notifications';
import { EVENTS, eventEffect, eventReminder } from '../shared/events';
import { POST_RULES, eventPosts, readPost, type OpsPost, type Post } from '../shared/posts';

interface Row { id: string; title: string; summary: string; lines_json: string; at: number; pinned: number; push: number; by: string }
const view = (row: Row): Post => ({ id: row.id, title: row.title, summary: row.summary, lines: JSON.parse(row.lines_json) as string[], at: row.at, pinned: row.pinned === 1 });

/** What a reader gets with the bootstrap: the newest posts, every pinned one, and those of the events. */
export async function readPosts(db: D1Database, now: number): Promise<Post[]> {
  const rows = (await db.prepare(`SELECT * FROM (SELECT * FROM posts WHERE deleted_at IS NULL AND at <= ?1 ORDER BY at DESC LIMIT ?2)
    UNION SELECT * FROM posts WHERE deleted_at IS NULL AND at <= ?1 AND pinned = 1`).bind(now, POST_RULES.shown).all<Row>()).results;
  return [...rows.map(view), ...eventPosts(now)];
}
/** Of the ids a reader says they opened, those of posts that exist. */
export async function knownPosts(db: D1Database, ids: readonly string[], now: number): Promise<string[]> {
  if (!ids.length) return [];
  const events = new Set(eventPosts(now).map(post => post.id));
  const rows = (await db.prepare('SELECT id FROM posts WHERE at <= ? AND id IN (SELECT value FROM json_each(?))').bind(now, JSON.stringify(ids)).all<{ id: string }>()).results.map(row => row.id);
  return [...rows, ...ids.filter(id => events.has(id))];
}
async function listPosts(db: D1Database): Promise<{ posts: OpsPost[] }> {
  const rows = (await db.prepare(`SELECT p.*, u.display_name AS by FROM posts p JOIN users u ON u.id = p.created_by
    WHERE p.deleted_at IS NULL ORDER BY p.at DESC LIMIT ?`).bind(POST_RULES.listed).all<Row>()).results;
  return { posts: rows.map(row => ({ ...view(row), push: row.push === 1, by: row.by })) };
}
/** The notifications of posts that have just appeared. The reference is UNIQUE, so each is sent once, and never again after an edit. */
const pushDue = (db: D1Database, now: number) => db.prepare(`INSERT OR IGNORE INTO notifications (kind, audience, payload_json, created_at, reference)
  SELECT 'admin', 'all', json_object('kind', 'admin', 'title', title, 'body', summary, 'post', id), ?1, 'post:' || id
  FROM posts WHERE deleted_at IS NULL AND push = 1 AND at <= ?2 AND at > ?3`).bind(new Date(now).toISOString(), now, now - POST_RULES.pushLateMs);

/** Every ten minutes: what has come due since, and the word that an event is about to end. */
export async function advancePosts(db: D1Database, now: number): Promise<void> {
  const ending = EVENTS.list.flatMap(event => { const reminder = eventReminder(event); return reminder && reminder.at <= now && now < event.until && now < reminder.at + POST_RULES.pushLateMs ? [{ event, reminder }] : []; });
  await db.batch([pushDue(db, now), ...ending.map(({ event, reminder }) => notify(db, { kind: 'admin', audience: 'all', createdAt: new Date(now).toISOString(),
    reference: `event:ends:${event.id}`, payload: { kind: 'admin', title: reminder.title, body: eventEffect(event) } }))]);
}

/** `GET`, `POST /api/admin/posts` and `DELETE /api/admin/posts/:id`. A post with an id that exists is changed, otherwise it is written. */
export async function postsRoute(db: D1Database, admin: AdminGrant, id: string, method: string, input: (method: string) => Promise<Record<string, unknown>>): Promise<{ posts: OpsPost[] }> {
  if (method === 'GET' && !id) return listPosts(db);
  const sent = await input(id ? 'DELETE' : 'POST'), now = Date.now(), target = id || (typeof sent.id === 'string' ? sent.id : '');
  if (!/^post-[\w-]{6,80}$/.test(target)) throw new NotificationError(400, 'INVALID_POST', '공지를 다시 확인해 주세요.');
  const old = await db.prepare("SELECT p.*, '' AS by FROM posts p WHERE id = ?").bind(target).first<Row & { deleted_at: string | null }>();
  const change = crypto.randomUUID(), saved = 'EXISTS (SELECT 1 FROM admin_changes WHERE id = ?)';
  let writes: D1PreparedStatement[];
  if (id) {
    if (!old || old.deleted_at) return listPosts(db);
    writes = [auditRow(db, admin, { id: change, target: `post:${target}`, before: { title: old.title }, after: { title: old.title, deleted: true }, now }),
      db.prepare(`UPDATE posts SET deleted_at = ? WHERE id = ? AND ${saved}`).bind(new Date(now).toISOString(), target, change)];
  } else {
    const read = readPost(sent, now);
    if ('problem' in read) throw new NotificationError(400, 'INVALID_POST', read.problem);
    const { post } = read;
    if (old?.deleted_at) throw new NotificationError(409, 'POST_DELETED', '이미 지운 공지예요. 새로 써 주세요.');
    // Words may be put right later; when it appeared may not change any more.
    if (old && old.at <= now) post.at = old.at;
    else if (post.at < now) post.at = now;
    const facts = { title: post.title, at: new Date(post.at).toISOString(), pinned: post.pinned, push: post.push };
    writes = [auditRow(db, admin, { id: change, target: `post:${target}`, now, after: facts,
      before: old ? { title: old.title, at: new Date(old.at).toISOString(), pinned: old.pinned === 1, push: old.push === 1 } : {} }),
      db.prepare(`INSERT INTO posts (id, title, summary, lines_json, at, pinned, push, created_by) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${saved}
        ON CONFLICT (id) DO UPDATE SET title = excluded.title, summary = excluded.summary, lines_json = excluded.lines_json, at = excluded.at, pinned = excluded.pinned, push = excluded.push`)
        .bind(target, post.title, post.summary, JSON.stringify(post.lines), post.at, Number(post.pinned), Number(post.push), admin.id, change),
      pushDue(db, now)];
  }
  const results = await db.batch(writes);
  if (!results[0]!.meta.changes) await requireAdminGrant(db, admin);
  return listPosts(db);
}
