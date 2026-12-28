import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedRoom } from '../shared/myroom';
import type { RoomSaveInput } from '../shared/types';
import { initial, resize, saveSteps, stepsKey, storePiece, type Layout } from '../src/myroom/layout';

const key = 'room', dolls = (...list: number[]) => ({ dolls: [...list, ...Array(6 - list.length).fill(null)] as (number | null)[], chosen: true });
const wide = resize(initial, 12), bare = storePiece(initial, 'sofa');
let kept: Map<string, string>, full: boolean, account: typeof import('../src/myroom/account'), loadRoom: typeof import('../src/myroom/layout').loadRoom;
/** The account, as the Worker keeps it. */
let saved: SavedRoom | null, down: boolean, sent: RoomSaveInput[];
const elsewhere = (room: Partial<SavedRoom['room']>) => {
  saved = { revision: (saved?.revision ?? 0) + 1, savedAt: '2026-12-27T05:20:00.000Z', room: { layout: null, dolls: null, frame: null, ...saved?.room, ...room } };
};
const put = (name: string, value: unknown) => kept.set(name, typeof value === 'string' ? value : JSON.stringify(value));
const push = (more = {}) => account.send({ owner: 'min', key, lab: true, ...more });
const state = () => ({ lab: true, level: 1, levels: [], saved: structuredClone(saved) });

beforeEach(async () => {
  kept = new Map(); full = false; saved = null; down = false; sent = [];
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => kept.get(name) ?? null, removeItem: (name: string) => { kept.delete(name); },
    setItem: (name: string, text: string) => { if (full) throw new Error('full'); kept.set(name, text); },
  });
  vi.resetModules();
  account = await import('../src/myroom/account');
  ({ loadRoom } = await import('../src/myroom/layout'));
  const used = await import('../src/api');
  vi.spyOn(used.api, 'room').mockImplementation(async () => { if (down) throw new used.ApiFailure(0, 'down'); return state(); });
  vi.spyOn(used.api, 'saveRoom').mockImplementation(async (_, input) => {
    if (down) throw new used.ApiFailure(0, 'down');
    sent.push(structuredClone(input));
    if (input.revision !== (saved?.revision ?? 0)) throw new used.ApiFailure(409, 'changed', 'ROOM_CONFLICT');
    elsewhere(structuredClone(input.room));
    return state();
  });
});

describe('a room in this browser and in the account', () => {
  it('goes to the account when the account has none, and is then nothing new', async () => {
    put(key, wide); put(key + ':dolls', dolls(3)); put(key + ':frame', 'round-1');
    expect(account.receive(key, null)).toBe(true);
    expect(account.isNew(key)).toBe(true);
    expect(await push()).toEqual({ kind: 'kept' });
    expect(saved!.room).toEqual({ layout: wide, dolls: dolls(3), frame: 'round-1' });
    expect(account.unsent(key)).toBeNull();
    expect(account.isNew(key)).toBe(false);
  });

  it('comes from the account when there is nothing here', () => {
    elsewhere({ layout: wide, dolls: dolls(5), frame: 'round-2' });
    expect(account.receive(key, saved)).toBe(true);
    expect(loadRoom(key)).toEqual(wide);
    expect(kept.get(key + ':dolls')).toBe(JSON.stringify(dolls(5)));
    expect(kept.get(key + ':frame')).toBe('round-2');
    expect(account.unsent(key)).toBeNull();
  });

  it('has to be chosen when both were decorated, and nothing has changed until then', () => {
    put(key, bare);
    elsewhere({ layout: wide });
    const before = new Map(kept);
    expect(account.receive(key, saved)).toBe(false);
    expect(kept).toEqual(before);
    account.adopt(key, saved!);
    expect(loadRoom(key)).toEqual(wide);
    expect(account.receive(key, saved)).toBe(true);
  });

  it('is not asked about when both look the same but for where she stands', () => {
    put(key, { ...bare, girl: { ...bare.girl, x: bare.girl.x + 20 } });
    elsewhere({ layout: bare });
    expect(account.receive(key, saved)).toBe(true);
    expect(loadRoom(key)).toEqual(bare);
  });

  it('follows another device as long as nothing was changed here', async () => {
    put(key, bare); await push();
    saveSteps(key, { ...bare.girl, x: bare.girl.x + 20 });
    expect(account.receive(key, saved)).toBe(true);
    expect(kept.has(stepsKey(key))).toBe(true);
    elsewhere({ layout: wide });
    expect(account.receive(key, saved)).toBe(true);
    expect(loadRoom(key)).toEqual(wide);
    expect(kept.has(stepsKey(key))).toBe(false);
  });

  it('puts the dolls of one device and the furniture of another together', async () => {
    put(key, bare); await push();
    put(key + ':dolls', dolls(2));
    elsewhere({ layout: wide });
    expect(account.receive(key, saved)).toBe(true);
    expect(await push()).toEqual({ kind: 'kept' });
    expect(saved!.room).toMatchObject({ layout: wide, dolls: dolls(2) });
    // The other way round, while decorating.
    elsewhere({ dolls: dolls(7), frame: 'round-3' });
    expect(await push({ layout: bare })).toEqual({ kind: 'kept' });
    expect(saved!.room).toEqual({ layout: bare, dolls: dolls(7), frame: 'round-3' });
    expect(loadRoom(key)).toEqual(bare);
    expect(kept.get(key + ':dolls')).toBe(JSON.stringify(dolls(7)));
    expect(account.unsent(key)).toBeNull();
  });

  it('never takes the dolls another device has chosen meanwhile', async () => {
    put(key + ':dolls', dolls(1)); await push();
    expect(saved!.room.layout).toBeNull();
    elsewhere({ dolls: dolls(7) });
    put(key + ':dolls', dolls(2));
    const answer = await push();
    expect(answer.kind).toBe('other');
    expect(account.receive(key, saved)).toBe(true);
    expect(kept.get(key + ':dolls')).toBe(JSON.stringify(dolls(7)));
  });

  it('leaves both rooms alone when another device was first, until one is chosen', async () => {
    put(key, bare); await push();
    elsewhere({ layout: wide });
    const other = structuredClone(saved!), mine: Layout = storePiece(bare, 'desk'), before = new Map(kept);
    expect(await push({ layout: mine })).toEqual({ kind: 'other', saved: other });
    expect(saved).toEqual(other);
    expect(kept).toEqual(before);
    expect(await push({ layout: mine, over: other })).toEqual({ kind: 'kept' });
    expect(saved!.room.layout).toEqual(mine);
    expect(loadRoom(key)).toEqual(mine);
    // Chosen over that room, not over one that came after it.
    elsewhere({ layout: wide });
    expect((await push({ layout: bare, over: other })).kind).toBe('other');
    expect(saved!.room.layout).toEqual(wide);
  });

  it('keeps the old room here while the account cannot be reached', async () => {
    put(key, bare); await push();
    down = true;
    const before = new Map(kept);
    expect(await push({ layout: wide })).toEqual({ kind: 'failed' });
    expect(kept).toEqual(before);
    down = false;
    expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
    expect(saved!.room.layout).toEqual(wide);
  });

  it('sends one after the other, each from the room before it', async () => {
    put(key, bare);
    expect(await Promise.all([push(), push({ layout: wide }), push()])).toEqual(Array(3).fill({ kind: 'kept' }));
    expect(sent.map(({ revision }) => revision)).toEqual([0, 1, 2]);
    expect(saved!.room.layout).toEqual(wide);
  });

  it('is the room of the account even when nothing can be written here, now and the next time', async () => {
    put(key, bare); await push();
    const old = new Map(kept);
    full = true;
    expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
    expect(loadRoom(key)).toEqual(wide);
    expect(account.unsent(key)).toBeNull();
    expect(kept.get(key)).toBe(old.get(key));
    // The app is opened again: what is still written here is only an older copy.
    vi.resetModules();
    const again = await import('../src/myroom/account'), { loadRoom: load } = await import('../src/myroom/layout');
    expect(again.receive(key, saved)).toBe(true);
    expect(load(key)).toEqual(wide);
    expect(again.unsent(key)).toBeNull();
  });

  it('puts a first room and what another device put up meanwhile together, without a question', async () => {
    elsewhere({ frame: 'round-4' });
    expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
    expect(saved!.room).toEqual({ layout: wide, dolls: null, frame: 'round-4' });
    expect(kept.get(key + ':frame')).toBe('round-4');
    // Nobody has a room yet, and both have chosen something else.
    kept.clear(); saved = null; put(key + ':frame', 'round-5');
    elsewhere({ dolls: dolls(3) });
    expect(await push({ layout: bare })).toEqual({ kind: 'kept' });
    expect(saved!.room).toEqual({ layout: bare, dolls: dolls(3), frame: 'round-5' });
    expect(account.unsent(key)).toBeNull();
  });

  it('is asked about when both are the first room of their device', async () => {
    elsewhere({ layout: wide });
    expect(await push({ layout: bare })).toEqual({ kind: 'other', saved });
    expect(saved!.room.layout).toEqual(wide);
  });

  it('does not listen to an answer from before the room was kept', async () => {
    const { api } = await import('../src/api'), keyFor = (lab: boolean) => lab ? key : key + '-live';
    const slow = (what: SavedRoom | null) => {
      let answer!: () => void;
      vi.mocked(api.room).mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve({ ...state(), saved: what }); }));
      const asked = account.ask('min', keyFor);
      return { answer: () => { answer(); return asked; } };
    };
    // Asked when the account had no room at all, then with an older one.
    const empty = slow(null);
    expect(await push({ layout: bare })).toEqual({ kind: 'kept' });
    expect(await empty.answer()).toBeNull();
    const older = slow(structuredClone(saved));
    expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
    expect(await older.answer()).toBeNull();
    // One that came from another device meanwhile is new, however long it took.
    const newer = slow({ ...structuredClone(saved!), revision: 9 });
    await push({ layout: bare });
    expect((await newer.answer())?.saved?.revision).toBe(9);
    // The account was emptied before it was asked: that is what it has now.
    saved = null;
    expect((await account.ask('min', keyFor))!.saved).toBeNull();
  });

  it('gives the room here up only for the one the player was shown', async () => {
    put(key, bare); await push();
    elsewhere({ layout: wide });
    const shown = structuredClone(saved!), before = new Map(kept);
    elsewhere({ layout: resize(initial, 11) });
    expect(await account.take('min', key, true, shown)).toEqual({ kind: 'other', saved });
    down = true;
    expect(await account.take('min', key, true, saved!)).toEqual({ kind: 'failed' });
    down = false;
    expect(kept).toEqual(before);
    expect((await account.take('min', key, false, saved!)).kind).toBe('refused');
    expect(await account.take('min', key, true, saved!)).toEqual({ kind: 'kept' });
    expect(loadRoom(key).size).toBe(11);
    expect(account.unsent(key)).toBeNull();
  });

  it('knows what would be lost with the app', async () => {
    const { write } = await import('../src/myroom/storage');
    put(key, bare); await push();
    write(key + ':dolls', JSON.stringify(dolls(2)));
    expect(account.isOnDevice(key)).toBe(true);
    full = true;
    write(key + ':dolls', JSON.stringify(dolls(3)));
    expect(account.isOnDevice(key)).toBe(false);
  });
});
