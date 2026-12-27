import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ROOM_RULES, type RoomLevel } from '../shared/balance';
import { roomRoute } from '../worker/myroom';
import { seedPushDatabase } from './push-database';

let mf: Miniflare, db: D1Database;
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });
const now = new Date('2026-12-28T12:00:00+09:00');
const priced: RoomLevel[] = [{ tiles: 8, gold: 0 }, { tiles: 9, gold: 1000 }, { tiles: 10, gold: 3000 }, { tiles: 11, gold: null }];
const released = { levels: priced, lab: false };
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
    expect(state).toEqual({ lab: true, level: 1, levels: ROOM_RULES.levels });
    expect(state.levels.map(({ gold }) => gold)).toEqual([0, null, null, null, null]);
    for (const input of [{ level: 2, gold: 0 }, { level: 2, gold: null }, { level: 5, gold: 0 }, {}]) {
      await expect(roomRoute(db, actor('min'), input, now)).rejects.toMatchObject({ status: 409, code: 'ROOM_NOT_READY' });
    }
    expect(await gold('min')).toBe(1_000_000);
    expect((await roomRoute(db, actor('min'), undefined, now)).level).toBe(1);
  });

  it('keeps trials free even if the launch prices have been filled in', async () => {
    await grant('min', 5000);
    const rules = { lab: true, levels: priced };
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
