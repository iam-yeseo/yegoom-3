import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ids, initial, move, point, readRoom, restore, storePiece } from '../shared/room-layout';
import { ROOM_FORMAT, type RoomRecord, type VisitedRoom, type VisitList } from '../shared/myroom';
import type { RoomState } from '../shared/types';
import worker from '../worker';
import { hashToken } from '../worker/crypto';
import { catchDolls } from './room-fixtures';

// 0069 on the database as it is played with today: rooms kept by the app before it, and players without one.
const NEW = '0069_myroom_visits.sql';
const instance = createLocalD1();
let db: D1Database;
async function apply(names: string[]) {
  for (const name of names) {
    const statements: string[] = [];
    let sql = '';
    for (const source of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = source.trim();
      if (!line || line.startsWith('--')) continue;
      sql += line + '\n';
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(sql) || /\bEND;$/i.test(line))) { statements.push(sql); sql = ''; }
    }
    await db.batch(statements.map(one => db.prepare(one)));
  }
}
const cookie = (id: string) => Buffer.from(id).toString('hex').padEnd(64, '0');
async function ask<T>(who: string, path: string, input?: unknown): Promise<{ status: number; body: T }> {
  const response = await worker.fetch(new Request('https://example.org/api' + path, { method: input ? 'POST' : 'GET',
    headers: { Origin: 'https://example.org', 'Content-Type': 'application/json', Cookie: 'yegoom_session=' + cookie(who), 'X-Expected-User-Id': who }, ...(input ? { body: JSON.stringify(input) } : {}) }),
  { DB: db, ASSETS: {} } as never, { waitUntil() {}, passThroughOnException() {} } as never);
  return { status: response.status, body: await response.json() as T };
}

/** What the app before this one has written: no parts, none of the new furniture. */
function asBefore() {
  const layout = { ...restore(storePiece(initial, 'plant'), 'bed')!, stool: move(storePiece(initial, 'plant'), 'stool', point(6.5, 5.5)).pose };
  const pieces = Object.fromEntries(ids.slice(0, ids.indexOf('cherrychair')).map(id => [id, layout[id]]));
  return { layout, room: { layout: { ...pieces, look: { who: 'cat', paper: 'star', floor: 'mint' }, size: 8 }, dolls: { dolls: [1, 1, 5, null, null, null], chosen: true }, frame: null } };
}

describe('0069 over the rooms that are kept already', () => {
  const { layout, room } = asBefore(), text = JSON.stringify(room);
  let tables: unknown[], afterVisits: unknown[], gold: unknown;
  const others = async () => (await db.prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'myroom_%' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%' ORDER BY name").all()).results;
  const played = async () => (await db.prepare('SELECT id, user_id, score, gold, result_json FROM claw_plays ORDER BY id').all()).results;
  beforeAll(async () => {
    db = await instance.getD1Database('DB') as unknown as D1Database;
    const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort();
    expect(files).toContain(NEW);
    await apply(files.filter(name => name < NEW));
    for (const [id, active] of [['min', 1], ['siwon', 1], ['gone', 0]] as const) {
      await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role, active) VALUES (?1, ?1, ?1, 'x', 'player', ?2)").bind(id, active).run();
      await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await hashToken(cookie(id)), id, Date.now(), Date.now() + 86_400_000).run();
    }
    await catchDolls(db, 'min', 1);
    await db.prepare("INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at) VALUES ('min', 1, 7, ?, '2026-12-27T12:00:00.000Z')").bind(text).run();
    [tables, gold] = [await others(), await played()];
    // Compare the schema immediately around 0069, before later games change their own tables.
    await apply([NEW]);
    afterVisits = await others();
    await apply(files.filter(name => name > NEW));
  }, 60_000);
  afterAll(() => instance.dispose());

  it('leaves the kept rooms and everything outside them as they were', async () => {
    expect((await db.prepare('SELECT * FROM myroom_rooms').all()).results).toEqual([
      { user_id: 'min', lab: 1, revision: 7, room_json: text, saved_at: '2026-12-27T12:00:00.000Z', format: 1 }]);
    expect(afterVisits).toEqual(tables);
    expect(await played()).toEqual(gold);
    expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });

  it('gives every account two addresses of its own, and so does one that is made later', async () => {
    await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('new', 'new', 'new', 'x', 'player')").run();
    const { results } = await db.prepare('SELECT user_id, lab, room_id FROM myroom_addresses ORDER BY user_id, lab').all<{ user_id: string; lab: number; room_id: string }>();
    expect(results.map(row => row.user_id + row.lab)).toEqual(['gone0', 'gone1', 'min0', 'min1', 'new0', 'new1', 'siwon0', 'siwon1']);
    expect(new Set(results.map(row => row.room_id)).size).toBe(8);
    for (const { room_id } of results) expect(room_id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('does not keep an account from being deleted that has nothing but its addresses', async () => {
    await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('brief', 'brief', 'brief', 'x', 'player')").run();
    await db.prepare("DELETE FROM users WHERE id = 'brief'").run();
    expect(await db.prepare("SELECT COUNT(*) AS left_over FROM myroom_addresses WHERE user_id = 'brief'").first('left_over')).toBe(0);
  });

  it('opens the room from before as its owner left it, with the new things in the cabinet', async () => {
    const { body } = await ask<RoomState>('min', '/myroom'), opened = readRoom((body.saved!.room as RoomRecord).layout)!;
    expect(body.saved!.revision).toBe(7);
    expect(opened).toEqual({ ...layout, look: { who: 'cat', parts: null, paper: 'star', floor: 'mint' } });
  });

  it('shows it to the others at once, but no more dolls than there are', async () => {
    const { rooms } = (await ask<VisitList>('siwon', '/myroom/visits')).body;
    expect(rooms.map(({ name }) => name)).toEqual(['min', 'new']);
    const { body } = await ask<{ room: VisitedRoom }>('siwon', '/myroom/visits/' + rooms[0]!.roomId);
    expect(body.room).toMatchObject({ name: 'min', dolls: [1, null, null, null, null, null], picture: null, layout: { look: { who: 'cat', parts: null }, stool: layout.stool } });
  });

  it('lets the app from before go on saving until a newer one has', async () => {
    // Between the migration and the new app both are in use. What was wrong before stays allowed as long as it is not touched.
    const older = await ask<RoomState>('min', '/myroom/save', { lab: true, revision: 7, room });
    expect(older.status).toBe(200);
    expect(older.body.saved!.revision).toBe(8);
    const look = { who: 'cat', parts: { hair: 'curl', wear: 'pajama', acc: 'sprout' }, paper: 'moonarch', floor: 'oak' };
    const newer = await ask<RoomState>('min', '/myroom/save', { lab: true, revision: 8, format: ROOM_FORMAT, room: { ...room, layout: { ...layout, look } } });
    expect(newer.status).toBe(200);
    const late = await ask<{ error: { code: string } }>('min', '/myroom/save', { lab: true, revision: 9, room });
    expect(late.status).toBeGreaterThanOrEqual(400);
    expect((await ask<RoomState>('min', '/myroom')).body.saved!.room).toMatchObject({ layout: { look } });
  });

  it('can hold the rooms of the new app while the one before it is back', async () => {
    // That Worker neither knows `format` nor asks for it: this is the statement it saves with.
    const older = (who: string, revision: number, text: string) => db.prepare(`INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at)
      SELECT u.id, 1, ?2 + 1, ?3, '2026-12-29T12:00:00.000Z' FROM users u
      WHERE u.id = ?1 AND COALESCE((SELECT revision FROM myroom_rooms WHERE user_id = u.id AND lab = 1), 0) = ?2
      ON CONFLICT (user_id, lab) DO UPDATE SET revision = excluded.revision, room_json = excluded.room_json, saved_at = excluded.saved_at`)
      .bind(who, revision, text).run();
    const kept = async (who: string) => db.prepare('SELECT * FROM myroom_rooms WHERE user_id = ?').bind(who).first<{ revision: number; room_json: string; format: number }>();
    const sql = (await readFile(new URL('../scripts/myroom-hold.sql', import.meta.url), 'utf8')).split('\n').filter(line => !line.startsWith('--')).join('\n');
    await db.prepare(sql.trim()).run();
    const before = await kept('min');
    expect(before!.format).toBe(ROOM_FORMAT);
    await expect(older('min', before!.revision, text)).rejects.toThrow('MYROOM_HOLD');
    expect(await kept('min')).toEqual(before);
    // A room from before goes on as ever, a new one too.
    await older('siwon', 0, text);
    await older('siwon', 1, text);
    expect(await kept('siwon')).toMatchObject({ revision: 2, format: 1 });
    await db.prepare('DROP TRIGGER myroom_hold').run();
    const { status } = await ask<RoomState>('min', '/myroom/save', { lab: true, revision: before!.revision, format: ROOM_FORMAT, room: JSON.parse(before!.room_json) });
    expect(status).toBe(200);
  });
});
