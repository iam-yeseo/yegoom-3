import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import type { EscapeState } from '../shared/escape';
import { scenes } from '../shared/season';
import { GUEST_START_LIMIT } from '../worker/escape-guest';

// The guest page's API as deployed: the real Worker with its cookie-signing secret.
const ORIGIN = 'https://example.test', PATH = '/api/escape/public';
let instance: Miniflare;
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;

beforeAll(async () => {
  const bundle = await build({ entryPoints: ['worker/index.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
  instance = createLocalD1({ script: bundle.outputFiles[0]!.text, bindings: { STOCK_SEED_SECRET: 'a-test-only-secret-of-32-characters!' } });
  db = await instance.getD1Database('DB');
  for (const file of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
    let statement = '';
    for (const line of (await readFile('migrations/' + file, 'utf8')).split('\n').map(text => text.trim())) {
      if (!line || line.startsWith('--')) continue;
      statement += line + '\n';
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(statement) || /\bEND;$/i.test(line))) { await db.prepare(statement).run(); statement = ''; }
    }
  }
}, 60_000);
afterAll(() => instance?.dispose());

const call = (cookie: string, body?: object, ip = '198.51.100.1') => instance.dispatchFetch(ORIGIN + PATH, {
  method: body ? 'POST' : 'GET',
  headers: { cookie, 'cf-connecting-ip': ip, ...(body ? { origin: ORIGIN, 'content-type': 'application/json' } : {}) },
  body: body && JSON.stringify(body),
});
const newCookie = async () => (await call('')).headers.get('set-cookie')!.split(';')[0]!;
const start = { type: 'start', season: 1, id: null, revision: 0, name: '손님' };

it('plays with a signed cookie and refuses an invented one', async () => {
  const lobby = await call('');
  expect(lobby.headers.get('set-cookie')).toMatch(/^escape_guest=[a-f0-9]{64}\.[a-f0-9]{64}; Path=\/api\/escape; HttpOnly; SameSite=Strict; Max-Age=31536000; Secure$/);
  const cookie = lobby.headers.get('set-cookie')!.split(';')[0]!;
  for (const forged of ['escape_guest=' + 'a'.repeat(64), cookie.split('.')[0]!, cookie.slice(0, -4) + '0000']) {
    const refused = await call(forged, start);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: 'NO_GUEST' } });
  }
  expect(await db.prepare('SELECT COUNT(*) AS n FROM escape_runs').first('n')).toBe(0);
  const started = await call(cookie, start);
  expect(started.status).toBe(200);
  expect(started.headers.get('set-cookie')).toBeNull();
  // A player from before signing keeps the game and is given the signed cookie.
  const upgraded = await call(cookie.split('.')[0]!);
  expect(upgraded.headers.get('set-cookie')).toContain(cookie + ';');
  expect((await upgraded.json() as EscapeState).run?.name).toBe('손님');
});

it('answers 429 after too many new games from one network, without stopping games in progress', async () => {
  const ip = '198.51.100.2', cookie = await newCookie();
  const { run } = await (await call(cookie, start, ip)).json() as EscapeState;
  await db.prepare('UPDATE login_attempts SET attempts = ? WHERE attempts > 0').bind(GUEST_START_LIMIT.starts).run();
  const next = await newCookie();
  const refused = await call(next, start, ip);
  expect(refused.status).toBe(429);
  expect(await refused.json()).toMatchObject({ error: { code: 'TOO_MANY_STARTS' } });
  expect((await call(next, start, '198.51.100.3')).status).toBe(200);
  expect((await call(cookie, { type: 'operate', station: scenes[1][0]!.id, moves: [], id: run!.id, revision: run!.revision }, ip)).status).toBe(200);
});
