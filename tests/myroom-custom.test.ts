import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOM_RULES } from '../shared/balance';
import { bare, placeDoll, readDisplay, tidy } from '../src/myroom/dolls';
import {
  board, corners, distance, ids, initial, loadRoom, misplaced, move, piece, point, position, resize, restore, rotate, storePiece, tile, turns,
  saveRoom, saveSteps, stepsKey, type Id, type Layout,
} from '../src/myroom/layout';
import { characters, floorings, plain, readLook, wallpapers } from '../src/myroom/looks';
import { stepWalk, walkPath } from '../src/myroom/navigation';
import { planSeat, restoreSeat } from '../src/myroom/seating';

const added = ids.filter(id => initial[id].stored);
const sizes = ROOM_RULES.levels.map(({ tiles }) => tiles);
const saved = (value: unknown) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(value) });
afterEach(() => vi.unstubAllGlobals());

describe('new furniture', () => {
  it('waits in the cabinet, of every kind', () => {
    expect(added).toHaveLength(18);
    expect(new Set(added.map(id => piece(id).kind))).toEqual(new Set(['furniture', 'rug', 'prop', 'wall']));
  });

  it.each(added)('takes %s out into the furnished room, where it overlaps nothing', id => {
    const layout = restore(initial, id)!;
    expect(layout).not.toBeNull();
    expect(layout[id].stored).toBeFalsy();
    expect(misplaced(layout)).toEqual([]);
    for (const other of ids) if (other !== id) expect(layout[other]).toEqual(initial[other]);
  });

  it.each(added)('turns %s all the way round in an empty room', id => {
    let layout = ids.reduce((room, other) => other === 'girl' || room[other].stored ? room : storePiece(room, other), initial);
    layout = restore(layout, id)!;
    const start = layout[id];
    for (let i = 0; i < turns(id); i++) {
      layout = rotate(layout, id)!;
      expect(layout, `turn ${i + 1}`).not.toBeNull();
      expect(misplaced(layout)).toEqual([]);
    }
    expect(layout[id].turn).toBe(start.turn);
    expect(distance(layout[id], start)).toBeLessThan(1);
  });

  it('holds all of it at once in the largest room', () => {
    let layout = resize(initial, sizes.at(-1)!);
    for (const id of added) { layout = restore(layout, id)!; expect(layout, id).not.toBeNull(); }
    expect(misplaced(layout)).toEqual([]);
    expect(ids.every(id => !layout[id].stored)).toBe(true);
  });

  it('puts a small thing on whatever has room for it, and on the floor when nothing has', () => {
    const table = restore(storePiece(initial, 'cake'), 'jam')!;
    expect(table.jam).toMatchObject({ parent: 'table', slot: 0 });
    const bare = (['shelf', 'desk', 'table'] as Id[]).reduce(storePiece, initial);
    expect(restore(bare, 'jam')!.jam.parent).toBeUndefined();
  });

  it.each(['pudding', 'marsh'] as const)('lets the player sit on %s and finds the seat again after a reload', id => {
    const layout = restore(initial, id)!;
    const plan = planSeat(layout, layout.girl, id, layout[id])!;
    expect(plan).not.toBeNull();
    const there = { ...layout, girl: { ...layout.girl, ...plan.seat.approach } };
    expect(restoreSeat(there, id, plan.seat.slot)).toMatchObject({ id });
    expect(distance(plan.seat.hip, layout[id])).toBeLessThan(120);
  });
});

describe('a look', () => {
  it('has eight characters, six wallpapers and six floors, each with a name of its own', () => {
    for (const [list, count] of [[characters, 8], [wallpapers, 6], [floorings, 6]] as const) {
      expect(new Set(Object.values(list)).size).toBe(count);
      expect(Object.keys(list)).toHaveLength(count);
    }
  });
  it('is kept, and anything unknown in it becomes what every room begins with', () => {
    expect(readLook({ who: 'cat', paper: 'star', floor: 'lawn' })).toEqual({ who: 'cat', paper: 'star', floor: 'lawn' });
    expect(readLook({ who: 'constructor', paper: 7, floor: 'lawn' })).toEqual({ ...plain, floor: 'lawn' });
    expect(readLook(undefined)).toEqual(plain);
  });
  it('opens a room saved before there were looks and new furniture just as it was', () => {
    const before = move(storePiece(initial, 'plant'), 'stool', point(6.5, 5.5));
    const room = { ...storePiece(initial, 'plant'), stool: before.pose };
    const old = Object.fromEntries(ids.filter(id => !added.includes(id)).map(id => [id, room[id]]));
    saved(old);
    expect(loadRoom()).toEqual({ ...room, look: plain, size: 8 });
  });
  it('comes back with the room it was chosen in', () => {
    const room: Layout = { ...resize(initial, 10), look: { who: 'baker', paper: 'sky', floor: 'choco' } };
    saved(room);
    expect(loadRoom()).toEqual(room);
    saved({ ...room, size: 30, look: null });
    expect(loadRoom()).toMatchObject({ size: 8, look: plain });
  });
});

describe('a larger room', () => {
  it('grows one tile at a time, five levels in all', () => expect(sizes).toEqual([8, 9, 10, 11, 12]));

  it.each(sizes)('leaves everything where it was at %i tiles, and all of it inside the picture', size => {
    const layout = resize(initial, size), { x, y, side } = board(size), edge = corners(size);
    for (const id of ids) expect(layout[id]).toEqual(initial[id]);
    expect(misplaced(layout)).toEqual([]);
    for (const corner of Object.values(edge)) {
      expect(corner.x).toBeGreaterThan(x);
      expect(corner.x).toBeLessThan(x + side);
      expect(corner.y).toBeGreaterThan(y);
      expect(corner.y).toBeLessThan(y + side);
    }
    expect(resize(layout, 8)).toEqual(initial);
  });

  it('can be used up to its new edges', () => {
    const layout = resize(initial, 12), far = tile(move(layout, 'plant', point(20, 20)).pose);
    expect(far.u).toBeGreaterThan(11);
    expect(far.u).toBeLessThan(12);
    expect(tile(move(initial, 'plant', point(20, 20)).pose).u).toBeLessThan(8);
    // On the wall too.
    const wall = move(layout, 'drawing', { x: 625 + 11 * 73.5, y: 484 + 11 * 42.5 - 250 });
    expect(wall.ok).toBe(true);
    expect(wall.pose.x).toBeGreaterThan(625 + 8 * 73.5);
    expect(walkPath(layout, layout.girl, point(11, 11))!.at(-1)).toMatchObject({ x: expect.closeTo(point(11, 11).x), y: expect.closeTo(point(11, 11).y) });
    expect(walkPath(initial, initial.girl, point(11, 11))).toBeNull();
    const pushed = tile(stepWalk(layout, point(11, 11), { x: 0, y: 2000 }));
    expect(Math.max(pushed.u, pushed.v)).toBeLessThan(12);
    expect(Math.min(pushed.u, pushed.v)).toBeGreaterThan(11);
  });

  it('puts what no longer fits into the cabinet when it is only tried on and becomes smaller again', () => {
    const large = resize(initial, 12);
    const spread = { ...large, plant: move(large, 'plant', point(11, 11)).pose, girl: { ...large.girl, ...point(11, 9) } };
    const small = resize(spread, 8);
    expect(small.plant.stored).toBe(true);
    expect(small.girl.stored).toBeFalsy();
    expect(misplaced(small)).toEqual([]);
    expect(small.sofa).toEqual(initial.sofa);
  });
});

describe('dolls in the cabinet', () => {
  const counts = { 1: 4, 2: 2, 5: 1, 9: 1 };

  it('fills up by itself until something is chosen', () => {
    expect(tidy(bare, counts)).toEqual({ dolls: [1, 2, 5, 9, null, null], chosen: false });
    expect(tidy(bare, { ...counts, 3: 1, 4: 1, 6: 1, 7: 1 }).dolls).toEqual([1, 2, 3, 4, 5, 6]);
    const mine = placeDoll(tidy(bare, counts), 4, 1, counts);
    expect(mine).toEqual({ dolls: [1, 2, 5, 9, 1, null], chosen: true });
    // What is caught later does not push in.
    expect(tidy(mine, { ...counts, 3: 1 })).toEqual(mine);
  });

  it('shows a doll as often as the player has it, and then moves it', () => {
    let display = tidy(bare, counts);
    display = placeDoll(display, 5, 2, counts);
    expect(display.dolls).toEqual([1, 2, 5, 9, null, 2]);
    // The only one trades places with what stood there.
    expect(placeDoll(display, 0, 5, counts).dolls).toEqual([5, 2, 1, 9, null, 2]);
    expect(placeDoll(display, 4, 9, counts).dolls).toEqual([1, 2, 5, null, 9, 2]);
    expect(placeDoll(display, 2, 5, counts).dolls).toEqual(display.dolls);
    expect(placeDoll(display, 0, null, counts).dolls).toEqual([null, 2, 5, 9, null, 2]);
  });

  it('takes away what the player no longer has', () => {
    expect(tidy({ dolls: [1, 1, 2, 5, null, 9], chosen: true }, { 1: 1, 5: 1 })).toEqual({ dolls: [1, null, null, 5, null, null], chosen: true });
  });

  it('reads only what it can have written itself', () => {
    const display = { dolls: [1, null, 15, 2, null, 3], chosen: true };
    expect(readDisplay(JSON.stringify(display))).toEqual(display);
    for (const other of [null, '1', '0', 'x', '{}', '{"dolls":[1]}', '{"dolls":[0,1,2,3,4,5]}', '{"dolls":[1,2,3,4,5,16]}', '{"dolls":["1",2,3,4,5,6]}']) {
      expect(readDisplay(other), String(other)).toBeNull();
    }
  });
});

describe('a room that is kept', () => {
  const key = 'room';
  function storage(entries: Record<string, unknown> = {}) {
    const kept = new Map(Object.entries(entries).map(([name, value]) => [name, JSON.stringify(value)]));
    vi.stubGlobal('localStorage', {
      getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, text: string) => { kept.set(name, text); }, removeItem: (name: string) => { kept.delete(name); },
    });
    return kept;
  }

  it('remembers where she walked without touching the furniture', () => {
    const kept = storage(), room = storePiece(initial, 'sofa');
    saveRoom(key, room);
    const before = kept.get(key), girl = { ...point(5, 6), turn: 0 };
    saveSteps(key, girl);
    expect(kept.get(key)).toBe(before);
    expect(loadRoom(key)).toEqual({ ...room, girl });
    // Decorating keeps her place with the rest.
    saveRoom(key, { ...room, girl });
    expect(kept.has(stepsKey(key))).toBe(false);
    expect(loadRoom(key)).toEqual({ ...room, girl });
  });

  it('leaves her where the room has her when a newer room has something standing in her place', () => {
    const { x, y } = initial.plant;
    for (const girl of [{ x, y, turn: 0 }, { x: 625, y: 100, turn: 0 }, { x: 'a', y, turn: 0 }, { ...initial.girl, turn: 9 }, null, 7]) {
      storage({ [key]: initial, [stepsKey(key)]: girl });
      expect(loadRoom(key), JSON.stringify(girl)).toEqual(initial);
    }
  });

  it('finds her again on every seat', () => {
    for (const id of ['sofa', 'stool', 'pudding', 'marsh'] as const) {
      const room = initial[id].stored ? restore(initial, id)! : initial, { seat } = planSeat(room, room.girl, id, room[id])!;
      const girl = { ...seat.approach, turn: 0, seat: { id: seat.id, slot: seat.slot } };
      storage({ [key]: room, [stepsKey(key)]: girl });
      const loaded = loadRoom(key);
      expect(loaded.girl).toEqual(girl);
      expect(restoreSeat(loaded, id, seat.slot)).not.toBeNull();
    }
  });

  it('puts away one broken entry and keeps everything else', () => {
    const room = { ...restore(initial, 'bed')!, look: { ...plain, who: 'frog' as const } };
    for (const broken of [null, 'sofa', { x: 1e6, y: 1, turn: 0 }, { x: 283, y: 746, turn: 7 }, { x: null, y: 2, turn: 0 }]) {
      storage({ [key]: { ...room, sofa: broken } });
      const loaded = loadRoom(key);
      expect(loaded.sofa).toMatchObject({ stored: true, x: initial.sofa.x });
      expect({ ...loaded, sofa: null }).toEqual({ ...room, sofa: null });
    }
    for (const text of ['[]', '"room"', '3', '{']) {
      vi.stubGlobal('localStorage', { getItem: () => text });
      expect(loadRoom(key), text).toEqual(initial);
    }
  });

  it('is still there after it was tried larger and then small again', () => {
    const large = resize(initial, 12), corner = move(large, 'plant', point(11.5, 11.5));
    expect(corner.ok).toBe(true);
    const small = resize({ ...large, plant: corner.pose, look: { ...plain, paper: 'star' } }, 8);
    expect(small.plant.stored).toBe(true);
    const { side } = board(8);
    for (const id of ids) if (small[id].stored) expect(small[id].y, id).toBeLessThan(side);
    storage({ [key]: small });
    expect(loadRoom(key)).toEqual(small);
    expect(misplaced(restore(small, 'plant')!)).toEqual([]);
  });
});
