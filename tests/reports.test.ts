import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import type { ChatPage } from '../shared/chat';
import { ROOM_RULES } from '../shared/balance';
import { ChatError, readChat, readChatPhoto, reactToChat, sendChat } from '../worker/chat';
import { readConsoleHistory } from '../worker/console';
import { leaveNote, readGuestbook, reportNote } from '../worker/guestbook';
import { RoomError } from '../worker/myroom';
import { readReports, settleReport, tellOperators } from '../worker/reports';
import { seedPushDatabase } from './push-database';

describe('what players tell the operators about', () => {
  let mf: Miniflare, db: D1Database, serial = 0;
  const rooms: Record<string, string> = {};
  const admin = { id: 'admin', sessionHash: 'admin-session' }, now = Date.parse('2027-01-04T03:00:00Z');
  const player = (id: string) => ({ id, role: 'player' as const }) as Parameters<typeof leaveNote>[1];
  beforeAll(async () => {
    mf = createLocalD1(); db = await mf.getD1Database('DB') as unknown as D1Database; await seedPushDatabase(db);
    await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind('admin-session', 'admin', Date.now() + 86_400_000, Date.now()).run();
    for (const row of (await db.prepare('SELECT user_id, room_id FROM myroom_addresses WHERE lab = ?').bind(Number(ROOM_RULES.lab)).all<{ user_id: string; room_id: string }>()).results) rooms[row.user_id] = row.room_id;
  });
  afterAll(() => mf.dispose());
  const say = async (who: string, text: string, replyTo?: number) => (await sendChat(db, player(who), { requestId: `request-${++serial}`, text, replyTo }, now + serial * 60_000)).message;
  const room = async (who: string, since?: number) => await readChat(db, player(who), new URLSearchParams(since === undefined ? '' : `since=${since}`), now) as ChatPage;
  const code = (work: Promise<unknown>) => work.then(() => 'done', error => error instanceof RoomError || error instanceof ChatError ? error.code : Promise.reject(error));

  it('hides a reported message and every answer that quotes it, and can show it again', async () => {
    const message = await say('siwon', '보기 불편한 말'), answer = await say('yeseo', '그러지 말자', message.id);
    await reactToChat(db, player('min'), message.id, { kind: 'sad' }, now);
    expect(await code(tellOperators(db, player('siwon'), 'chat', message.id, { reason: 'other' }, now))).toBe('REPORT_NOT_FOUND');
    expect(await code(tellOperators(db, player('min'), 'chat', message.id, { reason: 'boring' }, now))).toBe('INVALID_REPORT');
    await tellOperators(db, player('min'), 'chat', message.id, { reason: 'upsetting' }, now);
    await tellOperators(db, player('min'), 'chat', message.id, { reason: 'privacy' }, now + 1);
    await tellOperators(db, player('yeseo'), 'chat', message.id, { reason: 'privacy' }, now + 2);
    const [told] = await readReports(db, now);
    expect(told).toEqual({ kind: 'chat', id: message.id, name: 'siwon', text: '보기 불편한 말', photo: false, people: 2, reasons: expect.arrayContaining(['privacy', 'upsetting']), firstAt: now, hiddenAt: null });

    const { version } = await room('min');
    expect(await settleReport(db, admin, 'chat', message.id, { action: 'hide' }, now)).toMatchObject([{ id: message.id, hiddenAt: now, text: '보기 불편한 말' }]);
    // A screen that is open hears of the message and of its answer.
    const changed = await room('min', version);
    expect(changed.messages).toMatchObject([{ id: message.id, hidden: true, text: null, reactions: [] }, { id: answer.id, text: '그러지 말자', replyTo: { text: null, hidden: true } }]);
    expect(JSON.stringify(changed)).not.toContain('보기 불편한');
    expect(await code(reactToChat(db, player('min'), message.id, { kind: 'heart' }, now)).then(() => room('min')).then(page => page.messages[0]!.reactions)).toEqual([]);
    expect(await code(tellOperators(db, player('min'), 'chat', message.id, { reason: 'other' }, now))).toBe('REPORT_NOT_FOUND');
    expect((await readConsoleHistory(db, { before: null, kind: 'report' })).changes[0]).toMatchObject({ target: 'report:chat', before: { hidden: false }, after: { name: 'siwon', hidden: true } });

    expect(await settleReport(db, admin, 'chat', message.id, { action: 'show' }, now)).toEqual([]);
    expect((await room('min')).messages.find(item => item.id === message.id)).toMatchObject({ text: '보기 불편한 말' });
    expect(await code(readChatPhoto(db, message.id, now))).toBe('PHOTO_NOT_FOUND');
  });

  it('takes a hidden note out of the guestbook, and leaves one that is kept', async () => {
    const bad = await leaveNote(db, player('siwon'), rooms.min!, { text: '방이 이게 뭐야', requestId: 'note-request-1' }, now);
    const good = await leaveNote(db, player('yeseo'), rooms.min!, { text: '놀러 왔어', requestId: 'note-request-2' }, now);
    expect(await code(reportNote(db, player('yeseo'), rooms.yeseo!, bad.id, { reason: 'upsetting' }, now))).toBe('REPORT_NOT_FOUND');
    await reportNote(db, player('min'), rooms.min!, bad.id, { reason: 'upsetting' }, now);
    await reportNote(db, player('siwon'), rooms.min!, good.id, { reason: 'other' }, now + 1);
    expect((await readReports(db, now)).map(item => [item.kind, item.name, item.text])).toEqual([['guestbook', 'siwon', '방이 이게 뭐야'], ['guestbook', 'yeseo', '놀러 왔어']]);
    await settleReport(db, admin, 'guestbook', good.id, { action: 'keep' }, now);
    await settleReport(db, admin, 'guestbook', bad.id, { action: 'hide' }, now);
    expect((await readGuestbook(db, player('min'), rooms.min!, null)).entries.map(entry => entry.id)).toEqual([good.id]);
    await settleReport(db, admin, 'guestbook', bad.id, { action: 'show' }, now);
    expect((await readGuestbook(db, player('min'), rooms.min!, null)).entries.map(entry => entry.id)).toEqual([good.id, bad.id]);
  });

  it('listens to no one but a signed-in operator', async () => {
    const message = await say('siwon', '가려질까');
    await expect(settleReport(db, { id: 'min', sessionHash: 'admin-session' }, 'chat', message.id, { action: 'hide' }, now)).rejects.toThrow();
    expect((await room('min')).messages.at(-1)).toMatchObject({ text: '가려질까' });
  });
});
