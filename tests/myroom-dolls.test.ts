import { describe, expect, it, vi } from 'vitest';
import { bare, onShow, placeDoll, placedText, placeInDome, readDisplay, spare, tidy, type Display } from '../src/myroom/dolls';
import { needed } from '../src/myroom/needs';
import { planDome } from '../src/myroom/shelf';
import { readRecord } from '../shared/myroom';
import { faults, footprint, ids, initial, misplaced, move, point, resize, restore, rotate, storePiece, tile, type Layout } from '../shared/room-layout';

// The grades and the names that the design proposes. Nobody has decided on them yet.
vi.mock('../shared/doll-list.json', async () => ({ default: (await import('./fixtures/doll-list.proposed.json')).default }));

const room = (dolls: Display['dolls'], dome?: number, chosen = true): Display => ({ dolls, chosen, ...(dome && { dome }) });

describe('dolls on show in two places', () => {
  const counts = { 1: 2, 5: 1, 15: 1 };

  it('counts the one in the glass case as well, wherever the case is', () => {
    const display = room([1, 5, null, null, null, null], 15);
    expect([onShow(display, 1), onShow(display, 5), onShow(display, 15), onShow(display, 9)]).toEqual([1, 1, 1, 0]);
    expect([spare(display, 1, counts), spare(display, 5, counts), spare(display, 15, counts), spare(display, 9, counts)]).toEqual([1, 0, 0, 0]);
  });

  it('never takes the only one out of the glass case for the cabinet', () => {
    const display = room([1, null, null, null, null, null], 15);
    expect(placeDoll(display, 1, 15, counts)).toBe(display);
    // With a second one there is one for each.
    expect(placeDoll(display, 1, 15, { ...counts, 15: 2 })).toEqual(room([1, 15, null, null, null, null], 15));
    expect(placeDoll(display, 0, 5, counts)).toEqual(room([5, null, null, null, null, null], 15));
    expect(placeDoll(display, 0, null, counts)).toEqual(room([null, null, null, null, null, null], 15));
  });

  it('moves the only one over from the cabinet, and leaves everything else where it is', () => {
    const display = room([1, 15, 5, null, null, null]);
    expect(placeInDome(display, 15, counts)).toEqual(room([1, null, 5, null, null, null], 15));
    expect(display.dolls).toEqual([1, 15, 5, null, null, null]);
    // A spare one goes in by itself, and the cabinet goes on filling up if it did.
    expect(placeInDome(room([1, 5, 15, null, null, null], undefined, false), 15, { ...counts, 15: 2 })).toEqual(room([1, 5, 15, null, null, null], 15, false));
    expect(placeInDome(room([1, null, 5, null, null, null], 15), null, counts)).toEqual(room([1, null, 5, null, null, null]));
  });

  it('puts what is caught into the cabinet by itself, and never into the glass case', () => {
    expect(tidy(bare, counts)).toEqual({ dolls: [1, 5, 15, null, null, null], chosen: false });
    // The only one stands in the case already.
    expect(tidy(room(bare.dolls, 15, false), counts)).toEqual(room([1, 5, null, null, null, null], 15, false));
    expect(tidy(room(bare.dolls, 15, false), { ...counts, 15: 2 }).dolls).toEqual([1, 5, 15, null, null, null]);
  });

  it('takes out what the player does not have, or what is no legendary doll', () => {
    expect(tidy(room([1, 1, 1, 15, null, null], 15), counts)).toEqual(room([1, 1, null, null, null, null], 15));
    expect(tidy(room([1, null, null, 15, null, null], 15), { 1: 1 })).toEqual(room([1, null, null, null, null, null]));
    expect(tidy(room([1, null, null, null, null, null], 5), counts)).toEqual(room([1, null, null, null, null, null]));
  });

  it('reads the six places of before, and writes a doll in the case after them', () => {
    const old = '{"dolls":[1,null,15,2,null,3],"chosen":true}', now = '{"dolls":[1,null,null,2,null,3],"chosen":true,"dome":15}';
    expect(JSON.stringify(readDisplay(old))).toBe(old);
    expect(JSON.stringify(readDisplay(now))).toBe(now);
    // As the account writes it down, too: two rooms are compared letter by letter.
    expect(JSON.stringify(readRecord({ layout: null, dolls: JSON.parse(now), frame: null })!.dolls)).toBe(now);
    expect(readDisplay('{"dolls":[1,null,null,2,null,3],"chosen":true,"dome":99}')).toEqual(room([1, null, null, 2, null, 3]));
  });

  it('says how many are left', () => {
    const one = placeInDome(bare, 15, counts), two = { 15: 2 };
    expect(placedText(one, 15, counts, 'dome')).toBe('해달 의사를 전시했어요.');
    expect(placedText(placeDoll(bare, 0, 1, { 1: 1 }), 1, { 1: 1 }, 'shelf')).toBe('분홍하트 곰을 진열장에 놓았어요.');
    expect(placedText(placeInDome(bare, 15, two), 15, two, 'dome')).toBe('해달 의사를 전시했어요. 1개 남았어요.');
    expect(placedText(placeDoll(placeInDome(bare, 15, two), 3, 15, two), 15, two, 'shelf')).toBe('해달 의사 2개를 모두 전시했어요.');
  });
});

describe('the glass case in the room', () => {
  const placed = restore(initial, 'dome')!;

  it('begins in the cabinet for furniture and stands on one tile', () => {
    expect(initial.dome.stored).toBe(true);
    expect(footprint('dome', 0)).toEqual(footprint('dome', 1));
    expect(footprint('dome', 0).u).toBe(1);
    expect(misplaced(placed)).toEqual([]);
    expect(faults(placed)).toEqual([]);
    // Every other piece stays where it was.
    for (const id of ids) if (id !== 'dome') expect(placed[id], id).toEqual(initial[id]);
  });

  it('is turned, moved, put away and taken out like any other piece', () => {
    expect(rotate(placed, 'dome')!.dome.turn).not.toBe(placed.dome.turn);
    const { pose, ok } = move(placed, 'dome', point(6.5, 6.5));
    expect(ok).toBe(true);
    const moved = { ...placed, dome: pose };
    expect(tile(moved.dome)).toMatchObject({ u: expect.closeTo(6.5, 1), v: expect.closeTo(6.5, 1) });
    expect(restore(storePiece(moved, 'dome'), 'dome')!.dome.stored).toBeFalsy();
  });

  it('fits every corner of all five sizes, and waits in the cabinet when its place is gone with a smaller room', () => {
    for (const size of [8, 9, 10, 11, 12]) {
      const room = resize(placed, size), alone = ids.reduce<Layout>((all, id) => id === 'girl' || id === 'dome' ? all : storePiece(all, id), room);
      for (const [u, v] of [[.5, .5], [size - .5, .5], [.5, size - .5], [size - .5, size - .5]] as const) {
        const { pose, ok } = move(alone, 'dome', point(u, v)), there = { ...alone, dome: pose };
        expect(ok, `${size}: ${u},${v}`).toBe(true);
        expect(tile(pose)).toMatchObject({ u: expect.closeTo(u, 1), v: expect.closeTo(v, 1) });
        expect(faults(there), `${size}: ${u},${v}`).toEqual([]);
        const small = resize(there, 8);
        expect(!small.dome.stored, `${size}: ${u},${v}`).toBe(u < 8 && v < 8);
        expect(faults(small), `${size}: ${u},${v}`).toEqual([]);
        // Taken out again it finds a place in the small room.
        const back = small.dome.stored ? restore(small, 'dome')! : small;
        expect(back.dome.stored).toBeFalsy();
        expect([...faults(back), ...misplaced(back)], `${size}: ${u},${v}`).toEqual([]);
      }
    }
    // With all of the furniture around it as well.
    const far = resize(placed, 12), corner = { ...far, dome: move(far, 'dome', point(11.5, 11.5)).pose };
    expect(faults(corner)).toEqual([]);
    const small = resize(corner, 8);
    expect(small.dome.stored).toBe(true);
    expect([...faults(small), ...faults(restore(small, 'dome')!)]).toEqual([]);
  });

  it('brings the glass along with the foot, and only when it is in the room', () => {
    expect(needed(initial, {}).filter(name => name.startsWith('dome'))).toEqual([]);
    expect(needed(placed, {}).filter(name => name.startsWith('dome')).sort()).toEqual(['dome-0.shadow', 'dome-base-0', 'dome-glass-0']);
  });

  it('is walked to from any side, and not at all when it is walled in', () => {
    const at = (u: number, v: number): Layout => {
      const bareRoom = ids.reduce<Layout>((room, id) => id === 'girl' || id === 'dome' ? room : storePiece(room, id), restore(resize(initial, 8), 'dome')!);
      return { ...bareRoom, dome: { ...bareRoom.dome, ...point(4, 4) }, girl: { ...bareRoom.girl, ...point(u, v) } };
    };
    for (const [u, v] of [[1, 4], [7, 4], [4, 1], [4, 7], [1, 1], [7, 7]] as const) {
      const layout = at(u, v), path = planDome(layout, layout.girl), end = tile(path!.at(-1)!);
      const gap = Math.max(Math.abs(end.u - 4), Math.abs(end.v - 4)) - .5 - footprint('girl', 0).u / 2;
      expect(gap, `${u},${v}`).toBeGreaterThan(-.03);
      expect(gap, `${u},${v}`).toBeLessThan(.13);
    }
    // Already beside it she stays where she is.
    const beside = at(4 + .5 + footprint('girl', 0).u / 2 + .05, 4), stay = planDome(beside, beside.girl)!;
    expect(stay.length === 0 || tile(stay.at(-1)!).u - tile(beside.girl).u < .01).toBe(true);
    expect(planDome(initial, initial.girl)).toBeNull();
  });
});
