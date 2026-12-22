import { hashToken, randomToken } from './crypto';

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');

/** HMAC of the cookie value. Shares the Worker's one random secret with the stock
 * market, whose messages all start with "stock|", so neither can stand in for the other. */
async function signature(secret: string, token: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode('escape-guest|' + token)));
}
function same(a: string, b: string) {
  let mismatch = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export interface Guest { owner: string; /** New cookie value to send, if any. */ issue?: string }

/** The browser behind a public request, or null when it must first be given a cookie.
 * Only cookies this server signed can own a save, so nobody can invent players. An
 * unsigned cookie from before signing is upgraded once if it already has a game here.
 * Without a secret (a bare local Worker) any well-formed cookie is accepted. */
export async function readGuest(db: D1Database, cookies: string | null, secret: string | undefined): Promise<Guest | null> {
  const [, token, mark = ''] = /(?:^|;\s*)escape_guest=([a-f0-9]{64})(?:\.([a-f0-9]{64}))?(?:;|$)/.exec(cookies ?? '') ?? [];
  if (!token) return null;
  const owner = await hashToken(token);
  if (!secret) return { owner };
  const expected = await signature(secret, token);
  if (same(mark, expected)) return { owner };
  const known = await db.prepare(`SELECT 1 FROM escape_runs WHERE audience = 'public' AND owner = ?1
    UNION ALL SELECT 1 FROM escape_episode_runs WHERE audience = 'public' AND owner = ?1
    UNION ALL SELECT 1 FROM escape_bests WHERE audience = 'public' AND owner = ?1
    UNION ALL SELECT 1 FROM escape_episode_bests WHERE audience = 'public' AND owner = ?1 LIMIT 1`).bind(owner).first();
  return known ? { owner, issue: token + '.' + expected } : null;
}
export async function newGuest(secret: string | undefined): Promise<Guest> {
  const token = randomToken();
  return { owner: await hashToken(token), issue: secret ? token + '.' + await signature(secret, token) : token };
}

export const GUEST_START_LIMIT = { starts: 100, windowMs: 60 * 60_000 } as const;
/** An IPv6 customer owns a whole /64, so count that rather than one of its addresses. */
export function network(ip: string) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::').map(part => part ? part.split(':') : []) as [string[], string[]?];
  const groups = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return groups.slice(0, 4).map(group => group.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
/** Counts one new public save. Generous, because a school or a carrier shares one address. */
export async function allowGuestStart(db: D1Database, ip: string, now: number): Promise<boolean> {
  const row = await db.prepare(`INSERT INTO login_attempts (bucket, attempts, expires_at) VALUES (?1, 1, ?2)
    ON CONFLICT(bucket) DO UPDATE SET attempts = CASE WHEN expires_at <= ?3 THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ?3 THEN excluded.expires_at ELSE expires_at END
    WHERE expires_at <= ?3 OR attempts < ?4 RETURNING attempts`)
    .bind(await hashToken('escape-start:' + network(ip)), now + GUEST_START_LIMIT.windowMs, now, GUEST_START_LIMIT.starts).first();
  return row !== null;
}
