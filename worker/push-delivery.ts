import { notificationText, type NotificationPayload } from '../shared/notifications';
import { playWindow } from '../shared/balance';
import { toiletWindow } from '../shared/toilet';
import { completePushPreferences, isPushPreferences, pushCategory, type PushPreferences } from '../shared/push';
import { isCurrentTurn } from './push-turn';
import { pushConfig, type PushEnv } from './push';
import { sendWebPush, type VapidConfig } from './web-push';

const MINUTE = 60_000, DAY = 1440 * MINUTE;
const timeOfDay = (time: string) => (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE;

/** The first instant this delivery window closes. A retry must never cross
 * even a short quiet period that has already ended by the time it runs. */
function cutoff(preferences: PushPreferences, ms: number): number {
  if (!preferences.quietEnabled) return Infinity;
  const local = (ms + 9 * 60 * MINUTE) % DAY;
  const start = timeOfDay(preferences.quietStart), end = timeOfDay(preferences.quietEnd);
  const quiet = start < end ? local >= start && local < end : local >= start || local < end;
  return quiet ? ms : ms + (start - local + DAY) % DAY;
}

export function pushTtl(payload: NotificationPayload, atEvent: PushPreferences, current: PushPreferences, created: number, now: number): number {
  if (!Number.isFinite(created) || created > now || !isPushPreferences(atEvent) || !isPushPreferences(current)) return 0;
  const category = pushCategory(payload);
  if (!atEvent.categories[category] || !current.categories[category]) return 0;
  const expiry = created + (payload.kind === 'turn' ? 10 : 60) * MINUTE;
  let closes = Infinity;
  if ((payload.kind === 'vault' || payload.kind === 'quiz') && payload.event === 'open') closes = Date.parse(payload.closesAt);
  if (payload.kind === 'turn') {
    if (payload.game === 'toilet') closes = toiletWindow(created)?.endsAt ?? created;
    if (payload.game === 'yacht' || payload.game === 'bingo') {
      const window = playWindow(created);
      closes = window.closed ? created : Date.parse(window.changesAt);
    }
  }
  // The push service must stop storing a message before quiet hours, even
  // when the recipient's phone is offline as the window closes.
  const until = Math.min(expiry, closes, cutoff(atEvent, created), cutoff(current, now));
  return Math.max(0, Math.floor((until - now) / 1000));
}

interface Pending {
  id: number; subscription_id: number; attempts: number; notification_id: number;
  preferences_json: string; current_json: string; user_id: string; expires_at: number; active: number;
  endpoint: string; p256dh: string; auth: string;
  actor_id: string | null; actor: string | null; payload_json: string; created_at: string; reference: string;
}

async function deliver(db: D1Database, row: Pending, config: VapidConfig, send: typeof sendWebPush, clock: () => number) {
  const done = db.prepare('DELETE FROM push_queue WHERE id = ? AND attempts = ?').bind(row.id, row.attempts);
  const now = clock();
  if (!row.active || row.expires_at <= now || row.attempts > 3) return done;
  const payload: NotificationPayload = JSON.parse(row.payload_json);
  const [original, current] = [row.preferences_json, row.current_json].map(json => completePushPreferences(JSON.parse(json)) as PushPreferences) as [PushPreferences, PushPreferences];
  const created = Date.parse(row.created_at);
  const ttl = (at: number) => Math.min(pushTtl(payload, original, current, created, at), Math.floor((row.expires_at - at) / 1000));
  if (!(ttl(now) > 0)) return done;
  if (payload.kind === 'turn' && !await isCurrentTurn(db, row.user_id, payload.game, row.reference, new Date(now))) return done;
  const { title, body, link } = notificationText({ id: row.notification_id, payload, actorId: row.actor_id,
    createdAt: row.created_at, unread: true }, () => row.actor ?? '');
  const tag = payload.kind === 'turn' ? 'turn-' + pushCategory(payload) : 'notification-' + row.notification_id;
  const seconds = ttl(clock());
  if (!(seconds > 0)) return done;
  const status = await send({ endpoint: row.endpoint, keys: { auth: row.auth, p256dh: row.p256dh } },
    JSON.stringify({ title, body, link: link ?? '#/notifications', tag }), seconds, config).catch(() => 0);
  if (status === 404 || status === 410) {
    // A fresh registration always gets a different id.
    return db.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(row.subscription_id);
  }
  if (status >= 200 && status < 300) return done;
  const delay = (row.attempts === 1 ? 1 : 3) * MINUTE;
  const retryAt = clock() + delay;
  if ((!status || status === 408 || status === 429 || status >= 500) && row.attempts < 3 && ttl(retryAt) > 0) {
    return db.prepare('UPDATE push_queue SET ready_at = ? WHERE id = ? AND attempts = ?').bind(retryAt, row.id, row.attempts);
  }
  console.warn('Web push dropped', status);
  return done;
}

/** Atomic leases keep concurrent requests and cron from delivering the same
 * row. Bound concurrency and duration to leave room for the Worker response.
 * Deletion of a session, device or notification cascades to outstanding rows. */
export async function drainPushQueue(db: D1Database, config: VapidConfig, send = sendWebPush, clock = Date.now) {
  const start = clock();
  for (let batch = 0; batch < 3 && clock() - start < 18_000; batch++) {
    const now = clock();
    const { results: claimed } = await db.prepare(`UPDATE push_queue SET ready_at = ?, attempts = attempts + 1
      WHERE id IN (SELECT id FROM push_queue WHERE ready_at <= ? ORDER BY ready_at, id LIMIT 4)
      RETURNING id`).bind(now + 45_000, now).all<{ id: number }>();
    if (!claimed.length) break;
    const ids = claimed.map(item => item.id);
    const { results } = await db.prepare(`SELECT q.*, p.endpoint, p.p256dh, p.auth, s.user_id, s.expires_at, u.active,
      prefs.preferences_json AS current_json, n.actor_id, a.display_name AS actor, n.payload_json, n.created_at, n.reference
      FROM push_queue q JOIN push_subscriptions p ON p.id = q.subscription_id
        JOIN sessions s ON s.token_hash = p.session_hash JOIN users u ON u.id = s.user_id
        JOIN push_preferences prefs ON prefs.user_id = u.id JOIN notifications n ON n.id = q.notification_id
        LEFT JOIN users a ON a.id = n.actor_id
      WHERE q.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<Pending>();
    // An isolated lookup failure leaves only that row leased for a retry.
    const outcomes = await Promise.allSettled(results.map(row => deliver(db, row, config, send, clock)));
    const updates = outcomes.flatMap(outcome => outcome.status === 'fulfilled' ? [outcome.value] : []);
    if (updates.length < results.length) console.warn('Web push delivery deferred');
    if (updates.length) await db.batch(updates);
    if (claimed.length < 4) break;
  }
}

export async function dispatchPush(env: PushEnv & { DB: D1Database }) {
  const config = pushConfig(env);
  if (!config) return;
  try {
    // Most refreshes have nothing to send. Keep the idle path read-only.
    if (await env.DB.prepare('SELECT 1 FROM push_queue WHERE ready_at <= ? LIMIT 1').bind(Date.now()).first()) {
      await drainPushQueue(env.DB, config);
    }
  }
  catch { console.error('Unable to process the push queue'); }
}
