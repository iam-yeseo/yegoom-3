import { completePushPreferences, DEFAULT_PUSH_PREFERENCES, isPushPreferences, type PushPreferences, type PushSettingsResponse } from '../shared/push';
import { NotificationError } from './notifications';
import { validateSubscription, type VapidConfig } from './web-push';

export interface PushEnv {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}
export function pushConfig(env: PushEnv): VapidConfig | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export function pushAction(path: string) {
  switch (path) {
    case '/api/push': return 'read';
    case '/api/push/settings': return 'settings';
    case '/api/push/subscribe': return 'subscribe';
    case '/api/push/unsubscribe': return 'unsubscribe';
  }
}

export async function pushSettings(db: D1Database, userId: string, session: string, config: VapidConfig | null,
  action: NonNullable<ReturnType<typeof pushAction>>, input: Record<string, unknown>, now: Date): Promise<PushSettingsResponse> {
  const live = 'SELECT 1 FROM sessions WHERE token_hash = ? AND user_id = ? AND expires_at > ?';
  const account = [session, userId, now.getTime()] as const;
  const writes: D1PreparedStatement[] = [];
  if (action === 'settings') {
    const preferences = completePushPreferences(input.preferences);
    if (!isPushPreferences(preferences)) {
      throw new NotificationError(400, 'INVALID_PUSH_SETTINGS', '알림 종류와 방해 금지 시작·종료 시간을 확인해 주세요.');
    }
    writes.push(db.prepare(`INSERT INTO push_preferences (user_id, preferences_json) SELECT ?, ? WHERE EXISTS (${live})
      ON CONFLICT(user_id) DO UPDATE SET preferences_json = excluded.preferences_json`)
      .bind(userId, JSON.stringify(preferences), ...account));
  } else if (action === 'subscribe') {
    if (!config) throw new NotificationError(503, 'PUSH_UNAVAILABLE', '아직 푸시 알림을 준비 중이에요.');
    const subscription = await validateSubscription(input.subscription);
    if (!subscription) throw new NotificationError(400, 'INVALID_SUBSCRIPTION', '이 기기의 알림 정보를 확인하지 못했어요.');
    const { endpoint, keys: { auth, p256dh } } = subscription;
    // Reassigning a browser to a new login must also discard the old login's queue.
    // Identical retries keep the current id and any pending notifications.
    writes.push(
      db.prepare(`INSERT OR IGNORE INTO push_preferences (user_id, preferences_json)
        SELECT ?, ? WHERE EXISTS (${live})`).bind(userId, JSON.stringify(DEFAULT_PUSH_PREFERENCES), ...account),
      db.prepare(`DELETE FROM push_subscriptions WHERE EXISTS (${live}) AND
        ((session_hash = ? AND (endpoint != ? OR p256dh != ? OR auth != ?))
          OR (session_hash != ? AND endpoint = ? AND p256dh = ? AND auth = ?))`)
        .bind(...account, session, endpoint, p256dh, auth, session, endpoint, p256dh, auth),
      db.prepare(`INSERT OR IGNORE INTO push_subscriptions (session_hash, endpoint, p256dh, auth)
        SELECT ?, ?, ?, ? WHERE EXISTS (${live})`).bind(session, endpoint, p256dh, auth, ...account),
    );
  } else if (action === 'unsubscribe') {
    writes.push(db.prepare('DELETE FROM push_subscriptions WHERE session_hash = ?').bind(session));
  }
  // Never return an endpoint, encryption secret, or another device's registration.
  const results = await db.batch([...writes, db.prepare(`SELECT prefs.preferences_json,
      EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.session_hash = s.token_hash) AS subscribed
    FROM sessions s LEFT JOIN push_preferences prefs ON prefs.user_id = s.user_id
    WHERE s.token_hash = ? AND s.user_id = ? AND s.expires_at > ?`).bind(...account)]);
  const row = results.at(-1)!.results[0] as { preferences_json: string | null; subscribed: number } | undefined;
  if (!row) throw new NotificationError(401, 'UNAUTHENTICATED', '다시 로그인해 주세요.');
  if (action === 'subscribe' && !row.subscribed) throw new NotificationError(409, 'PUSH_CONFLICT', '이 기기의 알림 권한을 다시 확인해 주세요.');
  return { preferences: row.preferences_json ? completePushPreferences(JSON.parse(row.preferences_json)) as PushPreferences : DEFAULT_PUSH_PREFERENCES,
    publicKey: config?.publicKey ?? null, subscribed: !!row.subscribed };
}
