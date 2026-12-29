import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOLL_GRADES, type DollGrade } from '../shared/balance';
import { drawMachine, newBoard, randomFrom } from '../shared/claw-board';
import { createBoard, DOLL_COUNT, DOLL_RADIUS, DOLL_WEIGHT, MACHINE, simulateAttempt, type Board } from '../shared/claw-physics';
import { dollImage, dollName, DOLLS, drawing, gradeAt, GRADED, GRADES, readDolls, type DollKind } from '../shared/dolls';
import shipped from '../shared/doll-list.json';
import proposed from './fixtures/doll-list.proposed.json';

// The names and grades of this list are the proposal of the approved drafts. They are for tests
// only, until the real ones are decided and written into shared/doll-list.json.
const graded = readDolls(proposed);
const doll = (id: number, grade: DollGrade | null, more: Partial<DollKind> = {}): DollKind =>
  ({ id, name: `인형${id}`, weight: 1, radius: 32, grade, image: dollImage(id), active: true, ...more });

describe('the list of dolls', () => {
  it('keeps the first fifteen as they were', () => {
    for (const list of [DOLLS, graded]) for (let id = 1; id <= 15; id++) {
      expect(list.find(one => one.id === id)).toMatchObject({ weight: DOLL_WEIGHT[id], radius: DOLL_RADIUS[id], image: `/claw/dolls/doll-${id}.webp`, active: true });
      expect(readFileSync(`public/claw/dolls/doll-${id}.webp`).length).toBeLessThanOrEqual(40_000);
    }
  });
  it('can fill a machine, or has no grades at all', () => {
    expect(() => drawing()).not.toThrow();
    if (!GRADED) expect(DOLLS.map(one => one.id)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    for (const { image } of DOLLS) expect(readFileSync('public' + image).length).toBeGreaterThan(0);
  });
  it('is not the proposal', () => {
    // Nothing of the proposal goes out by itself.
    if (!GRADED) for (const one of shipped.dolls) expect(one).toMatchObject({ name: null, grade: null });
  });
  it('finds a doll by its number and not by its place', () => {
    const list = readDolls({ dolls: [doll(23, 1), doll(4, 2), doll(1000, 3)] });
    expect(list.map(one => one.id)).toEqual([4, 23, 1000]);
    expect(dollName(1)).toBe(shipped.dolls[0]!.name ?? '1번 인형');
  });
  it.each<[string, Partial<DollKind> & { id?: number }]>([
    ['번호', { id: 0 }], ['번호', { id: 1.5 }], ['번호(중복)', { id: 16 }], ['이름', { name: ' ' }], ['이름', { name: '구름콩'.normalize('NFD') }],
    ['무게', { weight: .82 }], ['무게', { weight: 1.25 }], ['반경', { radius: 37 }], ['등급', { grade: 5 as DollGrade }], ['그림 경로', { image: dollImage(16) }], ['등장 여부', { active: 1 as unknown as boolean }],
  ])('refuses a wrong %s', (what, change) => {
    expect(() => readDolls({ dolls: [doll(16, 1), doll(17, 1, change)] })).toThrow(what);
  });
});

describe('drawing by grade', () => {
  it.each([[0, 1], [7499, 1], [7500, 2], [9499, 2], [9500, 3], [9949, 3], [9950, 4], [9999, 4]])('%i is grade %i', (roll, grade) => {
    expect(gradeAt(roll)).toBe(grade);
  });
  it('never fills an empty grade with another one', () => {
    expect(() => drawing([doll(1, 1), doll(2, 2), doll(3, 3)])).toThrow('전설 등급에 나올 인형이 없어요');
    expect(() => drawing([doll(1, 1), doll(2, 2), doll(3, 3), doll(4, 4, { active: false })])).toThrow('전설 등급에 나올 인형이 없어요');
    expect(() => drawing([doll(1, 1), doll(2, null), doll(3, 3), doll(4, 4)])).toThrow('등급이 정해지지 않은 인형이 있어요: 2번');
    expect(() => drawing(graded, { ...DOLL_GRADES, 4: { share: 51 } })).toThrow('10,000');
    expect(() => drawing(graded, { ...DOLL_GRADES, 1: { share: 7550 }, 4: { share: 0 } })).not.toThrow();
    expect(drawing([doll(1, null), doll(2, null)])).toBeNull();
  });
  it('draws only numbers that are there, and none that has been taken out', () => {
    const list = [doll(3, 1), doll(9, 1, { active: false }), doll(40, 2), doll(77, 3), doll(1001, 4)], seen = new Set<number>(), draw = drawing(list)!, random = randomFrom(5);
    for (let i = 0; i < 20_000; i++) seen.add(draw(random).id);
    expect([...seen].sort((a, b) => a - b)).toEqual([3, 40, 77, 1001]);
  });

  /** 100,000 machines of 30 places, each filled from a seed of its own as the server does. The
   * first seed was written down before the first run and is not changed to make this pass. */
  it('has the shares it says over 100,000 machines', async () => {
    const FIRST_SEED = 20261229, MACHINES = 100_000, places = MACHINES * DOLL_COUNT, draw = drawing(graded)!, seeds = randomFrom(FIRST_SEED);
    const byDoll = new Map(graded.map(one => [one.id, 0])), machinesWith = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (let i = 0; i < MACHINES; i++) {
      const drawn = drawMachine(draw, randomFrom(seeds() * 0x100000000)), here = new Set<DollGrade>();
      for (const { id, grade } of drawn) { byDoll.set(id, byDoll.get(id)! + 1); here.add(grade!); }
      for (const grade of here) machinesWith[grade]++;
    }
    /** Further from its probability than this and something is wrong. */
    const limit = (p: number, n: number) => 5 * Math.sqrt(p * (1 - p) / n);
    const line = (count: number, n: number, p: number) => ({ count, expected: Math.round(n * p), deviation: Number((count / n - p).toFixed(6)), limit: Number(limit(p, n).toFixed(6)) });
    const result = {
      firstSeed: FIRST_SEED, machines: MACHINES, places,
      list: createHash('sha256').update(JSON.stringify(graded)).digest('hex').slice(0, 16),
      grades: GRADES.map(grade => {
        const pool = graded.filter(one => one.active && one.grade === grade), p = DOLL_GRADES[grade].share / 10_000, count = pool.reduce((sum, { id }) => sum + byDoll.get(id)!, 0);
        return { grade: DOLL_GRADES[grade].name, kinds: pool.length, places: line(count, places, p), machinesWithOne: line(machinesWith[grade], MACHINES, 1 - (1 - p) ** DOLL_COUNT),
          dolls: Object.fromEntries(pool.map(({ id }) => [id, line(byDoll.get(id)!, count, 1 / pool.length)])) };
      }),
    };
    for (const { places, machinesWithOne, dolls } of result.grades) for (const one of [places, machinesWithOne, ...Object.values(dolls)]) expect(Math.abs(one.deviation)).toBeLessThanOrEqual(one.limit);
    expect(result.grades.reduce((sum, one) => sum + one.places.count, 0)).toBe(places);
    await expect(JSON.stringify(result, null, 2) + '\n').toMatchFileSnapshot('./fixtures/doll-distribution.json');
  });
});

describe('a new machine', () => {
  it('is filled as before while no doll has a grade', () => {
    // Taken from createBoard() before it was split up: 400 seeds, every number of every doll.
    const hash = createHash('sha256');
    for (let i = 0; i < 400; i++) hash.update(JSON.stringify(createBoard(1 + i % 13, Math.imul(i, 2654435761) >>> 0)));
    expect(hash.digest('hex')).toBe('dbf51dc03face1ea13e214224aea40cd4e6be810924b9ad7aeb31ca99725cb70');
    const plain = graded.map(one => ({ ...one, grade: null }));
    expect(newBoard(3, 77, plain)).toEqual(createBoard(3, 77));
  });
  it('has thirty dolls of the list, each one its own', () => {
    for (let seed = 0; seed < 300; seed++) {
      const board = newBoard(7, seed * 7919, graded);
      expect(board).toHaveLength(DOLL_COUNT);
      expect(new Set(board.map(one => one.id)).size).toBe(DOLL_COUNT);
      for (const { type, x, y, radius, weight } of board) {
        const kind = graded.find(one => one.id === type)!;
        expect({ radius, weight }).toEqual({ radius: kind.radius, weight: kind.weight });
        expect(x * MACHINE.width).toBeGreaterThanOrEqual(MACHINE.leftWall + radius - .01);
        expect(x * MACHINE.width).toBeLessThanOrEqual(MACHINE.width - radius + .01);
        expect(y * MACHINE.height).toBeLessThanOrEqual(MACHINE.floor - radius + .01);
      }
    }
    expect(newBoard(7, 1, graded)).toEqual(newBoard(7, 1, graded));
  });

  const plays = Array.from({ length: 60 }, (_, i) => ({ x: .22 + .012 * i, pickup: .35 + .01 * (i % 50), carry: .3 + .01 * (i % 40) }));
  const play = (board: Board, i: number) => simulateAttempt(board, plays[i]!, { record: true });
  it('plays the same whatever the grades are', () => {
    const other = graded.map(one => ({ ...one, grade: (one.grade! % 4 + 1) as DollGrade }));
    for (let i = 0; i < plays.length; i++) {
      const board = newBoard(1, i, graded), kinds = new Map(other.map(one => [one.id, one]));
      const changed = board.map(one => ({ ...one, weight: kinds.get(one.type)!.weight, radius: kinds.get(one.type)!.radius }));
      expect(play(changed, i)).toEqual(play(board, i));
    }
  });
  it('keeps the weights it was filled with when the list changes', () => {
    let differs = false;
    for (let i = 0; i < plays.length; i++) {
      const old = createBoard(1, i), carried = old.map(one => ({ ...one, weight: DOLL_WEIGHT[one.type]! })), heavier = old.map(one => ({ ...one, weight: 1.2 }));
      const plain = play(old, i), same = play(carried, i);
      const bare = (board: Board) => board.map(({ weight, ...one }) => one);
      expect(bare(same.board)).toEqual(plain.board);
      expect([same.reason, same.prizes.map(one => one.id)]).toEqual([plain.reason, plain.prizes.map(one => one.id)]);
      // What is left behind is still written down with it.
      for (const one of same.board) expect(one.weight).toBe(DOLL_WEIGHT[one.type]);
      if (JSON.stringify(bare(play(heavier, i).board)) !== JSON.stringify(plain.board)) differs = true;
    }
    expect(differs).toBe(true);
  });
});
