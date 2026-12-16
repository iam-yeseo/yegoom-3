import type { PushSubscriptionInput } from '../shared/push';

// RFC 8291 (payload encryption) and RFC 8292 (VAPID). Only the push service
// receives the authorization header. The subscription URL itself is a secret.
export type WebPushSubscription = PushSubscriptionInput;
export interface VapidConfig { publicKey: string; privateKey: string; subject: string }

type Bytes = Uint8Array<ArrayBuffer>;
interface Receiver { subscription: WebPushSubscription; origin: string; secret: Bytes; raw: Bytes; key: CryptoKey }

const utf8 = new TextEncoder();
const ecdh = { name: 'ECDH', namedCurve: 'P-256' };
const maxPayload = 3993; // 4096 bytes including header, final delimiter and GCM tag.
const encode = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decode(value: string, size: number) {
  if (value.length !== Math.ceil(size * 4 / 3) || !/^[\w-]+$/.test(value)) return null;
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return encode(bytes) === value ? bytes : null;
}

/** Never POST to an arbitrary destination supplied by a client, even when
 * reading an existing subscription from storage. */
function pushEndpoint(endpoint: string): URL | null {
  if (endpoint.length > 4096 || /[\s\\#]/.test(endpoint)) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href !== endpoint) return null;
  const { hostname, pathname } = url;
  if (hostname === 'fcm.googleapis.com' && /^\/(?:fcm\/send|wp)\/[^/]+$/.test(pathname)) return url;
  if (hostname === 'updates.push.services.mozilla.com' && /^\/wpush\/v\d+\/[^/]+$/.test(pathname)) return url;
  if (hostname === 'web.push.apple.com' && pathname.length > 1) return url;
  if (/^[a-z0-9-]+\.notify\.windows\.com$/.test(hostname) && pathname === '/w/' && url.searchParams.get('token')) return url;
  return null;
}

async function parseSubscription(value: unknown): Promise<Receiver | null> {
  if (!value || typeof value !== 'object' || !('endpoint' in value) || !('keys' in value)) return null;
  const { endpoint, keys } = value;
  if (typeof endpoint !== 'string' || !keys || typeof keys !== 'object' || !('auth' in keys) || !('p256dh' in keys)) return null;
  const { auth, p256dh } = keys;
  if (typeof auth !== 'string' || typeof p256dh !== 'string') return null;
  const url = pushEndpoint(endpoint), secret = decode(auth, 16), raw = decode(p256dh, 65);
  if (!url || !secret || raw?.[0] !== 4) return null;
  // Importing also checks that the supplied point lies on P-256.
  const key = await crypto.subtle.importKey('raw', raw, ecdh, false, []).catch(() => null);
  if (!key) return null;
  return { subscription: { endpoint, keys: { auth, p256dh } }, origin: url.origin, secret, raw, key };
}

export async function validateSubscription(value: unknown): Promise<WebPushSubscription | null> {
  return (await parseSubscription(value))?.subscription ?? null;
}

function contact(value: string) {
  if (value.length > 512 || /\s/.test(value)) return false;
  if (/^mailto:[^@?#]+@[^@?#]+$/.test(value)) return true;
  try {
    if (!value.startsWith('https://')) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

async function authorization(origin: string, { publicKey, privateKey, subject }: VapidConfig) {
  const raw = decode(publicKey, 65);
  if (raw?.[0] !== 4 || !decode(privateKey, 32) || !contact(subject)) throw new Error('Invalid VAPID configuration');
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', x: encode(raw.slice(1, 33)), y: encode(raw.slice(33)), d: privateKey,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const header = encode(utf8.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = encode(utf8.encode(JSON.stringify({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const token = `${header}.${claims}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8.encode(token));
  return `vapid t=${token}.${encode(new Uint8Array(signature))}, k=${publicKey}`;
}

function derive(input: CryptoKey, salt: Bytes, info: Bytes, bits: number) {
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, input, bits);
}
const hkdf = (bytes: ArrayBuffer) => crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveBits']);

/** One aes128gcm record, with a fresh ephemeral ECDH key and salt per message.
 * The receiver key comes first in the key derivation context. */
async function encrypt(receiver: Receiver, payload: Uint8Array) {
  const sender = await crypto.subtle.generateKey(ecdh, false, ['deriveBits']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', sender.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: receiver.key }, sender.privateKey, 256);
  const info = new Uint8Array([...utf8.encode('WebPush: info\0'), ...receiver.raw, ...publicKey]);
  const input = await derive(await hkdf(shared), receiver.secret, info, 256);
  const material = await hkdf(input);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyBytes = await derive(material, salt, utf8.encode('Content-Encoding: aes128gcm\0'), 128);
  const iv = await derive(material, salt, utf8.encode('Content-Encoding: nonce\0'), 96);
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
  const record = new Uint8Array(payload.length + 1);
  record.set(payload);
  record[payload.length] = 2; // RFC 8188 final-record delimiter.
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, record);
  const body = new Uint8Array(21 + publicKey.length + ciphertext.byteLength);
  body.set(salt);
  new DataView(body.buffer).setUint32(16, 4096);
  body[20] = publicKey.length;
  body.set(publicKey, 21);
  body.set(new Uint8Array(ciphertext), 21 + publicKey.length);
  return body;
}

export async function sendWebPush(subscription: WebPushSubscription, message: string, ttl: number, config: VapidConfig): Promise<number> {
  const receiver = await parseSubscription(subscription);
  if (!receiver) throw new Error('Invalid Web Push subscription');
  if (!Number.isInteger(ttl) || ttl < 0 || ttl > 2_419_200) throw new Error('Invalid Web Push TTL');
  if (message.length > maxPayload) throw new Error('Web Push payload too large');
  const payload = utf8.encode(message);
  if (payload.length > maxPayload) throw new Error('Web Push payload too large');
  const auth = await authorization(receiver.origin, config);
  const body = await encrypt(receiver, payload);
  try {
    const response = await fetch(receiver.subscription.endpoint, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8_000), body,
      headers: { Authorization: auth, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl) },
    });
    void response.body?.cancel().catch(() => {});
    return response.status;
  } catch {
    // A fetch error can include the private endpoint URL. Never propagate it.
    throw new Error('Web Push request failed');
  }
}
