import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { YACHT_RULES } from '../shared/balance';
import { notificationText } from '../shared/notifications';
import { scoreSource } from '../shared/ranking-periods';
import { YACHT_CATEGORIES, yachtResults, type YachtResponse, type YachtState } from '../shared/yacht';
import { readConsoleHistory } from '../worker/console';
import { readNotifications } from '../worker/notifications';
import { readGameSwitches, saveGameSwitch } from '../worker/game-switches';
import { yachtRoute } from '../worker/yacht';
import { yachtSingleRoute } from '../worker/yacht-single';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
let mf: Miniflare;
let db: Database;
const d1 = () => db as unknown as D1Database;
const NOW = Date.parse('2026-11-22T15:00:00+09:00');
const WAIT = YACHT_RULES.skipAfterMs;
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });
const read = async (user = 'min', now = NOW) =>
  (await yachtRoute(d1(), actor(user), undefined, 'GET', undefined, new Date(now)) as YachtResponse).yacht;
const act = async (user: string, action: string, state: YachtState, input: Record<string, unknown> = {}, now = NOW, roll = () => 6) =>
  (await yachtRoute(d1(), actor(user), action, 'POST', { version: state.version, ...input }, new Date(now), undefined, roll) as YachtResponse).yacht;
const start = async (user = 'min') => act(user, 'start', await read());
const admin = { ...actor('admin'), sessionHash: 'yacht-test-session' };
const setEnabled = (enabled: boolean, at = NOW) => saveGameSwitch(d1(), admin, 'yacht', { enabled }, new Date(at));
const scores = async (id: string) => (await db.prepare(`SELECT user_id, amount, reason, reference, week_start FROM ledger
    WHERE reference LIKE ? ORDER BY user_id`).bind(`yacht:${id}:%`)
  .all<{ user_id: string; amount: number; reason: string; reference: string; week_start: string }>()).results;

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  for (const name of (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort()) {
    let statement = '';
    for (const source of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = source.trim();
      if (!line || line.startsWith('--')) continue;
      statement += `${line}\n`;
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(statement) || /\bEND;$/i.test(line))) {
        await db.prepare(statement).run();
        statement = '';
      }
    }
  }
  for (const user of ['min', 'siwon', 'yeseo', 'admin']) {
    await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, 'x', ?)").bind(user, user, user, actor(user).role).run();
  }
});
afterAll(async () => { await mf.dispose(); });
beforeEach(async () => {
  await db.batch([
    db.prepare('UPDATE yacht_state SET game_json = NULL, version = version + 1'),
    db.prepare('DELETE FROM notifications'),
    db.prepare("DELETE FROM admin_changes WHERE target IN ('switch:yacht', 'switch:yacht-single')"),
    db.prepare("DELETE FROM game_switches WHERE game_id IN ('yacht', 'yacht-single')"),
    db.prepare('DELETE FROM yacht_single_state'),
    db.prepare('UPDATE users SET active = 1'),
    db.prepare('INSERT OR REPLACE INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind(admin.sessionHash, admin.id, Date.now() + 86_400_000, Date.now()),
  ]);
});

describe('야추다이스 in D1', () => {
  it('restricts the switch to active admins and audits actual transitions once, including concurrent retries', async () => {
    const initial = await read();
    expect(initial.enabled).toBe(true);
    expect((await readGameSwitches(d1())).yacht).toBe(true);
    await expect(saveGameSwitch(d1(), { ...actor('min'), sessionHash: 'player' }, 'yacht', { enabled: false }, new Date(NOW)))
      .rejects.toMatchObject({ code: 'ADMIN_ONLY' });
    await expect(saveGameSwitch(d1(), admin, 'yacht', { enabled: 'false' }, new Date(NOW))).rejects.toMatchObject({ code: 'INVALID_SETTING' });
    await expect(saveGameSwitch(d1(), { ...admin, sessionHash: 'revoked' }, 'yacht', { enabled: false }, new Date(NOW)))
      .rejects.toMatchObject({ code: 'ADMIN_ONLY' });
    const before = await read();
    await Promise.all([setEnabled(false), setEnabled(false)]);
    const disabled = await read();
    expect(disabled).toEqual({ ...before, enabled: false, version: before.version + 1 });
    expect((await readGameSwitches(d1())).yacht).toBe(false);
    await expect(act('min', 'start', disabled)).rejects.toMatchObject({ status: 409, code: 'GAME_PAUSED' });
    const later = NOW + WAIT;
    await Promise.all([setEnabled(true, later), setEnabled(true, later)]);
    expect(await read()).toEqual({ ...before, version: before.version + 2 });
    expect((await readConsoleHistory(d1(), { before: null, kind: null })).changes).toMatchObject([
      { target: 'switch:yacht', before: { enabled: false }, after: { enabled: true }, effectiveFrom: new Date(later).toISOString() },
      { target: 'switch:yacht', before: { enabled: true }, after: { enabled: false }, effectiveFrom: new Date(NOW).toISOString() },
    ]);
    expect((await start()).game?.turnId).toBe('min');
  });

  it('preserves dice and scores, invalidates stale polls and writes, and restarts the ten-minute wait on resume', async () => {
    const rolled = await act('min', 'roll', await start());
    const scored = await act('min', 'score', rolled, { category: 'sixes' });
    const turn = await act('siwon', 'roll', scored);
    const held = await act('siwon', 'hold', turn, { index: 1 }, NOW + 1000);
    const stop = NOW + 1000 + WAIT / 3;
    const resume = stop + 2 * WAIT;
    await setEnabled(false, stop);
    await setEnabled(false, stop + WAIT);
    const disabled = await read('min', resume);
    expect(disabled).toEqual({ ...held, version: held.version + 1, enabled: false });
    const poll = (version: number) => yachtRoute(d1(), actor('min'), undefined, 'GET', undefined, new Date(resume), version);
    expect(await poll(held.version)).toMatchObject({ yacht: disabled });
    expect(await poll(disabled.version)).toMatchObject({ unchanged: true });
    for (const action of ['start', 'roll', 'hold', 'score', 'takeover']) {
      await expect(act(action === 'takeover' ? 'min' : 'siwon', action, disabled, { category: 'yacht', index: 1 }, resume))
        .rejects.toMatchObject({ status: 409, code: 'GAME_PAUSED' });
    }
    expect(await read('siwon', resume)).toEqual(disabled);
    await setEnabled(true, resume);
    const active = await read('siwon', resume);
    expect(active).toEqual({ ...held, version: held.version + 2, game: { ...held.game, lastActionAt: resume } });
    expect(await db.prepare("SELECT json_extract(game_json, '$.lastActionAt') AS t FROM yacht_state").first('t')).toBe(NOW + 1000);
    expect(await poll(disabled.version)).toMatchObject({ yacht: active });
    await expect(act('siwon', 'roll', held, {}, resume)).rejects.toMatchObject({ code: 'CHANGED' });
    const deadline = resume + WAIT;
    await expect(act('min', 'takeover', active, {}, deadline - 1)).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    const proxy = await act('min', 'takeover', active, {}, deadline);
    expect(proxy.game).toMatchObject({ turnId: 'siwon', controllerId: 'min', rolls: 1, held: [false, true, false, false, false] });
    const reroll = await act('min', 'roll', proxy, {}, deadline, () => 3);
    expect(reroll.game?.dice).toEqual([3, 6, 3, 3, 3]);
  });

  it('rejects a score already in flight when the switch changes, without notifying the next player', async () => {
    const rolled = await act('min', 'roll', await start());
    const database = d1();
    let loaded = false;
    const interleaved = {
      prepare: (sql: string) => database.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        const result = await database.batch(statements);
        if (!loaded) {
          loaded = true;
          await setEnabled(false);
        }
        return result;
      },
    } as D1Database;
    await expect(yachtRoute(interleaved, actor('min'), 'score', 'POST',
      { version: rolled.version, category: 'yacht' }, new Date(NOW))).rejects.toMatchObject({ code: 'CHANGED' });
    expect(await read()).toEqual({ ...rolled, enabled: false, version: rolled.version + 1 });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM notifications').first('n')).toBe(0);
  });

  it('rolls back the audit record if pausing the game fails', async () => {
    const state = await start();
    await db.prepare(`CREATE TRIGGER fail_pause BEFORE UPDATE OF version ON yacht_state
      BEGIN SELECT RAISE(ABORT, 'fixture'); END`).run();
    try { await expect(setEnabled(false)).rejects.toThrow(); }
    finally { await db.prepare('DROP TRIGGER fail_pause').run(); }
    expect(await read()).toEqual(state);
    expect((await readConsoleHistory(d1(), { before: null, kind: null })).changes).toEqual([]);
  });

  it('seats active players, keeps a single shared game and trusts only server rolls and scores', async () => {
    const idle = await read();
    expect(idle.game).toBeNull();
    await expect(act('admin', 'start', idle)).rejects.toMatchObject({ status: 403 });
    const first = await act('siwon', 'start', idle, { players: ['siwon', 'admin'] });
    expect(first.game!.seats.map(seat => seat.player.id)).toEqual(['siwon', 'yeseo', 'min']);
    await expect(act('min', 'start', first)).rejects.toMatchObject({ code: 'GAME_ACTIVE' });
    await expect(act('min', 'roll', first)).rejects.toMatchObject({ status: 403 });
    await expect(act('admin', 'takeover', first, {}, NOW + WAIT)).rejects.toMatchObject({ status: 403 });
    const rolled = await act('siwon', 'roll', first, { action: 'takeover', dice: [1, 1, 1, 1, 1] });
    expect(rolled.game!.dice).toEqual([6, 6, 6, 6, 6]);
    expect(await read('admin')).toEqual(rolled);
    await expect(act('siwon', 'roll', first)).rejects.toMatchObject({ code: 'CHANGED' });
    await expect(act('siwon', 'hold', rolled, { index: '1' })).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    await expect(act('siwon', 'score', rolled, { category: '__proto__' })).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    const scored = await act('siwon', 'score', rolled, { category: 'ones', score: 500, for: 'min' });
    expect(scored.game).toMatchObject({ turnId: 'yeseo', lastScore: { by: 'siwon', for: 'siwon', category: 'ones', score: 0 } });
    expect(scored.game!.seats[0]!.card).toEqual({ ones: 0 });
    const { notifications } = await readNotifications(d1(), 'yeseo', null, new Date(NOW));
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.payload).toEqual({ kind: 'turn', game: 'yacht' });
    expect(notificationText(notifications[0]!, id => id).link).toBe('#/play/yacht');
  });

  it('counts inactivity from the last hold, gives one proxy control and keeps the original card and remaining rolls', async () => {
    const rolled = await act('min', 'roll', await start());
    const held = await act('min', 'hold', rolled, { index: 2 }, NOW + 2000);
    const deadline = NOW + 2000 + WAIT;
    await expect(act('yeseo', 'takeover', held, {}, deadline - 1)).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    const attempts = await Promise.allSettled(['siwon', 'yeseo'].map(user => act(user, 'takeover', held, {}, deadline)));
    expect(attempts.filter(entry => entry.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find(entry => entry.status === 'rejected')?.reason).toMatchObject({ code: 'CHANGED' });
    const proxy = await read('min', deadline), by = proxy.game!.controllerId!;
    expect(proxy.game).toMatchObject({ turnId: 'min', rolls: 1, held: [false, false, true, false, false] });
    await expect(act('min', 'roll', proxy, {}, deadline)).rejects.toMatchObject({ status: 403 });
    const twice = await act(by, 'roll', proxy, {}, deadline, () => 1);
    expect(twice.game!.dice).toEqual([1, 1, 6, 1, 1]);
    const third = await act(by, 'roll', twice, {}, deadline, () => 3);
    await expect(act(by, 'roll', third, {}, deadline)).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    const next = await act(by, 'score', third, { category: 'fourKind' }, deadline);
    expect(next.game).toMatchObject({ turnId: 'siwon', controllerId: 'siwon', rolls: 0, lastScore: { by, for: 'min', score: 18 } });
    expect(next.game!.seats.map(seat => seat.card)).toEqual([{ fourKind: 18 }, {}, {}]);
  });

  it('does not notify a proxy whose own turn comes next, and still notifies the player after them', async () => {
    const late = NOW + WAIT;
    const proxy = await act('siwon', 'takeover', await start(), {}, late);
    const rolled = await act('siwon', 'roll', proxy, {}, late);
    const own = await act('siwon', 'score', rolled, { category: 'sixes' }, late);
    expect(own.game).toMatchObject({ turnId: 'siwon', controllerId: 'siwon', lastScore: { by: 'siwon', for: 'min' } });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM notifications').first('n')).toBe(0);
    await act('siwon', 'score', await act('siwon', 'roll', own, {}, late), { category: 'sixes' }, late);
    expect((await db.prepare('SELECT user_id FROM notifications').all()).results).toEqual([{ user_id: 'yeseo' }]);
  });

  it('invalidates roster changes, survives a temporary absence, and never grants the new player a proxy turn', async () => {
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'yeseo'").run();
    const first = await start();
    expect(await yachtRoute(d1(), actor('min'), undefined, 'GET', undefined, new Date(NOW), first.version)).toMatchObject({ unchanged: true });
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    const paused = await read();
    expect(paused.game).toBeNull();
    await expect(act('min', 'start', paused)).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    await db.prepare("UPDATE users SET active = 1").run();
    const back = await read();
    expect(back.version).toBeGreaterThan(paused.version);
    expect(back.game).toEqual(first.game);
    await expect(act('min', 'roll', first)).rejects.toMatchObject({ code: 'CHANGED' });
    await expect(act('yeseo', 'takeover', back, {}, NOW + WAIT)).rejects.toMatchObject({ code: 'NOT_SEATED' });
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    const fresh = await start();
    expect(fresh.game!.id).not.toBe(first.game!.id);
    expect(fresh.game!.seats.map(seat => seat.player.id)).toEqual(['min', 'yeseo']);
  });

  it('resumes across the close, settles joint places exactly once, and rolls back a failed settlement', async () => {
    let state = await start();
    const closed = Date.parse('2026-11-22T23:50:00+09:00');
    await expect(act('min', 'roll', state, {}, closed)).rejects.toMatchObject({ code: 'PLAY_CLOSED' });
    const midnight = Date.parse('2026-11-23T00:00:00+09:00');
    for (const category of YACHT_CATEGORIES) {
      for (const user of ['min', 'siwon', 'yeseo']) {
        state = await act(user, 'roll', state, {}, midnight, () => user === 'yeseo' ? 1 : 6);
        if (category === 'yacht' && user === 'yeseo') break;
        state = await act(user, 'score', state, { category }, midnight);
      }
    }
    const id = state.game!.id;
    const finish = () => act('yeseo', 'score', state, { category: 'yacht' }, midnight);
    await db.prepare(`CREATE TRIGGER fail_yacht BEFORE INSERT ON ledger WHEN NEW.user_id = 'siwon'
      BEGIN SELECT RAISE(ABORT, 'fixture'); END`).run();
    try { await expect(finish()).rejects.toThrow(); }
    finally { await db.prepare('DROP TRIGGER fail_yacht').run(); }
    expect(await scores(id)).toEqual([]);
    expect(await read('min', midnight)).toEqual(state);
    const results = await Promise.allSettled([finish(), finish()]);
    expect(results.filter(entry => entry.status === 'fulfilled')).toHaveLength(1);
    const ended = await read('min', midnight);
    expect(ended.game).toMatchObject({ status: 'ended', turnId: null, controllerId: null, round: 12 });
    const paid = await scores(id);
    expect(paid.map(row => [row.user_id, row.amount])).toEqual([['min', 5], ['siwon', 5], ['yeseo', 1]]);
    expect(paid.every(row => row.week_start === '2026-11-23' && scoreSource(row.reference, row.reason).game === 'yacht')).toBe(true);
    expect((await act('yeseo', 'start', ended, {}, midnight)).game!.id).not.toBe(id);
  });

  it('allows a proxy for a departed seat, omitting its notification and excluding it from the final places', async () => {
    const first = await start();
    // Fast-forward the fixture to the first two players in the last round.
    const game = first.game!;
    game.round = 12;
    for (const seat of game.seats) seat.card = Object.fromEntries(YACHT_CATEGORIES.slice(0, -1).map(category => [category, 0]));
    await db.prepare('UPDATE yacht_state SET game_json = ?').bind(JSON.stringify(game)).run();
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    const min = await act('min', 'roll', await read());
    const turn = await act('min', 'score', min, { category: 'yacht' });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'siwon'").first('n')).toBe(0);
    const timeout = NOW + WAIT;
    const proxy = await act('min', 'takeover', turn, {}, timeout);
    const rolled = await act('min', 'roll', proxy, {}, timeout);
    const next = await act('min', 'score', rolled, { category: 'yacht' }, timeout);
    const last = await act('yeseo', 'roll', next, {}, timeout);
    await act('yeseo', 'score', last, { category: 'yacht' }, timeout);
    await db.prepare("UPDATE users SET active = 1").run();
    const ended = (await read('siwon', timeout)).game!;
    expect(ended.seats[1]).toMatchObject({ inactive: true, card: { yacht: 50 } });
    expect(yachtResults(ended).map(entry => entry.userId)).toEqual(['min', 'yeseo']);
    expect((await scores(game.id)).map(row => row.user_id)).toEqual(['min', 'yeseo']);
  });
});

describe('야추다이스 싱글 in D1', () => {
  // Each scenario gets its own timestamps because the ledger is append-only.
  const solo = (user: string, now: Date) => ({
    read: async () => (await yachtSingleRoute(d1(), actor(user), undefined, 'GET', undefined, now)).yacht,
    act: async (action: string, state: YachtState, input: Record<string, unknown> = {}, face = 6) =>
      (await yachtSingleRoute(d1(), actor(user), action, 'POST', { version: state.version, ...input }, now, () => face)).yacht,
  });
  const entries = async (now: Date) => (await db.prepare(`SELECT user_id, currency, amount, reference FROM ledger
    WHERE created_at = ? ORDER BY user_id`).bind(now.toISOString()).all()).results;
  const reward = (user: string, date: string) => ({
    user_id: user, currency: 'gold', amount: 100, reference: `yacht-single:${user}:${date}:gold`,
  });
  const complete = async (player: ReturnType<typeof solo>, face: number) => {
    let state = await player.act('start', await player.read(), {}, face);
    for (const category of YACHT_CATEGORIES) {
      if (!state.game!.rolls) state = await player.act('roll', state, {}, face);
      state = await player.act('score', state, { category });
    }
    return state;
  };

  it('starts once with server dice, keeps cards private and pays each player independently', async () => {
    const now = new Date('2026-11-24T11:00:00+09:00');
    const min = solo('min', now), siwon = solo('siwon', now);
    const shared = await start();
    const idle = await min.read();
    expect(idle).toMatchObject({ game: null, single: { best: null, rewardDate: null } });
    expect(await entries(now)).toEqual([]);
    await expect(yachtSingleRoute(d1(), actor('min'), 'start', 'POST', {}, now)).rejects.toMatchObject({ code: 'CHANGED' });
    const play = () => min.act('start', idle, { players: ['siwon'], dice: [1, 1, 1, 1, 1] });
    const attempts = await Promise.allSettled([play(), play()]);
    expect(attempts.filter(entry => entry.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find(entry => entry.status === 'rejected')?.reason).toMatchObject({ code: 'CHANGED' });
    const first = await min.read();
    expect(first.game).toMatchObject({ rolls: 1, dice: [6, 6, 6, 6, 6], turnId: 'min', controllerId: 'min' });
    expect(first.game!.seats.map(seat => seat.player.id)).toEqual(['min']);
    expect(first.players.map(player => player.id)).toEqual(['min']);
    await expect(min.act('start', first)).rejects.toMatchObject({ code: 'GAME_ACTIVE' });
    await expect(min.act('takeover', first)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(min.act('score', first, { category: '__proto__' })).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    const held = await min.act('hold', first, { index: 1 });
    const rolled = await min.act('roll', held, {}, 3);
    expect(held.single?.leaders).toBeUndefined();
    expect(rolled.single?.leaders).toBeUndefined();
    expect(rolled.game!.dice).toEqual([3, 6, 3, 3, 3]);
    const scored = await min.act('score', rolled, { category: 'fourKind', score: 500, for: 'siwon' });
    expect(scored.game).toMatchObject({ round: 2, rolls: 0, lastScore: { by: 'min', for: 'min', score: 18 } });
    const other = await siwon.read();
    expect(other).toMatchObject({ game: null, single: { best: null, rewardDate: null } });
    await siwon.act('start', other);
    expect(scored.single?.leaders).toBeUndefined();
    expect(await min.read()).toEqual({ ...scored, single: { ...scored.single, leaders: [] } });
    expect(await read()).toEqual(shared);
    expect(await entries(now)).toEqual([reward('min', '2026-11-24'), reward('siwon', '2026-11-24')]);
  });

  it('credits a resumed game at the first successful roll after KST midnight', async () => {
    const before = new Date('2026-11-25T23:49:59+09:00'), midnight = new Date('2026-11-26T00:00:00+09:00');
    const yesterday = solo('min', before), today = solo('min', midnight);
    const first = await yesterday.act('start', await yesterday.read());
    expect(await entries(before)).toEqual([reward('min', '2026-11-25')]);
    await expect(solo('min', new Date('2026-11-25T23:50:00+09:00')).act('roll', first)).rejects.toMatchObject({ code: 'PLAY_CLOSED' });
    expect(first.single?.leaders).toBeUndefined();
    expect(await today.read()).toEqual({ ...first, single: { ...first.single, leaders: [] } });
    const held = await today.act('hold', first, { index: 0 });
    const scored = await today.act('score', held, { category: 'sixes' });
    await expect(today.act('roll', held)).rejects.toMatchObject({ code: 'CHANGED' });
    expect(scored.single?.rewardDate).toBe('2026-11-25');
    expect(await entries(midnight)).toEqual([]);
    const attempts = await Promise.allSettled([today.act('roll', scored), today.act('roll', scored)]);
    expect(attempts.filter(entry => entry.status === 'fulfilled')).toHaveLength(1);
    const next = await today.read();
    expect(next.single?.rewardDate).toBe('2026-11-26');
    expect(next.game?.rolls).toBe(1);
    await today.act('roll', next);
    expect(await entries(midnight)).toEqual([reward('min', '2026-11-26')]);
  });

  it('keeps the best and last card across replays without ranking points, extra gold or turn notifications', async () => {
    const now = new Date('2026-11-27T12:00:00+09:00');
    const player = solo('yeseo', now);
    for (const face of [6, 1]) {
      const state = await complete(player, face);
      expect(state.game).toMatchObject({ status: 'ended', round: 12, turnId: null, controllerId: null });
      expect(state.game!.seats[0]!.card.choice).toBe(face * 5);
      expect(state.single).toEqual({ best: 170, rewardDate: '2026-11-27', leaders: [{ player: state.players[0], best: 170, rank: 1 }] });
      expect(await player.read()).toEqual(state);
    }
    expect(await entries(now)).toEqual([reward('yeseo', '2026-11-27')]);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM notifications').first('n')).toBe(0);
  });

  it('restarts only an unfinished card, keeps the best and pays the day once, and stays solo only', async () => {
    const now = new Date('2026-12-01T12:00:00+09:00');
    const player = solo('min', now);
    const idle = await player.read();
    await expect(player.act('restart', idle)).rejects.toMatchObject({ code: 'CHANGED' });
    await expect(yachtRoute(d1(), actor('min'), 'restart', 'POST', { version: (await read()).version }, now))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
    const first = await player.act('start', idle);
    const scored = await player.act('score', first, { category: 'choice' });
    expect(scored.game!.seats[0]!.card).toEqual({ choice: 30 });
    const attempts = await Promise.allSettled([player.act('restart', scored, {}, 2), player.act('restart', scored, {}, 2)]);
    expect(attempts.filter(entry => entry.status === 'fulfilled')).toHaveLength(1);
    const restarted = await player.read();
    expect(restarted.game!.id).not.toBe(first.game!.id);
    expect(restarted.game).toMatchObject({ status: 'playing', round: 1, rolls: 1, dice: [2, 2, 2, 2, 2], lastScore: null });
    expect(restarted.game!.seats[0]!.card).toEqual({});
    expect(restarted.single).toMatchObject({ best: null, rewardDate: '2026-12-01' });
    let state = restarted;
    for (const category of YACHT_CATEGORIES) {
      if (!state.game!.rolls) state = await player.act('roll', state);
      state = await player.act('score', state, { category });
    }
    expect(state.game!.status).toBe('ended');
    await expect(player.act('restart', state)).rejects.toMatchObject({ code: 'CHANGED' });
    expect((await player.read()).single?.best).toBe(state.single?.best);
    expect(await entries(now)).toEqual([reward('min', '2026-12-01')]);

    // A card carried over midnight earns the new day's gold when started over.
    const night = new Date('2026-12-02T23:00:00+09:00'), morning = new Date('2026-12-03T09:00:00+09:00');
    const late = await solo('siwon', night).act('start', await solo('siwon', night).read());
    const fresh = await solo('siwon', morning).act('restart', late);
    expect(fresh.single?.rewardDate).toBe('2026-12-03');
    expect(await entries(morning)).toEqual([reward('siwon', '2026-12-03')]);
  });

  it('shares only active players’ completed best scores, with tied places and private cards and rewards', async () => {
    const now = new Date('2026-11-30T12:00:00+09:00');
    const min = solo('min', now), siwon = solo('siwon', now), yeseo = solo('yeseo', now);
    const idle = await yeseo.read();
    const first = await complete(min, 6);
    const tied = await complete(siwon, 6);
    const top = [first, tied].map(state => ({ player: state.players[0], best: 170, rank: 1 }));
    expect(await yeseo.read()).toEqual({ ...idle, single: { best: null, rewardDate: null, leaders: top } });

    const third = await complete(yeseo, 1);
    expect(third.single?.leaders).toEqual([...top, { player: idle.players[0], best: 70, rank: 3 }]);
    expect(await yeseo.read()).toEqual(third);

    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    const leaders = [top[0], { player: idle.players[0], best: 70, rank: 2 }];
    expect((await yeseo.read()).single?.leaders).toEqual(leaders);
    expect(await solo('admin', now).read()).toMatchObject({
      game: null, players: [], single: { best: null, rewardDate: null, leaders },
    });
    expect(await entries(now)).toEqual(['min', 'siwon', 'yeseo'].map(user => reward(user, '2026-11-30')));
  });

  it('rejects admins, inactive users and paused play without affecting multiplayer', async () => {
    const now = new Date('2026-11-28T10:00:00+09:00');
    const player = solo('min', now);
    const idle = await player.read();
    await expect(solo('admin', now).act('start', idle)).rejects.toMatchObject({ code: 'CANNOT_PLAY' });
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'siwon'").run();
    await expect(solo('siwon', now).act('start', idle)).rejects.toMatchObject({ code: 'CANNOT_PLAY' });
    await saveGameSwitch(d1(), admin, 'yacht-single', { enabled: false }, now);
    expect((await player.read()).enabled).toBe(false);
    await expect(player.act('start', idle)).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    expect((await read()).enabled).toBe(true);
    expect(await entries(now)).toEqual([]);
  });

  it('rolls back the opening dice if the first-play credit fails', async () => {
    const now = new Date('2026-11-29T14:00:00+09:00');
    const player = solo('min', now);
    const idle = await player.read();
    await db.prepare(`CREATE TRIGGER fail_credit BEFORE INSERT ON ledger
      BEGIN SELECT RAISE(ABORT, 'fixture'); END`).run();
    try { await expect(player.act('start', idle)).rejects.toThrow(); }
    finally { await db.prepare('DROP TRIGGER fail_credit').run(); }
    expect(await player.read()).toEqual(idle);
    await player.act('start', idle);
    expect(await entries(now)).toEqual([reward('min', '2026-11-29')]);
  });
});
