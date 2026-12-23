import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { boardFor, facts, fill, knows, pack, stageOf, stages, unpack, wired, type Fact, type Line } from '../shared/case';
import type { EscapeRun, EscapeState, Names } from '../shared/escape';
import { asides, doorstep, fled, floor, homes, looks, notes, opening, places, returned, start, talks } from '../src/escape/house/ep01';
import { ground, type Point } from '../src/escape/house/walk';
import { wiring } from '../worker/case';
import { playEscape } from '../worker/escape';
import { shortestClear } from '../worker/escape-pace';

const names: Names = ['시원', '민지', '예서'], publicNames: Names = ['하린', '준호', '다온'];

describe('episode 1, on D1', () => {
  let db: D1Database;
  const worker = createLocalD1();
  beforeAll(async () => {
    db = await worker.getD1Database('DB') as unknown as D1Database;
    await db.prepare('CREATE TABLE game_switches (game_id TEXT PRIMARY KEY, enabled INTEGER)').run();
    const sql = await readFile(new URL('../migrations/0061_escape.sql', import.meta.url), 'utf8') + await readFile(new URL('../migrations/0062_escape_episodes.sql', import.meta.url), 'utf8');
    for (const statement of sql.split(';')) if (statement.trim()) await db.prepare(statement).run();
  });
  afterAll(() => worker.dispose());

  function player(owner: string) {
    let time = 1_000_000, run: EscapeRun | null = null;
    const who = { audience: 'arcade' as const, owner, displayName: '손님', admin: false };
    const send = async (input: Record<string, unknown>) => {
      const result = await playEscape(db, who, { id: run?.id ?? null, revision: run?.revision ?? 0, ...input }, time, '101') as EscapeState;
      run = result.run;
      return result;
    };
    return {
      send, read: () => playEscape(db, who, null, time, '101') as Promise<EscapeState>, wait: (ms: number) => { time += ms; },
      run: () => run!, learn: async (ids: string) => { for (const id of ids) await send({ type: 'operate', station: id, moves: [] }); },
      show: (who: string, item: string) => send({ type: 'show', who, item }),
    };
  }

  it('can be finished, and tells each secret only once it is earned', async () => {
    const p = player('boss');
    expect((await p.send({ type: 'start' })).pages).toEqual({});
    await p.learn('AFCDEGHI');
    expect((await p.read()).pages).toEqual({});
    expect((await p.show('si', 'boots')).pages.J!.at(-1)!.text).toContain('시계 열쇠');
    await p.send({ type: 'operate', station: 'K', moves: pack(wiring(p.run().seed)) });
    expect((await p.send({ type: 'operate', station: 'L', moves: [6, 0] })).pages.L).toBeTruthy();
    await p.learn('M');
    await expect(p.learn('N')).rejects.toMatchObject({ code: 'TOO_FAST' });
    p.wait(shortestClear(101));
    const end = await p.send({ type: 'operate', station: 'N', moves: [] });
    expect(end.run).toMatchObject({ finished: expect.any(Number), hints: 0 });
    expect(end.best).toMatchObject({ rank: 1 });
    expect(Object.keys((await p.read()).pages)).toEqual(['J', 'L', 'M', 'N']);
  });

  it('answers a wrong guess with a joke and saves nothing', async () => {
    const p = player('guesser');
    await p.send({ type: 'start' });
    await p.learn('HC');
    const before = p.run().revision;
    expect((await p.show('si', 'boots')).reply![0]!.text).toContain('증거');
    await p.learn('I');
    expect((await p.show('si', 'boots')).reply![0]!.text).toContain('남들은 언제');
    await p.learn('FG');
    expect((await p.show('si', 'boots')).reply![0]!.text).toContain('다른 애들');
    for (const who of ['min', 'ye']) for (const item of ['letter', 'boots', 'book', 'rain']) expect((await p.show(who, item)).reply).toHaveLength(1);
    expect(p.run().revision).toBe(before + 3);
    await expect(p.show('min', 'key')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await expect(p.show('min', 'coin')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await expect(p.show('toString', 'letter')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await expect(p.show('si', 'constructor')).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await p.learn('DEA');
    await p.show('si', 'boots');
    await expect(p.send({ type: 'operate', station: 'K', moves: [0, 1, 2] })).rejects.toMatchObject({ code: 'WRONG' });
    await expect(p.send({ type: 'operate', station: 'L', moves: [6, 0] })).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await p.send({ type: 'operate', station: 'K', moves: pack(wiring(p.run().seed)) });
    const saved = p.run().revision;
    for (let hour = 0; hour < 12; hour++) for (const minute of [0, 6]) if (hour !== 6 || minute)
      expect((await p.send({ type: 'operate', station: 'L', moves: [hour, minute] })).reply!.length).toBeGreaterThan(0);
    expect((await p.send({ type: 'operate', station: 'L', moves: [0, 0] })).reply!.some(l => l.text.includes('아직 아니야'))).toBe(true);
    expect(p.run().revision).toBe(saved);
  });

  it('gives three hints for whatever is missing, thirty seconds each', async () => {
    const p = player('hinter');
    await p.send({ type: 'start' });
    for (let i = 0; i < 3; i++) await p.send({ type: 'advice', station: 'next' });
    expect(p.run()).toMatchObject({ hints: 3, tips: { 'next:A': { lines: [expect.any(String), expect.any(String), expect.any(String)] } } });
    await expect(p.send({ type: 'advice', station: 'next' })).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await expect(p.send({ type: 'advice', station: 'K' })).rejects.toMatchObject({ code: 'INVALID_ACTION' });
    await p.learn('A');
    for (let i = 0; i < 3; i++) await p.send({ type: 'advice', station: 'K' });
    expect(wired(boardFor(p.run().seed), unpack(p.run().tips.K!.demo!))).toBe(true);
    // Another tab holding an older revision changes nothing.
    await expect(p.send({ type: 'operate', station: 'B', moves: [], revision: 1 })).rejects.toMatchObject({ status: 409 });
  });
});

describe('episode 1, without a server', () => {
  const list = facts[101], ids = list.map(f => f.id).join('');
  const save = (known: string[]) => ({ seed: 0, known, tips: {} }) as unknown as EscapeRun;

  it('never leaves the player stuck, in any order', () => {
    for (let round = 0; round < 300; round++) {
      const done: string[] = [];
      while (!done.includes('N')) {
        const open: Fact[] = list.filter(f => !done.includes(f.id) && knows(save(done), f.needs));
        expect(open.length).toBeGreaterThan(0);
        done.push(open[Math.floor(Math.random() * open.length)]!.id);
        if (!done.includes('N')) expect(stages[101].some(s => !knows(save(done), s))).toBe(true);
      }
      for (const f of list) if (!f.extra) expect(done).toContain(f.id);
    }
    // Hints name something that can be done now.
    const done: string[] = [];
    for (let i = 0; i < 40 && !done.includes('N'); i++) {
      const next = [...stageOf(101, save(done))].find(id => !done.includes(id))!;
      expect(knows(save(done), list.find(f => f.id === next)!.needs), next).toBe(true);
      done.push(next);
    }
    expect(done.at(-1)).toBe('N');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has a wiring answer for every board, and refuses broken ones', () => {
    for (let seed = 0; seed < 8; seed++) {
      const board = boardFor(seed), answer = wiring(seed);
      expect(wired(board, answer)).toBe(true);
      expect(wired(board, unpack(pack(answer)))).toBe(true);
      expect(wired(board, answer.map(w => [...w].reverse()))).toBe(true);
      expect(wired(board, answer.slice(1))).toBe(false);
      expect(wired(board, [answer[1]!, answer[0]!, answer[2]!])).toBe(false);
      expect(wired(board, [answer[0]!, answer[1]!, [answer[2]![0]!, answer[2]!.at(-1)!]])).toBe(false);
      expect(pack(answer).length).toBeLessThanOrEqual(40);
    }
  });

  it('lets the walker reach everything, before and during the chase', () => {
    const people = [homes.ye.at, homes.min.at, homes.si.at];
    for (const land of [ground(floor, people), ground(floor)]) for (const from of [start, returned, doorstep]) {
      expect(land.free(...from)).toBe(true);
      for (const place of places) {
        const end = land.route(from, place.stand).at(-1)!;
        expect(Math.hypot(end[0] - place.stand[0], end[1] - place.stand[1]), place.id).toBeLessThan(2);
      }
    }
    // Everybody stands on the floor, clear of the stairs, and the chief can walk up to anyone.
    const open = ground(floor), stairs = places.find(p => p.id === 'stairs')!.stand;
    for (const at of Object.values(fled) as Point[]) { expect(open.free(...at)).toBe(true); expect(Math.hypot(at[0] - stairs[0], at[1] - stairs[1])).toBeGreaterThan(60); }
    expect(open.route(homes.goi.at, stairs).at(-1)).toEqual(stairs);
  });

  it('takes the particle that fits either set of names', () => {
    expect(fill('{si은} {min이랑} {ye가}', names)).toBe('시원은 민지랑 예서가');
    expect(fill('{si은} {min이} {ye을} {ye이라}', publicNames)).toBe('하린은 준호가 다온을 다온이라');
    const lines = [opening, Object.values(looks).flatMap(l => [...l.lines, ...l.again]), Object.values(asides).flat(),
      Object.values(talks).flatMap(t => [t.hello, t.hired, t.dawn, t.flee, ...t.topics.flatMap(x => x.lines)])].flat() as Line[];
    for (const cast of [names, publicNames]) for (const text of [...lines.map(l => l.text), ...notes.flatMap(n => [n.title, n.text])]) expect(fill(text, cast)).not.toMatch(/[{}]/);
  });

  it('keeps every answer out of the files the browser downloads', async () => {
    const { outputFiles } = await build({ entryPoints: ['src/escape/EscapeGame.tsx'], bundle: true, write: false, format: 'esm', outdir: 'out', charset: 'utf8', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' }, logLevel: 'silent' });
    const code = outputFiles.map(f => f.text).join('');
    expect(code).toContain('고인은 발인 시각'); // the bundle really holds this episode
    for (const secret of ['1등 해 본 거 처음', '보통은 누워서', '배전반. 전선 세 가닥', '장화 사진을 보여 줘', '아직 아니야', '10, 15, 16, 17, 18, 13']) expect(code).not.toContain(secret);
  });
});
