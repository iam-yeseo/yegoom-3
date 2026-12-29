import { describe, expect, it } from 'vitest';
import { accs, characters, hairs, plain, wears, type Look, type Parts } from '../shared/room-looks';
import { listed } from '../src/myroom/Cabinet';
import { around, everyPose, headings, posed, seated, standing, type Person } from '../src/myroom/figure';
import { ids, initial, isSingle, restore, seats, type Layout, type SeatId } from '../src/myroom/layout';

const keys = <T extends object>(from: T) => Object.keys(from) as (keyof T)[];
const own: Person[] = keys(hairs).flatMap(hair => keys(wears).flatMap(wear => keys(accs).map(acc => ({ who: 'girl' as const, parts: { hair, wear, acc } }))));
const ready: Person[] = keys(characters).map(who => ({ who, parts: null }));
const places = seats.flatMap(id => [0, 1, 2, 3].flatMap(turn => (isSingle(id) ? [0] : [0, 1]).map(slot => ({ id, turn, slot }))));

describe('whoever the player is', () => {
  it('can be put together in sixty-four ways', () => expect(own).toHaveLength(64));

  it('stands in every direction with the head on the shoulders', () => {
    for (const person of [...own, ...ready]) for (const heading of headings) {
      const layers = standing(person, heading), label = JSON.stringify([person, heading]);
      expect(layers.map(({ key }) => key), label).toEqual(person.parts ? ['body', 'head'] : ['body']);
      for (const { name, box, poses } of layers) {
        expect(box.every(Number.isFinite), `${label} ${name}`).toBe(true);
        expect(poses![0]).toBe('stand');
      }
      if (layers.length < 2) continue;
      const [body, head] = layers.map(({ box: [x, y, w, h] }) => ({ left: x, right: x + w, top: y, bottom: y + h, middle: x + w / 2 }));
      // The two overlap at the neck, one above the other.
      expect(head!.bottom, label).toBeGreaterThan(body!.top);
      expect(head!.top, label).toBeLessThan(body!.top);
      expect(head!.bottom, label).toBeLessThan(body!.bottom);
      // One box holds every pose, so the arm that waves widens the clothes to one side.
      expect(Math.abs(head!.middle - body!.middle), label).toBeLessThan(90);
      expect(Math.min(head!.right, body!.right) - Math.max(head!.left, body!.left), label).toBeGreaterThan(70);
    }
  });

  it('sits on every seat, whichever way it is turned, behind what the seat has in front', () => {
    for (const person of [...own, ...ready]) for (const place of places) {
      const layers = seated(person, place), label = JSON.stringify([person, place]);
      for (const { name, box } of layers) expect(box?.every(Number.isFinite), `${label} ${name}`).toBe(true);
      const order = ['body', 'front', 'head', 'back'];
      expect(layers.map(({ key }) => key), label).toEqual(order.filter(key => layers.some(layer => layer.key === key)));
      // Nobody hangs in the air or stands beside it.
      const [left, top, width, height] = around(layers);
      expect(left, label).toBeLessThan(40);
      expect(left + width, label).toBeGreaterThan(-40);
      expect(top, label).toBeLessThan(-120);
      expect(top + height, label).toBeGreaterThan(-90);
    }
  });

  it('is asked for as itself only: the other combinations stay on the server', () => {
    const parts: Parts = { hair: 'pony', wear: 'denim', acc: 'glasses' }, look: Look = { ...plain, parts };
    const layout: Layout = { ...restore(initial, 'navysofa') ?? initial, look };
    const names = [...everyPose(layout), ...posed(layout)];
    expect(names.some(name => name.startsWith('head-'))).toBe(true);
    for (const name of names) if (/^(head|wear)-/.test(name)) expect(name).toMatch(/^(head-pony-glasses|wear-denim)-/);
    // Before the room is shown just the one way they stand in it.
    expect(posed(layout)).toEqual(['wear-denim-s', 'head-pony-glasses-s']);
    // A seat in the cabinet asks for nothing.
    expect(everyPose({ ...initial, look }).some(name => /navysofa|cherrychair|rattanbench/.test(name))).toBe(false);
  });

  it('is ready where they sit before a room is shown with them on a seat', () => {
    for (const id of seats as readonly SeatId[]) {
      const room = initial[id].stored ? restore(initial, id) ?? initial : initial;
      const names = posed({ ...room, girl: { ...room.girl, seat: { id, slot: 0 } } });
      for (const { name } of seated(plain, { id, turn: room[id].turn, slot: 0 })) expect(names, id).toContain(name);
    }
  });
});

describe('the cabinet', () => {
  it('lists every piece once', () => {
    expect(new Set(listed).size).toBe(listed.length);
    expect(new Set(listed)).toEqual(new Set(ids.filter(id => id !== 'girl')));
    expect(listed).toHaveLength(54);
  });
});
