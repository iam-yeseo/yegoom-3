import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { eventReminder, type GameEvent } from '../shared/events';
import { NOTICES, parseNoticesRead } from '../shared/notices';
import { notificationText } from '../shared/notifications';
import { allNotices, type Post } from '../shared/posts';
import { readConsoleHistory } from '../worker/console';
import { advancePosts, knownPosts, postsRoute, shownPosts } from '../worker/posts';
import { readNotificationSummary } from '../worker/notifications';
import { clearSettings, setSettings } from './console-settings';
import { seedPushDatabase } from './push-database';

/** As the bootstrap reads them: along with the notifications. */
const readPosts = async (db: D1Database, now: number) => shownPosts((await readNotificationSummary(db, 'nobody', new Date(now))).posts, now);

const HOUR = 3_600_000, DAY = 24 * HOUR;
const draft = (id: string, rest: Record<string, unknown> = {}) => ({ id, title: '스피또가 250G로 내려갔어요', summary: '새해 동안 더 가볍게 긁어 보세요.', lines: [' 300G에서  250G가 됐어요. ', ''], at: null, pinned: false, push: false, ...rest });

it('puts pinned posts first and an operator’s own before the patch of the same day', () => {
  const post = (id: string, at: string, pinned = false): Post => ({ id, title: id, summary: '', lines: ['한 줄'], at: Date.parse(`${at}:00+09:00`), pinned });
  const day = NOTICES[0]!.date, list = allNotices(NOTICES, [post('post-same-day', `${day}T00:00`), post('post-old-pin', '2026-01-01T09:00', true), post('post-older', '2026-01-02T09:00')]);
  expect(list.slice(0, 3).map(notice => notice.id)).toEqual(['post-old-pin', 'post-same-day', NOTICES[0]!.id]);
  expect(list.at(-1)!.id).toBe('post-older');
  expect(list[1]!.items).toEqual([{ title: '', body: '한 줄' }]);
  expect(parseNoticesRead(JSON.stringify([NOTICES[0]!.id, 'post-same-day', 'event-seollal', 'gone-long-ago']))).toEqual([NOTICES[0]!.id, 'post-same-day', 'event-seollal']);
});

describe('operator posts in D1', () => {
  let mf: Miniflare, db: D1Database;
  const admin = { id: 'admin', sessionHash: 'admin-session' };
  beforeAll(async () => {
    mf = createLocalD1(); db = await mf.getD1Database('DB') as unknown as D1Database; await seedPushDatabase(db);
    await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind('admin-session', 'admin', Date.now() + DAY, Date.now()).run();
  });
  afterAll(async () => { await clearSettings(db); await mf.dispose(); });
  const write = (post: Record<string, unknown>, by = admin) => postsRoute(db, by, '', 'POST', async () => post);
  const remove = (id: string) => postsRoute(db, admin, id, 'DELETE', async () => ({}));
  const told = async () => (await db.prepare('SELECT reference, payload_json FROM notifications ORDER BY id').all<{ reference: string; payload_json: string }>()).results;

  it('shows a post at once, tells everybody once and keeps its moment through an edit', async () => {
    const { posts } = await write(draft('post-speetto', { push: true }));
    expect(posts).toMatchObject([{ id: 'post-speetto', lines: ['300G에서 250G가 됐어요.'], push: true, pinned: false }]);
    expect((await told()).map(row => row.reference)).toEqual(['post:post-speetto']);
    expect(notificationText({ id: 1, actorId: null, createdAt: '', unread: true, payload: JSON.parse((await told())[0]!.payload_json) }, () => '')).toMatchObject({ title: '스피또가 250G로 내려갔어요', body: '새해 동안 더 가볍게 긁어 보세요.', link: '#/notifications/notices' });
    const edited = (await write(draft('post-speetto', { title: '고친 제목', push: true, pinned: true, at: new Date(Date.now() + DAY).toISOString() }))).posts[0]!;
    expect(edited).toMatchObject({ title: '고친 제목', pinned: true, at: posts[0]!.at });
    expect(await told()).toHaveLength(1);
    expect((await readPosts(db, Date.now())).map(post => post.title)).toEqual(['고친 제목']);
    expect(await knownPosts(db, ['post-speetto', 'post-nobody'], Date.now())).toEqual(['post-speetto']);
  });
  it('keeps a scheduled post to itself until its time, then the schedule tells everybody', async () => {
    const at = Date.now() + 3 * HOUR;
    await write(draft('post-for-later', { title: '설날에는 이렇게 쉬어요', at: new Date(at).toISOString(), push: true }));
    expect((await readPosts(db, Date.now())).map(post => post.id)).toEqual(['post-speetto']);
    await advancePosts(db, at - 1);
    expect(await told()).toHaveLength(1);
    await advancePosts(db, at + 60_000); await advancePosts(db, at + 600_000);
    expect((await told()).map(row => row.reference)).toEqual(['post:post-speetto', 'post:post-for-later']);
    expect((await readPosts(db, at)).map(post => post.id).sort()).toEqual(['post-for-later', 'post-speetto']);
  });
  it('takes a post down, records who did what and refuses a wrong one', async () => {
    expect((await remove('post-for-later')).posts.map(post => post.id)).toEqual(['post-speetto']);
    await expect(write(draft('post-for-later'))).rejects.toMatchObject({ code: 'POST_DELETED' });
    for (const wrong of [{ title: ' ' }, { summary: '' }, { lines: Array(11).fill('줄') }, { at: 'tomorrow' }, { push: 'yes' }]) await expect(write(draft('post-wrong-one', wrong))).rejects.toMatchObject({ code: 'INVALID_POST' });
    await expect(write(draft('event-mine'))).rejects.toMatchObject({ code: 'INVALID_POST' });
    await expect(write(draft('post-stranger'), { id: 'min', sessionHash: 'min-session' })).rejects.toMatchObject({ status: 403 });
    const { changes } = await readConsoleHistory(db, { before: null, kind: 'post' });
    expect(changes.map(change => [change.target, change.after.title, !!change.after.deleted])).toEqual([['post:post-for-later', '설날에는 이렇게 쉬어요', true], ['post:post-for-later', '설날에는 이렇게 쉬어요', false], ['post:post-speetto', '고친 제목', false], ['post:post-speetto', '스피또가 250G로 내려갔어요', false]]);
  });
  it('puts an event’s own post up when it starts and tells everybody before it ends', async () => {
    const midnight = Math.floor((Date.now() + 9 * HOUR) / DAY) * DAY - 9 * HOUR;
    const event: GameEvent = { id: 'seollal-gold', name: '설날 골드 잔치', kind: 'gold', from: midnight + DAY, until: midnight + 4 * DAY, target: 'all', amount: 1.5, cap: 2000, notice: true, remind: true };
    await setSettings(db, { 'event.list': [event] });
    expect((await readPosts(db, event.from - 1)).map(post => post.id)).toEqual(['post-speetto']);
    expect((await readPosts(db, event.from)).find(post => post.id === 'event-seollal-gold')).toMatchObject({ title: '설날 골드 잔치', lines: [expect.stringContaining('까지 열려요.'), '게임에서 골드를 1.5배로 받아요.', '한 사람이 하루에 2,000G까지 더 받을 수 있어요.'] });
    expect(await knownPosts(db, ['event-seollal-gold'], event.from)).toEqual(['event-seollal-gold']);
    expect(eventReminder(event)).toEqual({ at: midnight + 2 * DAY + 12 * HOUR, title: '내일 끝나요: 설날 골드 잔치' });
    expect(eventReminder({ ...event, until: event.from + DAY })).toEqual({ at: event.from + 12 * HOUR, title: '오늘 끝나요: 설날 골드 잔치' });
    await advancePosts(db, midnight + 2 * DAY + 11 * HOUR);
    expect(await told()).toHaveLength(2);
    await advancePosts(db, midnight + 2 * DAY + 12 * HOUR); await advancePosts(db, midnight + 2 * DAY + 12 * HOUR + 600_000);
    expect((await told()).slice(2).map(row => row.reference)).toEqual(['event:ends:seollal-gold']);
  });
});
