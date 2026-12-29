import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ROOM_RULES } from '../shared/balance';
import { art, boxOf, inRoom, shadow, type SpriteName } from '../src/myroom/art';
import { accs, characters, floorings, hairs, wallpapers, wears as clothes } from '../shared/room-looks';
import { heads, people, seatFronts, wears } from '../src/myroom/sprites';
import { trapped } from '../src/myroom/navigation';
import {
  footprint, ids, initial, loadRoom, misplaced, move, piece, point, position, putBack,
  restore, rotate, stacking, storageKey, storePiece, tile, turns,
} from '../src/myroom/layout';

/** Everything the room begins with. The rest waits in the cabinet. */
const furnished = ids.filter(id => !initial[id].stored);

describe('my room layout', () => {
  it('projects the floor axes and recovers fractional tile coordinates', () => {
    expect(point(8, 0)).toEqual({ x: 1213, y: 824 });
    expect(point(0, 8)).toEqual({ x: 37, y: 824 });
    expect(tile(point(1.125, 6.75))).toEqual({ u: 1.125, v: 6.75 });
  });

  it.each(furnished)('turns %s in the furnished room and returns it to its original spot', id => {
    let layout = initial;
    const count = turns(id);
    for (let i = 1; i <= count; i++) {
      const next = rotate(layout, id);
      expect(next).not.toBeNull();
      expect(next![id].turn).toBe(i % count);
      expect(layout[id].turn).toBe(i - 1);
      layout = next!;
    }
    expect(layout[id].x).toBeCloseTo(initial[id].x, 0);
    expect(layout[id].y).toBeCloseTo(initial[id].y, 0);
    expect(ids.every(key => layout[key].turn === 0)).toBe(true);
  });

  it('has both sizes of every picture it can ask for, as large as the room places them', () => {
    // A lossy WebP with transparency starts with its canvas size.
    const size = (name: string) => {
      const bytes = readFileSync(`public/myroom/${name}.webp`);
      expect(bytes.toString('latin1', 12, 16), name).toBe('VP8X');
      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    };
    const names = new Set<string>();
    for (const { tiles } of ROOM_RULES.levels) {
      for (const floor in floorings) names.add(`floor-${floor}-${tiles}`);
      for (const paper in wallpapers) names.add(`walls-${paper}-${tiles}`);
    }
    for (const id of ids) if (id !== 'girl') for (let turn = 0; turn < turns(id); turn++) {
      for (const looks of [{}, { framed: true }]) names.add(art(id, turn, looks)).add(inRoom(id, turn, looks));
      expect(boxOf(shadow(id, { ...initial[id], x: 625, y: 900, turn }).name)).toBeDefined();
    }
    for (const name of names) {
      const [, , width, height] = boxOf(name as SpriteName);
      expect(size(name), name).toEqual([width, height]);
      const large = size(name + '@2x');
      // The floor and walls of a larger room stop at the width of the smallest one, twice as sharp.
      if (/^(floor|walls)-/.test(name)) {
        expect(large[0], name).toBeGreaterThan(1.4 * width);
        expect(large[0] / large[1], name).toBeCloseTo(width / height, 2);
      } else expect(large, name).toEqual([2 * width, 2 * height]);
    }
    expect(Object.keys(people)).toEqual(Object.keys(characters));
    for (const [who, sheets] of Object.entries(people)) {
      // Whoever it is can do everything the first one can.
      expect(Object.entries(sheets).map(([name, { poses }]) => [name, poses])).toEqual(Object.entries(people.girl).map(([name, { poses }]) => [name, poses]));
      for (const [name, { box, poses }] of Object.entries(sheets)) {
        expect(size(`${who}-${name}`), who + name).toEqual([box[2] * poses.length, box[3]]);
        expect(poses, who + name).toEqual(expect.arrayContaining(['stand']));
      }
    }
    for (const name of ['s', 'sofa00', 'stool00'] as const) expect(people.girl[name].poses).toEqual(expect.arrayContaining(['wave', 'wave2', 'blink']));
  });

  it('has a head for every hair with every accessory and a body for all clothes, in the same poses', () => {
    const size = (name: string) => {
      const bytes = readFileSync(`public/myroom/${name}.webp`);
      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    };
    const own = Object.keys(hairs).flatMap(hair => Object.keys(accs).map(acc => `${hair}-${acc}`)), ready = Object.keys(characters);
    expect(new Set(Object.keys(heads))).toEqual(new Set([...own, ...ready]));
    expect(new Set(Object.keys(wears))).toEqual(new Set([...Object.keys(clothes), ...ready]));
    type Sheets = Record<string, { box: readonly number[]; poses: readonly string[] }>;
    const first: Sheets = heads['bob-none'];
    for (const [prefix, group] of [['head', heads], ['wear', wears]] as const) for (const [name, all] of Object.entries(group)) {
      const sheets: Sheets = all;
      // A ready-made character is taken apart only for the new seats, and stands as one picture.
      expect(Object.keys(sheets), name).toEqual(Object.keys(first).filter(sheet => own.includes(name) || name in clothes || /^sit\d$/.test(sheet)));
      for (const [sheet, { box, poses }] of Object.entries(sheets)) {
        // The head and the clothes are never a different step apart. Only the head has eyes to close.
        expect(poses, `${prefix}-${name}-${sheet}`).toEqual(first[sheet]!.poses.filter(pose => prefix === 'head' || pose !== 'blink'));
        expect(size(`${prefix}-${name}-${sheet}`), `${prefix}-${name}-${sheet}`).toEqual([box[2]! * poses.length, box[3]]);
        expect(size(`${prefix}-${name}-${sheet}@2x`)).toEqual([2 * box[2]! * poses.length, 2 * box[3]!]);
      }
    }
    for (const [name, { box, hip }] of Object.entries(seatFronts)) {
      expect(hip.every(Number.isFinite), name).toBe(true);
      if (box[2]) expect(size(name), name).toEqual([box[2], box[3]]);
    }
    for (const [kind, list] of [['hair', hairs], ['wear', clothes], ['acc', accs]] as const)
      for (const id in list) if (id !== 'none') { expect(size(`part-${kind}-${id}`), id).toEqual([96, 96]); expect(size(`part-${kind}-${id}@2x`), id).toEqual([192, 192]); }
  });

  it('stands every piece on its own tile whichever way it is turned', () => {
    for (const id of ids) if (id !== 'girl' && piece(id).kind !== 'wall') {
      const feet = Array.from({ length: turns(id) }, (_, turn) => {
        const [, top, , height] = boxOf(art(id, turn, {}) as SpriteName);
        const [, shadowTop, , shadowHeight] = boxOf(shadow(id, { ...initial[id], ...point(4, 4), turn }).name);
        // The shadow lies around the feet, so the spot itself is always inside it.
        expect(shadowTop, `${id}-${turn}`).toBeLessThan(0);
        expect(shadowTop + shadowHeight, `${id}-${turn}`).toBeGreaterThan(0);
        return top + height;
      });
      expect(Math.min(...feet), id).toBeGreaterThan(0);
      expect(Math.max(...feet) - Math.min(...feet), id).toBeLessThan(20);
    }
  });

  it('casts a shadow up the wall only where a piece stands against it', () => {
    expect(shadow('sofa', initial.sofa)).toEqual({ name: 'sofa-0.wall.shadow', area: 'left' });
    expect(shadow('shelf', initial.shelf)).toEqual({ name: 'shelf-0.corner.shadow', area: 'room' });
    expect(shadow('desk', initial.desk)).toEqual({ name: 'desk-0.wall.shadow', area: 'right' });
    expect(shadow('sofa', { ...initial.sofa, ...point(4, 5) })).toEqual({ name: 'sofa-0.shadow', area: 'floor' });
  });

  it.each(['desk', 'table', 'shelf'] as const)('rotates every item on the %s a quarter turn in floor space', id => {
    const { elevation, slots } = piece(id).top!;
    let layout = initial;
    for (let i = 0; i < 4; i++) {
      const center = tile(layout[id]);
      for (const prop of ids.filter(key => layout[key].parent === id)) {
        const [u, v] = slots[layout[prop].slot!];
        const [du, dv] = [[u, v], [-v, u], [-u, -v], [v, -u]][i];
        const { x, y } = position(layout, prop);
        const surface = tile({ x, y: y + elevation });
        expect(surface.u - center.u).toBeCloseTo(du);
        expect(surface.v - center.v).toBeCloseTo(dv);
      }
      layout = rotate(layout, id)!;
    }
  });

  it('exchanges overlapping wall pieces when the opposite wall is full', () => {
    const layout = rotate(initial, 'window')!;
    expect(layout.window.x).toBeGreaterThan(625);
    expect(layout.door.x).toBeLessThan(625);
    expect(layout.stocks.x).toBeLessThan(625);
    for (const id of furnished.filter(id => piece(id).kind === 'wall')) {
      expect(move(layout, id, layout[id]).ok).toBe(true);
    }
  });

  it('blocks a stool on the sofa, allows a rug underneath, and keeps a rotated sofa inside the floor', () => {
    expect(move(initial, 'stool', initial.sofa).ok).toBe(false);
    expect(move(initial, 'rug', initial.sofa).ok).toBe(true);
    const turned = rotate(initial, 'sofa')!;
    const edge = tile(move(turned, 'sofa', point(-3, 10)).pose);
    const [short, long] = piece('sofa').size;
    expect(footprint('sofa', 1)).toEqual({ u: long, v: short });
    expect(edge.u).toBeCloseTo(long / 2);
    expect(edge.v).toBeCloseTo(8 - short / 2);
  });

  it('flips a picture on the opposite wall and rejects overlap with the window', () => {
    expect(move(initial, 'drawing', initial.window).ok).toBe(false);
    expect(move(initial, 'drawing', { x: 494, y: 385 })).toMatchObject({ ok: true, pose: { turn: 1 } });
  });

  it('snaps to vacant shelf and desk slots without displacing their occupants', () => {
    const shelf = position(initial, 'trophy');
    const desk = position(initial, 'books');
    expect(move(initial, 'mug', shelf).pose.parent).toBeUndefined();
    expect(move(storePiece(initial, 'trophy'), 'mug', shelf)).toMatchObject({
      ok: true, pose: { parent: 'shelf', slot: 0 },
    });
    expect(move(storePiece(initial, 'books'), 'trophy', desk)).toMatchObject({
      ok: true, pose: { parent: 'desk', slot: 0 },
    });
  });

  it('rotates desk props with the desk and draws them above its surface', () => {
    const layout = rotate(initial, 'desk')!;
    expect(position(initial, 'books').x).toBeLessThan(initial.desk.x);
    expect(position(layout, 'books').x).toBeGreaterThan(layout.desk.x);
    expect(layout.computer).toMatchObject({ parent: 'desk', slot: 1, turn: 1 });
    const order = stacking(layout);
    expect(order.indexOf('computer')).toBeGreaterThan(order.indexOf('desk'));
  });

  it('stores a shelf with its trophy and lets the player restore each separately', () => {
    const stored = storePiece(initial, 'shelf');
    expect(stored.shelf.stored).toBe(true);
    expect(stored.trophy.stored).toBe(true);
    expect(stored.trophy.parent).toBeUndefined();
    const shelf = restore(stored, 'shelf')!;
    expect(shelf.shelf.stored).toBeFalsy();
    expect(shelf.trophy.stored).toBe(true);
    expect(restore(shelf, 'trophy')!.trophy).toEqual(initial.trophy);
  });

  it('loads saved furniture, and puts away only what was left dangling', () => {
    const saved = storePiece(initial, 'sofa');
    let kept: unknown = saved;
    const getItem = vi.fn((key: string) => key === storageKey ? JSON.stringify(kept) : null);
    vi.stubGlobal('localStorage', { getItem });
    try {
      expect(loadRoom()).toEqual(saved);
      expect(getItem).toHaveBeenCalledWith(storageKey);
      // The trophy stands on a cabinet that is not in the room.
      const { trophy, ...rest } = { ...saved, shelf: { ...saved.shelf, stored: true } };
      kept = { ...rest, trophy };
      const loaded = loadRoom();
      expect(loaded.trophy).toMatchObject({ stored: true });
      expect(loaded.trophy.parent).toBeUndefined();
      expect(loaded).toMatchObject(rest);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('draws a person in front of or behind a long desk by the floor it covers', () => {
    // Beside the desk's near corner and behind its far one, at the same height on the screen.
    const at = (u: number, v: number) => stacking({ ...initial, girl: { ...point(u, v), turn: 0 } });
    const { u, v } = tile(initial.desk);
    const front = at(u + 1, v + 1.4), behind = at(u - 2.2, v - .2);
    expect(front.indexOf('girl')).toBeGreaterThan(front.indexOf('desk'));
    expect(behind.indexOf('girl')).toBeLessThan(behind.indexOf('desk'));
    expect(stacking(initial)).not.toContain('rug');
    expect(stacking(storePiece(initial, 'desk'))).not.toContain('computer');
  });

  it('names what overlaps and puts one piece back where decorating began', () => {
    expect(misplaced(initial)).toEqual([]);
    const { pose, ok } = move(initial, 'stool', initial.sofa);
    const crowded = { ...initial, stool: pose };
    expect(ok).toBe(false);
    expect(misplaced(crowded)).toEqual(expect.arrayContaining(['stool', 'sofa']));
    expect(putBack(crowded, initial, 'stool')).toEqual(initial);
    // Another piece took the place meanwhile.
    const away = { ...initial, stool: move(initial, 'stool', point(6.5, 5.5)).pose };
    const taken = { ...away, plant: move(away, 'plant', initial.stool).pose };
    expect(misplaced(taken)).toEqual([]);
    expect(putBack(taken, initial, 'stool')).toBeNull();
  });

  it('brings back what traded walls with a piece when it goes back to its own place', () => {
    const turned = rotate(initial, 'window')!;
    const moved = ids.filter(id => turned[id] !== initial[id]);
    expect(moved.length).toBeGreaterThan(1);
    expect(putBack(turned, initial, 'window')).toEqual(initial);
  });

  it('notices when the furniture leaves nowhere to walk', () => {
    expect(trapped(initial)).toBe(false);
    const corner = { ...initial, girl: { ...point(7.6, 7.6), turn: 0 },
      sofa: { ...point(6.5, 6.76), turn: 0 }, desk: { ...point(6.62, 4.9), turn: 0 } };
    expect(trapped(corner)).toBe(true);
  });
});
