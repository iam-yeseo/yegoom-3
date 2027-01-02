import type { GuestEntry, GuestPage } from '../shared/guestbook';
import { readFileSync } from 'node:fs';
import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ROOM_RULES } from '../shared/balance';
import { ROOM_FORMAT, ROOM_PHOTO, type HungPicture, type ReportedPhoto, type RoomRecord, type VisitedRoom, type VisitList } from '../shared/myroom';
import { ids, initial, misplaced, point, readOutside, storePiece, type Layout } from '../shared/room-layout';
import type { NotificationsResponse, RoomState } from '../shared/types';
import worker from '../worker';
import { hashToken } from '../worker/crypto';
import { maintainDatabase } from '../worker/maintenance';
import { expiredRoomPhotos, readRoomPhoto, uploadRoomPhoto } from '../worker/myroom-photos';
import { visitRoom } from '../worker/myroom-visits';
import { onlyPicture, validatePhoto } from '../worker/photos';
import { seedPushDatabase } from './push-database';
import { catchDolls, draw } from './room-fixtures';

const DAY = 86_400_000;
const file = (name: string) => readFileSync(new URL('./fixtures/' + name, import.meta.url));
const photo = `data:image/webp;base64,${file('photo-square.webp').toString('base64')}`;
let mf: Miniflare, db: D1Database, cookies: Record<string, string>;
beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
  cookies = {};
  await Promise.all(['min', 'siwon', 'yeseo', 'admin'].map(async (id, i) => {
    cookies[id] = `${i}f`.repeat(32);
    await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await hashToken(cookies[id]!), id, Date.now(), Date.now() + DAY).run();
  }));
});
afterEach(async () => { await mf.dispose(); });

/** Asks the Worker as this player, or as nobody (null). */
async function ask(who: string | null, path: string, input?: unknown, method = input ? 'POST' : 'GET') {
  const waiting: Promise<unknown>[] = [];
  const response = await worker.fetch(new Request('https://example.org/api' + path, { method,
    headers: { Origin: 'https://example.org', 'Content-Type': 'application/json', ...(who && { Cookie: 'yegoom_session=' + cookies[who], 'X-Expected-User-Id': who }) },
    ...(input ? { body: JSON.stringify(input) } : {}) }),
  { DB: db, ASSETS: {} } as never, { waitUntil: (work: Promise<unknown>) => { waiting.push(work); }, passThroughOnException() {} } as never);
  await Promise.all(waiting);
  return response;
}
async function get<T>(who: string, path: string, input?: unknown, method?: string): Promise<T> {
  const response = await ask(who, path, input, method);
  expect(response.status, path).toBe(200);
  return await response.json() as T;
}
const status = async (who: string | null, path: string, input?: unknown, method?: string) => (await ask(who, path, input, method)).status;
const room = (who: string) => get<RoomState>(who, '/myroom');
async function keep(who: string, change: Partial<RoomRecord>) {
  const { saved } = await room(who);
  return get<RoomState>(who, '/myroom/save', { lab: true, revision: saved?.revision ?? 0, format: ROOM_FORMAT,
    room: { layout: initial, dolls: null, frame: null, ...saved?.room, ...change } });
}
const address = async (who: string) => (await room(who)).roomId!;
const visit = async (who: string, whose: string) => (await get<{ room: VisitedRoom }>(who, '/myroom/visits/' + await address(whose))).room;
const upload = async (who: string, requestId = 'request-' + Math.random().toString(36).slice(2)) =>
  (await get<{ id: string }>(who, '/myroom/photos', { requestId, lab: true, photo })).id;
const hang = async (who: string) => { const frame = await upload(who); await keep(who, { frame }); return frame; };

describe('visiting 마이룸', () => {
  it('lets every player into every room, with nothing to open first', async () => {
    await keep('min', { layout: { ...initial, look: { who: 'cat', parts: { hair: 'pony', wear: 'denim', acc: 'glasses' }, paper: 'star', floor: 'lawn' } } });
    const { rooms } = await get<VisitList>('siwon', '/myroom/visits');
    // The one that was changed last comes first. A room that nobody has decorated yet can be visited as well.
    expect(rooms.map(({ name, savedAt }) => [name, savedAt !== null])).toEqual([['min', true], ['yeseo', false]]);
    expect(rooms[0]).toEqual({ roomId: await address('min'), name: 'min', size: 8, savedAt: expect.any(String),
      look: { who: 'cat', parts: { hair: 'pony', wear: 'denim', acc: 'glasses' }, paper: 'star', floor: 'lawn' } });
    expect(await visit('siwon', 'min')).toMatchObject({ name: 'min', layout: { size: 8, look: { parts: { hair: 'pony' } } }, dolls: Array(6).fill(null), picture: null });
    expect(readOutside((await visit('siwon', 'yeseo')).layout)).toMatchObject({ size: 8, look: initial.look, sofa: initial.sofa });
    // An operator may look, and has no room to be visited.
    expect((await get<VisitList>('admin', '/myroom/visits')).rooms).toHaveLength(3);
    expect((await room('admin')).roomId).toBeNull();
    expect(await get('min', '/myroom/visits/' + await address('min'))).toEqual({ mine: true });
  });

  it('is only for those who are signed in as who the screen says', async () => {
    const id = await address('min'), other = await ask('siwon', '/myroom/visits');
    expect(other.headers.get('Cache-Control')).toContain('no-store');
    for (const path of ['/myroom/visits', '/myroom/visits/' + id]) expect(await status(null, path)).toBe(401);
    const wrong = await worker.fetch(new Request('https://example.org/api/myroom/visits/' + id, { headers: { Cookie: 'yegoom_session=' + cookies.siwon, 'X-Expected-User-Id': 'yeseo' } }),
      { DB: db, ASSETS: {} } as never, { waitUntil() {}, passThroughOnException() {} } as never);
    expect(wrong.status).toBe(409);
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    expect(await status('siwon', '/myroom/visits')).toBe(401);
  });

  it('gives one answer for a room that never was, one whose player has left, an operator, and one of the trial that is over', async () => {
    const id = await address('yeseo');
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'yeseo'").run();
    const operator = await db.prepare("SELECT room_id FROM myroom_addresses WHERE user_id = 'admin' AND lab = 1").first<string>('room_id');
    for (const path of [id, operator!, 'f'.repeat(32), 'yeseo', '1']) {
      const response = await ask('min', '/myroom/visits/' + path);
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ error: { code: 'ROOM_NOT_FOUND' } });
    }
    expect((await get<VisitList>('min', '/myroom/visits')).rooms.map(({ name }) => name)).toEqual(['siwon']);
    const old = await address('siwon'), viewer = { id: 'min', role: 'player' as const };
    await expect(visitRoom(db, viewer, old, { ...ROOM_RULES, lab: false })).rejects.toMatchObject({ code: 'ROOM_NOT_FOUND' });
    const released = await db.prepare("SELECT room_id FROM myroom_addresses WHERE user_id = 'siwon' AND lab = 0").first<string>('room_id');
    expect(released).not.toBe(old);
    expect(await visitRoom(db, viewer, released!, { ...ROOM_RULES, lab: false })).toMatchObject({ room: { name: 'siwon', layout: { size: 8 } } });
    // Somebody who joins later has an address from the first day on.
    await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('new', 'new', '새내기', 'x', 'player')").run();
    expect((await get<VisitList>('min', '/myroom/visits')).rooms.map(({ name }) => name)).toEqual(['siwon', '새내기'].sort());
  });

  it('writes nothing at all, neither for the visitor nor for whose room it is', async () => {
    await catchDolls(db, 'min', 1);
    await keep('min', { dolls: { dolls: [1, null, null, null, null, null], chosen: true }, frame: await upload('min') });
    const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>()).results;
    const everything = async () => Object.fromEntries(await Promise.all(tables.map(async ({ name }) => [name, (await db.prepare(`SELECT * FROM "${name}"`).all()).results])));
    const id = await address('min'), before = JSON.stringify(await everything());
    await get('siwon', '/myroom/visits');
    const seen = await get<{ room: VisitedRoom }>('siwon', '/myroom/visits/' + id);
    await get('siwon', '/myroom/visits/' + await address('yeseo'));
    expect(await status('siwon', '/myroom/photos/' + (seen.room.picture as HungPicture & { id: string }).id)).toBe(200);
    expect(JSON.stringify(await everything())).toBe(before);
  });

  it('tells a visitor nothing that cannot be seen in the room', async () => {
    await catchDolls(db, 'min', 1, 1, 5);
    await draw(db, 'min', 'umbrella');
    const stored = storePiece(storePiece(initial, 'shelf'), 'drawing');
    await keep('min', { layout: storePiece(initial, 'sofa'), dolls: { dolls: [1, 1, 5, null, null, null], chosen: true }, frame: 'umbrella' });
    const seen = await visit('siwon', 'min');
    expect(seen.dolls).toEqual([1, 1, 5, null, null, null]);
    expect(seen.picture).toEqual({ kind: 'drawing', answer: '우산', image: '/api/catchmind/rounds/umbrella/image' });
    expect(seen.layout).not.toHaveProperty('sofa');
    expect(Object.keys(seen).sort()).toEqual(['dolls', 'dome', 'layout', 'name', 'picture', 'roomId']);
    // The room they make of it is the one its owner sees, and what is not in it is not where rooms begin.
    const made = readOutside(seen.layout);
    for (const id of ids) expect(made[id].stored ?? false, id).toBe(storePiece(initial, 'sofa')[id].stored ?? false);
    expect(misplaced(made)).toEqual([]);
    // Away with the cabinet and the frame: what was in them is not even mentioned, and comes back with them.
    await keep('min', { layout: stored });
    const less = await visit('siwon', 'min'), text = JSON.stringify(less);
    expect(less).toMatchObject({ dolls: null, picture: null });
    expect(text).not.toMatch(/umbrella|shelf|drawing/);
    expect((await room('min')).saved!.room).toMatchObject({ dolls: { dolls: [1, 1, 5, null, null, null] }, frame: 'umbrella' });
    await keep('min', { layout: initial });
    expect(await visit('siwon', 'min')).toMatchObject({ dolls: [1, 1, 5, null, null, null], picture: { answer: '우산' } });
  });

  it('leaves out what was kept before there were rules, and only that', async () => {
    await catchDolls(db, 'min', 3);
    await draw(db, 'siwon', 'theirs');
    const layout: Record<string, unknown> = { ...initial, throne: { x: 1, y: 1, turn: 0 }, stool: { ...point(4, 4), turn: 0 }, lamp: { ...point(4, 4), turn: 0 },
      mug: { x: 0, y: 0, turn: 0, parent: 'desk', slot: 0 }, cake: { x: 0, y: 0, turn: 0, parent: 'desk', slot: 0 }, plant: { x: -9000, y: 0, turn: 0 },
      look: { who: 'pirate', paper: 'star', floor: 'lawn' } };
    const old = { layout, dolls: { dolls: [3, 3, 9, null, null, 3], chosen: true }, frame: 'theirs' };
    await db.prepare("INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at) VALUES ('min', 1, 5, ?, '2026-12-28T00:00:00.000Z')").bind(JSON.stringify(old)).run();
    const seen = await visit('siwon', 'min'), made: Layout = readOutside(seen.layout);
    expect(seen).toMatchObject({ dolls: [3, null, null, null, null, null], picture: null, layout: { look: { who: 'girl', paper: 'star', floor: 'lawn' }, sofa: initial.sofa } });
    expect(misplaced(made)).toEqual([]);
    expect([made.stool, made.lamp].filter(({ stored }) => stored)).toHaveLength(1);
    expect([made.mug, made.cake].filter(({ stored }) => stored)).toHaveLength(1);
    expect(made.plant.stored).toBe(true);
    expect(JSON.stringify(seen)).not.toContain('throne');
  });
});

describe('a photo in the frame', () => {
  it('keeps nothing of the file but the picture', () => {
    const notes = file('photo-notes.jpg'), clean = (data: Uint8Array, mime: string) => onlyPicture(validatePhoto(`data:image/${mime};base64,${Buffer.from(data).toString('base64')}`, ROOM_PHOTO));
    expect(notes.toString('latin1')).toMatch(/secret place[^]*Phone 9[^]*secret note/);
    // One more note, hidden between two scans of the picture.
    const second = notes.indexOf(Buffer.from([0xff, 0xda]), notes.indexOf(Buffer.from([0xff, 0xda])) + 2), hidden = Buffer.from([0xff, 0xfe, 0, 9, ...Buffer.from('hidden!')]);
    const jpeg = clean(Buffer.concat([notes.subarray(0, second), hidden, notes.subarray(second)]), 'jpeg');
    expect(Buffer.from(jpeg).toString('latin1')).not.toMatch(/secret|Phone|hidden|Exif/);
    expect(validatePhoto('data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64'), ROOM_PHOTO)).toMatchObject({ width: 16, height: 12 });
    // What is left is the same picture, byte for byte.
    expect(Buffer.from(jpeg).subarray(-200)).toEqual(notes.subarray(-200));

    const square = file('photo-square.webp'), exif = Buffer.concat([Buffer.from('EXIF'), Buffer.from([12, 0, 0, 0]), Buffer.from('secret place')]);
    const { width, height } = validatePhoto(photo, ROOM_PHOTO), extended = Buffer.from([...Buffer.from('VP8X'), 10, 0, 0, 0, 0x08, 0, 0, 0, width - 1 & 255, width - 1 >> 8, 0, height - 1 & 255, height - 1 >> 8, 0]);
    const chunks = square.subarray(12).toString('latin1').startsWith('VP8X') ? square.subarray(30) : square.subarray(12);
    const whole = Buffer.concat([square.subarray(0, 12), extended, chunks, exif]);
    whole.writeUInt32LE(whole.length - 8, 4);
    const webp = clean(whole, 'webp');
    expect(Buffer.from(webp).toString('latin1')).not.toMatch(/secret|EXIF/);
    expect(webp[20]! & 0x0c).toBe(0);
    expect(validatePhoto('data:image/webp;base64,' + Buffer.from(webp).toString('base64'), ROOM_PHOTO)).toMatchObject({ width, height });
  });

  it('is seen by others from the moment it hangs until the moment it does not', async () => {
    const id = await upload('min', 'request-one');
    // The same request again is the same photo. Nobody else can take its place or hang it.
    expect(await upload('min', 'request-one')).toBe(id);
    expect(await status('siwon', '/myroom/photos', { requestId: 'request-one', lab: true, photo })).toBe(429);
    const state = await room('siwon');
    expect(await status('siwon', '/myroom/save', { lab: true, revision: 0, format: ROOM_FORMAT, room: { layout: initial, dolls: null, frame: id } })).toBe(409);
    expect(await room('siwon')).toEqual(state);
    expect(await status('min', '/myroom/photos/' + id)).toBe(200);
    expect(await status('siwon', '/myroom/photos/' + id)).toBe(404);

    await keep('min', { frame: id });
    expect((await visit('siwon', 'min')).picture).toEqual({ kind: 'photo', id });
    const shown = await ask('siwon', '/myroom/photos/' + id);
    expect([shown.status, shown.headers.get('Content-Type'), shown.headers.get('Cache-Control')]).toEqual([200, 'image/webp', 'private, no-store']);
    expect(await status(null, '/myroom/photos/' + id)).toBe(401);

    // Another photo, the frame in the cabinet, the frame back, nothing in it, a player who has left.
    const next = await upload('min');
    await keep('min', { frame: next });
    expect([await status('siwon', '/myroom/photos/' + id), await status('siwon', '/myroom/photos/' + next)]).toEqual([404, 200]);
    await keep('min', { layout: storePiece(initial, 'drawing') });
    expect(await status('siwon', '/myroom/photos/' + next)).toBe(404);
    await keep('min', { layout: initial });
    expect(await status('siwon', '/myroom/photos/' + next)).toBe(200);
    await keep('min', { frame: null });
    expect(await status('siwon', '/myroom/photos/' + next)).toBe(404);
    expect((await visit('siwon', 'min')).picture).toBeNull();
    await keep('min', { frame: next });
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'min'").run();
    expect(await status('siwon', '/myroom/photos/' + next)).toBe(404);
  });

  it('is refused when it is no picture, too large or too much for one day, and what hangs stays', async () => {
    const id = await hang('min');
    const large = Buffer.alloc(ROOM_PHOTO.maxBytes + 3).toString('base64');
    for (const [bad, code] of [['data:image/png;base64,iVBORw0KGgo=', 400], ['data:image/webp;base64,AAAA', 400], ['data:image/jpeg;base64,' + large, 413], [undefined, 400]] as const) {
      expect(await status('min', '/myroom/photos', { requestId: 'request-bad', lab: true, photo: bad })).toBe(code);
    }
    expect(await status('min', '/myroom/photos', { requestId: 'request-late', lab: false, photo })).toBe(409);
    for (let i = 1; i < ROOM_PHOTO.perDay; i++) await uploadRoomPhoto(db, { id: 'min', role: 'player' }, { requestId: 'request-' + i, lab: true, photo }, Date.now());
    expect(await status('min', '/myroom/photos', { requestId: 'one-too-many', lab: true, photo })).toBe(429);
    // The one that hangs and the last few are still there. The others went as new ones came.
    const { results } = await db.prepare('SELECT id FROM myroom_photos WHERE data IS NOT NULL').all<{ id: string }>();
    expect(results.map(row => row.id).sort()).toEqual([id, 'photo-request-27', 'photo-request-28', 'photo-request-29'].sort());
    expect((await visit('siwon', 'min')).picture).toEqual({ kind: 'photo', id });
    await uploadRoomPhoto(db, { id: 'min', role: 'player' }, { requestId: 'next-day', lab: true, photo }, Date.now() + DAY + 1);
  });

  it('is hidden from who reported it, and taken down by an operator without the rest of the room', async () => {
    await catchDolls(db, 'min', 1);
    const id = await hang('min'), report = { reason: 'privacy' };
    await keep('min', { dolls: { dolls: [1, null, null, null, null, null], chosen: true } });
    expect(await status('siwon', `/myroom/photos/${id}/report`, { reason: 'ugly' })).toBe(400);
    expect(await status('min', `/myroom/photos/${id}/report`, report)).toBe(404);
    for (let i = 0; i < 2; i++) await get('siwon', `/myroom/photos/${id}/report`, report);
    expect(await status('siwon', '/myroom/photos/' + id)).toBe(404);
    expect((await visit('siwon', 'min')).picture).toBeNull();
    expect((await visit('yeseo', 'min')).picture).toEqual({ kind: 'photo', id });
    await get('yeseo', `/myroom/photos/${id}/report`, { reason: 'upsetting' });

    expect(await status('min', '/admin/myroom/photos')).toBe(403);
    const { photos } = await get<{ photos: ReportedPhoto[] }>('admin', '/admin/myroom/photos');
    expect(photos).toEqual([{ id, name: 'min', people: 2, firstAt: expect.any(Number), reasons: expect.arrayContaining(['privacy', 'upsetting']) }]);
    expect(await status('admin', '/myroom/photos/' + id)).toBe(200);
    // Left where it is, the list is empty until somebody else reports it.
    expect(await get('admin', '/admin/myroom/photos/' + id, { remove: false }, 'PUT')).toEqual({ photos: [] });
    await db.prepare("INSERT INTO myroom_photo_reports (photo_id, user_id, reason, created_at) VALUES (?, 'admin', 'other', 1)").bind(id).run();
    expect(await status('siwon', '/admin/myroom/photos/' + id, { remove: true }, 'PUT')).toBe(403);
    const before = (await room('min')).saved!;
    expect(await get('admin', '/admin/myroom/photos/' + id, { remove: true }, 'PUT')).toEqual({ photos: [] });
    expect((await db.prepare("SELECT after_json FROM admin_changes WHERE target = 'report:photo' ORDER BY rowid").all<{ after_json: string }>()).results.map(row => JSON.parse(row.after_json)))
      .toEqual([{ name: 'min', hidden: false }, { name: 'min', hidden: true }]);

    for (const who of ['min', 'siwon', 'yeseo', 'admin']) expect(await status(who, '/myroom/photos/' + id), who).toBe(404);
    const state = await room('min');
    expect(state).toMatchObject({ takenDown: id, saved: { revision: before.revision + 1, savedAt: before.savedAt, room: { ...before.room, frame: null } } });
    expect(await visit('yeseo', 'min')).toMatchObject({ dolls: [1, null, null, null, null, null], picture: null });
    const { notifications } = await get<NotificationsResponse>('min', '/notifications');
    expect(notifications.filter(({ payload }) => payload.kind === 'room')).toHaveLength(1);
    // It cannot be hung again, and the note goes once something else hangs there.
    expect(await status('min', '/myroom/save', { lab: true, revision: state.saved!.revision, format: ROOM_FORMAT, room: { ...before.room, frame: id } })).toBe(409);
    await hang('min');
    expect((await room('min')).takenDown).toBeNull();
  });

  it('is cleaned up a day after it was last used, with an account that is closed and with the trial', async () => {
    const now = Date.now(), left = async () => (await db.prepare('SELECT id FROM myroom_photos').all<{ id: string }>()).results.map(({ id }) => id).sort();
    const spare = await upload('min'), first = await hang('min'), theirs = await hang('siwon');
    const second = await hang('min');
    await get('min', `/myroom/photos/${theirs}/report`, { reason: 'other' });
    await maintainDatabase(db, new Date(now + DAY / 2));
    expect(await left()).toEqual([spare, first, second, theirs].sort());
    await maintainDatabase(db, new Date(now + DAY + 60_000));
    expect(await left()).toEqual([second, theirs].sort());
    // What hangs stays however long it does.
    await maintainDatabase(db, new Date(now + 90 * DAY));
    expect(await left()).toEqual([second, theirs].sort());
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    await maintainDatabase(db, new Date(now + DAY));
    expect(await left()).toEqual([second]);
    const released = { ...ROOM_RULES, lab: false };
    await expect(readRoomPhoto(db, { id: 'min', role: 'player' }, second, released)).rejects.toMatchObject({ code: 'PHOTO_NOT_FOUND' });
  });

  it('of the trial goes when the trial is over, and one of the released game stays while the trial is back', async () => {
    const now = new Date(), left = async (table = 'myroom_photos', column = 'id') =>
      (await db.prepare(`SELECT ${column} AS id FROM ${table}`).all<{ id: string }>()).results.map(({ id }) => id).sort();
    const clean = (lab: boolean, at = now) => db.batch(expiredRoomPhotos(db, at, 100, { ...ROOM_RULES, lab }));
    const trial = await hang('min'), live = 'photo-live', spare = 'photo-live-spare';
    // The released game: a room of its own, a photo in it, one that was taken down just now, and what was said about it.
    await db.batch([
      ...[live, spare].map(id => db.prepare('INSERT INTO myroom_photos (id, user_id, lab, mime, data, created_at, used_at) SELECT ?, user_id, 0, mime, data, created_at, used_at FROM myroom_photos WHERE id = ?').bind(id, trial)),
      db.prepare('INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at, format) SELECT user_id, 0, 1, replace(room_json, ?, ?), saved_at, format FROM myroom_rooms WHERE user_id = ?').bind(trial, live, 'min'),
      ...[live, trial].map(id => db.prepare("INSERT INTO myroom_photo_reports (photo_id, user_id, reason, created_at) VALUES (?, 'siwon', 'privacy', 1)").bind(id)),
    ]);
    // Back to the trial for a while: everything of the released game waits for it.
    await clean(true);
    expect(await left()).toEqual([live, spare, trial].sort());
    expect(await left('myroom_photo_reports', 'photo_id')).toEqual([live, trial].sort());
    // What hangs there stays however long that takes, and a spare one goes a day later, as it always does.
    await clean(true, new Date(now.getTime() + 60 * DAY));
    expect(await left()).toEqual([live, trial].sort());
    await clean(false);
    expect([await left(), await left('myroom_photo_reports', 'photo_id')]).toEqual([[live], [live]]);
  });

  it('is used in the same moment as the room is kept, or neither happens', async () => {
    const used = async (id: string) => (await db.prepare('SELECT used_at FROM myroom_photos WHERE id = ?').bind(id).first<{ used_at: number }>())!.used_at;
    const old = await hang('min'), next = await upload('min'), before = (await room('min')).saved!;
    await db.prepare('UPDATE myroom_photos SET used_at = 5').run();
    // The photos cannot be written: then the room is not kept either, and the old photo still hangs there.
    await db.prepare("CREATE TRIGGER broken BEFORE UPDATE ON myroom_photos BEGIN SELECT RAISE(ABORT, 'broken'); END").run();
    const body = { lab: true, revision: before.revision, format: ROOM_FORMAT, room: { ...before.room, frame: next } };
    expect(await status('min', '/myroom/save', body)).toBeGreaterThanOrEqual(500);
    expect((await room('min')).saved).toEqual(before);
    expect([await status('siwon', '/myroom/photos/' + old), await status('siwon', '/myroom/photos/' + next)]).toEqual([200, 404]);
    await db.prepare('DROP TRIGGER broken').run();
    // A room that comes too late is not kept, and uses nothing.
    expect(await status('min', '/myroom/save', { ...body, revision: before.revision - 1 })).toBe(409);
    expect([await used(old), await used(next)]).toEqual([5, 5]);
    expect(await status('min', '/myroom/save', body)).toBe(200);
    expect([await used(old), await used(next)].every(at => at > 5)).toBe(true);
  });
});

describe('room guestbooks', () => {
  it('posts under the signed-in visitor, replays a lost response and leaves both rooms unchanged', async () => {
    const mine = await address('min'), theirs = await address('siwon'), path = '/myroom/guestbook/' + theirs;
    const before = await room('siwon');
    const input = { requestId: 'guestbook-1', text: '  안녕!\n  또 올게 ♡  ', author: 'yeseo' };
    const post = await get<GuestEntry>('min', path, input);
    expect(post).toMatchObject({ author: { name: 'min', roomId: mine }, mine: true, text: '안녕! 또 올게 ♡' });
    expect(await get('min', path, input)).toEqual(post);
    expect(await status('min', path, { ...input, text: '다른 글' })).toBe(409);
    expect(await get('siwon', '/myroom/guestbook')).toEqual({ latest: post.id });
    expect(await get('min', '/myroom/guestbook')).toEqual({ latest: null });
    const list = await get<GuestPage>('siwon', path);
    expect(list).toEqual({ entries: [{ ...post, mine: false }], more: false });
    expect(JSON.stringify(list)).not.toMatch(/userId|requestId|room_json|password/);
    expect(await get('min', '/myroom/guestbook/' + mine)).toEqual({ entries: [], more: false });
    expect(await room('siwon')).toEqual(before);
    const remove = path + '/' + post.id + '/remove';
    expect(await status('yeseo', remove, {})).toBe(404);
    expect(await status('siwon', remove, {})).toBe(200);
    expect(await status('min', path, input)).toBe(409);
    expect(await get('siwon', '/myroom/guestbook')).toEqual({ latest: null });
    expect(await db.prepare('SELECT message FROM myroom_guestbook WHERE id = ?').bind(post.id).first('message')).toBeNull();
    expect((await get<GuestPage>('min', path)).entries).toHaveLength(0);
  });
  it('separates lab and released addresses, rejects empty notes, and excludes inactive players', async () => {
    const path = '/myroom/guestbook/' + await address('siwon');
    const post = { requestId: 'guestbook-2', text: '🌷'.repeat(40) };
    expect(await status(null, path)).toBe(401);
    expect(await status('siwon', path, post)).toBe(403);
    expect(await status('admin', path, post)).toBe(403);
    for (const text of [' ', '\u200b', 'ㄱ\0ㄴ', post.text + 'x']) {
      expect(await status('min', path, { ...post, text })).toBe(400);
    }
    expect(await status('min', path, post)).toBe(200);
    const other = await db.prepare("SELECT room_id FROM myroom_addresses WHERE lab = 0 AND user_id = 'siwon'").first('room_id');
    for (const input of [undefined, post]) expect(await status('min', '/myroom/guestbook/' + other, input)).toBe(404);
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'min'").run();
    expect((await get<GuestPage>('siwon', path)).entries).toHaveLength(0);
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    for (const input of [undefined, post]) expect(await status('yeseo', path, input)).toBe(404);
  });
  it('keeps pages stable across new arrivals and bounds rapid submissions', async () => {
    const target = await address('min'), from = await address('siwon'), path = '/myroom/guestbook/' + target;
    await db.batch(Array.from({ length: 21 }, (_, i) => db.prepare(
      'INSERT INTO myroom_guestbook(room_id,author_room_id,request_id,message,created_at) VALUES(?,?,?,?,1)'
    ).bind(target, from, 'seed-' + i, String(i))));
    const page = await get<GuestPage>('min', path);
    expect(page.more).toBe(true);
    expect(page.entries[0].text).toBe('20');
    const first = { text: '발도장', requestId: 'guestbook-0' };
    for (let i = 0; i < 10; i++) expect(await status('siwon', path, { ...first, requestId: 'guestbook-' + i })).toBe(200);
    const latest = await get<GuestEntry>('siwon', path, first);
    expect(await status('siwon', path + '/' + latest.id + '/remove', {})).toBe(200);
    const limited = await ask('siwon', path, { ...first, requestId: 'guestbook-extra' });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    const tail = await get<GuestPage>('min', path + '?before=' + page.entries.at(-1)!.id);
    expect(tail.entries.map(x => x.text)).toEqual(['0']);
    expect(tail.more).toBe(false);
    expect(await status('siwon', path + '/' + tail.entries[0].id + '/remove', {})).toBe(200);
  });
});
