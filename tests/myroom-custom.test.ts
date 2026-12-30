import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOM_RULES } from '../shared/balance';
import { bare, placeDoll, readDisplay, tidy } from '../src/myroom/dolls';
import {
  board, corners, distance, ids, initial, loadRoom, misplaced, move, piece, point, position, putBack, resize, restore, rotate, storePiece, tile, turns,
  saveRoom, saveSteps, stepsKey, type Id, type Layout,
} from '../src/myroom/layout';
import { accs, characters, floorings, hairs, plain, readLook, wallpapers, wears } from '../shared/room-looks';
import { stepWalk, walkPath } from '../src/myroom/navigation';
import { planSeat, restoreSeat } from '../src/myroom/seating';
import { art, looksTheSame, shadow } from '../src/myroom/art';

const added = ids.filter(id => initial[id].stored);
/** What came with the three themes. A room saved before them knows nothing of it. */
const themed = ids.slice(ids.indexOf('cherrychair'), ids.indexOf('dome'));
/** A room with nobody but the player in it. */
const cleared = ids.reduce((room, id) => id === 'girl' || room[id].stored ? room : storePiece(room, id), initial);
const sizes = ROOM_RULES.levels.map(({ tiles }) => tiles);
const saved = (value: unknown) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(value) });
afterEach(() => vi.unstubAllGlobals());

describe('new furniture', () => {
  it('waits in the cabinet, of every kind', () => {
    expect(added).toHaveLength(37);
    expect(themed).toHaveLength(18);
    expect(themed.every(id => initial[id].stored)).toBe(true);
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
    let layout = restore(cleared, id)!;
    const start = layout[id];
    for (let i = 0; i < turns(id); i++) {
      layout = rotate(layout, id)!;
      expect(layout, `turn ${i + 1}`).not.toBeNull();
      expect(misplaced(layout)).toEqual([]);
    }
    expect(layout[id].turn).toBe(start.turn);
    expect(distance(layout[id], start)).toBeLessThan(1);
  });

  it('shows from every side what is not the same all round, and knows when nothing was turned', () => {
    const alone = (id: Id) => restore(cleared, id)!, same = (id: Exclude<Id, 'girl'>, layout = alone(id)) => looksTheSame(layout, rotate(layout, id)!, id);
    const themes = ['cafetable', 'cherrytart', 'tulip', 'moonlamp', 'inkbottle', 'moonrug', 'lemontree', 'mister'] as const;
    expect(themes.filter(id => same(id))).toEqual(['cafetable']);
    for (const id of themes) {
      const views = new Set(Array.from({ length: turns(id) }, (_, turn) => art(id, turn)));
      expect(views.size, id).toBe(id === 'cafetable' ? 1 : turns(id));
      // Each of them has the shadow that belongs to it.
      expect(new Set([...views].map((_, turn) => shadow(id, { ...alone(id)[id], ...point(4, 4), turn }).name)).size, id).toBe(views.size);
    }
    // With something on it the table is not the same any more.
    expect(same('cafetable', restore(alone('cafetable'), 'mug')!)).toBe(false);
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

  it.each(['pudding', 'marsh', 'cherrychair', 'navysofa', 'rattanbench'] as const)('lets the player sit on %s and finds the seat again after a reload', id => {
    const layout = restore(initial, id)!;
    const plan = planSeat(layout, layout.girl, id, layout[id])!;
    expect(plan).not.toBeNull();
    const there = { ...layout, girl: { ...layout.girl, ...plan.seat.approach } };
    expect(restoreSeat(there, id, plan.seat.slot)).toMatchObject({ id });
    expect(distance(plan.seat.hip, layout[id])).toBeLessThan(120);
  });
});

describe('a chair with its back to the wall', () => {
  it.each(['cherrychair', 'navysofa', 'rattanbench'] as const)('%s is sat on only from its open side, whichever way it is turned', id => {
    const out = restore({ ...cleared, girl: { ...initial.girl, ...point(7, 7) } }, id)!, middle = move(out, id, point(4, 4));
    expect(middle.ok).toBe(true);
    let layout: Layout = { ...out, [id]: middle.pose };
    for (let turn = 0; turn < 4; turn++) {
      const center = tile(layout[id]), { seat, path } = planSeat(layout, layout.girl, id, layout[id])!;
      const [u, v] = [[1, 0], [0, 1], [-1, 0], [0, -1]][layout[id].turn]!, to = tile(seat.approach);
      // The place to stand before sitting down is straight in front of it.
      expect((to.u - center.u) * u + (to.v - center.v) * v, `turn ${turn}`).toBeGreaterThan(.8);
      expect(path.at(-1)).toMatchObject({ x: expect.closeTo(seat.approach.x), y: expect.closeTo(seat.approach.y) });
      layout = rotate(layout, id)!;
    }
  });
  it('says no while something stands in front of it', () => {
    const chair = restore(cleared, 'cherrychair')!, at = tile(chair.cherrychair);
    const [u, v] = [[1, 0], [0, 1], [-1, 0], [0, -1]][chair.cherrychair.turn]!;
    const blocked: Layout = { ...restore(chair, 'plant')!, plant: { ...point(at.u + u, at.v + v), turn: 0 } };
    expect(misplaced(blocked)).toEqual([]);
    expect(planSeat(blocked, blocked.girl, 'cherrychair', blocked.cherrychair)).toBeNull();
  });
});

describe('the new tables', () => {
  it.each([['cafetable', ['cherrytart', 'mug']], ['writingdesk', ['inkbottle', 'mister', 'books']]] as const)('%s takes what stands on it along and turns it too', (id, props) => {
    let layout = restore(resize(cleared, 12), id)!;
    for (const prop of props) layout = restore(layout, prop)!;
    expect(props.map(prop => layout[prop].parent)).toEqual(props.map(() => id));
    expect(new Set(props.map(prop => layout[prop].slot)).size).toBe(props.length);
    const from = props.map(prop => position(layout, prop)), moved = { ...layout, [id]: move(layout, id, point(8, 8)).pose };
    const by = { x: moved[id].x - layout[id].x, y: moved[id].y - layout[id].y };
    props.forEach((prop, i) => expect(position(moved, prop)).toEqual({ x: expect.closeTo(from[i]!.x + by.x), y: expect.closeTo(from[i]!.y + by.y) }));
    const turned = rotate(moved, id)!, center = tile(turned[id]);
    props.forEach(prop => {
      const { elevation } = piece(id).top!, was = position(moved, prop), now = position(turned, prop);
      const a = tile({ x: was.x, y: was.y + elevation }), b = tile({ x: now.x, y: now.y + elevation }), c = tile(moved[id]);
      expect(b.u - center.u).toBeCloseTo(-(a.v - c.v));
      expect(b.v - center.v).toBeCloseTo(a.u - c.u);
    });
  });
});

describe('a look', () => {
  it('has eight characters, twelve wallpapers and twelve floors, each with a name of its own', () => {
    for (const [list, count] of [[characters, 8], [wallpapers, 12], [floorings, 12], [hairs, 4], [wears, 4], [accs, 4]] as const) {
      expect(new Set(Object.values(list)).size).toBe(count);
      expect(Object.keys(list)).toHaveLength(count);
    }
  });
  it('is kept, and anything unknown in it becomes what every room begins with', () => {
    expect(readLook({ who: 'cat', paper: 'star', floor: 'lawn' })).toEqual({ who: 'cat', parts: null, paper: 'star', floor: 'lawn' });
    expect(readLook({ who: 'constructor', paper: 7, floor: 'lawn' })).toEqual({ ...plain, floor: 'lawn' });
    expect(readLook(undefined)).toEqual(plain);
    // Of a character of the player's own only what is gone is put back.
    expect(readLook({ ...plain, parts: { hair: 'pony', wear: 'cape', acc: 'glasses' } }).parts).toEqual({ hair: 'pony', wear: 'sailor', acc: 'glasses' });
    expect(readLook({ ...plain, parts: 'pony' }).parts).toBeNull();
  });
  it('opens a room saved before there were looks and new furniture just as it was', () => {
    const before = move(storePiece(initial, 'plant'), 'stool', point(6.5, 5.5));
    const room = { ...storePiece(initial, 'plant'), stool: before.pose };
    const old = Object.fromEntries(ids.filter(id => !added.includes(id)).map(id => [id, room[id]]));
    saved(old);
    expect(loadRoom()).toEqual({ ...room, look: plain, size: 8 });
  });
  it('opens a room saved before the themes with its furniture where it was and the new things in the cabinet', () => {
    const room: Layout = { ...restore(resize(initial, 11), 'bed')!, look: { ...plain, who: 'cat', paper: 'star' } };
    const old: Partial<Layout> = { ...room, look: { who: 'cat', paper: 'star', floor: 'wood' } as Layout['look'] };
    for (const id of themed) delete old[id];
    saved(old);
    expect(loadRoom()).toEqual(room);
  });
  it('comes back with the room it was chosen in', () => {
    const room: Layout = { ...resize(initial, 10), look: { who: 'baker', parts: null, paper: 'sky', floor: 'choco' } };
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

  it('does not send another decoration past the end of a shortened wall when putting one back', () => {
    const large = resize(initial, 12);
    const before = { ...large, drawing: move(large, 'drawing', { x: 1429, y: 650 }).pose };
    const swapped = { ...resize(before, 8), stocks: initial.drawing, drawing: initial.stocks };
    expect(misplaced(swapped)).toEqual([]);
    expect(putBack(swapped, before, 'stocks')).toBeNull();
  });

  it('removes the closet before finding the nearest place to stand', () => {
    const large = resize(initial, 12);
    const spread = { ...large, girl: move(large, 'girl', point(11, 11)).pose,
      closet: move(large, 'closet', point(8.125, 7.5)).pose };
    expect(misplaced(spread)).toEqual([]);
    const small = resize(spread, 8);
    expect(small.closet.stored).toBe(true);
    expect(small.girl).toMatchObject(point(7.62, 7.62));
    expect(walkPath(small, small.girl, point(7, 7))).not.toBeNull();
  });

  it.each(sizes.slice(0, -1))('keeps the last fraction of a tile walkable after shrinking to %i', size => {
    const large = resize(initial, 12), edge = size - .375;
    const spread = { ...large, girl: move(large, 'girl', point(edge, edge)).pose };
    const small = resize(spread, size);
    expect(walkPath(small, small.girl, point(size - 1, size - 1))).not.toBeNull();
    expect(misplaced(small)).toEqual([]);
    expect(putBack(small, spread, 'girl')).toBeNull();
    expect(resize(resize(small, 12), size)).toEqual(small);
    expect(small.door).toEqual(initial.door);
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
    for (const girl of [{ x, y, turn: 0 }, { ...point(7.625, 7.625), turn: 0 }, { x: 625, y: 100, turn: 0 },
      { x: 'a', y, turn: 0 }, { ...initial.girl, turn: 9 }, null, 7]) {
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

  it('recovers just the pieces outside the floor, even inside the square picture', () => {
    const outside = { ...initial, plant: { ...point(8.75, 4), turn: 1 }, rug: { ...point(7, 7), turn: 0 } };
    expect(misplaced(outside)).toEqual(expect.arrayContaining(['plant', 'rug']));
    storage({ [key]: outside });
    const fixed = loadRoom(key);
    expect(fixed.plant.stored).toBe(true);
    expect(fixed.rug.stored).toBe(true);
    expect(misplaced(fixed)).toEqual([]);
  });

  it('keeps a smaller room and its cabinet through reload, including a desk and everything on it', () => {
    const large = resize(initial, 12);
    const before: Layout = {
      ...large, look: { who: 'baker', parts: null, paper: 'sky', floor: 'choco' },
      desk: move(large, 'desk', point(10.5, 4)).pose,
      rug: move(large, 'rug', point(8.75, 4)).pose,
      drawing: move(large, 'drawing', { x: 1429, y: 650 }).pose,
    };
    const snapshot = structuredClone(before);
    expect(misplaced(before)).toEqual([]);
    const small = resize(before, 8);
    const stored: Id[] = ['desk', 'books', 'computer', 'pencils', 'rug', 'drawing'];
    for (const id of stored) {
      expect(small[id].stored, id).toBe(true);
      expect(small[id].parent, id).toBeUndefined();
    }
    for (const id of ids) if (!stored.includes(id)) expect(small[id], id).toEqual(before[id]);
    storage();
    saveRoom(key, small);
    saveSteps(key, { ...point(11, 11), turn: 0 }); // An older tab is still in the large room.
    let loaded = loadRoom(key);
    expect(loaded).toEqual(small);
    expect(resize(loaded, 12)).toEqual({ ...small, size: 12 });
    expect(putBack(loaded, before, 'books')).toBeNull();
    for (const id of stored) {
      loaded = restore(loaded, id)!;
      expect(loaded[id].stored, id).toBeFalsy();
      expect(misplaced(loaded)).toEqual([]);
      if (!before[id].parent) expect(putBack(loaded, before, id), id).toBeNull();
    }
    expect(loaded.computer.parent).toBe('desk');
    expect(before).toEqual(snapshot);
  });
});
