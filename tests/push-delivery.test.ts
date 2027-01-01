import { createECDH, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { DEFAULT_PUSH_PREFERENCES as defaults, isPushPreferences, type PushPreferences } from '../shared/push';
import { isToastWorthy, type NotificationPayload } from '../shared/notifications';
import { hashToken } from '../worker/crypto';
import worker, { type Env } from '../worker';
import { notify, readNotificationSummary } from '../worker/notifications';
import { pushSettings } from '../worker/push';
import { drainPushQueue, pushTtl } from '../worker/push-delivery';
import { sendWebPush } from '../worker/web-push';
import { yachtRoute } from '../worker/yacht';
import type { YachtResponse } from '../shared/yacht';
import { seedPushDatabase } from './push-database';

vi.mock('../worker/web-push', async original => ({
  ...await original<typeof import('../worker/web-push')>(), sendWebPush: vi.fn(),
}));

const turn = { kind: 'turn', game: 'yacht' } as const;
const at = (time: string) => Date.parse('2026-12-16T' + time + '+09:00');
const instant = at('14:00:00');
const prefs = { ...defaults, categories: { ...defaults.categories, rewards: true, admin: true } };
const stamp = { kind: 'rank', period: 'week', place: 1, gold: 50 } as const;
describe('Korean quiet hours', () => {
  it('excludes the start, resumes for new events at the end, and never sends an overnight backlog', () => {
    const remaining = (event: string, time = event) => pushTtl(turn, defaults, defaults, at(event), at(time));
    expect(remaining('22:59:35')).toBe(25);
    expect(remaining('22:59:35', '23:00:00')).toBe(0);
    expect(remaining('23:00:00')).toBe(0);
    expect(remaining('00:00:00')).toBe(0);
    expect(remaining('07:59:59', '08:00:00')).toBe(0);
    expect(remaining('08:00:00')).toBe(600);
    expect(remaining('08:00:00', '08:10:00')).toBe(0);
  });
  it('honors daytime and disabled windows and both snapshots even if a short window ends between retries', () => {
    const day = { ...defaults, quietStart: '14:01', quietEnd: '14:02' };
    const off = { ...day, quietEnabled: false };
    expect(pushTtl(turn, day, day, instant, instant)).toBe(60);
    expect(pushTtl(turn, day, day, instant, instant + 120_000)).toBe(0);
    expect(pushTtl(turn, off, day, instant, instant + 60_000)).toBe(0);
    expect(pushTtl(turn, day, off, instant + 60_000, instant + 60_000)).toBe(0);
    expect(pushTtl(turn, off, off, instant + 60_000, instant + 60_000)).toBe(600);
    expect(pushTtl(turn, off, off, at('23:49:30'), at('23:49:30'))).toBe(30);
    expect(pushTtl(turn, off, off, at('23:50:00'), at('23:50:00'))).toBe(0);
    expect(pushTtl(stamp, defaults, prefs, instant, instant)).toBe(0);
    expect(pushTtl(stamp, prefs, defaults, instant, instant)).toBe(0);
    expect(isPushPreferences({ ...day, quietStart: '24:00' })).toBe(false);
    expect(isPushPreferences({ ...day, quietStart: '14:02' })).toBe(false);
    expect(isPushPreferences({ ...day, categories: { ...defaults.categories, yacht: 1 } })).toBe(false);
  });
});

const local = createLocalD1();
let db: D1Database;
const credentials = { publicKey: 'test-public', privateKey: 'test-private', subject: 'mailto:owner@example.com' };
const tokens = { min: 'a'.repeat(64), other: 'b'.repeat(64), siwon: 'c'.repeat(64), admin: 'd'.repeat(64) };
type Device = keyof typeof tokens;
const owner = (device: Device) => device === 'other' ? 'min' : device;
function deviceSubscription(id: string) {
  const key = createECDH('prime256v1');
  return { endpoint: 'https://web.push.apple.com/' + id, keys: {
    p256dh: key.generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url'),
  } };
}
const register = async (device: Device, preferences: PushPreferences = prefs) => {
  const hash = await hashToken(tokens[device]);
  const settings = (action: 'settings' | 'subscribe', input: Record<string, unknown>) =>
    pushSettings(db, owner(device), hash, credentials, action, input, new Date(instant));
  await settings('settings', { preferences });
  await settings('subscribe', { subscription: deviceSubscription(device) });
};
const enqueue = (reference: string, payload: Extract<NotificationPayload, { kind: 'rank' | 'admin' | 'turn' | 'stock' }> = stamp, userId: string | null = 'min', time = instant) =>
  notify(db, { kind: payload.kind === 'turn' ? 'game' : payload.kind, audience: userId ? 'user' : 'all',
    userId, payload, reference, createdAt: new Date(time).toISOString() }).run();
const send = vi.mocked(sendWebPush);
const drain = (time = instant) => drainPushQueue(db, credentials, send, () => time);
const pending = () => db.prepare('SELECT COUNT(*) AS n FROM push_queue').first('n');
beforeAll(async () => {
  db = await local.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
});
afterAll(() => local.dispose());
beforeEach(async () => {
  send.mockReset().mockResolvedValue(201);
  await db.batch(['sessions', 'notifications', 'push_preferences'].map(t => db.prepare('DELETE FROM ' + t)));
  for (const [device, token] of Object.entries(tokens)) {
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').bind(await hashToken(token), owner(device as Device),
      Math.max(Date.now(), instant) + 86_400_000, instant - 1).run();
  }
});

async function request(path: string, device: Device, input?: object, expected = owner(device), configured = true) {
  const origin = 'https://example.test', jobs: Promise<unknown>[] = [];
  const env = { DB: db, ...(configured ? { VAPID_PUBLIC_KEY: credentials.publicKey,
    VAPID_PRIVATE_KEY: credentials.privateKey, VAPID_SUBJECT: credentials.subject } : {}) } as Env;
  const r = await worker.fetch(new Request(origin + '/api/' + path, { method: input ? 'POST' : 'GET',
    headers: { Cookie: 'yegoom_session=' + tokens[device], Origin: origin, 'Content-Type': 'application/json', 'X-Expected-User-Id': expected },
    body: input && JSON.stringify(input) }), env, { waitUntil: (job: Promise<unknown>) => jobs.push(job) } as unknown as ExecutionContext);
  await Promise.all(jobs);
  return { status: r.status, data: await r.json() };
}

describe('push subscriptions and queued delivery', () => {
  it('notifies the snack customer through game results and reveals no scores', async () => {
    await register('min', { ...defaults, categories: { ...defaults.categories, results: true } });
    await register('siwon', defaults);
    const created = new Date(at('21:00:00'));
    for (const userId of ['min', 'siwon']) {
      await notify(db, { kind: 'game', audience: 'user', userId, payload: { kind: 'snack', roundDate: '2026-12-16' },
        reference: 'notification:snack:2026-12-16:' + userId, createdAt: created.toISOString() }).run();
    }
    const { recent } = (await readNotificationSummary(db, 'min', created)).notifications;
    expect(recent).toHaveLength(1);
    expect(isToastWorthy(recent[0]!, 'min', created.getTime())).toBe(true);
    await drain(created.getTime());
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].endpoint).toBe('https://web.push.apple.com/min');
    expect(JSON.parse(send.mock.calls[0]![1])).toMatchObject({ title: '예기요 · 문 앞에 야식이 도착했어요', body: '배달 봉투를 열어 보세요.', link: '#/play/snack' });
  });

  it('picks up the next Yacht player directly from a scoring write and retries only the failed send', async () => {
    await register('siwon', defaults);
    await register('min', defaults);
    const actor = { id: 'min', role: 'player' as const };
    const now = new Date(instant);
    let version = (await yachtRoute(db, actor, undefined, 'GET', undefined, now) as YachtResponse).yacht.version;
    for (const action of ['start', 'roll', 'score']) {
      version = (await yachtRoute(db, actor, action, 'POST', { version, category: 'choice' }, now) as YachtResponse).yacht.version;
    }
    send.mockResolvedValueOnce(429);
    await drain();
    await drain(instant + 59_999);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].endpoint).toBe('https://web.push.apple.com/siwon');
    expect(JSON.parse(send.mock.calls[0]![1])).toMatchObject({ tag: 'turn-yacht', link: '#/play/yacht' });
    await drain(instant + 60_000);
    expect(send.mock.calls.map(call => call[2])).toEqual([600, 540]);
    expect(await pending()).toBe(0);
  });

  it('does not transfer queued private news when a browser is registered to another account', async () => {
    const subscription = deviceSubscription('shared');
    await request('push/subscribe', 'min', { subscription });
    await enqueue('old account');
    expect(await pending()).toBe(1);
    await request('push/subscribe', 'siwon', { subscription });
    expect(await pending()).toBe(0);
    expect((await request('push', 'min')).data).toMatchObject({ subscribed: false });
    expect((await request('push', 'siwon')).data).toMatchObject({ subscribed: true });
  });

  it('requires the active account and a real subscription, keeps secrets private and detaches on logout', async () => {
    const subscription = deviceSubscription('min');
    expect((await request('push', 'min', undefined, 'min', false)).data).toEqual({ publicKey: null, subscribed: false, preferences: defaults });
    expect((await request('push/subscribe', 'min', { subscription }, 'min', false)).status).toBe(503);
    expect((await request('push/subscribe', 'min', { subscription }, 'siwon')).status).toBe(409);
    expect((await request('push/subscribe', 'min', { subscription: { ...subscription, endpoint: 'https://example.test/test' } })).status).toBe(400);
    expect((await request('push/settings', 'min', { preferences: {} })).status).toBe(400);
    const settings = { ...prefs, quietEnabled: false };
    await request('push/settings', 'min', { preferences: settings });
    expect((await request('push/subscribe', 'min', { subscription })).data).toEqual({ preferences: settings, publicKey: 'test-public', subscribed: true });
    expect((await request('push', 'other')).data).toEqual({ preferences: settings, publicKey: 'test-public', subscribed: false });
    await request('push/subscribe', 'min', { subscription });
    await request('admin/posts', 'admin', { id: 'post-news-1', title: '새 소식', summary: '내용', lines: [], at: null, pinned: false, push: true });
    expect(send).toHaveBeenCalledOnce();
    expect(JSON.parse(send.mock.calls[0]![1])).toMatchObject({ title: '새 소식', link: '#/notifications/notices' });
    await enqueue('on logout');
    expect(await pending()).toBe(1);
    await request('auth/logout', 'min', {});
    expect(await pending()).toBe(0);
    expect((await request('push', 'min')).status).toBe(401);
  });
  it('never backfills old events, fans out to the right devices once, and does not change the inbox', async () => {
    await enqueue('before opt-in');
    for (const device of ['min', 'other', 'siwon'] as const) await register(device);
    await enqueue('private');
    await enqueue('private');
    await enqueue('global', { kind: 'admin', title: '모두', body: '소식' }, null);
    expect(await pending()).toBe(5);
    await Promise.all([drain(), drain()]);
    expect(send).toHaveBeenCalledTimes(5);
    expect(send.mock.calls.filter(([s]) => s.endpoint.endsWith('/siwon'))).toHaveLength(1);
    expect(await pending()).toBe(0);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM notifications').first('n')).toBe(3);
  });
  it('drops muted events, stale turns, expired sessions and retries that cross quiet hours', async () => {
    await register('min');
    await enqueue('muted', { kind: 'stock', event: 'whale', ticker: 'YEGM', name: '예굼', detail: '뉴스' });
    await enqueue('stale turn', turn);
    await drain();
    await enqueue('quiet', stamp, 'min', at('07:59:00'));
    await drain(at('08:00:00'));
    await enqueue('delayed', stamp, 'min', at('22:59:00'));
    await drain(at('23:00:00'));
    await enqueue('expired');
    await db.prepare('UPDATE sessions SET expires_at = ? WHERE user_id = ?').bind(instant, 'min').run();
    await drain();
    expect(send).not.toHaveBeenCalled();
    expect(await pending()).toBe(0);
  });
  it('rechecks settings on retry, unregisters gone endpoints, and clears pending sends on explicit disable', async () => {
    await register('min');
    await enqueue('retry');
    send.mockResolvedValueOnce(503);
    await drain();
    expect(await pending()).toBe(1);
    await request('push/settings', 'min', { preferences: defaults });
    await drain(instant + 60_000);
    expect(send).toHaveBeenCalledOnce();
    await request('push/settings', 'min', { preferences: prefs });
    await enqueue('gone');
    send.mockResolvedValueOnce(410);
    await drain();
    expect((await request('push', 'min')).data).toMatchObject({ subscribed: false });
    await register('min');
    await enqueue('disable');
    await request('push/unsubscribe', 'min', {});
    expect(await pending()).toBe(0);
  });
});
