import { describe, expect, it } from 'vitest';
import { parseRun } from '../shared/mystery/engine';
import type { MysteryAction, MysteryRun } from '../shared/mystery/types';
import { EP01_RULES as rules } from '../src/mystery/episodes/ep01.fixture';
import { createLocalMysteryClient, recordKey, saveKey, type MysteryClient, type MysteryView, type StorageLike } from '../src/mystery/local-client';

/** A localStorage stand-in that can be made to fail. */
class MemoryStorage implements StorageLike {
  map = new Map<string, string>();
  failWrites = false; failReads = false;
  get length() { return this.map.size; }
  key(index: number) { return [...this.map.keys()][index] ?? null; }
  getItem(key: string) { if (this.failReads) throw new Error('SecurityError'); return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { if (this.failWrites) throw new Error('QuotaExceededError'); this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}
function client(storage: StorageLike | null, ownerKey = 'user-a', clock = { now: 1000 }) {
  let id = 0;
  return createLocalMysteryClient({ ownerKey, storage, now: () => clock.now, newId: () => `run-${ownerKey}-${++id}` });
}
let request = 0;
async function act(target: MysteryClient, ...actions: MysteryAction[]): Promise<MysteryView> {
  let view: MysteryView | null = null;
  for (const action of actions) {
    const result = await target.act(action, `req-${++request}`);
    if (result.status !== 'ok') throw new Error(`${result.status}: ${JSON.stringify(action)}`);
    view = result.view;
  }
  return view!;
}
const inspect = (hotspotId: string): MysteryAction => ({ type: 'inspect', hotspotId });
const code = (puzzleId: 'p1' | 'p2' | 'p5', value: string): MysteryAction => ({ type: 'submitPuzzle', puzzleId, answer: { code: value } });
const P1: MysteryAction[] = [inspect('north_clock'), inspect('east_note'), code('p1', '0915'), { type: 'readClue', clueId: 'clue_exit_order' }];
const P2: MysteryAction[] = [inspect('west_books'), inspect('west_note'), code('p2', '427')];
const P4: MysteryAction[] = [inspect('north_case'), inspect('south_suspects'), ...rules.suspectIds.map(suspectId => ({ type: 'readStatement', suspectId }) as MysteryAction),
  { type: 'submitPuzzle', puzzleId: 'p4', answer: { suspectId: 'suspect_bori', clueIds: ['clue_inventory', 'clue_transfer'] } }];
const P3: MysteryAction[] = [inspect('east_underdesk'), inspect('south_sofa'), { type: 'combine', itemIds: ['item_uv_body', 'item_battery'] },
  { type: 'useItem', itemId: 'item_uv_ready', target: { kind: 'clue', id: 'clue_wrapping_note' } }];
const P5: MysteryAction[] = [{ type: 'useItem', itemId: 'item_exit_key', target: { kind: 'hotspot', id: 'north_door' } }, code('p5', '3142'), { type: 'finish' }];
const stored = (storage: MemoryStorage, ownerKey = 'user-a') => JSON.parse(storage.map.get(saveKey(ownerKey))!) as MysteryRun;

describe('예굼탐정단 save: continue', () => {
  it('restores the run after each puzzle as if the page had been reloaded', async () => {
    const storage = new MemoryStorage();
    let current = client(storage);
    expect(await current.load()).toEqual({ status: 'empty' });
    await current.start();
    for (const [step, solved] of [[P1, ['p1']], [P2, ['p1', 'p2']], [P3, ['p1', 'p2', 'p3']], [P4, ['p1', 'p2', 'p3', 'p4']]] as const) {
      const before = await act(current, ...step);
      current = client(storage);
      const loaded = await current.load();
      expect(loaded).toEqual({ status: 'ready', view: before });
      expect(before.run.solvedPuzzleIds).toEqual(solved);
    }
    const done = await act(current, ...P5);
    expect(done.ending?.id).toBe('true');
    // A finished run comes back as the same ending and accepts nothing more.
    const reopened = client(storage);
    const again = await reopened.load();
    expect(again).toMatchObject({ status: 'ready', view: { run: { status: 'completed', ending: 'true' }, ending: { id: 'true' } } });
    const refusedAfter = await reopened.act(inspect('south_photo'), 'late');
    expect(refusedAfter).toMatchObject({ status: 'ok', outcome: { ok: false, reason: 'completed' } });
    expect(stored(storage)).toEqual(done.run);
  });
  it('uses the documented key, one per owner and content version', async () => {
    expect(saveKey('preview')).toBe(`yegoom:mystery:v1:preview:ep01:${rules.contentVersion}`);
    const storage = new MemoryStorage();
    const a = client(storage, 'user-a'), b = client(storage, 'user-b');
    await a.start(); await act(a, ...P1);
    expect(await b.load()).toEqual({ status: 'empty' });
    await b.start(); await act(b, inspect('north_case'));
    expect(stored(storage, 'user-a').solvedPuzzleIds).toEqual(['p1']);
    expect(stored(storage, 'user-b')).toMatchObject({ ownerKey: 'user-b', solvedPuzzleIds: [], evidenceIds: ['clue_inventory'] });
    // A save copied under another owner's key is not accepted as theirs.
    storage.map.set(saveKey('user-c'), storage.map.get(saveKey('user-a'))!);
    expect(await client(storage, 'user-c').load()).toEqual({ status: 'corrupt' });
  });
  it('shows only what the run has earned', async () => {
    const target = client(new MemoryStorage());
    const start = await target.start();
    expect(start).toMatchObject({ clues: {}, hints: {}, solvedNotes: {}, ending: null, leaveNotice: false });
    expect(start.missing.p5).toEqual(expect.arrayContaining(['solved', 'readClues', 'usedKeys']));
    const view = await act(target, ...P1.slice(0, 3), inspect('south_sofa'), { type: 'requestHint', puzzleId: 'p2', level: 1 });
    expect(Object.keys(view.clues).sort()).toEqual(['clue_exit_order', 'clue_wrapping_note']);
    expect(view.hints).toEqual({ p2: [rules.hints.p2[0]] });
    expect(Object.keys(view.solvedNotes)).toEqual(['p1']);
    expect(view.leaveNotice).toBe(true);
    expect((await act(target, ...P3.slice(0, 1), ...P3.slice(2))).leaveNotice).toBe(false);
  });
  it('answers a repeated request once', async () => {
    const storage = new MemoryStorage(), target = client(storage);
    await target.start(); await act(target, inspect('north_clock'), inspect('east_note'));
    const first = await target.act(code('p1', '1234'), 'same');
    const second = await target.act(code('p1', '1234'), 'same');
    expect(second).toBe(first);
    expect(stored(storage).wrongAttempts).toEqual({ p1: 1 });
  });
});

describe('예굼탐정단 save: new runs and records', () => {
  it('keeps past endings when a new run replaces a finished one', async () => {
    const storage = new MemoryStorage(), clock = { now: 5000 }, target = client(storage, 'user-a', clock);
    const first = await target.start();
    await target.keep({ addActiveMs: 90_000 });
    await act(target, ...P1, ...P2, ...P4, ...P5);
    expect(await target.records()).toEqual({ endings: { normal: { firstAt: 5000, clears: 1, bestMs: 90_000, hintSteps: 0, wrongAttempts: 0 } } });
    clock.now = 9000;
    const second = await target.start();
    expect(second.run.runId).not.toBe(first.run.runId);
    expect(second.run).toMatchObject({ status: 'playing', solvedPuzzleIds: [], inventoryIds: [], elapsedActiveMs: 0 });
    await target.keep({ addActiveMs: 30_000 });
    await act(target, { type: 'requestHint', puzzleId: 'p3', level: 1 }, ...P1, ...P2, ...P4, ...P3, ...P5);
    await target.start(); await target.keep({ addActiveMs: 200_000 });
    await act(target, ...P1, ...P2, ...P4, ...P5);
    // The slower normal clear raises the count but not the best time.
    expect(await client(storage).records()).toEqual({ endings: {
      normal: { firstAt: 5000, clears: 2, bestMs: 90_000, hintSteps: 0, wrongAttempts: 0 },
      true: { firstAt: 9000, clears: 1, bestMs: 30_000, hintSteps: 1, wrongAttempts: 0 } } });
    expect(storage.map.has(recordKey('user-a'))).toBe(true);
  });
  it('does not change a finished run when its ending could no longer be earned differently', async () => {
    const storage = new MemoryStorage(), target = client(storage);
    await target.start(); await act(target, ...P1, ...P2, ...P4, inspect('east_underdesk'), inspect('south_sofa'), ...P5);
    const kept = storage.map.get(saveKey('user-a'));
    await target.act(P3[2]!, 'after-1'); await target.act(P3[3]!, 'after-2'); await target.keep({ sceneId: 'west', addActiveMs: 5000 });
    expect(storage.map.get(saveKey('user-a'))).toBe(kept);
    expect((await client(storage).load())).toMatchObject({ status: 'ready', view: { ending: { id: 'normal' } } });
  });
  it('remembers the scene and adds up active time only while playing', async () => {
    const storage = new MemoryStorage(), target = client(storage);
    await target.start();
    await target.keep({ sceneId: 'south' }); await target.keep({ addActiveMs: 1500 }); await target.keep({ addActiveMs: 2500.4 }); await target.keep({ addActiveMs: -99 });
    expect(stored(storage)).toMatchObject({ sceneId: 'south', elapsedActiveMs: 4000 });
  });
});

describe('예굼탐정단 save: damage and conflicts', () => {
  const valid = async () => {
    const storage = new MemoryStorage(), target = client(storage);
    await target.start(); await act(target, ...P1, inspect('north_case'));
    return { storage, run: stored(storage) };
  };
  it('reports a damaged save instead of overwriting it', async () => {
    const { storage, run } = await valid();
    const damaged: unknown[] = ['{not json', 'null', '[]', '"text"',
      { ...run, inventoryIds: 'item_battery' }, { ...run, inventoryIds: ['item_battery', 'item_battery'] }, { ...run, inventoryIds: ['item_unknown'] },
      { ...run, evidenceIds: [...run.evidenceIds, 'clue_x'] }, { ...run, solvedPuzzleIds: ['p9'] }, { ...run, sceneId: 'up' }, { ...run, status: 'paused' },
      { ...run, hintLevels: { p1: 4 } }, { ...run, hintLevels: { p9: 1 } }, { ...run, wrongAttempts: { p1: -1 } }, { ...run, wrongAttempts: { p1: 1.5 } },
      { ...run, elapsedActiveMs: '12' }, { ...run, elapsedActiveMs: -1 }, { ...run, updatedAt: null }, { ...run, runId: '' }, { ...run, readClueIds: ['clue_transfer'] },
      { ...run, usedItemTargetKeys: ['item_battery>hotspot:north_door'] }, { ...run, ending: 'true' }, { ...run, status: 'completed', ending: 'normal' },
      { ...run, status: 'completed', ending: null }, { ...run, inspectedIds: undefined }];
    for (const value of damaged) {
      const raw = typeof value === 'string' ? value : JSON.stringify(value);
      storage.map.set(saveKey('user-a'), raw);
      expect(parseRun(raw, rules, 'user-a'), raw).toEqual({ ok: false, reason: 'corrupt' });
      const target = client(storage);
      expect(await target.load(), raw).toEqual({ status: 'corrupt' });
      expect(await target.act(inspect('north_door'), 'x')).toEqual({ status: 'no_run' });
      expect(storage.map.get(saveKey('user-a'))).toBe(raw);
    }
    // Only an explicit new start replaces it.
    const target = client(storage);
    await target.load(); await target.start();
    expect(stored(storage)).toMatchObject({ status: 'playing', inspectedIds: [] });
  });
  it('accepts a completed save only with the ending that run earned', async () => {
    const storage = new MemoryStorage(), target = client(storage);
    await target.start(); const done = await act(target, ...P1, ...P2, ...P4, ...P5);
    expect(parseRun(JSON.stringify(done.run), rules, 'user-a').ok).toBe(true);
    expect(parseRun(JSON.stringify({ ...done.run, ending: 'true' }), rules, 'user-a')).toEqual({ ok: false, reason: 'corrupt' });
  });
  it('asks for a new start when the save belongs to other content, and keeps the records', async () => {
    const { storage, run } = await valid();
    const records = JSON.stringify({ endings: { true: { firstAt: 1, clears: 2, bestMs: 3, hintSteps: 4, wrongAttempts: 5 } } });
    storage.map.set(recordKey('user-a'), records);
    // The stored field disagrees with the current content.
    storage.map.set(saveKey('user-a'), JSON.stringify({ ...run, contentVersion: 'old' }));
    expect(await client(storage).load()).toEqual({ status: 'outdated' });
    expect(parseRun(JSON.stringify({ ...run, schemaVersion: 2 }), rules, 'user-a')).toEqual({ ok: false, reason: 'version' });
    // A save left under an older version's key.
    storage.map.delete(saveKey('user-a'));
    storage.map.set('yegoom:mystery:v1:user-a:ep01:2026-01-01.1', JSON.stringify({ ...run, contentVersion: '2026-01-01.1' }));
    storage.map.set('yegoom:mystery:v1:user-b:ep01:2026-01-01.1', '{}');
    const target = client(storage);
    expect(await target.load()).toEqual({ status: 'outdated' });
    expect(await client(storage, 'user-z').load()).toEqual({ status: 'empty' });
    await target.start();
    expect([...storage.map.keys()].sort()).toEqual(['yegoom:mystery:v1:user-b:ep01:2026-01-01.1', recordKey('user-a'), saveKey('user-a')].sort());
    expect(storage.map.get(recordKey('user-a'))).toBe(records);
    expect(await target.records()).toMatchObject({ endings: { true: { clears: 2 } } });
  });
  it('keeps playing in memory when the device cannot store', async () => {
    for (const storage of [null, Object.assign(new MemoryStorage(), { failWrites: true }), Object.assign(new MemoryStorage(), { failReads: true })]) {
      const target = client(storage);
      expect(await target.load()).toEqual({ status: 'empty' });
      await target.start();
      const view = await act(target, ...P1, ...P2, ...P4, ...P5);
      expect(view.ending?.id).toBe('normal');
      expect(target.persistent()).toBe(false);
      expect(target.changedElsewhere()).toBe(false);
      expect(await target.load()).toMatchObject({ status: 'ready', view: { run: { status: 'completed' } } });
      expect(await target.records()).toMatchObject({ endings: { normal: { clears: 1 } } });
    }
    const working = client(new MemoryStorage());
    await working.start();
    expect(working.persistent()).toBe(true);
  });
  it('stops writing when another tab changed the save, until the latest state is loaded', async () => {
    const storage = new MemoryStorage();
    const here = client(storage), there = client(storage);
    await here.start(); await act(here, inspect('north_clock'));
    await there.load(); await act(there, inspect('east_note'), code('p1', '0915'));
    const theirs = storage.map.get(saveKey('user-a'));
    expect(here.changedElsewhere()).toBe(true);
    expect(await here.act(inspect('west_books'), 'c1')).toEqual({ status: 'conflict' });
    expect(await here.keep({ sceneId: 'west', addActiveMs: 9000 })).toEqual({ status: 'conflict' });
    expect(storage.map.get(saveKey('user-a'))).toBe(theirs);
    const latest = await here.load();
    expect(latest).toMatchObject({ status: 'ready', view: { run: { solvedPuzzleIds: ['p1'] } } });
    expect(here.changedElsewhere()).toBe(false);
    expect((await act(here, inspect('west_books'))).run.inspectedIds).toEqual(['north_clock', 'east_note', 'west_books']);
    // A new run begun elsewhere is a conflict here too.
    await there.load(); await there.start();
    expect(await here.act(inspect('west_note'), 'c2')).toEqual({ status: 'conflict' });
  });
});
