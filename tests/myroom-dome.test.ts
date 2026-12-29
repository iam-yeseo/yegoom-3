import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ROOM_RULES } from '../shared/balance';
import { ROOM_FORMAT, type RoomRecord, type SavedDolls } from '../shared/myroom';
import { initial, restore, storePiece } from '../shared/room-layout';
import { buyDome, dollsOnShow, roomRoute, saveRoom } from '../worker/myroom';
import { visitRoom } from '../worker/myroom-visits';
import { seedPushDatabase } from './push-database';
import { catchDolls } from './room-fixtures';

vi.mock('../shared/doll-list.json', async () => ({ default: (await import('./fixtures/doll-list.proposed.json')).default }));

let mf: Miniflare, db: D1Database;
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });
const now = new Date('2026-12-29T12:00:00+09:00');
const PRICE = 3000, trial = { ...ROOM_RULES, lab: true }, live = { ...ROOM_RULES, lab: false, dome: PRICE };
const placed = restore(initial, 'dome')!, none = Array<null>(6).fill(null);
const dolls = (places: SavedDolls['dolls'], dome?: number): SavedDolls => ({ dolls: [...places, ...none].slice(0, 6), chosen: true, ...(dome && { dome }) });
const read = async (id: string, rules: typeof ROOM_RULES = trial) => roomRoute(db, actor(id), undefined, now, rules);
const gold = async (id: string) => await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(id).first<number>('gold') ?? 0;
const grant = (id: string, amount: number) => db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
  VALUES (?1, ?2, 'gold', ?3, 'test', ?1, ?4)`).bind(crypto.randomUUID(), id, amount, now.toISOString()).run();
const buy = (id: string, requestId: unknown = crypto.randomUUID(), price: unknown = PRICE, rules: typeof ROOM_RULES = live) => buyDome(db, actor(id), { requestId, gold: price }, now, rules);
async function keep(id: string, change: Partial<RoomRecord>, { rules = trial, revision, format = ROOM_FORMAT }: { rules?: typeof ROOM_RULES; revision?: number; format?: number } = {}) {
  const { saved } = await read(id, rules);
  return saveRoom(db, actor(id), { lab: rules.lab, revision: revision ?? saved?.revision ?? 0, format, room: { layout: placed, dolls: null, frame: null, ...saved?.room, ...change } }, now, rules);
}
const visit = async (whose: string, rules: typeof ROOM_RULES = trial) => {
  const answer = await visitRoom(db, actor('siwon'), (await read(whose, rules)).roomId!, rules);
  return 'room' in answer ? answer.room : null;
};

beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
});
afterEach(async () => { await mf.dispose(); });

describe('what may stand in the glass case', () => {
  it('is a legendary doll that the player has', async () => {
    await catchDolls(db, 'min', 15, 1);
    expect((await keep('min', { dolls: dolls([1], 15) })).saved!.room.dolls).toEqual(dolls([1], 15));
    expect(await dollsOnShow(db, actor('min'), trial)).toEqual({ 1: 1, 15: 1 });
    await expect(keep('min', { dolls: dolls([], 1) })).rejects.toMatchObject({ status: 409, code: 'ROOM_DOLLS' });
    await expect(keep('siwon', { dolls: dolls([], 15) })).rejects.toMatchObject({ code: 'ROOM_DOLLS' });
    await expect(keep('min', { dolls: { ...dolls([]), dome: 99 } })).rejects.toMatchObject({ code: 'INVALID_ROOM' });
    expect((await read('min')).saved).toMatchObject({ revision: 1, room: { dolls: dolls([1], 15) } });
  });

  it('is not the one in the cabinet as well, from one device or from two', async () => {
    await catchDolls(db, 'min', 15);
    await expect(keep('min', { dolls: dolls([15], 15) })).rejects.toMatchObject({ code: 'ROOM_DOLLS' });
    // Two devices that both begin with the last one: only one of them has its way.
    const answers = await Promise.allSettled([keep('min', { dolls: dolls([15]) }, { revision: 0 }), keep('min', { dolls: dolls([], 15) }, { revision: 0 })]);
    expect(answers.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(answers.find(answer => answer.status === 'rejected')).toMatchObject({ reason: { code: 'ROOM_CONFLICT' } });
    expect(Object.values(await dollsOnShow(db, actor('min'), trial))).toEqual([1]);
    await catchDolls(db, 'min', 15);
    await keep('min', { dolls: dolls([15], 15) });
    expect(await dollsOnShow(db, actor('min'), trial)).toEqual({ 15: 2 });
  });

  it('stays where it is while the case is put away, and is not lost by an app that does not know it', async () => {
    await catchDolls(db, 'min', 15, 1);
    await keep('min', { dolls: dolls([1], 15) });
    await keep('min', { layout: storePiece(placed, 'dome') });
    expect((await read('min')).saved!.room.dolls).toEqual(dolls([1], 15));
    await expect(keep('min', { dolls: dolls([15], 15) })).rejects.toMatchObject({ code: 'ROOM_DOLLS' });
    // The version before this one has neither the piece nor the field, and may not write over them.
    await expect(keep('min', { dolls: dolls([1]) }, { format: ROOM_FORMAT - 1 })).rejects.toMatchObject({ status: 409 });
    expect((await read('min')).saved!.room.dolls).toEqual(dolls([1], 15));
  });

  it('goes on reading rooms from before there was one', async () => {
    await catchDolls(db, 'min', 1, 15);
    const { dome: _, ...before } = initial;
    await db.prepare(`INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at, format) VALUES ('min', 1, 4, ?, ?, 2)`)
      .bind(JSON.stringify({ layout: before, dolls: { dolls: [1, 15, null, null, null, null], chosen: true }, frame: null }), now.toISOString()).run();
    expect(await visit('min')).toMatchObject({ dolls: [1, 15, null, null, null, null], dome: null });
    expect((await keep('min', { layout: placed, dolls: dolls([1], 15) })).saved).toMatchObject({ revision: 5, room: { dolls: dolls([1], 15) } });
  });
});

describe('the glass case for others', () => {
  it('shows only what is out in the room, and nothing about the collection', async () => {
    await catchDolls(db, 'min', 15, 15, 1);
    await keep('min', { dolls: dolls([1, 15], 15) });
    const seen = (await visit('min'))!;
    expect(Object.keys(seen).sort()).toEqual(['dolls', 'dome', 'layout', 'name', 'picture', 'roomId']);
    expect(seen).toMatchObject({ dolls: [1, 15, null, null, null, null], dome: 15 });
    await keep('min', { layout: storePiece(placed, 'dome') });
    const without = await visit('min');
    expect(without).toMatchObject({ dolls: [1, 15, null, null, null, null], dome: null });
    expect(JSON.stringify(without!.layout)).not.toContain('"dome":{"x"');
    await keep('min', { layout: storePiece(placed, 'shelf') });
    expect(await visit('min')).toMatchObject({ dolls: null, dome: 15 });
    await keep('min', { layout: placed, dolls: dolls([1]) });
    expect(await visit('min')).toMatchObject({ dolls: [1, null, null, null, null, null], dome: null });
  });
});

describe('buying the glass case', () => {
  it('is not possible in the trial, without a price, or for an operator', async () => {
    await grant('min', 10_000); await grant('admin', 10_000);
    await expect(buy('min', undefined, PRICE, { ...trial, dome: PRICE })).rejects.toMatchObject({ code: 'ROOM_NOT_READY' });
    await expect(buy('min', undefined, PRICE, { ...live, dome: null })).rejects.toMatchObject({ code: 'ROOM_NOT_READY' });
    await expect(buy('min', undefined, 0, { ...live, dome: null })).rejects.toMatchObject({ code: 'ROOM_NOT_READY' });
    await expect(buy('admin')).rejects.toMatchObject({ status: 403 });
    for (const id of ['', 'x', 7, null]) await expect(buy('min', id)).rejects.toMatchObject({ status: 400 });
    expect(ROOM_RULES).toMatchObject({ lab: true, dome: null });
    expect([await gold('min'), await gold('admin')]).toEqual([10_000, 10_000]);
  });

  it('takes the price once, however often and from wherever it is asked for', async () => {
    await grant('min', 7000);
    await expect(buy('min', undefined, PRICE - 1)).rejects.toMatchObject({ code: 'ROOM_CHANGED' });
    const first = crypto.randomUUID(), other = crypto.randomUUID();
    const answers = await Promise.all([buy('min', first), buy('min', first), buy('min', other)]);
    const receipts = new Set(answers.map(({ dome }) => dome!.receipt));
    expect(receipts.size).toBe(1);
    expect([first, other]).toContain([...receipts][0]);
    expect(await gold('min')).toBe(4000);
    // Asked again after an answer that was lost, or from another device.
    expect((await buy('min', first)).dome).toEqual({ gold: PRICE, receipt: [...receipts][0] });
    expect((await read('min', live)).dome!.receipt).toBe([...receipts][0]);
    expect(await gold('min')).toBe(4000);
    expect((await db.prepare("SELECT amount, reason FROM ledger WHERE reference LIKE 'myroom:item:%'").all()).results).toEqual([{ amount: -PRICE, reason: '마이룸 유리 진열대' }]);
  });

  it('leaves the gold alone when there is too little of it', async () => {
    await grant('min', PRICE - 1);
    await expect(buy('min')).rejects.toMatchObject({ status: 409, code: 'NOT_ENOUGH_GOLD' });
    expect([await gold('min'), (await read('min', live)).dome!.receipt]).toEqual([PRICE - 1, null]);
  });

  it('comes before it stands in a room of the released game, whatever the trial had', async () => {
    await catchDolls(db, 'min', 15);
    await grant('min', PRICE);
    await keep('min', { dolls: dolls([], 15) });
    // The trial's room, its case and what was in it do not come along. The doll does.
    expect((await read('min', live)).saved).toBeNull();
    await expect(keep('min', { layout: placed }, { rules: live })).rejects.toMatchObject({ code: 'ROOM_ITEM' });
    await expect(keep('min', { layout: initial, dolls: dolls([], 15) }, { rules: live })).rejects.toMatchObject({ code: 'ROOM_ITEM' });
    await keep('min', { layout: initial, dolls: dolls([15]) }, { rules: live });
    await buy('min');
    await keep('min', { layout: placed, dolls: dolls([], 15) }, { rules: live });
    expect(await visit('min', live)).toMatchObject({ dome: 15 });
    expect(await gold('min')).toBe(0);
  });
});
