import { spawnSync } from 'node:child_process';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { parseEnv } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendWebPush, validateSubscription, type VapidConfig, type WebPushSubscription } from '../worker/web-push';

// The local CLI's temporary key pair stays in memory. No test contacts a push service.
function generate(subject: string): VapidConfig {
  const result = spawnSync(process.execPath, ['scripts/generate-vapid.mjs', subject], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('VAPID key generation failed');
  const vars = parseEnv(result.stdout);
  return { publicKey: vars.VAPID_PUBLIC_KEY!, privateKey: vars.VAPID_PRIVATE_KEY!, subject: vars.VAPID_SUBJECT! };
}
const config = generate('mailto:team@example.org');
const client = createECDH('prime256v1');
const subscription: WebPushSubscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/device-token',
  keys: { p256dh: client.generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') },
};
const post = vi.fn<typeof fetch>();
beforeEach(() => { vi.stubGlobal('fetch', post.mockReset().mockResolvedValue(new Response(null, { status: 201 }))); });
afterEach(() => { vi.unstubAllGlobals(); });

/** Act as the browser using Node's crypto API independent of the Worker's Web Crypto. */
function decrypt(body: Buffer) {
  expect(body.readUInt32BE(16)).toBe(4096);
  expect(body[20]).toBe(65);
  expect(body[21]).toBe(4);
  const salt = body.subarray(0, 16), serverKey = body.subarray(21, 86);
  const context = Buffer.concat([Buffer.from('WebPush: info\0'), client.getPublicKey(), serverKey]);
  const auth = Buffer.from(subscription.keys.auth, 'base64url');
  const input = Buffer.from(hkdfSync('sha256', client.computeSecret(serverKey), auth, context, 32));
  const key = Buffer.from(hkdfSync('sha256', input, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', input, salt, 'Content-Encoding: nonce\0', 12));
  const decipher = createDecipheriv('aes-128-gcm', key, nonce);
  decipher.setAuthTag(body.subarray(-16));
  const record = Buffer.concat([decipher.update(body.subarray(86, -16)), decipher.final()]);
  expect(record.at(-1)).toBe(2);
  return record.subarray(0, -1).toString();
}

describe('Web Push subscriptions', () => {
  it('accepts browser endpoints and stores only the endpoint and verified key material', async () => {
    for (const endpoint of [subscription.endpoint, 'https://fcm.googleapis.com/wp/abcdef',
      'https://updates.push.services.mozilla.com/wpush/v2/abcdef', 'https://web.push.apple.com/abcdef',
      'https://wns2-by3p.notify.windows.com/w/?token=abc%2Fdef']) {
      expect(await validateSubscription({ ...subscription, endpoint, expirationTime: null, userId: 'ignored' }))
        .toEqual({ ...subscription, endpoint });
    }
  });

  it('refuses unrelated hosts, credentials, custom ports, URL tricks and malformed keys', async () => {
    for (const endpoint of ['not a URL', 'http://web.push.apple.com/device', 'https://127.0.0.1/device',
      'https://fcm.googleapis.com.example.org/fcm/send/device', 'https://example.org@web.push.apple.com/device',
      'https://web.push.apple.com@example.org/device', 'https://web.push.apple.com:8080/device',
      'https://web.push.apple.com/device#other', 'https://web.push.apple.com/', 'https://fcm.googleapis.com/unrelated',
      'https://fake-notify.windows.com/w/?token=abc', 'https://web.push.apple.com/' + 'x'.repeat(4096)]) {
      expect(await validateSubscription({ ...subscription, endpoint })).toBeNull();
    }
    const offCurve = Buffer.alloc(65);
    offCurve[0] = 4;
    for (const keys of [null, {}, { ...subscription.keys, auth: 'x' }, { ...subscription.keys, auth: '!'.repeat(22) },
      { ...subscription.keys, p256dh: client.getPublicKey('hex', 'compressed') },
      { ...subscription.keys, p256dh: offCurve.toString('base64url') }]) {
      expect(await validateSubscription({ ...subscription, keys })).toBeNull();
    }
    await expect(sendWebPush({ ...subscription, endpoint: 'https://example.org' }, 'hello', 1, config)).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('Web Push delivery', () => {
  it('signs the service origin and contact using the generated VAPID pair, and encrypts a fresh record for each request', async () => {
    const message = JSON.stringify({ title: '야추다이스 내 차례예요', link: '#/play/yacht' });
    const now = Math.floor(Date.now() / 1000);
    expect(await sendWebPush(subscription, message, 60, config)).toBe(201);
    const [endpoint, request] = post.mock.calls[0]!;
    expect(endpoint).toBe(subscription.endpoint);
    expect(request).toMatchObject({ method: 'POST', redirect: 'manual', signal: expect.any(AbortSignal) });
    const headers = new Headers(request!.headers);
    expect(headers.get('TTL')).toBe('60');
    expect(headers.get('Content-Type')).toBe('application/octet-stream');
    expect(headers.get('Content-Encoding')).toBe('aes128gcm');
    const [, token, key] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(headers.get('Authorization')!)!;
    expect(key).toBe(config.publicKey);
    const [head, claims, signature] = token!.split('.');
    const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());
    expect(decode(head!)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(decode(claims!)).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'mailto:team@example.org' });
    expect(decode(claims!).exp).toBeGreaterThan(now);
    expect(decode(claims!).exp).toBeLessThanOrEqual(now + 86_400);
    const raw = Buffer.from(key!, 'base64url');
    const verifier = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256',
      x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: verifier, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))).toBe(true);
    const first = Buffer.from(request!.body as Uint8Array);
    expect(decrypt(first)).toBe(message);
    expect(first.subarray(21, 86)).not.toEqual(raw);
    await sendWebPush(subscription, message, 60, config);
    const next = Buffer.from(post.mock.calls[1]![1]!.body as Uint8Array);
    expect(decrypt(next)).toBe(message);
    expect(first.subarray(0, 16)).not.toEqual(next.subarray(0, 16));
    expect(first.subarray(21, 86)).not.toEqual(next.subarray(21, 86));
  });

  it('bounds TTL and encoded payload size before sending', async () => {
    for (const ttl of [-1, 1.5, NaN, 2_419_201]) await expect(sendWebPush(subscription, 'test', ttl, config)).rejects.toThrow();
    await expect(sendWebPush(subscription, 'hi', 1, { ...config, subject: 'invalid' })).rejects.toThrow();
    const full = '가'.repeat(1331);
    await expect(sendWebPush(subscription, full + '!', 1, config)).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
    await sendWebPush(subscription, full, 0, { ...config, subject: 'https://example.org/contact' });
    const bytes = Buffer.from(post.mock.calls[0]![1]!.body as Uint8Array);
    expect(bytes.length).toBe(4096);
    expect(decrypt(bytes)).toBe(full);
  });

  it('returns service statuses without following redirects or leaking private addresses in errors', async () => {
    for (const status of [307, 404, 410, 429, 503]) {
      post.mockResolvedValueOnce(new Response(null, { status, headers: { Location: 'https://example.org/' } }));
      expect(await sendWebPush(subscription, 'hello', 90, config)).toBe(status);
    }
    expect(post).toHaveBeenCalledTimes(5);
    post.mockRejectedValueOnce(new Error(subscription.endpoint));
    await expect(sendWebPush(subscription, 'hello', 90, config)).rejects.toThrow(/^Web Push request failed$/);
  });
});
