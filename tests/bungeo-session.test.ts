import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, advance, DURATION, newProfile, openShop, SLOT_MS, slotAt, startRun } from '../shared/bungeo';
import type { BungeoView } from '../shared/bungeo-api';
import * as api from '../src/api';
import { Session, type Screen } from '../src/bungeo/session';

const now = Date.parse('2026-12-14T18:30:00+09:00');
const slot = slotAt(now);
const profile = newProfile();
const initial = startRun(profile, slot, 17);
const bake = { type: 'bake', mold: 0, flavor: 0 } as const;
const baked = act(advance(initial, 500), bake);
const get = vi.fn<typeof api.getBungeo>();
const post = vi.fn<typeof api.postBungeo>();
const storage = new Map<string, string>();
const store = (map: Map<string, string>) => ({
  getItem: (key: string) => map.get(key) ?? null,
  setItem: (key: string, value: string) => map.set(key, value),
  removeItem: (key: string) => map.delete(key),
});
let state: Screen, disconnect: () => void;

function wave(revision = 1, run = initial): BungeoView {
  return { now: Date.now(), slot, nextSlotAt: slot + SLOT_MS, hours: { startHour: 0, intervalHours: 2 },
    closed: false, revision, run, profile: openShop(profile, slot), history: [] };
}

async function connect(user = 'min') {
  const session = new Session(user, false);
  disconnect = session.connect(value => { state = value; });
  await vi.advanceTimersByTimeAsync(0);
  return session;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(now);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setInterval, clearInterval }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  storage.clear();
  vi.stubGlobal('localStorage', store(storage));
  // One browser tab: it survives a reload, and another tab gets its own.
  vi.stubGlobal('sessionStorage', store(new Map()));
  get.mockReset().mockResolvedValue(wave());
  post.mockReset();
  vi.spyOn(api, 'getBungeo').mockImplementation(get);
  vi.spyOn(api, 'postBungeo').mockImplementation(post);
});

afterEach(() => {
  disconnect?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('bungeo account session', () => {
  it('opens once, saves on pagehide, and resumes with cooking and patience frozen while away', async () => {
    get.mockResolvedValueOnce({ ...wave(), profile, revision: 0, run: null });
    post.mockResolvedValueOnce(wave());
    const session = await connect();
    session.start();
    session.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('min', expect.objectContaining({ op: 'start', expectedSlot: slot, revision: 0 }), false);
    session.play(bake);
    session.play(bake); // A second tap on the occupied mold is not a valid action.
    await vi.advanceTimersByTimeAsync(500);
    const checkpoint = wave(2, advance(baked, 1000));
    post.mockResolvedValueOnce(checkpoint);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(post).toHaveBeenLastCalledWith('min', expect.objectContaining({
      op: 'sync', expectedSlot: slot, revision: 1, elapsed: 1000, actions: [{ at: 500, action: bake }],
    }), true);
    expect(state.active).toBe(false);
    expect(state.view?.run).toEqual(checkpoint.run);
    session.start();
    await vi.advanceTimersByTimeAsync(300);
    post.mockResolvedValueOnce(wave(3, advance(baked, 1300)));
    session.pause();
    await vi.advanceTimersByTimeAsync(0);
    expect(post).toHaveBeenCalledTimes(3);
    expect(post).toHaveBeenLastCalledWith('min', expect.objectContaining({ op: 'sync', revision: 2, elapsed: 1300, actions: [] }), true);
    expect(storage.size).toBe(0);
  });

  it('retries the identical committed batch after a lost reply and reload, then sends newer taps once', async () => {
    let loseReply!: () => void;
    post.mockImplementationOnce(() => new Promise((_, reject) => {
      loseReply = () => reject(new api.ApiFailure(0, '연결이 끊겼어요.'));
    }));
    const session = await connect();
    session.start();
    await vi.advanceTimersByTimeAsync(500);
    session.play(bake);
    await vi.advanceTimersByTimeAsync(4700);
    expect(post).toHaveBeenCalledTimes(1);
    const batch = structuredClone(post.mock.calls[0][1]);
    expect(batch.actions).toEqual([{ at: 500, action: bake }]);
    const second = { ...bake, mold: 1 };
    session.play(second);
    session.pause();
    loseReply();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error).toContain('연결');
    disconnect();

    // The Worker already accepted the first request. Its idempotent reply
    // gives the next revision but cannot yet include the second mold.
    const accepted = wave(2, advance(baked, batch.elapsed!));
    const final = wave(3, act(advance(baked, 5200), second));
    get.mockResolvedValueOnce(accepted);
    post.mockResolvedValueOnce(accepted).mockResolvedValueOnce(final);
    await connect();
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[1]).toEqual(['min', batch, true]);
    const tail = post.mock.calls[2][1];
    expect(tail).toMatchObject({ op: 'sync', revision: 2, expectedSlot: slot, elapsed: 5200 });
    expect(tail.actions).toEqual([{ at: 5200, action: second }]);
    expect(tail.requestId).not.toBe(batch.requestId);
    expect(state).toMatchObject({ active: false, busy: false, error: '', view: final });
    expect(storage.size).toBe(0);
  });

  it('leaves the taps of a tab that is still playing alone, and only repeats its sent batch', async () => {
    let reply!: (view: BungeoView) => void;
    post.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
    const playing = await connect();
    const leave = disconnect;
    playing.start();
    await vi.advanceTimersByTimeAsync(500);
    playing.play(bake);
    const open = async () => {
      vi.stubGlobal('sessionStorage', store(new Map()));
      let seen!: Screen;
      const close = new Session('min', false).connect(value => { seen = value; });
      await vi.advanceTimersByTimeAsync(0);
      close();
      return seen;
    };
    // Unsent taps belong to the tab that made them.
    expect(await open()).toMatchObject({ active: false, busy: false, pending: false });
    expect(post).not.toHaveBeenCalled();
    expect(storage.size).toBe(1);

    await vi.advanceTimersByTimeAsync(4700);
    expect(post).toHaveBeenCalledTimes(1);
    const batch = structuredClone(post.mock.calls[0][1]);
    const second = { ...bake, mold: 1 };
    playing.play(second);
    // A batch already on its way keeps its ID, so a second copy changes nothing.
    const accepted = wave(2, advance(baked, batch.elapsed!));
    post.mockResolvedValueOnce(accepted);
    expect(await open()).toMatchObject({ active: false, busy: false, pending: false });
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1]).toEqual(['min', batch, true]);

    reply(accepted);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.active).toBe(true);
    post.mockResolvedValueOnce(wave(3, act(advance(baked, 5200), second)));
    playing.pause();
    await vi.advanceTimersByTimeAsync(0);
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[2][1]).toMatchObject({ op: 'sync', revision: 2, actions: [{ at: 5200, action: second }] });
    expect(state).toMatchObject({ active: false, busy: false, pending: false, error: '' });
    leave();
  });

  it('keeps an unsent pause per account and retries it when the browser comes online', async () => {
    const offline = new api.ApiFailure(0, '오프라인', 'OFFLINE');
    post.mockRejectedValueOnce(offline).mockRejectedValueOnce(offline);
    const session = await connect();
    session.start();
    await vi.advanceTimersByTimeAsync(500);
    session.play(bake);
    session.pause();
    await vi.advanceTimersByTimeAsync(0);
    disconnect();
    expect(storage.size).toBe(1);
    await connect('other');
    expect(post).toHaveBeenCalledTimes(1);
    disconnect();
    await connect();
    expect(state.error).toBe('오프라인');
    post.mockResolvedValueOnce(wave(2, baked));
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
    expect(post.mock.calls[2]).toEqual(post.mock.calls[0]);
    expect(state.view?.run).toEqual(baked);
    expect(state.error).toBe('');
    expect(storage.size).toBe(0);
  });

  it('discards rejected taps on a revision conflict and reloads the authoritative run', async () => {
    const session = await connect();
    session.start();
    await vi.advanceTimersByTimeAsync(500);
    session.play(bake);
    const remote = wave(2, act(initial, { ...bake, mold: 2 }));
    get.mockResolvedValueOnce(remote);
    post.mockRejectedValueOnce(new api.ApiFailure(409, '저장 내용이 바뀌었어요.', 'BUNGEO_CONFLICT'));
    session.pause();
    await vi.advanceTimersByTimeAsync(0);
    expect(state).toMatchObject({ active: false, busy: false, error: '저장 내용이 바뀌었어요.', view: remote });
    expect(storage.size).toBe(0);
    expect(get).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('never replays an offline checkpoint into the next two-hour wave', async () => {
    post.mockRejectedValueOnce(new api.ApiFailure(503, '잠시 후 다시 시도해 주세요.'));
    const session = await connect();
    session.start();
    session.play(bake);
    session.pause();
    await vi.advanceTimersByTimeAsync(0);
    disconnect();
    expect(storage.size).toBe(1);
    vi.setSystemTime(now + SLOT_MS);
    get.mockResolvedValueOnce({ ...wave(2), slot: slot + SLOT_MS, nextSlotAt: slot + SLOT_MS * 2, run: null });
    await connect();
    expect(post).toHaveBeenCalledTimes(1);
    expect(state.view?.run).toBeNull();
    expect(storage.size).toBe(0);
  });

  it('checks the new hours at midnight and keeps a late opening closed until its first slot', async () => {
    const midnight = Date.parse('2026-12-15T00:00:00+09:00');
    const first = midnight + 9 * 3_600_000;
    vi.setSystemTime(midnight - 50);
    get.mockResolvedValueOnce({ ...wave(), now: Date.now(), slot: slotAt(Date.now()), run: null, closed: true, nextSlotAt: midnight });
    const morning = { ...wave(), now: midnight, slot: first, run: null, closed: true, nextSlotAt: first,
      hours: { startHour: 9, intervalHours: 5 } };
    get.mockResolvedValueOnce(morning);
    const session = await connect();
    await vi.advanceTimersByTimeAsync(3500);
    expect(state.view).toEqual(morning);
    session.start();
    expect(post).not.toHaveBeenCalled();
    const opening = { ...morning, now: first, closed: false, nextSlotAt: first + 5 * 3_600_000 };
    get.mockResolvedValueOnce(opening);
    vi.setSystemTime(first);
    await vi.advanceTimersByTimeAsync(3500);
    expect(state.view).toEqual(opening);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it.each([['20:00', 2], ['23:50', 2], ['19:00', 1]] as const)(
    'flushes the last taps before %s KST every %i hour(s) even when the device clock lags', async (time, intervalHours) => {
    const end = Date.parse(`2026-12-14T${time}:00+09:00`);
    const serverNow = () => Date.now() + 60_000;
    vi.setSystemTime(end - 62_000);
    const interval = intervalHours * 3_600_000;
    const current = intervalHours === 2 ? slotAt(serverNow()) : end - interval;
    const next = current + interval;
    const run = startRun(profile, current, 17);
    const open = { ...wave(), hours: { startHour: 0, intervalHours }, now: serverNow(), slot: current, nextSlotAt: next, run };
    get.mockResolvedValueOnce(open);
    post.mockImplementationOnce(async (_, request) => ({
      ...open, now: serverNow(), revision: 2, run: advance(act(run, bake), request.elapsed!),
    }));
    const session = await connect();
    session.start();
    session.play(bake);
    await vi.advanceTimersByTimeAsync(1000);
    expect(post).toHaveBeenCalledWith('min', expect.objectContaining({
      op: 'sync', expectedSlot: current, actions: [{ at: 0, action: bake }],
    }), true);
    session.start();
    expect(state.active).toBe(false);
    const closed = time === '23:50';
    const newSlot = closed ? current : next;
    get.mockImplementationOnce(async () => ({
      ...open, now: serverNow(), revision: 3, slot: newSlot, nextSlotAt: newSlot + interval, closed,
      run: closed ? { ...state.view!.run!, finished: true } : null,
    }));
    await vi.advanceTimersByTimeAsync(1200);
    expect(state.view).toMatchObject({ revision: 3, slot: newSlot, closed });
    expect(post).toHaveBeenCalledTimes(1);
    expect(storage.size).toBe(0);
  });

  it('sends the final checkpoint once and shows the server report at five minutes', async () => {
    get.mockResolvedValueOnce(wave(7, advance(initial, DURATION - 100)));
    const final = wave(8, advance(initial, DURATION));
    const report = { slot, elapsed: DURATION, stats: final.run!.stats, expired: false };
    post.mockResolvedValueOnce({ ...final, history: [report] });
    const session = await connect();
    session.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toMatchObject({ op: 'sync', elapsed: DURATION, revision: 7 });
    expect(state).toMatchObject({ active: false, busy: false, report });
    session.dismiss();
    session.start();
    expect(state.report).toBeUndefined();
    expect(state.active).toBe(false);
    expect(storage.size).toBe(0);
  });

  it('marks a finished wave as unsaved until its report reaches the server', async () => {
    get.mockResolvedValueOnce(wave(7, advance(initial, DURATION - 100)));
    post.mockRejectedValueOnce(new api.ApiFailure(0, '오프라인', 'OFFLINE'));
    const session = await connect();
    session.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(state).toMatchObject({ active: false, busy: false, pending: true, error: '오프라인' });
    expect(state.view?.run?.finished).toBe(true);
    // Nothing else can be sent ahead of the report.
    session.setup({ type: 'mix', index: 1 });
    expect(post).toHaveBeenCalledTimes(1);
    const final = wave(8, advance(initial, DURATION));
    const report = { slot, elapsed: DURATION, stats: final.run!.stats, expired: false };
    post.mockResolvedValueOnce({ ...final, history: [report] });
    session.retry();
    expect(state).toMatchObject({ busy: true, pending: true, error: '' });
    await vi.advanceTimersByTimeAsync(0);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
    expect(state).toMatchObject({ active: false, busy: false, pending: false, report });
    expect(storage.size).toBe(0);
  });
});
