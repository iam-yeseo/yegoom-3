import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { formatClock, formatTime, HINT_MS, type Clue, type EscapeRun, type EscapeState } from '../shared/escape';
import { episodes, grades, grade, type Workshop } from '../shared/escape';
import { available, machineFor, scenes } from '../shared/season';
import { solved, replay } from '../shared/machines';
import { demos } from '../worker/demos';
import { playEscape } from '../worker/escape';
import { shortestClear } from '../worker/escape-pace';
import { allowGuestStart, GUEST_START_LIMIT, network, newGuest, readGuest } from '../worker/escape-guest';

describe('escape episodes, D1', () => {
  let db: D1Database;
  const worker = createLocalD1();
  beforeAll(async () => {
    db = await worker.getD1Database('DB') as unknown as D1Database;
    await db.prepare('CREATE TABLE game_switches (game_id TEXT PRIMARY KEY, enabled INTEGER)').run();
    await db.prepare('CREATE TABLE login_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL)').run();
    const sql = await readFile(new URL('../migrations/0061_escape.sql', import.meta.url), 'utf8')
      + await readFile(new URL('../migrations/0062_escape_episodes.sql', import.meta.url), 'utf8');
    for (const statement of sql.split(';')) if (statement.trim()) await db.prepare(statement).run();
  });
  afterAll(() => worker.dispose());

  function client(owner: string, account = false, episode: string | null = null) {
    const player = account ? { audience: 'arcade' as const, owner, displayName: '내부이름', admin: false }
      : { audience: 'public' as const, owner };
    let time = 100_000;
    let run: EscapeRun | null = null;
    const read = () => playEscape(db, player, null, time, episode) as Promise<EscapeState>;
    const send = async (input: Record<string, unknown>) => {
      const response = await playEscape(db, player, { id: run?.id ?? null, revision: run?.revision ?? 0, ...input }, time, episode);
      run = response.run;
      return run!;
    };
    const start = (name = '손님') => send({ type: 'start', name });
    const find = (clue: Clue) => send({ type: 'find', clue });
    const solve = (answer: string) => send({ type: 'solve', answer, ms: 1, finished: 1, hints: 0 });
    const clear = async (ms: number, hintCount = 0) => {
      await start();
      for (let i = 0; i < hintCount; i++) await send({ type: 'hint' });
      await find('desk'); await solve('312');
      await find('post'); await solve('key');
      await find('slip'); await find('parcels'); await solve('moon,cloud,heart');
      await find('atlas'); await find('plane'); await solve('9:20');
      await solve('stamp'); await find('scope');
      time += ms; await solve('URRD');
      return read();
    };
    return { read, send, start, find, solve, clear, wait: (ms: number) => { time += ms; } };
  }

  it('uses server time, per-stage hints, the fastest replay and disjoint boards even with identical owner strings', async () => {
    const guest = client('shared'), member = client('shared', true), other = client('other');
    const first = await guest.clear(305_432, 3);
    expect(first.top).toEqual([{ mine: true, name: '손님', hints: 3, ms: 305_432 + 3 * HINT_MS }]);
    expect(formatTime(first.top[0]!.ms)).toBe('06:35.432');
    // The clock in the room stops at seconds, and does not wrap after an hour.
    expect([0, 999, 395_432, 6_001_999].map(formatClock)).toEqual(['00:00', '00:00', '06:35', '100:01']);
    expect((await member.read()).top).toEqual([]);
    expect((await member.clear(23_000)).top).toEqual([{ name: '내부이름', ms: 23_000, hints: 0, mine: true }]);
    await expect(guest.solve('URRD')).rejects.toMatchObject({ code: 'STALE_RUN' });
    expect((await other.clear(300_000)).best).toEqual({ rank: 1, ms: 300_000 });
    expect((await guest.clear(420_000)).best).toEqual({ rank: 2, ms: 395_432 });
    const last = await guest.clear(200_111);
    expect(last.best).toEqual({ rank: 1, ms: 200_111 });
    expect(last.top).toHaveLength(2);
    expect(JSON.stringify(last)).not.toMatch(/시원|민지|예서|내부이름|shared/);
  });

  it('rejects stale tabs, out-of-order actions, invalid guest names and double-charging a hint', async () => {
    const game = client('checks');
    await expect(game.start('<bad>')).rejects.toMatchObject({ code: 'INVALID_NAME' });
    const start = await game.start();
    await expect(game.find('scope')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await expect(game.solve('312')).rejects.toMatchObject({ code: 'MISSING_CLUE' });
    const hint = { type: 'hint', revision: start.revision };
    const results = await Promise.allSettled([game.send(hint), game.send(hint)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await game.read()).run).toMatchObject({ hints: 1, revision: 2 });
    await expect(game.send({ type: 'start', id: null, revision: 0, name: '늦게온탭' })).rejects.toMatchObject({ code: 'STALE_RUN' });
    await game.find('desk');
    await expect(game.solve('000')).rejects.toMatchObject({ code: 'WRONG' });
    expect(await game.solve('312')).toMatchObject({ phase: 'gate', hints: 1, tips: [] });
  });

  it('preserves the original slot and keeps saves, hints and rankings separate by episode and audience', async () => {
    const original = client('multi'), member = client('multi', true, '2');
    const second = client('multi', false, '2'), third = client('multi', false, '3');
    await original.start();
    const old = await original.find('desk');
    await client('multi', true).clear(15_000);
    await member.start(); await member.find('desk');
    await third.start(); await third.send({ type: 'hint' });
    const next = await second.start();
    await expect(third.send({ type: 'hint', id: next.id, revision: 1 })).rejects.toMatchObject({ code: 'STALE_RUN' });
    await expect(client('multi', false, '02').read()).rejects.toMatchObject({ code: 'NO_EPISODE' });
    for (let i = 0; i < 3; i++) await second.send({ type: 'hint' });
    await expect(second.send({ type: 'hint' })).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await second.find('desk');
    await expect(second.solve('312')).rejects.toMatchObject({ code: 'WRONG' });
    await second.solve('sprout,bud,tulip'); await second.find('post'); await second.solve('carry');
    await second.find('slip'); await second.find('parcels'); await second.solve('231');
    await second.find('atlas'); await second.find('plane'); await second.solve('RUL');
    await expect(second.find('scope')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await second.solve('water'); await second.find('scope');
    second.wait(15_000); await second.solve('24568');
    const time = 15_000 + 3 * HINT_MS;
    expect(await second.read()).toMatchObject({ best: { rank: 1, ms: time }, top: [{ mine: true, hints: 3 }] });
    expect(await member.read()).toMatchObject({ names: ['시원', '민지', '예서'], top: [], run: { found: ['desk'], hints: 0 } });
    expect(await third.read()).toMatchObject({ names: ['하린', '준호', '다온'], top: [], run: { hints: 1, found: [] } });
    const legacy = await original.read();
    expect(legacy.run).toEqual(old);
    expect(legacy.progress).toEqual({ 1: { active: true, best: null }, 2: { active: false, best: time }, 3: { active: true, best: null } });
    await second.start();
    expect((await third.read()).progress[2]).toEqual({ active: true, best: time });
    expect((await client('multi', false, '1').read()).run).toEqual(old);
  });

  it('covers every setup with a legal demonstration and five pairs of episodes', () => {
    expect(episodes.map(grade)).toEqual(grades.flatMap((_,i)=>[i,i]));
    for (const ep of episodes) {
      const variants = new Map<string,Set<number>>();
      for (const seed of [0,0x55555555,0xaaaaaaaa,0xffffffff]) {
        const w: Workshop = { seed, completed: [], tips: {} };
        for (const p of scenes[ep]) {
          expect(available(p,w)).toBe(true);
          expect(w.completed).not.toContain(p.id);
          const d = machineFor(ep,w,p);
          if (d) {
            const key = d.kind+ep;
            if (!variants.has(key)) variants.set(key,new Set());
            variants.get(key)!.add(d.v);
            expect(solved(d,d.start),key+' setup '+d.v).toBe(false);
            const result = replay(d,demos[key][d.v]);
            expect(result && solved(d,result),key+' solution '+d.v).toBe(true);
            expect(replay(d,[-1])).toBeNull();
          }
          w.completed.push(p.id);
        }
      }
      for (const setups of variants.values()) expect(setups.size).toBe(4);
    }
  });

  it('validates actions, charges hints once, and keeps ten independent runs and ranks', async () => {
    for (const ep of episodes) {
      const guest=client('seasonuser',false,String(ep));
      let game=await guest.send({type:'start',season:1,name:'여행자'});
      await expect(guest.send({type:'operate',station:scenes[ep].at(-1)!.id,moves:[]})).rejects.toMatchObject({code:'INVALID_ACTION'});
      for(const p of scenes[ep]){
        const d=machineFor(ep,game.workshop!,p);
        const moves=d?demos[d.kind+ep][d.v]:[];
        if(d && !game.hints){
          await expect(guest.send({type:'operate',station:p.id,moves:[]})).rejects.toMatchObject({code:'WRONG'});
          for(let i=0;i<3;i++){
            game=await guest.send({type:'advice',station:p.id});
            expect(game.workshop!.tips[p.id].demo).toEqual(i===2?moves:undefined);
          }
          await expect(guest.send({type:'advice',station:p.id})).rejects.toMatchObject({code:'INVALID_ACTION'});
          expect((await guest.read()).run).toEqual(game);
        }
        if(p===scenes[ep].at(-1))guest.wait(shortestClear(ep,game));
        game=await guest.send({type:'operate',station:p.id,moves});
      }
      expect(game.phase).toBe('done');
      expect(await guest.read()).toMatchObject({names:['하린','준호','다온'],best:{ms:shortestClear(ep,game)+3*HINT_MS}});
      expect(await client('seasonuser',true,String(ep)).read()).toMatchObject({names:['시원','민지','예서'],run:null});
    }
    const results = await client('seasonuser').read();
    for(const ep of episodes) expect(results.progress[ep]).toEqual({active:false,best:expect.any(Number)});
  }, 30000);

  it('unlocks the next arcade episode on completion only, and keeps it open on replay', async () => {
    const owner = 'route';
    const later = client(owner, true, '10');
    const denied = { status: 403, code: 'EPISODE_LOCKED' };
    expect(await later.read()).toMatchObject({ canPlay: false, unlockedThrough: 1, run: null });
    await expect(later.start()).rejects.toMatchObject(denied);
    await expect(later.send({ type: 'start', audience: 'public', season: 1 })).rejects.toMatchObject(denied);
    await client(owner, false).clear(15_000);
    await expect(client(owner, true, '2').start()).rejects.toMatchObject(denied);
    for (const ep of episodes) {
      const member = client(owner, true, String(ep));
      expect(await member.read()).toMatchObject({ canPlay: true, unlockedThrough: ep });
      let game = await member.send({ type: 'start', season: 1 });
      if (ep < 10) await expect(client(owner, true, String(ep + 1)).start()).rejects.toMatchObject(denied);
      const shortest = shortestClear(ep, game);
      member.wait(shortest);
      for (const p of scenes[ep]) {
        const d = machineFor(ep, game.workshop!, p);
        game = await member.send({ type: 'operate', station: p.id, moves: d ? demos[d.kind + ep][d.v] : [] });
      }
      expect(game.phase).toBe('done');
      expect(await member.read()).toMatchObject({ unlockedThrough: Math.min(ep + 1, 10), best: { ms: shortest } });
      await member.send({ type: 'start', season: 1 });
    }
    expect(await later.read()).toMatchObject({ canPlay: true, unlockedThrough: 10 });
    expect((await client('another', true, '2').read()).canPlay).toBe(false);
  }, 30000);

  it('keeps pre-existing out-of-order arcade saves until the missing episodes are cleared', async () => {
    const owner = 'old-account';
    const future = { ...(await client('other-save').start()), id: 'later', name: '보관중' };
    await db.prepare("INSERT INTO escape_episode_runs VALUES (4, 'arcade', ?, ?, 1, ?, 0)")
      .bind(owner, future.id, JSON.stringify(future)).run();
    await db.prepare("INSERT INTO escape_episode_bests VALUES (3, 'arcade', ?, '보관중', 12000, 0, 0)").bind(owner).run();
    const fourth = client(owner, true, '4');
    const update = { id: future.id, revision: 1, type: 'hint' };
    expect(await fourth.read()).toMatchObject({ canPlay: false, run: null, unlockedThrough: 1 });
    await expect(fourth.send(update)).rejects.toMatchObject({ code: 'EPISODE_LOCKED' });
    await client(owner, true).clear(15_000);
    expect(await fourth.read()).toMatchObject({ canPlay: false, unlockedThrough: 2 });
    await db.prepare("INSERT INTO escape_episode_bests VALUES (2, 'arcade', ?, '보관중', 11000, 0, 0)").bind(owner).run();
    expect(await fourth.read()).toMatchObject({ canPlay: true, run: future, unlockedThrough: 4 });
    expect(await fourth.send(update)).toMatchObject({ id: future.id, hints: 1 });
  });

  it('refuses a clear no person could manage, saves nothing, and accepts the same answer later', async () => {
    for (const account of [false, true]) {
      const script = client('script', account);
      let game = await script.send({ type: 'start', season: 1, name: '자동완주' });
      const final = scenes[1].at(-1)!;
      for (const p of scenes[1].slice(0, -1)) {
        const d = machineFor(1, game.workshop!, p);
        game = await script.send({ type: 'operate', station: p.id, moves: d ? demos[d.kind + 1][d.v] : [] });
      }
      const d = machineFor(1, game.workshop!, final)!;
      const finish = () => script.send({ type: 'operate', station: final.id, moves: demos[d.kind + 1][d.v] });
      const shortest = shortestClear(1, game);
      expect(shortest).toBe(19_000);
      script.wait(shortest - 1);
      await expect(finish()).rejects.toMatchObject({ status: 422, code: 'TOO_FAST' });
      expect(await script.read()).toMatchObject({ best: null, run: { finished: null, revision: game.revision } });
      script.wait(1);
      expect((await finish()).phase).toBe('done');
      expect((await script.read()).best?.ms).toBe(shortest);
    }
    // The first release's fixed answers are no shortcut either.
    await expect(client('old-script').clear(14_999)).rejects.toMatchObject({ code: 'TOO_FAST' });
    for (const ep of episodes) {
      const run = await client('pace', false, String(ep)).send({ type: 'start', season: 1, name: '속도' });
      expect(shortestClear(ep, run), 'EP' + ep).toBeLessThan(31_000);
    }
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
    await client(issued.owner, false, '2').start();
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
    await expect(client('new', true).start()).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    await expect(active.start()).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    expect(await active.find('desk')).toMatchObject({ found: ['desk'] });
  });
});
