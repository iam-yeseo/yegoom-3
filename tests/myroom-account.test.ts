import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedRoom } from '../shared/myroom';
import type { RoomSaveInput } from '../shared/types';
import { initial, resize, saveSteps, stepsKey, storePiece, type Layout } from '../src/myroom/layout';

const key = 'room', dolls = (...list: number[]) => ({ dolls: [...list, ...Array(6 - list.length).fill(null)] as (number | null)[], chosen: true });
const wide = resize(initial, 12), bare = storePiece(initial, 'sofa');
let api: typeof import('../src/api').api;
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
/** The next time that the account is asked it says this, but it takes until `answer` to come. */
function slow(given: ReturnType<typeof state>) {
  let answer!: () => void, ask!: () => void;
  const come = new Promise<void>(resolve => { answer = resolve; }), asked = new Promise<void>(resolve => { ask = resolve; });
  vi.mocked(api.room).mockImplementationOnce(async () => { ask(); await come; return given; });
  return { asked, answer };
}
/** The app is opened, or opened again: only what is written in the browser is still there. */
async function start() {
  vi.resetModules();
  account = await import('../src/myroom/account');
  ({ loadRoom } = await import('../src/myroom/layout'));
  const used = await import('../src/api');
  api = used.api;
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

  it('does not listen to an answer from before the room was kept, and asks once more', async () => {
    const keyFor = (lab: boolean) => lab ? key : key + '-live';
    // Asked when the account had no room at all, then with an older one.
    for (const layout of [bare, wide]) {
      const old = slow(state());
      const asked = account.ask('min', keyFor);
      expect(await push({ layout })).toEqual({ kind: 'kept' });
      old.answer();
      expect((await asked)?.saved).toEqual(saved);
    }
    // One that came from another device meanwhile is new, however long it took.
    const newer = slow({ ...state(), saved: { ...structuredClone(saved!), revision: 9 } }), asked = account.ask('min', keyFor);
    await push({ layout: bare });
    newer.answer();
    expect((await asked)?.saved?.revision).toBe(9);
    // The account was emptied before it was asked: that is what it has now.
    saved = null;
    expect((await account.ask('min', keyFor))!.saved).toBeNull();
    // Overtaken every time, there is no answer. It is not asked for ever.
    elsewhere({ layout: wide }); account.adopt(key, saved!);
    const calls = vi.mocked(api.room).mock.calls.length;
    vi.mocked(api.room).mockImplementation(async () => { const before = state(); elsewhere({ dolls: dolls(saved!.revision) }); account.adopt(key, saved!); return before; });
    expect(await account.ask('min', keyFor)).toBeNull();
    expect(vi.mocked(api.room).mock.calls.length - calls).toBe(3);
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

describe('dolls that were put somewhere without an answer', () => {
  /** The account has the first dolls. Then others are put up here, and nobody says what became of that. */
  async function move(arrives: boolean) {
    put(key + ':dolls', dolls(1, 15)); await push();
    put(key + ':dolls', dolls(1, 7));
    lost = arrives ? 'after' : 'before'; deaf = true;
    expect(await push()).toEqual({ kind: 'unknown' });
    lost = null;
  }
  const here = () => JSON.parse(kept.get(key + ':dolls')!);

  for (const reopened of [false, true]) it(`stay taken back although the account had them${reopened ? ', also when the app was closed in between' : ''}`, async () => {
    await move(true);
    expect(saved!.room.dolls).toEqual(dolls(1, 7));
    put(key + ':dolls', dolls(1, 15));
    if (reopened) await start();
    deaf = false;
    expect(account.receive(key, saved)).toBe(true);
    expect(here()).toEqual(dolls(1, 15));
    // It is not what the account has. So it has to go there.
    expect(account.unsent(key)).not.toBeNull();
    expect(await push()).toEqual({ kind: 'kept' });
    expect(saved!.room.dolls).toEqual(dolls(1, 15));
    expect(account.unsent(key)).toBeNull();
  });

  it('are given up for good when they are taken back before they have arrived', async () => {
    await move(false);
    const late = sent.at(-1)!;
    put(key + ':dolls', dolls(1, 15));
    deaf = false;
    // Here is nothing new, but what is on its way could still take its place.
    expect(account.unsent(key)).not.toBeNull();
    expect(await push()).toEqual({ kind: 'kept' });
    expect(answer(late)).toBe('ROOM_CONFLICT');
    expect(saved!.room.dolls).toEqual(dolls(1, 15));
    expect(account.unsent(key)).toBeNull();
  });

  it('do not take the place of what was chosen after them', async () => {
    await move(true);
    put(key + ':dolls', dolls(3));
    deaf = false;
    expect(account.receive(key, saved)).toBe(true);
    expect(here()).toEqual(dolls(3));
    expect(await push()).toEqual({ kind: 'kept' });
    expect(saved!.room.dolls).toEqual(dolls(3));
  });

  it('make room for what was chosen after them while decorating as well', async () => {
    put(key, bare);
    await move(true);
    put(key + ':dolls', dolls(3));
    deaf = false;
    expect(await push({ layout: storePiece(bare, 'desk') })).toEqual({ kind: 'kept' });
    expect(saved!.room).toMatchObject({ layout: storePiece(bare, 'desk'), dolls: dolls(3) });
    expect([here(), account.unsent(key)]).toEqual([dolls(3), null]);
  });

  it('give way to what another device has chosen since', async () => {
    await move(true);
    put(key + ':dolls', dolls(1, 15));
    deaf = false;
    elsewhere({ dolls: dolls(9) });
    expect(account.receive(key, saved)).toBe(true);
    expect(here()).toEqual(dolls(9));
    expect(account.unsent(key)).toBeNull();
    // From then on the same dolls are what another device has put there.
    put(key + ':dolls', dolls(2)); await push();
    elsewhere({ dolls: dolls(1, 7) });
    expect(account.receive(key, saved)).toBe(true);
    expect(here()).toEqual(dolls(1, 7));
  });

  it('are forgotten when they never left this device or were turned away', async () => {
    const { api, ApiFailure } = await import('../src/api');
    put(key + ':dolls', dolls(1, 15)); await push();
    for (const failure of [new ApiFailure(0, 'offline', 'OFFLINE'), new ApiFailure(409, 'not that many', 'ROOM_DOLLS')]) {
      put(key + ':dolls', dolls(1, 7));
      vi.mocked(api.saveRoom).mockRejectedValueOnce(failure);
      expect((await push()).kind).toMatch(/failed|refused/);
      put(key + ':dolls', dolls(1, 15));
      expect(account.unsent(key)).toBeNull();
    }
  });

  it('are taken back in an account that had no room yet', async () => {
    put(key + ':dolls', dolls(1, 7));
    lost = 'before'; deaf = true;
    expect(await push()).toEqual({ kind: 'unknown' });
    lost = null; deaf = false;
    // Asked meanwhile it still has none. That says nothing about what is on its way.
    expect(account.receive(key, null)).toBe(true);
    const late = sent.at(-1)!;
    put(key + ':dolls', dolls(1));
    expect(answer(late)).toBe('kept');
    expect(account.receive(key, saved)).toBe(true);
    expect(here()).toEqual(dolls(1));
  });

  it('do not hold up the frame', async () => {
    await move(false);
    deaf = false;
    expect(await account.check('min', key, true, 'photo-1', [null])).toEqual({ kind: 'failed' });
  });

  for (const change of ['frame', 'furniture']) it(`stay taken back while another window waits for a ${change} save`, async () => {
    await move(false);
    deaf = false;
    if (change === 'furniture') elsewhere({ frame: 'drawing-1' });
    const save = vi.mocked(api.saveRoom), real = save.getMockImplementation()!;
    // A furniture save first conflicts with the drawing on the account, then merges it.
    if (change === 'furniture') save.mockImplementationOnce(real);
    save.mockImplementationOnce(async (...what) => {
      const reply = await real(...what);
      // The other window undoes the move before this answer arrives.
      put(key + ':dolls', dolls(1, 15));
      return reply;
    });
    const result = change === 'frame' ? await account.hang('min', key, true, 'drawing-1', [null]) : await push({ layout: wide });
    expect(result).toEqual({ kind: 'kept' });
    expect(saved!.room.dolls).toEqual(dolls(1, 7));
    expect(here()).toEqual(dolls(1, 15));
    expect(account.unsent(key)).not.toBeNull();
    expect(await push()).toEqual({ kind: 'kept' });
    expect(saved!.room).toMatchObject({ frame: 'drawing-1', dolls: dolls(1, 15) });
  });
});

describe('the frame, which everybody can see', () => {
  /** `sent`: what went out from this window before that, without an answer. */
  const hang = (frame: string | null, seen: string | null, ...sent: (string | null)[]) => account.hang('min', key, true, frame, [seen, ...sent]);
  const check = (wanted: string | null, seen: string | null) => account.check('min', key, true, wanted, [seen, wanted]);
  const frame = () => [saved!.room.frame, kept.get(key + ':frame') ?? null];
  beforeEach(async () => { put(key, bare); put(key + ':frame', 'photo-old'); await push(); });

  const settle = (wanted: string | null, seen: string | null) => account.check('min', key, true, wanted, [seen, wanted], true);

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
    expect(await check(next, seen)).toEqual({ kind: 'kept' });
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
    expect(await hang('photo-other', 'photo-old', 'photo-new')).toEqual({ kind: 'kept' });
    lost = 'before';
    await hang('photo-new', 'photo-other');
    const later = sent.at(-1)!;
    lost = null;
    expect(await hang(null, 'photo-other', 'photo-new')).toEqual({ kind: 'kept' });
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
    expect(await hang(null, 'photo-old', 'photo-new')).toEqual({ kind: 'kept' });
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

  // Two windows of one browser share what is written in it. This is the other one.
  describe('with another window open', () => {
    let window2: typeof account;
    beforeEach(async () => { const first = account, used = api; await start(); window2 = account; account = first; api = used; });

    /** What hangs there was sent from here and has arrived, but nobody has said so. */
    async function arrived(before: string | null = 'photo-old') {
      lost = 'before';
      expect(await hang('photo-new', before)).toEqual({ kind: 'unknown' });
      lost = null;
      return sent.at(-1)!;
    }

    it('never goes back to an answer from before the one that the other window has heard', async () => {
      const late = await arrived(), old = slow(state()), asked = settle('photo-new', 'photo-old');
      await old.asked;
      expect([late].map(answer)).toEqual(['kept']);
      expect(window2.receive(key, structuredClone(saved))).toBe(true);
      old.answer();
      // It hangs there after all, so that is what is said, and what is taken down.
      expect(await asked).toEqual({ kind: 'kept' });
      expect([...frame(), account.doubtOf(key)]).toEqual(['photo-new', 'photo-new', undefined]);
      expect(await hang(null, 'photo-new')).toEqual({ kind: 'kept' });
      expect(frame()).toEqual([null, null]);
    });

    it('stays unknown when there is no other answer than the old one', async () => {
      const late = await arrived(), old = slow(state()), asked = settle('photo-new', 'photo-old');
      await old.asked;
      [late].map(answer);
      window2.receive(key, structuredClone(saved));
      deaf = true;
      old.answer();
      expect(await asked).toEqual({ kind: 'unknown' });
      expect(JSON.parse(kept.get(key + ':account')!)).toMatchObject({ revision: saved!.revision, frame: 'photo-new' });
    });

    it('is not mistaken for what the other window has hung there since', async () => {
      for (const theirs of ['photo-theirs', 'drawing-2']) {
        const before = saved!.room.frame, late = await arrived(before);
        const old = slow(state()), asked = settle('photo-new', before);
        await old.asked;
        expect([late].map(answer)).toEqual(['kept']);
        window2.receive(key, structuredClone(saved));
        expect(await window2.hang('min', key, true, theirs, ['photo-new'])).toEqual({ kind: 'kept' });
        old.answer();
        expect(await asked).toEqual({ kind: 'other', saved });
        const left = slow({ ...state(), saved: { ...structuredClone(saved!), revision: saved!.revision - 1, room: { ...saved!.room, frame: 'photo-new' } } });
        const letting = account.letHang('min', key, true, 'photo-new');
        await left.asked;
        elsewhere({ dolls: dolls(4) }); window2.receive(key, structuredClone(saved));
        left.answer();
        expect(await letting).toEqual({ kind: 'other', saved });
        expect(frame()).toEqual([theirs, theirs]);
      }
    });

    it('does not undo what the other window did after it, when the answer to it comes late', async () => {
      for (const [mine, theirs] of [['photo-new', null], [null, 'photo-theirs']] as const) {
        const before = saved!.room.frame, save = vi.mocked(api.saveRoom), real = save.getMockImplementation()!;
        let come!: () => void;
        const wait = new Promise<void>(resolve => { come = resolve; });
        save.mockImplementationOnce(async (...what) => { const answer = await real(...what); await wait; return answer; });
        const hung = hang(mine, before);
        await vi.waitFor(() => expect(saved!.room.frame).toBe(mine));
        window2.receive(key, structuredClone(saved));
        expect(await window2.hang('min', key, true, theirs, [mine])).toEqual({ kind: 'kept' });
        come();
        expect(await hung).toEqual({ kind: 'other', saved });
        expect([...frame(), account.doubtOf(key)]).toEqual([theirs, theirs, undefined]);
      }
    });

    it('is not hung once more after the other window has given it up', async () => {
      const save = vi.mocked(api.saveRoom), real = save.getMockImplementation()!;
      save.mockImplementationOnce(async (...what) => {
        // Before this one gets there, it is taken down in the other window.
        expect(await window2.check('min', key, true, 'photo-new', ['photo-old'], true)).toEqual({ kind: 'failed' });
        return real(...what);
      });
      expect(await hang('photo-new', 'photo-old')).toEqual({ kind: 'failed' });
      expect([...frame(), account.doubtOf(key)]).toEqual(['photo-old', 'photo-old', undefined]);
      expect(await hang('photo-new', 'photo-old')).toEqual({ kind: 'kept' });
    });

    /** The other window hangs something in place of `photo-old`, and nobody has told it that it was kept. */
    async function theirs(frame: string | null, arrives: 'first' | 'late') {
      lost = arrives === 'first' ? 'after' : 'before'; deaf = arrives === 'first';
      expect(await window2.hang('min', key, true, frame, ['photo-old'])).toEqual({ kind: 'unknown' });
      lost = null; deaf = false;
      const late = sent.at(-1)!;
      if (arrives === 'late') expect(answer(late)).toBe('kept');
      expect([saved!.room.frame, account.knownFrame(key), account.doubtsOf(key)]).toEqual([frame, 'photo-old', [frame]]);
    }

    for (const arrives of ['first', 'late'] as const) it(`does not take down, or hang anything over, what the other window has not been told of yet (${arrives})`, async () => {
      await theirs('photo-theirs', arrives);
      const there = structuredClone(saved!);
      for (const next of [null, 'photo-new', 'drawing-1']) {
        expect(await hang(next, 'photo-old')).toEqual({ kind: 'other', saved: there });
        // Neither is the other window told by this that nothing became of it.
        expect([saved, account.doubtsOf(key)]).toEqual([there, ['photo-theirs']]);
      }
      // The player is shown it, and then it is theirs to take down.
      expect(await account.letHang('min', key, true, 'photo-theirs')).toEqual({ kind: 'kept' });
      expect([...frame(), account.doubtOf(key)]).toEqual(['photo-theirs', 'photo-theirs', undefined]);
      expect(await hang(null, 'photo-theirs')).toEqual({ kind: 'kept' });
      expect(frame()).toEqual([null, null]);
    });

    it('says of what the other window has sent that the player does not know it yet', async () => {
      await theirs('photo-theirs', 'late');
      // Asked about their own, about theirs, and about nothing being there.
      for (const wanted of ['photo-new', 'photo-theirs', null]) {
        expect(await account.check('min', key, true, wanted, ['photo-old'], true)).toEqual({ kind: 'other', saved });
      }
      expect(await account.check('min', key, true, 'photo-theirs', ['photo-old', 'photo-theirs'], true)).toEqual({ kind: 'kept' });
      expect(await account.check('min', key, true, null, ['photo-theirs'], true)).toEqual({ kind: 'failed' });
    });

    it('takes down what the player was shown, also with something of the other window on its way', async () => {
      // Both take down the same one: there is nothing to be asked about.
      await theirs(null, 'late');
      expect(await hang(null, 'photo-old')).toEqual({ kind: 'kept' });
      expect(frame()).toEqual([null, null]);
      expect(await hang('photo-old', null)).toEqual({ kind: 'kept' });
      lost = 'before';
      expect(await window2.hang('min', key, true, 'photo-theirs', ['photo-old'])).toEqual({ kind: 'unknown' });
      const late = sent.at(-1)!;
      lost = null;
      expect(await hang(null, 'photo-old')).toEqual({ kind: 'kept' });
      expect([late].map(answer)).toEqual(['ROOM_CONFLICT']);
      expect([...frame(), account.doubtOf(key)]).toEqual([null, null, undefined]);
    });

    it('keeps the layout of the later room, and asks when that is another one', async () => {
      const save = vi.mocked(api.saveRoom), real = save.getMockImplementation()!;
      const late = (after: () => unknown) => save.mockImplementationOnce(async (...what) => { const answer = await real(...what); await after(); return answer; });
      late(() => { elsewhere({ dolls: dolls(5) }); window2.receive(key, structuredClone(saved)); });
      expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
      expect([loadRoom(key), kept.get(key + ':dolls'), account.unsent(key)]).toEqual([wide, JSON.stringify(dolls(5)), null]);
      late(() => { elsewhere({ layout: bare }); window2.receive(key, structuredClone(saved)); });
      expect(await push({ layout: resize(initial, 11) })).toEqual({ kind: 'other', saved });
      expect(loadRoom(key)).toEqual(bare);
    });
  });

  describe('on a device without space', () => {
    const others = () => [...kept].filter(([name]) => name.startsWith(key));

    it('hangs nothing that nobody would ask about later, and does once there is space', async () => {
      const before = others(), { length } = sent;
      full = true;
      expect(account.canHang(key)).toBe(false);
      for (const next of ['photo-new', 'drawing-1']) expect(await hang(next, 'photo-old')).toEqual({ kind: 'full' });
      expect(sent).toHaveLength(length);
      expect([others(), ...frame(), account.doubtOf(key)]).toEqual([before, 'photo-old', 'photo-old', undefined]);
      full = false;
      expect(account.canHang(key)).toBe(true);
      expect([...kept.keys()].filter(name => !name.startsWith(key))).toEqual([]);
      expect(await hang('photo-new', 'photo-old')).toEqual({ kind: 'kept' });
      expect(frame()).toEqual(['photo-new', 'photo-new']);
    });

    it('still takes down what hangs there, and does not forget what was sent before', async () => {
      lost = 'before';
      await hang('photo-new', 'photo-old');
      const late = sent.at(-1)!;
      full = true;
      expect(await hang(null, 'photo-old')).toEqual({ kind: 'unknown' });
      expect(account.doubtOf(key)).toBeNull();
      lost = null;
      // Opened again, the photo is still asked about.
      await start();
      expect(account.receive(key, structuredClone(saved))).toBe(true);
      expect(account.doubtOf(key)).toBe('photo-new');
      expect(await hang(null, 'photo-old')).toEqual({ kind: 'kept' });
      expect([late].map(answer)).toEqual(['ROOM_CONFLICT']);
      expect([saved!.room.frame, account.doubtOf(key)]).toEqual([null, undefined]);
    });

    it('writes down what it could only remember, but never over a later room of another window', async () => {
      full = true;
      expect(await push({ layout: wide })).toEqual({ kind: 'kept' });
      full = false;
      const older = new Map(kept);
      expect(account.canHang(key)).toBe(true);
      expect(kept.get(key)).toBe(JSON.stringify(wide));
      // Once more, and this time another window has a later one.
      full = true;
      expect(await push({ layout: resize(initial, 11) })).toEqual({ kind: 'kept' });
      full = false;
      expect(older.get(key)).not.toBe(kept.get(key));
      const first = account;
      await start();
      elsewhere({ layout: bare, frame: 'drawing-3' });
      account.adopt(key, structuredClone(saved!));
      expect([first.canHang(key), first.knownFrame(key), first.unsent(key)]).toEqual([true, 'drawing-3', null]);
      expect(kept.get(key)).toBe(JSON.stringify(bare));
    });
  });

  it('is seen by nobody else while the frame waits in the cabinet of the room that the account has', async () => {
    expect(account.isPutAway(key)).toBe(false);
    lost = 'after'; deaf = true;
    await hang('photo-new', 'photo-old');
    lost = null; deaf = false;
    const away = storePiece(bare, 'drawing');
    expect(await push({ layout: away })).toEqual({ kind: 'kept' });
    expect([account.knownFrame(key), account.isPutAway(key), account.doubtOf(key)]).toEqual(['photo-new', true, undefined]);
    // Out of it again on another device, and back into it.
    elsewhere({ layout: bare });
    expect(account.isPutAway(key)).toBe(true);
    expect(await check('photo-new', 'photo-new')).toEqual({ kind: 'kept' });
    expect(account.isPutAway(key)).toBe(false);
    elsewhere({ layout: away });
    expect(await check('photo-new', 'photo-new')).toEqual({ kind: 'kept' });
    expect(account.isPutAway(key)).toBe(true);
    kept.clear();
    expect(account.isPutAway(key)).toBe(false);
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
