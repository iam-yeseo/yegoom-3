import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ending, facts, pack, stages } from '../shared/case';
import { formatClock, formatTime, HINT_MS, type EscapeRun, type EscapeState } from '../shared/escape';
import { chapters, following, numberOf, season } from '../shared/season';
import { setLiveRows } from '../shared/live';
import { wiring } from '../worker/cases/101';
import { playEscape } from '../worker/escape';
import { allowGuestStart, GUEST_START_LIMIT, network, newGuest, readGuest } from '../worker/escape-guest';
import { shortestClear } from '../worker/escape-pace';

describe('escape saves and rankings, on D1', () => {
  let db: D1Database;
  const worker = createLocalD1();
  beforeAll(async () => {
    db = await worker.getD1Database('DB') as unknown as D1Database;
    await db.prepare('CREATE TABLE game_switches (game_id TEXT PRIMARY KEY, enabled INTEGER)').run();
    await db.prepare('CREATE TABLE login_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL)').run();
    await db.prepare('CREATE TABLE ledger (id TEXT PRIMARY KEY, user_id TEXT, currency TEXT, amount INTEGER, reason TEXT, reference TEXT UNIQUE, created_at TEXT, week_start TEXT)').run();
    const sql = await readFile(new URL('../migrations/0061_escape.sql', import.meta.url), 'utf8')
      + await readFile(new URL('../migrations/0062_escape_episodes.sql', import.meta.url), 'utf8');
    for (const statement of sql.split(';')) if (statement.trim()) await db.prepare(statement).run();
  });
  afterAll(() => worker.dispose());

  function client(owner: string, kind: 'guest' | 'member' | 'operator' = 'guest', episode: string | null = '101') {
    const player = kind === 'guest' ? { audience: 'public' as const, owner }
      : { audience: 'arcade' as const, owner, displayName: '내부이름', admin: kind === 'operator' };
    let time = 100_000;
    let run: EscapeRun | null = null;
    const read = () => playEscape(db, player, null, time, episode) as Promise<EscapeState>;
    const send = async (input: Record<string, unknown>) => {
      const response = await playEscape(db, player, { id: run?.id ?? null, revision: run?.revision ?? 0, ...input }, time, episode);
      run = response.run;
      return run!;
    };
    const start = (name = '손님') => send({ type: 'start', name });
    const learn = (id: string, moves: number[] = []) => send({ type: 'operate', station: id, moves });
    const hint = () => send({ type: 'advice', station: 'next' });
    /** Everything but the last step. */
    const almost = async (hints = 0) => {
      await start();
      for (let i = 0; i < hints; i++) await hint();
      for (const id of 'AFCDEGHI') await learn(id);
      await send({ type: 'show', who: 'si', item: 'boots' });
      await learn('K', pack(wiring(run!.seed)));
      await learn('L', [6, 0]);
      await learn('M');
    };
    // What a client says about its own time and hints is ignored.
    const finish = () => send({ type: 'operate', station: 'N', moves: [], ms: 1, finished: 1, hints: 0 });
    const clear = async (ms: number, hints = 0) => { await almost(hints); time += ms; await finish(); return read(); };
    return { read, send, start, learn, hint, almost, finish, clear, wait: (ms: number) => { time += ms; } };
  }

  it('uses server time, hint penalties, the fastest replay and disjoint boards even with identical owner strings', async () => {
    const guest = client('shared'), member = client('shared', 'member'), other = client('other');
    const first = await guest.clear(305_432, 3);
    expect(first).toMatchObject({ names: ['하린', '준호', '다온'], ranked: true });
    expect(first.top).toEqual([{ mine: true, name: '손님', hints: 3, ms: 305_432 + 3 * HINT_MS }]);
    expect(formatTime(first.top[0]!.ms)).toBe('06:35.432');
    // The clock shown while playing stops at seconds, and does not wrap after an hour.
    expect([0, 999, 395_432, 6_001_999].map(formatClock)).toEqual(['00:00', '00:00', '06:35', '100:01']);
    expect(await member.read()).toMatchObject({ names: ['시원', '민지', '예서'], run: null, top: [], best: null });
    expect((await member.clear(143_000)).top).toEqual([{ name: '내부이름', ms: 143_000, hints: 0, mine: true }]);
    await expect(guest.finish()).rejects.toMatchObject({ code: 'STALE_RUN' });
    expect((await other.clear(300_000)).best).toEqual({ rank: 1, ms: 300_000 });
    expect((await guest.clear(420_000)).best).toEqual({ rank: 2, ms: 395_432 });
    const last = await guest.clear(200_111);
    expect(last.best).toEqual({ rank: 1, ms: 200_111 });
    expect(last.top).toHaveLength(2);
    expect(last.progress).toEqual({ 101: { active: false, best: 200_111 } });
    expect(JSON.stringify({ top: last.top, names: last.names })).not.toMatch(/시원|민지|예서|내부이름|shared/);
    await guest.start();
    expect((await guest.read()).progress).toEqual({ 101: { active: true, best: 200_111 } });
  });

  it('pays the first way out of an episode once, never for one already cleared, a guest or the operator', async () => {
    const rows = async () => (await db.prepare('SELECT user_id, currency, amount, reason FROM ledger ORDER BY reference').all()).results;
    const veteran = client('veteran', 'member');
    await veteran.clear(140_000);
    expect(await rows()).toEqual([]);
    setLiveRows([{ key: 'escape.firstGold', at: 1, value: 300 }, { key: 'escape.firstScore', at: 1, value: 1.5 }]);
    try {
      const fresh = client('fresh', 'member');
      for (const game of [veteran, client('passer'), client('boss2', 'operator'), fresh, fresh]) await game.clear(150_000);
      expect(await rows()).toEqual([{ user_id: 'fresh', currency: 'gold', amount: 300, reason: '예굼방탈출 1편 첫 탈출' }, { user_id: 'fresh', currency: 'score', amount: 1.5, reason: '예굼방탈출 1편 첫 탈출' }]);
      expect((await fresh.read()).best).toMatchObject({ ms: 150_000 });
    } finally { setLiveRows([]); }
  });

  it('lets an operator finish without taking a place, and never shows the retired season', async () => {
    const run = JSON.stringify({ id: 'old', revision: 1, phase: 'desk', started: 0, finished: null });
    await db.prepare("INSERT INTO escape_runs VALUES ('arcade', 'boss', 'old', 1, ?, 0)").bind(run).run();
    await db.prepare("INSERT INTO escape_bests VALUES ('arcade', 'boss', '옛기록', 9000, 0, 0)").run();
    await db.prepare("INSERT INTO escape_episode_runs VALUES (2, 'arcade', 'boss', 'old2', 1, ?, 0)").bind(run).run();
    await db.prepare("INSERT INTO escape_episode_bests VALUES (3, 'arcade', 'boss', '옛기록', 9000, 0, 0)").run();
    const boss = client('boss', 'operator');
    expect(await boss.read()).toMatchObject({ run: null, best: null, progress: {}, ranked: false });
    const end = await boss.clear(160_000);
    expect(end).toMatchObject({ best: null, ranked: false, progress: { 101: { active: false, best: null } } });
    expect(end.run!.finished).not.toBeNull();
    expect(end.top.some(t => t.mine || t.name === '옛기록')).toBe(false);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM escape_episode_bests WHERE owner = 'boss'").first('n')).toBe(1);
    // The retired season's own records are untouched.
    expect(await db.prepare("SELECT state FROM escape_runs WHERE owner = 'boss'").first('state')).toBe(run);
  });

  it('tells a tab from the retired season to reload, and knows no other numbers', async () => {
    for (const old of [null, '1', '2', '10']) {
      const tab = client('old-tab', 'member', old);
      await expect(tab.read()).rejects.toMatchObject({ status: 410, code: 'SEASON_OVER' });
      await expect(tab.start()).rejects.toMatchObject({ status: 410 });
    }
    for (const wrong of ['', '0', '02', '11', '0101', '111', 'x']) await expect(client('x', 'guest', wrong).read()).rejects.toMatchObject({ status: 404, code: 'NO_EPISODE' });
    expect(await db.prepare("SELECT COUNT(*) AS n FROM escape_episode_runs WHERE owner = 'old-tab'").first('n')).toBe(0);
  });

  it('rejects stale tabs, out-of-order actions, invalid guest names and double-charging a hint', async () => {
    const game = client('checks');
    for (const name of ['<bad>', '', '열세글자나되는너무긴이름임', 'a b']) await expect(game.start(name)).rejects.toMatchObject({ code: 'INVALID_NAME' });
    const begun = await game.start();
    for (const id of ['G', 'K', 'N', 'J', 'Z', '__proto__']) await expect(game.learn(id)).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    const hint = { type: 'advice', station: 'next', revision: begun.revision };
    const results = await Promise.allSettled([game.send(hint), game.send(hint)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await game.read()).run).toMatchObject({ hints: 1, revision: 2 });
    await expect(game.send({ type: 'start', id: null, revision: 0, name: '늦게온탭' })).rejects.toMatchObject({ code: 'STALE_RUN' });
    const other = await client('checks2').start();
    await expect(game.send({ type: 'advice', station: 'next', id: other.id, revision: 1 })).rejects.toMatchObject({ code: 'STALE_RUN' });
    await expect(game.send({ type: 'find', clue: 'desk' })).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    expect(await game.learn('A')).toMatchObject({ known: ['A'], hints: 1 });
    await expect(game.learn('A')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
  });

  it('refuses a clear no person could manage, saves nothing, and accepts the same answer later', async () => {
    for (const kind of ['guest', 'member'] as const) {
      const script = client('script', kind);
      await script.almost();
      const before = (await script.read()).run!;
      const shortest = shortestClear(101);
      expect(shortest).toBe(90_000);
      script.wait(shortest - 1);
      await expect(script.finish()).rejects.toMatchObject({ status: 422, code: 'TOO_FAST' });
      expect(await script.read()).toMatchObject({ best: null, run: { finished: null, revision: before.revision } });
      script.wait(1);
      expect((await script.finish()).finished).not.toBeNull();
      expect((await script.read()).best?.ms).toBe(shortest);
    }
  });

  it('adds up only the time the episode was on the screen', async () => {
    const game = client('clock');
    await game.start();
    // Two minutes went by, of which the page was open for twenty seconds.
    game.wait(120_000);
    expect((await game.send({ type: 'operate', station: 'A', moves: [], active: 20_000 })).played).toBe(20_000);
    // Reading does not add anything, however late it is.
    game.wait(3_600_000);
    expect((await game.read()).run!.played).toBe(20_000);
    // The clock on a phone may run fast, but no more time can have been played than has passed.
    await game.send({ type: 'operate', station: 'F', moves: [], active: 9e9 });
    expect((await game.read()).run!.played).toBe(3_620_000);
    // An answer that saves nothing leaves its time for the next one.
    game.wait(5_000);
    expect((await game.send({ type: 'show', who: 'min', item: 'letter', active: 5_000 })).played).toBe(3_620_000);
    game.wait(5_000);
    expect((await game.send({ type: 'operate', station: 'C', moves: [], active: 10_000 })).played).toBe(3_630_000);
    // A tab from before this rule, or one that claims nonsense, is charged for everything.
    for (const [station, active] of [['D', undefined], ['E', -5], ['G', '1'], ['H', NaN]] as const) {
      const { played } = (await game.read()).run!;
      game.wait(7_000);
      expect((await game.send({ type: 'operate', station, moves: [], active })).played, station).toBe(played + 7_000);
    }
  });

  it('preserves elapsed play across alternating one-way delays all the way to the leaderboard', async () => {
    const game = client('latency');
    await game.start();
    let arrival = 0;
    for (const [station, sent, delay] of [['A', 3000, 1800], ['F', 5000, 100], ['C', 8000, 1500], ['D', 10000, 100]] as const) {
      game.wait(sent + delay - arrival);
      arrival = sent + delay;
      const saved = await game.send({ type: 'operate', station, moves: [], total: sent });
      expect(saved.played).toBe(sent);
    }
    for (const station of 'EGHI') await game.learn(station);
    await game.send({ type: 'show', who: 'si', item: 'boots' });
    await game.learn('K', pack(wiring((await game.read()).run!.seed)));
    await game.learn('L', [6, 0]);
    await game.learn('M');
    game.wait(125_000);
    await game.send({ type: 'operate', station: 'N', moves: [], total: 135_000 });
    expect((await game.read()).best?.ms).toBe(135_000);
  });

  it('checkpoints thinking time for another device without advancing, duplicating or rolling back progress', async () => {
    const game = client('handoff', 'member');
    const other = client('handoff', 'member');
    await game.start();
    game.wait(13_000);
    const action = await game.learn('A');
    game.wait(90_000);
    const checkpoint = (total: unknown) => game.send({ type: 'clock', total });
    expect(await checkpoint(103_000)).toEqual({ ...action, played: 103_000 });
    expect((await checkpoint(103_000)).played).toBe(103_000);
    expect((await checkpoint(90_000)).played).toBe(103_000);
    expect((await checkpoint(999_999)).played).toBe(103_000);
    await expect(checkpoint(-1)).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    const resumed = (await other.read()).run!;
    expect(resumed).toMatchObject({ played: 103_000, revision: action.revision, known: ['A'] });
    other.wait(108_000);
    const next = await other.send({ type: 'operate', station: 'F', moves: [], id: resumed.id, revision: resumed.revision, total: 108_000 });
    expect(next.played).toBe(108_000);
    await expect(checkpoint(110_000)).rejects.toMatchObject({ code: 'STALE_RUN' });
    expect((await game.read()).run).toEqual(next);
  });

  it('starts the clock of an older save at its last action, and keeps the time of an older clear', async () => {
    const game = client('older');
    await game.almost();
    const strip = () => db.prepare("UPDATE escape_episode_runs SET state = json_remove(state, '$.played') WHERE owner = 'older'").run();
    game.wait(150_000);
    await game.send({ type: 'advice', station: 'next' });
    await strip();
    game.wait(86_400_000);
    expect((await game.read()).run!.played).toBe(150_000);
    expect((await game.send({ type: 'operate', station: 'N', moves: [], active: 4_000 })).played).toBe(154_000);
    expect((await game.read()).best!.ms).toBe(154_000 + HINT_MS);
    await strip();
    // Now it can only tell when it began and ended.
    expect((await game.read()).run!.played).toBe(150_000 + 86_400_000);
  });

  it('refuses a clear after too little time played, however long the player was away', async () => {
    const game = client('pauser');
    await game.almost();
    game.wait(3_600_000);
    const end = (active: number) => game.send({ type: 'operate', station: 'N', moves: [], active });
    await expect(end(89_999)).rejects.toMatchObject({ code: 'TOO_FAST' });
    expect((await end(90_000)).finished).not.toBeNull();
    expect((await game.read()).best!.ms).toBe(90_000);
  });

  it('accepts only guest cookies it signed, and upgrades an older cookie that has a game', async () => {
    const secret = 'a-test-only-secret-of-32-characters!';
    const cookie = (value: string) => 'other=1; escape_guest=' + value;
    const issued = await newGuest(secret);
    expect(issued.issue).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{64}$/);
    expect(await readGuest(db, cookie(issued.issue!), secret)).toEqual({ owner: issued.owner });
    const [token] = issued.issue!.split('.');
    for (const forged of [token, 'a'.repeat(64), token + '.' + 'b'.repeat(64), 'short', issued.issue + '0'])
      expect(await readGuest(db, cookie(forged), secret)).toBeNull();
    expect(await readGuest(db, cookie(issued.issue!), 'another-test-only-secret-32-chars!!')).toBeNull();
    expect(await readGuest(db, null, secret)).toBeNull();
    await client(issued.owner).start();
    expect(await readGuest(db, cookie(token), secret)).toEqual(issued);
    // A local Worker without the secret still plays.
    const local = await newGuest(undefined);
    expect(await readGuest(db, cookie(local.issue!), undefined)).toEqual({ owner: local.owner });
  });

  it('limits new public games per network and recovers after the window', async () => {
    const at = 1_000_000;
    for (let i = 0; i < GUEST_START_LIMIT.starts; i++) expect(await allowGuestStart(db, '203.0.113.9', at + i)).toBe(true);
    expect(await allowGuestStart(db, '203.0.113.9', at + 5000)).toBe(false);
    expect(await allowGuestStart(db, '203.0.113.10', at + 5000)).toBe(true);
    expect(await allowGuestStart(db, '203.0.113.9', at + GUEST_START_LIMIT.windowMs)).toBe(true);
    expect(network('2001:db8:1:2:3:4:5:6')).toBe(network('2001:0DB8:1:2::9'));
    expect(network('2001:db8:1::7')).toBe('2001:db8:1:0::/64');
    expect(network('2001:db8:1:3::1')).not.toBe(network('2001:db8:1:2::1'));
  });

  it('blocks fresh starts on both paths when paused, but keeps an existing run', async () => {
    const active = client('playing');
    await active.start();
    await db.prepare("INSERT INTO game_switches VALUES ('escape', 0)").run();
    await expect(client('new').start()).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    await expect(client('new', 'member').start()).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    await expect(active.start()).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    expect(await active.learn('A')).toMatchObject({ known: ['A'] });
  });
});

it('has everything an episode on the shelf needs', () => {
  expect(chapters.length).toBeLessThanOrEqual(season.length);
  expect(chapters.map(c => numberOf(c.id))).toEqual(chapters.map((_, i) => i + 1));
  for (const { id, cover } of chapters) {
    for (const file of [cover, cover + '-thumb']) expect(existsSync(`public/escape/art/${file}.webp`), file).toBe(true);
    const needed = facts[id].filter(f => !f.extra).map(f => f.id).sort();
    expect([...stages[id].join('')].sort()).toEqual(needed);
    expect(ending(id)).toHaveLength(1);
  }
  expect(following(chapters.at(-1)!.id)).toBeUndefined();
});
