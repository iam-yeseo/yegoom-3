import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ROOM_RULES, type RoomLevel } from '../shared/balance';
import { ROOM_FORMAT, type RoomRecord } from '../shared/myroom';
import { initial, point, resize, storePiece, type Layout } from '../shared/room-layout';
import { hashToken } from '../worker/crypto';
import worker from '../worker';
import { roomRoute, saveRoom } from '../worker/myroom';
import { seedPushDatabase } from './push-database';
import { catchDolls, draw } from './room-fixtures';

let mf: Miniflare, db: D1Database;
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });
const now = new Date('2026-12-28T12:00:00+09:00');
const priced: RoomLevel[] = [{ tiles: 8, gold: 0 }, { tiles: 9, gold: 1000 }, { tiles: 10, gold: 3000 }, { tiles: 11, gold: null }];
const released = { levels: priced, lab: false, dome: null };
const read = (id: string) => roomRoute(db, actor(id), undefined, now, released);
const widen = (id: string, level: number, gold: number) => roomRoute(db, actor(id), { level, gold }, now, released);
const gold = async (id: string) => await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(id).first<number>('gold') ?? 0;
const grant = (id: string, amount: number) => db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
  VALUES (?1, ?2, 'gold', ?3, 'test', ?1, ?4)`).bind(crypto.randomUUID(), id, amount, now.toISOString()).run();

beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
});
afterEach(async () => { await mf.dispose(); });

describe('widening 마이룸 in D1', () => {
  it('is shut for everyone while no price is decided, however much gold there is', async () => {
    await grant('min', 1_000_000);
    const state = await roomRoute(db, actor('min'), undefined, now);
    expect(state).toEqual({ lab: true, level: 1, levels: ROOM_RULES.levels, saved: null, roomId: expect.stringMatching(/^[0-9a-f]{32}$/), takenDown: null, dome: { gold: null, receipt: null } });
    expect(state.levels.map(({ gold }) => gold)).toEqual([0, null, null, null, null]);
    for (const input of [{ level: 2, gold: 0 }, { level: 2, gold: null }, { level: 5, gold: 0 }, {}]) {
      await expect(roomRoute(db, actor('min'), input, now)).rejects.toMatchObject({ status: 409, code: 'ROOM_NOT_READY' });
    }
    expect(await gold('min')).toBe(1_000_000);
    expect((await roomRoute(db, actor('min'), undefined, now)).level).toBe(1);
  });

  it('keeps trials free even if the launch prices have been filled in', async () => {
    await grant('min', 5000);
    const rules = { lab: true, levels: priced, dome: null };
    await expect(roomRoute(db, actor('min'), { level: 2, gold: 1000 }, now, rules)).rejects.toMatchObject({ code: 'ROOM_NOT_READY' });
    expect(await gold('min')).toBe(5000);
    expect((await read('min')).level).toBe(1);
  });

  it('takes the price once for each level, one after the other, and stops at the first without a price', async () => {
    await grant('min', 5000);
    expect(await widen('min', 2, 1000)).toMatchObject({ level: 2 });
    // The answer was lost and the app asks again.
    expect(await widen('min', 2, 1000)).toMatchObject({ level: 2 });
    expect(await gold('min')).toBe(4000);
    expect(await widen('min', 3, 3000)).toMatchObject({ level: 3 });
    expect(await gold('min')).toBe(1000);
    await expect(widen('min', 4, 0)).rejects.toMatchObject({ code: 'ROOM_NOT_READY' });
    expect((await read('min')).level).toBe(3);
    expect((await read('siwon')).level).toBe(1);
  });

  it('charges once for two requests at the same moment', async () => {
    await grant('min', 5000);
    const answers = await Promise.all([widen('min', 2, 1000), widen('min', 2, 1000)]);
    expect(answers.map(({ level }) => level)).toEqual([2, 2]);
    expect(await gold('min')).toBe(4000);
  });

  it('refuses without enough gold, at another price, for a later level and for an admin', async () => {
    const before = await gold('min');
    if (before < 999) await grant('min', 999 - before);
    await expect(widen('min', 2, 1000)).rejects.toMatchObject({ status: 409, code: 'NOT_ENOUGH_GOLD' });
    await grant('min', 9000);
    await expect(widen('min', 2, 500)).rejects.toMatchObject({ code: 'ROOM_CHANGED' });
    await expect(widen('min', 3, 3000)).rejects.toMatchObject({ code: 'ROOM_CHANGED' });
    await expect(widen('admin', 2, 1000)).rejects.toMatchObject({ status: 403 });
    expect(await gold('min')).toBe(9999);
    expect((await read('min')).level).toBe(1);
  });
});

describe('the room that is kept with an account', () => {
  const trial = { lab: true, levels: ROOM_RULES.levels, dome: null };
  const wide: RoomRecord = { layout: resize(initial, 12), dolls: { dolls: [1, null, 3, null, null, 15], chosen: true }, frame: 'round-1' };
  const small: RoomRecord = { layout: initial, dolls: null, frame: null };
  const keep = (id: string, revision: number, room: unknown, rules: typeof ROOM_RULES = trial, lab = rules.lab) =>
    saveRoom(db, actor(id), { lab, revision, room }, now, rules);
  const kept = async (id: string, rules: typeof ROOM_RULES = trial) => (await roomRoute(db, actor(id), undefined, now, rules)).saved;

  beforeEach(async () => {
    await catchDolls(db, 'min', 1, 3, 15);
    for (const round of ['round-1', 'round-2']) await draw(db, 'min', round);
  });

  it('is the same on every device of the player, and nobody else has it', async () => {
    const { saved } = await keep('min', 0, wide);
    expect(saved).toEqual({ revision: 1, savedAt: now.toISOString(), room: wide });
    expect(await kept('min')).toEqual(saved);
    expect(await kept('siwon')).toBeNull();
    // Whose room it is never comes from what was sent.
    await saveRoom(db, actor('siwon'), { lab: true, revision: 0, room: small, user_id: 'min', userId: 'min' }, now, trial);
    expect(await kept('min')).toEqual(saved);
    expect((await kept('siwon'))!.room).toEqual(small);
    await expect(keep('siwon', 0, wide)).rejects.toMatchObject({ code: 'ROOM_CONFLICT' });
  });

  it('is never written over by a room that was made from an older one', async () => {
    await keep('min', 0, wide);
    for (const revision of [0, 2, 7]) await expect(keep('min', revision, small)).rejects.toMatchObject({ status: 409, code: 'ROOM_CONFLICT' });
    expect((await kept('min'))!.room).toEqual(wide);
    expect((await keep('min', 1, small)).saved).toMatchObject({ revision: 2, room: small });
  });

  it('is kept once when two devices finish at the same moment', async () => {
    await keep('min', 0, small);
    const answers = await Promise.allSettled([keep('min', 1, wide), keep('min', 1, { ...small, frame: 'round-2' })]);
    expect(answers.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await kept('min'))!.revision).toBe(2);
  });

  it('answers the same request again when the first answer was lost', async () => {
    await keep('min', 0, wide);
    expect((await keep('min', 0, wide)).saved).toMatchObject({ revision: 1, room: wide });
    expect((await kept('min'))!.revision).toBe(1);
  });

  it('expires with the trial: the released room begins anew, and gold stays', async () => {
    await grant('min', 500);
    const before = await gold('min');
    await keep('min', 0, wide);
    expect(await kept('min', released)).toBeNull();
    // A screen that was open since the trial cannot bring its room along.
    await expect(keep('min', 1, wide, released, true)).rejects.toMatchObject({ status: 409, code: 'ROOM_REOPENED' });
    await expect(keep('min', 0, wide, released)).rejects.toMatchObject({ status: 409, code: 'ROOM_TOO_LARGE' });
    expect((await keep('min', 0, small, released)).saved).toMatchObject({ revision: 1 });
    expect((await kept('min'))!.room).toEqual(wide);
    expect(await gold('min')).toBe(before);
  });

  it('has only sizes that were paid for once the game is released', async () => {
    await grant('min', 5000);
    const nine = { ...small, layout: resize(initial, 9) };
    await expect(keep('min', 0, nine, released)).rejects.toMatchObject({ code: 'ROOM_TOO_LARGE' });
    await widen('min', 2, 1000);
    expect((await keep('min', 0, nine, released)).saved!.room).toEqual(nine);
  });

  it('refuses what is not a room, and an account that is closed', async () => {
    const layout = { ...initial }, bad = (change: object) => ({ ...small, layout: { ...layout, ...change } });
    for (const room of [null, [], {}, 'room', { ...small, layout: [] }, bad({ size: '8' }), bad({ look: null }), bad({ sofa: null }),
      bad({ sofa: { x: 'a', y: 1, turn: 0 } }), bad({ sofa: { x: 1e9, y: 1, turn: 0 } }), bad({ sofa: { x: 1, y: 1, turn: 4 } }), bad({ '<b>': initial.sofa }),
      { ...small, dolls: { dolls: [1], chosen: true } }, { ...small, dolls: { dolls: [99, null, null, null, null, null], chosen: true } }, { ...small, frame: 'a b' }]) {
      await expect(keep('min', 0, room), JSON.stringify(room)).rejects.toMatchObject({ status: 400, code: 'INVALID_ROOM' });
    }
    for (const revision of [-1, .5, '0', null]) await expect(saveRoom(db, actor('min'), { lab: true, revision, room: small }, now, trial)).rejects.toMatchObject({ code: 'INVALID_ROOM' });
    // Nothing but the room itself is kept.
    const { saved } = await keep('min', 0, { ...small, note: 'x', layout: { ...layout, sofa: { ...initial.sofa, note: 'x' } } });
    expect(saved!.room).toEqual(small);
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    await expect(keep('siwon', 0, small)).rejects.toBeTruthy();
    expect(await kept('siwon')).toBeNull();
  });

  const put = (change: object): RoomRecord => ({ ...small, layout: { ...initial, ...change } as Layout & Record<string, unknown> });

  it('has only things there are, each where it can stand', async () => {
    await keep('min', 0, small);
    const middle = { ...point(4, 4), turn: 0 }, on = (parent: string, slot: number) => ({ x: 0, y: 0, turn: 0, parent, slot });
    for (const [code, change] of [
      ['ROOM_UNKNOWN', { throne: middle }], ['ROOM_UNKNOWN', { look: { ...initial.look, who: 'pirate' } }],
      ['ROOM_UNKNOWN', { look: { ...initial.look, parts: { hair: 'bob', wear: 'cape', acc: 'none' } } }],
      ['ROOM_MISPLACED', { sofa: { ...point(20, 20), turn: 0 } }], ['ROOM_MISPLACED', { stool: middle, lamp: middle }],
      ['ROOM_MISPLACED', { mug: on('sofa', 0) }], ['ROOM_MISPLACED', { mug: on('shelf', 9) }], ['ROOM_MISPLACED', { mug: on('nowhere', 0) }],
      ['ROOM_MISPLACED', { mug: on('desk', 0), cake: on('desk', 0) }], ['ROOM_MISPLACED', { girl: { ...initial.girl, seat: { id: 'throne', slot: 0 } } }],
    ] as const) {
      await expect(keep('min', 1, put(change)), JSON.stringify(change)).rejects.toMatchObject({ status: 409, code });
    }
    expect(await kept('min')).toMatchObject({ revision: 1, room: small });
    expect((await keep('min', 1, put({ look: { ...initial.look, parts: { hair: 'pony', wear: 'denim', acc: 'glasses' } } }))).saved!.revision).toBe(2);
  });

  it('shows no more of a doll than its owner has', async () => {
    const show = (...dolls: (number | null)[]) => ({ ...small, dolls: { dolls: [...dolls, ...Array(6 - dolls.length).fill(null)], chosen: true } });
    await keep('min', 0, show(1));
    for (const more of [show(1, 1), show(2), show(1, 3, 15, 3)]) await expect(keep('min', 1, more)).rejects.toMatchObject({ status: 409, code: 'ROOM_DOLLS' });
    // Whose dolls they are is asked of the account that is signed in.
    await expect(keep('siwon', 0, show(1))).rejects.toMatchObject({ code: 'ROOM_DOLLS' });
    expect((await kept('min'))!.room).toEqual(show(1));
    await catchDolls(db, 'min', 1);
    expect((await keep('min', 1, show(1, 1))).saved!.revision).toBe(2);
  });

  it('has a drawing in the frame only when its owner drew and finished it', async () => {
    await keep('min', 0, { ...small, frame: 'round-1' });
    await draw(db, 'siwon', 'theirs');
    await draw(db, 'min', 'unfinished', { status: 'open' });
    await draw(db, 'min', 'blank', { image: '' });
    for (const frame of ['theirs', 'unfinished', 'blank', 'no-such-round', 'photo-of-nobody']) {
      await expect(keep('min', 1, { ...small, frame }), frame).rejects.toMatchObject({ status: 409, code: 'ROOM_PICTURE' });
    }
    expect(await kept('min')).toMatchObject({ revision: 1, room: { frame: 'round-1' } });
  });

  it('can still be changed when something from before these rules is in it', async () => {
    const old = { ...small, layout: { ...initial, lamp: { ...point(4, 4), turn: 0 }, stool: { ...point(4, 4), turn: 0 }, look: { who: 'cat', paper: 'star', floor: 'lawn' } },
      dolls: { dolls: [9, 9, null, null, null, null], chosen: true }, frame: 'drawn-by-nobody' };
    await db.prepare("INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at) VALUES ('min', 1, 5, ?, ?)").bind(JSON.stringify(old), now.toISOString()).run();
    const next = { ...old, layout: { ...old.layout, plant: storePiece(initial, 'plant').plant } };
    expect((await keep('min', 5, next)).saved!.revision).toBe(6);
    await expect(keep('min', 6, { ...next, dolls: { dolls: [9, 9, 9, null, null, null], chosen: true } })).rejects.toMatchObject({ code: 'ROOM_DOLLS' });
    await expect(keep('min', 6, { ...next, layout: { ...next.layout, lamp: { ...point(4.1, 4), turn: 0 } } })).rejects.toMatchObject({ code: 'ROOM_MISPLACED' });
  });

  it('is not written over by an app from before photos and parts, which would lose them', async () => {
    const send = (revision: number, room: RoomRecord, format?: number) => saveRoom(db, actor('min'), { lab: true, revision, room, ...(format && { format }) }, now, trial);
    const own = put({ look: { ...initial.look, parts: { hair: 'pony', wear: 'denim', acc: 'none' } } });
    // An old app may go on with a room that an old app has kept.
    await send(0, small);
    await send(1, wide);
    await send(2, own, ROOM_FORMAT);
    await expect(send(3, small)).rejects.toMatchObject({ status: 409, code: 'ROOM_OUTDATED' });
    expect(await kept('min')).toMatchObject({ revision: 3, room: own });
    expect((await send(3, small, ROOM_FORMAT)).saved!.revision).toBe(4);
  });

  it('is saved through the Worker only for the account whose screen it is', async () => {
    const cookies: Record<string, string> = {};
    for (const id of ['min', 'siwon']) {
      cookies[id] = (id === 'min' ? 'ab' : 'cd').repeat(32);
      await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .bind(await hashToken(cookies[id]!), id, Date.now(), Date.now() + 86_400_000).run();
    }
    const waiting: Promise<unknown>[] = [];
    const call = async (path: string, cookie: string | null, account: string | null, input?: unknown, origin = 'https://example.org') => {
      const response = await worker.fetch(new Request('https://example.org/api/myroom' + path, { method: input ? 'POST' : 'GET',
        headers: { ...(cookie ? { Cookie: `yegoom_session=${cookie}` } : {}), Origin: origin, 'Content-Type': 'application/json', ...(account ? { 'X-Expected-User-Id': account } : {}) },
        ...(input ? { body: JSON.stringify(input) } : {}) }),
      { DB: db, ASSETS: {} } as never, { waitUntil: (work: Promise<unknown>) => { waiting.push(work); }, passThroughOnException() {} } as never);
      return { status: response.status, body: await response.json() as { error?: { code: string }; saved?: { room: RoomRecord } | null } };
    };
    const input = { lab: ROOM_RULES.lab, revision: 0, room: small };
    expect((await call('/save', null, 'min', input)).status).toBe(401);
    expect((await call('/save', cookies.siwon!, 'min', input)).body.error!.code).toBe('ACCOUNT_CHANGED');
    expect((await call('/save', cookies.siwon!, null, input)).body.error!.code).toBe('ACCOUNT_CHANGED');
    expect((await call('/save', cookies.min!, 'min', input, 'https://elsewhere.example')).status).toBe(403);
    expect((await call('/save', cookies.min!, 'min')).status).toBe(405);
    expect((await call('/save', cookies.min!, 'min', { ...input, room: { ...small, frame: 'x'.repeat(40_000) } })).status).toBe(413);
    expect(await kept('min')).toBeNull();
    expect((await call('/save', cookies.min!, 'min', input)).status).toBe(200);
    expect((await call('', cookies.min!, 'min')).body.saved!.room).toEqual(small);
    expect((await call('', cookies.siwon!, 'siwon')).body.saved).toBeNull();
    await Promise.all(waiting);
  });
});
