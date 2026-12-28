import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedRoom } from '../shared/myroom';
import type { RoomSaveInput } from '../shared/types';
import { initial, resize, saveSteps, stepsKey, storePiece, type Layout } from '../src/myroom/layout';

const key = 'room', dolls = (...list: number[]) => ({ dolls: [...list, ...Array(6 - list.length).fill(null)] as (number | null)[], chosen: true });
const wide = resize(initial, 12), bare = storePiece(initial, 'sofa');
let kept: Map<string, string>, full: boolean, account: typeof import('../src/myroom/account'), loadRoom: typeof import('../src/myroom/layout').loadRoom;
/** The account, as the Worker keeps it. */
let saved: SavedRoom | null, down: boolean, sent: RoomSaveInput[];
/** The next saving gets no answer: it never arrived, or it was kept all the same. `deaf`: asking gets none either. */
let lost: 'before' | 'after' | null, deaf: boolean;
const elsewhere = (room: Partial<SavedRoom['room']>) => {
  saved = { revision: (saved?.revision ?? 0) + 1, savedAt: '2026-12-27T05:20:00.000Z', room: { layout: null, dolls: null, frame: null, ...saved?.room, ...room } };
};
const put = (name: string, value: unknown) => kept.set(name, typeof value === 'string' ? value : JSON.stringify(value));
const push = (more = {}) => account.send({ owner: 'min', key, lab: true, ...more });
const state = () => ({ lab: true, level: 1, levels: [], saved: structuredClone(saved) });

/** What the Worker says to a room that has arrived. It is only kept over the one that it was made from. */
function answer({ revision, room }: RoomSaveInput): string {
  if (revision === (saved?.revision ?? 0)) { elsewhere(structuredClone(room)); return 'kept'; }
  return JSON.stringify(saved?.room) === JSON.stringify(room) ? 'the same' : 'ROOM_CONFLICT';
}
/** The app is opened, or opened again: only what is written in the browser is still there. */
async function start() {
  vi.resetModules();
  account = await import('../src/myroom/account');
  ({ loadRoom } = await import('../src/myroom/layout'));
  const used = await import('../src/api');
  vi.spyOn(used.api, 'room').mockImplementation(async () => { if (down || deaf) throw new used.ApiFailure(0, 'down'); return state(); });
  vi.spyOn(used.api, 'saveRoom').mockImplementation(async (_, input) => {
    if (down) throw new used.ApiFailure(0, 'down');
    sent.push(structuredClone(input));
    if (lost === 'before') throw new used.ApiFailure(0, 'lost');
    if (answer(input) === 'ROOM_CONFLICT') throw new used.ApiFailure(409, 'changed', 'ROOM_CONFLICT');
    if (lost) throw new used.ApiFailure(0, 'lost');
    return state();
  });
}

beforeEach(async () => {
  kept = new Map(); full = false; saved = null; down = false; sent = []; lost = null; deaf = false;
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => kept.get(name) ?? null, removeItem: (name: string) => { kept.delete(name); },
    setItem: (name: string, text: string) => { if (full) throw new Error('full'); kept.set(name, text); },
  });
  // The account is given a moment before it is asked once more. Nothing else here depends on the time.
  vi.stubGlobal('setTimeout', (job: () => void) => { queueMicrotask(job); return 0; });
  await start();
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
    // Nobody says whether it arrived.
    expect(await push({ layout: wide })).toEqual({ kind: 'unknown' });
    expect(kept).toEqual(before);
    down = false;
    expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
    expect(saved!.room.layout).toEqual(wide);
  });

  it('asks what became of a room when the answer to it was lost', async () => {
    put(key, bare); await push();
    lost = 'after';
    expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
    expect(sent).toHaveLength(2);
    expect([account.unsent(key), loadRoom(key)]).toEqual([null, wide]);
    lost = 'before';
    const before = new Map(kept);
    // The account has the room of before. That is no answer: this one can still be on its way.
    expect(await push({ layout: bare })).toEqual({ kind: 'unknown' });
    expect(kept).toEqual(before);
    expect(saved!.room.layout).toEqual(wide);
    lost = null;
    // Sent once more it is kept, and the first one comes too late.
    expect(await push({ layout: bare })).toEqual({ kind: 'kept' });
    expect([{ ...sent.at(-1)!, room: { ...sent.at(-1)!.room, layout: wide } }].map(answer)).toEqual(['ROOM_CONFLICT']);
    expect(saved!.room.layout).toEqual(bare);
    lost = 'before';
    // Another device came in between. That one is not taken for what was sent from here.
    vi.mocked((await import('../src/api')).api.room).mockImplementationOnce(async () => { elsewhere({ layout: resize(initial, 11) }); return state(); });
    expect((await push({ layout: wide })).kind).toBe('other');
  });

  it('is only said not to be kept when it never left this device or was turned away', async () => {
    const { api, ApiFailure } = await import('../src/api');
    put(key, bare); await push();
    for (const failure of [new ApiFailure(0, 'offline', 'OFFLINE'), new ApiFailure(401, 'signed out'), new ApiFailure(429, 'too many')]) {
      vi.mocked(api.saveRoom).mockRejectedValueOnce(failure);
      expect(await push({ layout: wide })).toEqual({ kind: 'failed' });
    }
    vi.mocked(api.saveRoom).mockRejectedValueOnce(new ApiFailure(409, 'too large', 'ROOM_TOO_LARGE'));
    expect(await push({ layout: wide })).toEqual({ kind: 'refused', message: 'too large' });
    for (const failure of [new ApiFailure(0, 'late', 'TIMEOUT'), new ApiFailure(0, 'cut'), new ApiFailure(503, 'busy')]) {
      vi.mocked(api.saveRoom).mockRejectedValueOnce(failure);
      expect(await push({ layout: wide })).toEqual({ kind: 'unknown' });
    }
    expect(saved!.revision).toBe(1);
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

describe('the frame, which everybody can see', () => {
  const hang = (frame: string | null, seen: string | null) => account.hang('min', key, true, frame, seen);
  const check = (wanted: string | null, seen: string | null) => account.check('min', key, true, wanted, seen);
  const frame = () => [saved!.room.frame, kept.get(key + ':frame') ?? null];
  beforeEach(async () => { put(key, bare); put(key + ':frame', 'photo-old'); await push(); });

  const settle = (wanted: string | null, seen: string | null) => account.check('min', key, true, wanted, seen, true);

  it('shows what the account has said when only the answer was lost', async () => {
    for (const [next, seen] of [['photo-new', 'photo-old'], [null, 'photo-new'], ['photo-again', null]] as const) {
      lost = 'after';
      expect(await hang(next, seen)).toEqual({ kind: 'kept' });
      expect([...frame(), account.doubtOf(key)]).toEqual([next, next, undefined]);
    }
  });

  const changes = [['photo-new', 'photo-old'], ['drawing-1', 'photo-old'], [null, 'photo-old']] as const;
  for (const [next, seen] of changes) it(`stays in doubt as long as it can still arrive, and hangs there once it has (${next})`, async () => {
    lost = 'before';
    expect(await hang(next, seen)).toEqual({ kind: 'unknown' });
    const late = sent.at(-1)!;
    lost = null;
    // However often anybody looks, the room of before is no answer, also after the app was closed.
    for (let again = 0; again < 3; again++) {
      expect(await check(next, seen)).toEqual({ kind: 'unknown' });
      expect(account.receive(key, saved)).toBe(true);
      expect([...frame(), account.doubtOf(key)]).toEqual([seen, seen, next]);
    }
    await start();
    expect(account.receive(key, structuredClone(saved))).toBe(true);
    expect(account.doubtOf(key)).toBe(next);
    expect(sent.at(-1)).toBe(late);
    expect([late].map(answer)).toEqual(['kept']);
    expect(await account.check('min', key, true, next, seen)).toEqual({ kind: 'kept' });
    expect([...frame(), account.doubtOf(key)]).toEqual([next, next, undefined]);
  });

  for (const [next, seen] of changes) it(`is given up for good once that is settled, and what hung there stays (${next})`, async () => {
    lost = 'before';
    await hang(next, seen);
    const late = sent.at(-1)!, { room, revision } = structuredClone(saved!);
    // Neither can it be settled without a connection.
    deaf = true;
    expect(await settle(next, seen)).toEqual({ kind: 'unknown' });
    deaf = false;
    expect(await settle(next, seen)).toEqual({ kind: 'unknown' });
    expect([account.doubtOf(key), saved!.revision]).toEqual([next, revision]);
    lost = null;
    expect(await settle(next, seen)).toEqual({ kind: 'failed' });
    expect(saved).toMatchObject({ room, revision: revision + 1 });
    expect([late, late].map(answer)).toEqual(['ROOM_CONFLICT', 'ROOM_CONFLICT']);
    expect([...frame(), account.doubtOf(key)]).toEqual([seen, seen, undefined]);
    // There is nothing left to be given up, so nothing more is sent.
    const { length } = sent;
    expect(await settle(next, seen)).toEqual({ kind: 'failed' });
    expect(sent).toHaveLength(length);
  });

  it('is settled by what arrives just before it is given up', async () => {
    lost = 'before';
    await hang('photo-new', 'photo-old');
    const late = sent.at(-1)!, { api } = await import('../src/api');
    lost = null;
    vi.mocked(api.room).mockImplementationOnce(async () => { const before = state(); answer(late); return before; });
    expect(await settle('photo-new', 'photo-old')).toEqual({ kind: 'kept' });
    expect([...frame(), account.doubtOf(key)]).toEqual(['photo-new', 'photo-new', undefined]);
  });

  it('is settled in an account that has no room yet', async () => {
    saved = null; kept.clear();
    lost = 'before';
    expect(await hang('photo-new', null)).toEqual({ kind: 'unknown' });
    const late = sent.at(-1)!;
    expect(account.receive(key, saved)).toBe(true);
    expect(account.doubtOf(key)).toBe('photo-new');
    lost = null;
    expect(await settle('photo-new', null)).toEqual({ kind: 'failed' });
    expect([late].map(answer)).toEqual(['ROOM_CONFLICT']);
    expect([...frame(), account.doubtOf(key)]).toEqual([null, null, undefined]);
  });

  it('gives up what is on its way when anything else is kept after it', async () => {
    lost = 'before';
    await hang('photo-new', 'photo-old');
    const late = sent.at(-1)!;
    lost = null;
    // Another one is chosen, and then nothing at all: only the last one counts.
    expect(await hang('photo-other', 'photo-old')).toEqual({ kind: 'kept' });
    lost = 'before';
    await hang('photo-new', 'photo-other');
    const later = sent.at(-1)!;
    lost = null;
    expect(await hang(null, 'photo-other')).toEqual({ kind: 'kept' });
    expect([late, later].map(answer)).toEqual(['ROOM_CONFLICT', 'ROOM_CONFLICT']);
    expect([...frame(), account.doubtOf(key)]).toEqual([null, null, undefined]);
  });

  it('is not said to be as it was while the one before can still arrive', async () => {
    const { api, ApiFailure } = await import('../src/api');
    lost = 'before';
    await hang('photo-new', 'photo-old');
    lost = null;
    vi.mocked(api.saveRoom).mockRejectedValueOnce(new ApiFailure(0, 'offline', 'OFFLINE'));
    expect(await hang('drawing-1', 'photo-old')).toEqual({ kind: 'unknown' });
    expect(account.doubtOf(key)).toBe('photo-new');
    // Without such a one it is: this one never left the device.
    expect(await settle('photo-new', 'photo-old')).toEqual({ kind: 'failed' });
    vi.mocked(api.saveRoom).mockRejectedValueOnce(new ApiFailure(0, 'offline', 'OFFLINE'));
    expect(await hang('drawing-1', 'photo-old')).toEqual({ kind: 'failed' });
    expect(account.doubtOf(key)).toBeUndefined();
  });

  it('keeps what another device has hung there meanwhile', async () => {
    lost = 'before';
    await hang('photo-new', 'photo-old');
    const late = sent.at(-1)!;
    lost = null;
    elsewhere({ frame: 'photo-theirs' });
    expect(await settle('photo-new', 'photo-old')).toEqual({ kind: 'other', saved });
    expect([late].map(answer)).toEqual(['ROOM_CONFLICT']);
    expect([...frame(), account.doubtOf(key)]).toEqual(['photo-theirs', 'photo-theirs', undefined]);
  });

  it('can be emptied while it is not known what hangs there', async () => {
    lost = 'after'; deaf = true;
    await hang('photo-new', 'photo-old');
    lost = null;
    // The photo that was sent hangs there by now. It is no surprise, so nobody is asked about it.
    deaf = false;
    expect(await hang(null, 'photo-old')).toEqual({ kind: 'kept' });
    expect([...frame(), account.doubtOf(key)]).toEqual([null, null, undefined]);
  });

  it('is not touched when something else hangs there than the player was shown', async () => {
    elsewhere({ frame: 'drawing-1' });
    const theirs = structuredClone(saved!);
    // Heard of on the way, and heard of before.
    expect(await hang(null, 'photo-old')).toEqual({ kind: 'other', saved: theirs });
    expect(account.receive(key, saved)).toBe(true);
    expect(await hang(null, 'photo-old')).toEqual({ kind: 'other', saved: theirs });
    expect(saved).toEqual(theirs);
    expect(await hang(null, 'drawing-1')).toEqual({ kind: 'kept' });
    expect(frame()).toEqual([null, null]);
  });

  it('takes along what else is new in the account, and asks when both rooms were decorated', async () => {
    elsewhere({ dolls: dolls(4) });
    expect(await hang('photo-new', 'photo-old')).toEqual({ kind: 'kept' });
    expect(saved!.room).toEqual({ layout: bare, dolls: dolls(4), frame: 'photo-new' });
    expect(kept.get(key + ':dolls')).toBe(JSON.stringify(dolls(4)));
    put(key, storePiece(bare, 'desk'));
    elsewhere({ layout: wide });
    expect(await hang(null, 'photo-new')).toEqual({ kind: 'rival', saved });
    expect(saved!.room.frame).toBe('photo-new');
  });

  it('keeps what the player chose only while it still hangs there', async () => {
    elsewhere({ frame: 'drawing-1' });
    const let_ = (shown: string | null) => account.letHang('min', key, true, shown);
    elsewhere({ frame: 'drawing-2' });
    expect(await let_('drawing-1')).toEqual({ kind: 'other', saved });
    expect(kept.get(key + ':frame')).toBe('photo-old');
    expect(await let_('drawing-2')).toEqual({ kind: 'kept' });
    expect(kept.get(key + ':frame')).toBe('drawing-2');
  });
});
