import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { CHAT_REACTIONS, CHAT_RULES, type ChatPage, type ChatReceipt } from '../shared/chat';
import type { BootstrapResponse } from '../shared/types';
import worker, { type Env } from '../worker';
import { reactToChat, readChat, readChatPhoto, sendChat } from '../worker/chat';
import { hashToken } from '../worker/crypto';
import { maintainDatabase } from '../worker/maintenance';

const DAY = 86_400_000;
const now = Date.parse('2026-12-24T12:41:00+09:00');
const min = { id: 'min' }, siwon = { id: 'siwon' };
const token = 'cd'.repeat(32);
let mf: Miniflare, db: D1Database, image: string, picture: Buffer, requests = 0;
const say = (user: { id: string }, input: Record<string, unknown>, time = now) => sendChat(db, user, { requestId: `request-${++requests}`, ...input }, time);
const read = (user: { id: string }, query = '', time = now) => readChat(db, user, new URLSearchParams(query), time) as Promise<ChatPage>;
const refused = (code: string) => expect.objectContaining({ code });

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  for (const name of (await readdir(new URL('../migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()) {
    const statements: D1PreparedStatement[] = [];
    let sql = '';
    for (const source of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = source.trim();
      if (!line || line.startsWith('--')) continue;
      sql += line + '\n';
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(sql) || /\bEND;$/i.test(line))) { statements.push(db.prepare(sql)); sql = ''; }
    }
    await db.batch(statements);
  }
  await db.prepare(`INSERT INTO users(id, username, display_name, password_hash, role) VALUES
    ('min','min','민','x','player'), ('siwon','siwon','시원','x','player'), ('admin','admin','관리자','x','admin')`).run();
  await db.prepare("INSERT INTO sessions VALUES (?, 'min', ?, ?)").bind(await hashToken(token), Date.parse('2099-01-01'), now).run();
  picture = await readFile(new URL('./fixtures/photo-square.webp', import.meta.url));
  image = `data:image/webp;base64,${picture.toString('base64')}`;
}, 60_000);
beforeEach(async () => { await db.batch(['chat_reactions', 'chat_photos', 'chat_messages'].map(table => db.prepare(`DELETE FROM ${table}`))); });
afterAll(async () => { await mf.dispose(); });

describe('수다방', () => {
  it('starts empty, then gives everyone the same conversation with the names of those in it', async () => {
    expect(await read(min)).toEqual({ messages: [], people: expect.any(Array), version: 0, older: false, serverNow: now });
    const { message } = await say(min, { text: '  점심에 붕어빵 먹음\r\n두 개 \n' });
    expect(message).toMatchObject({ userId: 'min', text: '점심에 붕어빵 먹음\n두 개', photo: null, replyTo: null, reactions: [], createdAt: now });
    const page = await read(siwon);
    expect(page.messages).toEqual([expect.objectContaining({ id: message.id, text: message.text })]);
    expect(page.people).toContainEqual({ id: 'min', username: 'min', displayName: '민' });
    // Which request it was is only for the one who sent it.
    expect(page.messages[0]).not.toHaveProperty('requestId');
    expect((await read(min)).messages[0]!.requestId).toBe(message.requestId);
  });

  it('stores a message sent twice once, however the two arrive', async () => {
    const input = { requestId: 'the-same-request', text: '하나만' };
    const [first, second] = await Promise.all([sendChat(db, min, input, now), sendChat(db, min, input, now + 5000)]);
    expect(second!.message).toEqual(first!.message);
    // Another person may happen to have the same id.
    await sendChat(db, siwon, input, now);
    expect((await read(min)).messages.map(({ userId }) => userId)).toEqual(['min', 'siwon']);
  });

  it('answers a poll with only what changed, reactions included', async () => {
    const first = (await say(min, { text: '하나' })).message;
    await say(siwon, { text: '둘' });
    const { version } = await read(min);
    expect(await readChat(db, min, new URLSearchParams({ since: String(version) }), now)).toEqual({ unchanged: true, version, serverNow: now });
    await reactToChat(db, siwon, first.id, { kind: 'heart' }, now);
    const third = (await say(min, { text: '셋' })).message;
    const update = await read(min, `since=${version}`);
    expect(update.messages.map(({ id }) => id)).toEqual([first.id, third.id]);
    expect(update.messages[0]!.reactions).toEqual([{ userId: 'siwon', kind: 'heart' }]);
    expect(update).not.toHaveProperty('older');
    expect(await readChat(db, min, new URLSearchParams({ since: String(update.version) }), now)).toMatchObject({ unchanged: true });
  });

  it('pages back through a long conversation without a gap', async () => {
    const total = CHAT_RULES.page * 2 + 3;
    // A few seconds apart, as two people talking: far under what one person may send in a short while.
    const pace = 5_000, end = now + (total + 1) * pace;
    for (let index = 1; index <= total; index++) await say(index % 2 ? min : siwon, { text: String(index) }, now + index * pace);
    const seen: string[] = [];
    let page = await read(min);
    expect(page.older).toBe(true);
    for (;;) {
      seen.unshift(...page.messages.map(({ text }) => text!));
      if (!page.older) break;
      page = await read(min, `before=${page.messages[0]!.id}`);
    }
    expect(seen).toEqual(Array.from({ length: total }, (_, index) => String(index + 1)));
    // A screen left behind for longer than the change list starts over.
    for (let index = 0; index <= CHAT_RULES.changes - total; index++) await say(min, { text: '더' }, end + index * pace);
    const back = await read(min, 'since=0');
    expect(back.reset).toBe(true);
    expect(back.messages).toHaveLength(CHAT_RULES.page);
    // And so does one that knows a version this database never had.
    expect(await read(min, 'since=99999999')).toMatchObject({ reset: true });
  });

  it('keeps one reaction from each person, and takes back the same one', async () => {
    const { message } = await say(min, { text: '야추 이긴 사람이 붕어빵 사기' });
    for (const { kind } of CHAT_REACTIONS) await reactToChat(db, min, message.id, { kind }, now);
    await reactToChat(db, siwon, message.id, { kind: 'laugh' }, now + 1);
    expect((await read(min)).messages[0]!.reactions).toEqual([{ userId: 'min', kind: 'check' }, { userId: 'siwon', kind: 'laugh' }]);
    const { message: after } = await reactToChat(db, min, message.id, { kind: null }, now);
    expect(after.reactions).toEqual([{ userId: 'siwon', kind: 'laugh' }]);
    await expect(reactToChat(db, min, message.id, { kind: 'fire' }, now)).rejects.toEqual(refused('INVALID_CHAT'));
    await expect(reactToChat(db, min, 987654, { kind: 'heart' }, now)).rejects.toEqual(refused('CHAT_NOT_FOUND'));
  });

  it('quotes the message it answers', async () => {
    const photo = (await say(min, { image })).message, words = (await say(min, { text: '가'.repeat(CHAT_RULES.textMax) })).message;
    expect((await say(siwon, { text: '맛있겠다', replyTo: photo.id })).message.replyTo).toEqual({ id: photo.id, userId: 'min', text: null });
    const quoted = (await say(siwon, { text: '길다', replyTo: words.id })).message.replyTo!;
    expect(quoted.text).toBe('가'.repeat(120));
    await expect(say(min, { text: '누구한테', replyTo: 987654 })).rejects.toEqual(refused('CHAT_NOT_FOUND'));
    await expect(say(min, { text: '누구한테', replyTo: '1' })).rejects.toEqual(refused('INVALID_CHAT'));
    expect((await read(min)).messages).toHaveLength(4);
  });

  it('refuses what cannot be a message', async () => {
    await expect(say(min, { text: ' \n ' })).rejects.toEqual(refused('EMPTY_CHAT'));
    await expect(say(min, {})).rejects.toEqual(refused('EMPTY_CHAT'));
    await expect(say(min, { text: '가'.repeat(CHAT_RULES.textMax + 1) })).rejects.toEqual(refused('CHAT_TOO_LONG'));
    // One emoji is one character, as on the screen.
    await expect(say(min, { text: '🐟'.repeat(CHAT_RULES.textMax) })).resolves.toBeTruthy();
    await expect(sendChat(db, min, { requestId: 'x', text: '안녕' }, now)).rejects.toEqual(refused('INVALID_CHAT'));
    await expect(say(min, { image: 'data:image/png;base64,AAAA' })).rejects.toEqual(refused('INVALID_PHOTO'));
    for (const query of ['since=-1', 'before=abc']) await expect(read(min, query)).rejects.toEqual(refused('INVALID_CHAT'));
  });

  it('slows one person down without stopping the room, and keeps a retry from counting twice', async () => {
    const { burst } = CHAT_RULES;
    for (let sent = 0; sent < burst.messages; sent++) await say(min, { text: `${sent}` }, now + sent);
    await expect(say(min, { text: '하나 더' }, now + burst.messages)).rejects.toEqual(refused('CHAT_TOO_FAST'));
    // The last answer was lost and the same message comes again: it is already there.
    const again = await sendChat(db, min, { requestId: `request-${requests - 1}`, text: `${burst.messages - 1}` }, now + burst.messages);
    expect(again.message.text).toBe(`${burst.messages - 1}`);
    await expect(say(siwon, { text: '나는 괜찮아' }, now + burst.messages)).resolves.toBeTruthy();
    await expect(say(min, { text: '조금 뒤' }, now + burst.withinMs + burst.messages)).resolves.toBeTruthy();
  });

  it('keeps no more than forty photos of one person at a time', async () => {
    const minute = 60_000;
    for (let sent = 0; sent < CHAT_RULES.photosKept; sent++) await say(min, { image }, now + sent * minute);
    const full = now + CHAT_RULES.photosKept * minute;
    await expect(say(min, { image }, full)).rejects.toEqual(refused('CHAT_PHOTOS_FULL'));
    await expect(say(min, { text: '말은 보낼 수 있어' }, full)).resolves.toBeTruthy();
    await expect(say(siwon, { image }, full)).resolves.toBeTruthy();
    // When the first photo's week is over there is room for one more.
    await expect(say(min, { image }, now + CHAT_RULES.photoDays * DAY)).resolves.toBeTruthy();
  });

  it('shows a photo for seven days, then keeps only its place in the conversation', async () => {
    const { message } = await say(min, { image, text: '무시되는 말' });
    const until = now + CHAT_RULES.photoDays * DAY;
    expect(message).toMatchObject({ text: null, photo: { width: 512, height: 512, until } });
    const shown = await readChatPhoto(db, message.id, until - 60_000);
    expect(Buffer.from(await shown.arrayBuffer())).toEqual(picture);
    expect(shown.headers.get('Cache-Control')).toBe('private, max-age=60, immutable');
    await expect(readChatPhoto(db, message.id, until)).rejects.toEqual(refused('PHOTO_NOT_FOUND'));
    await maintainDatabase(db, new Date(until - 1));
    expect(await db.prepare('SELECT COUNT(*) AS n FROM chat_photos').first('n')).toBe(1);
    await maintainDatabase(db, new Date(until));
    expect(await db.prepare('SELECT COUNT(*) AS n FROM chat_photos').first('n')).toBe(0);
    expect((await read(siwon, '', until)).messages[0]).toMatchObject({ id: message.id, photo: { until } });
    // The same photo sent again long after does not come back.
    await sendChat(db, min, { requestId: message.requestId, image }, until + DAY);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM chat_photos').first('n')).toBe(0);
  });

  it('is only for those signed in, and a write only for the account on the screen', async () => {
    const request = (path: string, method = 'GET', payload?: unknown, { cookie = token, account = 'min', origin = 'https://example.org' } = {}) =>
      worker.fetch(new Request(`https://example.org/api/chat${path}`, { method,
        headers: { Cookie: `yegoom_session=${cookie}`, Origin: origin, 'Content-Type': 'application/json', ...(account ? { 'X-Expected-User-Id': account } : {}) },
        body: payload ? JSON.stringify(payload) : undefined,
      }), { DB: db } as Env, { waitUntil() { throw new Error('A chat request leaves no work behind.'); } } as unknown as ExecutionContext);
    const text = { requestId: 'over-the-wire', text: '안녕' };
    expect((await request('', 'GET', undefined, { cookie: '' })).status).toBe(401);
    expect((await request('', 'POST', text, { cookie: '' })).status).toBe(401);
    expect((await request('', 'POST', text, { origin: 'https://elsewhere.example' })).status).toBe(403);
    for (const account of ['siwon', '']) expect((await request('', 'POST', text, { account })).status).toBe(409);
    const sent = await (await request('', 'POST', text)).json() as ChatReceipt;
    expect(sent.message).toMatchObject({ userId: 'min', text: '안녕' });
    expect((await request(`/${sent.message.id}/reaction`, 'PUT', { kind: 'heart' }, { account: '' })).status).toBe(409);
    expect((await (await request(`/${sent.message.id}/reaction`, 'PUT', { kind: 'heart' })).json() as ChatReceipt).message.reactions).toHaveLength(1);
    // The largest photo the screen may send fits in one request.
    expect((await request('', 'POST', { requestId: 'with-a-photo', image })).status).toBe(200);
    const page = await (await request('')).json() as ChatPage;
    const photo = await request(`/${page.messages.at(-1)!.id}/photo`, 'GET', undefined, { account: '' });
    expect([photo.status, photo.headers.get('Content-Type')]).toEqual([200, 'image/webp']);
    expect((await request(`/${sent.message.id}/photo`)).status).toBe(404);
    expect((await request('', 'DELETE')).status).toBe(405);
    expect((await request('/1/reaction', 'POST', { kind: 'heart' })).status).toBe(405);
    expect((await request('/x/photo')).status).toBe(404);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM notifications").first('n')).toBe(0);
  });

  it('tells the home screen when the room has changed, without a request of its own', async () => {
    const counter = async () => (await (await worker.fetch(new Request('https://example.org/api/bootstrap', { headers: { Cookie: `yegoom_session=${token}` } }),
      { DB: db } as Env, { waitUntil() {} } as unknown as ExecutionContext)).json() as BootstrapResponse).chatVersion;
    expect(await counter()).toBe(0);
    const { message } = await say(siwon, { text: '홈에서도 보이나' });
    const first = await counter();
    expect(first).toBe((await read(min)).version);
    await reactToChat(db, min, message.id, { kind: 'heart' });
    expect(await counter()).toBe((await read(min)).version);
    expect(await counter()).toBeGreaterThan(first);
  });
});
