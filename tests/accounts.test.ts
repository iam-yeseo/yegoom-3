import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { validCorrection, validGift, type AccountRecords, type AccountsResponse } from '../shared/accounts';
import { AccountError, accountsRoute } from '../worker/accounts';
import { verifyPassword } from '../worker/crypto';
import { readConsoleHistory } from '../worker/console';
import { readRanking, readRankingHistory } from '../worker/ranking';
import { seedPushDatabase } from './push-database';

describe('what can be given or corrected', () => {
  it('takes gold in tens, score in half points and whole tickets', () => {
    expect([10, -1_000_000, 15, 0, 1_000_010, '100', NaN].map(amount => validCorrection('gold', amount))).toEqual([true, true, false, false, false, false, false]);
    expect([0.5, -3, 0.25, 1000.5].map(amount => validCorrection('score', amount))).toEqual([true, true, false, false]);
    expect(validCorrection('ticket', 10)).toBe(false);
    expect([['lotto', 1], ['tag', 100], ['gold', 500], ['speetto', 101], ['gold', 5], ['lotto', -1], ['kuji', 1], ['lotto', 1.5]].map(([gift, count]) => validGift(gift, count))).toEqual([true, true, true, false, false, false, false, false]);
  });
});

describe('accounts in D1', () => {
  let mf: Miniflare, db: D1Database, serial = 0;
  const admin = { id: 'admin', sessionHash: 'admin-session' };
  beforeAll(async () => {
    mf = createLocalD1(); db = await mf.getD1Database('DB') as unknown as D1Database; await seedPushDatabase(db);
    await db.batch([['admin-session', 'admin'], ['min-1', 'min'], ['min-2', 'min'], ['siwon-1', 'siwon']].map(([token, user]) =>
      db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(token, user, Date.now() + 86_400_000, Date.now())));
  });
  afterAll(() => mf.dispose());
  const call = (path: string, body?: Record<string, unknown>, by = admin) =>
    accountsRoute(db, by, path.split('?')[0]!, body ? 'POST' : 'GET', new URLSearchParams(path.split('?')[1]), async () => body!, new Date()) as Promise<AccountsResponse>;
  const change = (id: string, body: Record<string, unknown>) => call(`/${id}`, { requestId: `request-${++serial}`, ...body });
  const person = async (id: string) => (await call('')).accounts.find(account => account.id === id)!;
  const refused = (work: Promise<unknown>) => work.then(() => 'done', error => error instanceof AccountError ? error.code : Promise.reject(error));
  const sessions = async (id: string) => (await db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').bind(id).first<number>('n'))!;
  const log = async () => (await readConsoleHistory(db, { before: null, kind: 'account' })).changes[0]!;

  it('lists players only, with what each of them holds', async () => {
    const { accounts } = await call('');
    expect(accounts.map(account => account.id)).toEqual(['min', 'siwon', 'yeseo']);
    expect(accounts[0]).toMatchObject({ gold: 0, score: 0, tickets: { speetto: 0, lotto: 0, tag: 0 }, suspended: false, rankHidden: false, chatOff: false, temporaryUntil: null });
    expect(accounts[2]!.lastSeen).toBeNull();
  });

  it('corrects gold and score once per request, as a new record with its reason', async () => {
    const wish = { action: 'correct', currency: 'gold', amount: 500, reason: '컬링 기록이 빠져서', notify: true, requestId: 'same-request' };
    expect((await call('/min', wish)).accounts.find(account => account.id === 'min')!.gold).toBe(500);
    await call('/min', wish);
    expect(await person('min')).toMatchObject({ gold: 500 });
    await change('min', { action: 'correct', currency: 'score', amount: 2.5, reason: '점수 보상', notify: false });
    expect(await refused(change('min', { action: 'correct', currency: 'gold', amount: -510, reason: '너무 많이' }))).toBe('NOT_ENOUGH');
    expect(await refused(change('min', { action: 'correct', currency: 'score', amount: -3, reason: '너무 많이' }))).toBe('NOT_ENOUGH');
    expect(await refused(change('min', { action: 'correct', currency: 'gold', amount: 100, reason: ' ' }))).toBe('INVALID_REASON');
    await change('min', { action: 'correct', currency: 'gold', amount: -500, reason: '다시 뺌', notify: false });
    await change('min', { action: 'correct', currency: 'score', amount: -2, reason: '점수 정정', notify: false });
    expect(await person('min')).toMatchObject({ gold: 0, score: 0.5 });
    expect((await db.prepare("SELECT user_id, audience, payload_json FROM notifications WHERE kind = 'admin'").all()).results)
      .toEqual([{ user_id: 'min', audience: 'user', payload_json: JSON.stringify({ kind: 'admin', title: '500G를 받았어요', body: '컬링 기록이 빠져서' }) }]);
    const records = await call('/min/records?currency=gold') as unknown as AccountRecords;
    expect(records.records.map(row => [row.amount, row.reason])).toEqual([[-500, '다시 뺌'], [500, '컬링 기록이 빠져서']]);
    expect(await log()).toMatchObject({ target: 'account:min', after: { name: 'min', score: -2 }, note: '점수 정정', adminName: 'admin' });
  });

  it('sends tickets to one person or to everyone who can play', async () => {
    await change('siwon', { action: 'suspend', on: true });
    await change('min', { action: 'gift', gift: 'tag', count: 2, notify: false });
    const all = { gift: 'speetto', count: 3, reason: '새해 선물', notify: true, requestId: 'new-year-gift' };
    await call('/everyone', all); await call('/everyone', all);
    await call('/everyone', { ...all, gift: 'gold', count: 1000, requestId: 'new-year-gold', notify: false });
    expect((await call('')).accounts.map(({ id, gold, tickets }) => [id, gold, tickets.speetto, tickets.tag])).toEqual([['min', 1000, 3, 2], ['yeseo', 1000, 3, 0], ['siwon', 0, 0, 0]]);
    expect((await db.prepare("SELECT payload_json FROM notifications WHERE audience = 'all'").all()).results).toEqual([{ payload_json: JSON.stringify({ kind: 'admin', title: '스피또 이용권 3장 선물이 도착했어요', body: '새해 선물' }) }]);
    await change('siwon', { action: 'suspend', on: false });
  });

  it('makes a new account with a temporary password, and resets one while signing every device out', async () => {
    const made = await call('', { username: 'haneul', displayName: '하늘', gold: 10_000 }), id = made.temporary!.accountId;
    expect(made.temporary!.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(await person(id)).toMatchObject({ username: 'haneul', displayName: '하늘', gold: 10_000, temporaryUntil: made.temporary!.until });
    expect(await refused(call('', { username: 'HANEUL', displayName: '다른이름', gold: 0 }))).toBe('USERNAME_TAKEN');
    expect(await refused(call('', { username: 'other', displayName: '하늘', gold: 0 }))).toBe('NICKNAME_TAKEN');
    expect(await refused(call('', { username: '하늘', displayName: '하늘이', gold: 0 }))).toBe('INVALID_USERNAME');
    expect((await log()).after).toEqual({ name: '하늘', created: 'haneul', gold: 10_000 });

    expect(await sessions('min')).toBe(2);
    await change('min', { action: 'logout' });
    expect([await sessions('min'), (await person('min')).temporaryUntil]).toEqual([0, null]);
    const { temporary } = await change('siwon', { action: 'password' });
    const saved = await db.prepare("SELECT password_hash AS hash, temp_password_until AS until FROM users WHERE id = 'siwon'").first<{ hash: string; until: number }>();
    expect([await verifyPassword(temporary!.password, saved!.hash), new Date(saved!.until).toISOString(), await sessions('siwon')]).toEqual([true, temporary!.until, 0]);
    expect(Date.parse(temporary!.until) - Date.now()).toBeGreaterThan(23.9 * 3_600_000);
    // Neither the password nor its hash reaches the history.
    expect(JSON.stringify((await readConsoleHistory(db, { before: null, kind: null })).changes)).not.toMatch(new RegExp(`${temporary!.password}|pbkdf2`));
  });

  it('renames, hides and suspends, and lets a name that is in use block a return', async () => {
    expect(await refused(change('min', { action: 'rename', displayName: '하늘' }))).toBe('NICKNAME_TAKEN');
    await change('min', { action: 'rename', displayName: '보리' });
    await change('min', { action: 'suspend', on: true });
    await change('yeseo', { action: 'rename', displayName: '보리' });
    expect(await refused(change('min', { action: 'suspend', on: false }))).toBe('NICKNAME_TAKEN');
    await change('yeseo', { action: 'rename', displayName: '감자' });
    await change('min', { action: 'suspend', on: false });
    await change('yeseo', { action: 'stopChat', on: true });
    await change('min', { action: 'hideRank', on: true });
    expect([(await person('yeseo')).chatOff, (await person('min')).rankHidden]).toEqual([true, true]);
    const ranking = async (viewer: string) => { const view = await readRanking(db, { id: viewer }, 'week', null, new Date()); return [view.standings.map(row => row.userId).includes('min'), view.history.some(row => row.userId === 'min'), view.buckets.some(day => day.score > 0)]; };
    expect(await ranking('yeseo')).toEqual([false, false, false]);
    expect(await ranking('min')).toEqual([false, true, true]);
    const later = async (viewer: string) => (await readRankingHistory(db, { id: viewer }, 'week', `${new Date(Date.now() + 1000).toISOString()}|z`, new Date())).history.length;
    expect([await later('yeseo'), await later('min')]).toEqual([0, 2]);
  });

  it('refuses operators as targets, unknown accounts and anyone whose session has ended', async () => {
    expect(await refused(change('admin', { action: 'password' }))).toBe('ACCOUNT_NOT_FOUND');
    expect(await refused(change('nobody', { action: 'logout' }))).toBe('ACCOUNT_NOT_FOUND');
    expect(await refused(change('min', { action: 'promote' }))).toBe('INVALID_REQUEST');
    const before = await db.prepare('SELECT COUNT(*) AS n FROM ledger').first('n');
    await expect(call('/min', { action: 'correct', currency: 'gold', amount: 100, reason: '몰래', requestId: 'stolen-request' }, { id: 'admin', sessionHash: 'gone' })).rejects.toMatchObject({ code: 'ADMIN_ONLY' });
    await expect(call('/everyone', { gift: 'gold', count: 100, requestId: 'stolen-request-2' }, { id: 'admin', sessionHash: 'siwon-1' })).rejects.toMatchObject({ code: 'ADMIN_ONLY' });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM ledger').first('n')).toBe(before);
  });
});
