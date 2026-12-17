import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MYSTERY_RULES, mysteryRewardGold } from '../shared/balance';
import { EP01_RULES as rules } from '../shared/mystery/ep01';
import { EPISODE_IDS, type MysteryAction, type MysteryActInput, type MysteryRun, type MysteryWriteResponse } from '../shared/mystery/types';
import { createServerMysteryClient, type MysteryApi } from '../src/mystery/server-client';
import { MYSTERY_ROUTES } from './mystery-routes';
import { MysteryError, actMystery, getMysterySeason, getMysteryState, keepMystery, startMysteryRun } from '../worker/mystery';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const player = (id: string) => ({ id, role: 'player' as const });
const admin = { id: 'admin', role: 'admin' as const };
// 2026-12-01 09:30 KST.
const START = Date.parse('2026-12-01T09:30:00+09:00');
const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** Difficulty stars decide the reward; most tests play an episode that pays nothing. */
const stars = MYSTERY_RULES.stars as Record<string, number>;
const RELEASED_STARS = stars.ep01!;
const released = MYSTERY_RULES.released as Record<string, boolean>;
const RELEASED = { ...released }, STARS = { ...stars };

let mf: Miniflare; let db: Database;
const d1 = () => db as unknown as D1Database;
async function migrate(database: Database) {
  for (const name of (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort()) {
    let statement = '';
    for (const sourceLine of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = sourceLine.trim();
      if (!line || line.startsWith('--')) continue;
      statement += `${line}\n`;
      const trigger = /^CREATE TRIGGER\b/i.test(statement);
      if (line.endsWith(';') && (!trigger || /\bEND;$/i.test(line))) { await database.prepare(statement).run(); statement = ''; }
    }
  }
}
async function rejects(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(() => null, (failure: unknown) => failure);
  expect(error).toBeInstanceOf(MysteryError);
  expect(error).toMatchObject({ status, code });
}
let counter = 0;
const rid = (label = 'req') => `${label}-${String(++counter).padStart(6, '0')}-0123456789abcdef`;

const inspect = (hotspotId: string): MysteryAction => ({ type: 'inspect', hotspotId });
const code = (puzzleId: 'p1' | 'p2' | 'p5', value: string): MysteryAction => ({ type: 'submitPuzzle', puzzleId, answer: { code: value } });
const P1: MysteryAction[] = [inspect('north_clock'), inspect('east_note'), code('p1', '0915'), { type: 'readClue', clueId: 'clue_exit_order' }];
const P2: MysteryAction[] = [inspect('west_books'), inspect('west_note'), code('p2', '427')];
const P4: MysteryAction[] = [inspect('north_case'), inspect('south_suspects'), ...rules.suspectIds.map(suspectId => ({ type: 'readStatement', suspectId }) as MysteryAction),
  { type: 'submitPuzzle', puzzleId: 'p4', answer: { suspectId: 'suspect_bori', clueIds: ['clue_inventory', 'clue_transfer'] } }];
const P3: MysteryAction[] = [inspect('east_underdesk'), inspect('south_sofa'), { type: 'combine', itemIds: ['item_uv_body', 'item_battery'] },
  { type: 'useItem', itemId: 'item_uv_ready', target: { kind: 'hotspot', id: 'south_sofa' } }];
const P5: MysteryAction[] = [{ type: 'useItem', itemId: 'item_exit_key', target: { kind: 'hotspot', id: 'north_door' } }, code('p5', '3142'), { type: 'finish' }];
const NORMAL = [...P1, ...P2, ...P4, ...P5], TRUE = [...P1, ...P2, ...P4, ...P3, ...P5];

/** One player's session against the server functions: it tracks the run id and revision as a browser would. */
function session(user: string, episodeId = 'ep01') {
  let runId = '', revision = 0;
  return {
    async start(now: number, requestId = rid('start')) {
      const state = await startMysteryRun(d1(), player(user), { episodeId, requestId, previousRunId: runId || null, previousRevision: revision }, now);
      runId = state.view!.run.runId; revision = state.revision;
      return state;
    },
    async act(action: MysteryAction, now: number, extra: Partial<MysteryActInput> = {}): Promise<MysteryWriteResponse> {
      const response = await actMystery(d1(), player(user), { runId, revision, requestId: rid('act'), action, ...extra }, now);
      revision = response.revision;
      return response;
    },
    async play(actions: MysteryAction[], now: number) {
      let last!: MysteryWriteResponse;
      for (const action of actions) { last = await this.act(action, now); expect(last.outcome?.ok, JSON.stringify(action)).toBe(true); }
      return last;
    },
    get runId() { return runId; }, get revision() { return revision; },
    state: (now: number) => getMysteryState(d1(), player(user), episodeId, now),
  };
}
/** The ledger is append-only, so each test reads only the rows of its own players. */
const ledger = async () => (await db.prepare("SELECT user_id, currency, amount, reason, reference, week_start FROM ledger WHERE reference LIKE 'mystery:%' AND user_id IN (?, ?, ?) ORDER BY reference")
  .bind(min, siwon, yeseo).all<{ user_id: string; currency: string; amount: number; reason: string; reference: string; week_start: string | null }>()).results;
const stored = async (user: string) => {
  const row = await db.prepare('SELECT state_json, revision, updated_at FROM mystery_runs WHERE user_id = ?').bind(user).first<{ state_json: string; revision: number; updated_at: string }>();
  return row ? { run: JSON.parse(row.state_json) as MysteryRun, revision: row.revision, updatedAt: row.updated_at } : null;
};

beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  await migrate(db);
});
afterAll(async () => { await mf.dispose(); });
let suffix = 0;
/** The ledger is append-only and refers to users, so every test plays with fresh accounts. */
let min = '', siwon = '', yeseo = '';
beforeEach(async () => {
  for (const table of ['mystery_runs', 'mystery_progress']) await db.prepare(`DELETE FROM ${table}`).run();
  suffix++;
  [min, siwon, yeseo] = ['min', 'siwon', 'yeseo'].map(name => `${name}-${suffix}`) as [string, string, string];
  for (const [id, role] of [[min, 'player'], [siwon, 'player'], [yeseo, 'player'], ['admin', 'admin']] as const)
    await db.prepare('INSERT OR IGNORE INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)').bind(id, id, `${id}님`, 'x', role).run();
  stars.ep01 = 0;
});
afterEach(() => { Object.assign(stars, STARS); Object.assign(released, RELEASED); });

describe('예굼탐정단 server: runs are judged and kept by the server', () => {
  it('starts a run, returns the same one for a retried start and nothing the run has not earned', async () => {
    const me = session(min);
    expect(await me.state(START)).toMatchObject({ status: 'empty', view: null, revision: 0, canPlay: true, board: [], progress: { firstStartedAt: null, firstClear: null, endingsSeen: [] } });
    const requestId = rid('start');
    const state = await me.start(START, requestId);
    expect(state).toMatchObject({ status: 'ready', revision: 0, progress: { firstStartedAt: START, firstClear: null },
      view: { run: { ownerKey: min, status: 'playing', contentVersion: rules.contentVersion, updatedAt: START }, clues: {}, hints: {}, solvedNotes: {}, ending: null } });
    const again = await startMysteryRun(d1(), player(min), { episodeId: 'ep01', requestId }, START + MINUTE);
    expect(again.view!.run.runId).toBe(state.view!.run.runId);
    // Only what has been found comes back: a record's text arrives with the record.
    const found = await me.act(inspect('north_case'), START + MINUTE);
    expect(Object.keys(found.view.clues)).toEqual(['clue_inventory']);
    expect(JSON.stringify(found)).not.toContain('3142');
    expect(found).not.toHaveProperty('progress');
  });
  it('serializes competing starts and delayed restart receipts without erasing a newer run', async () => {
    const start = { episodeId: 'ep01', requestId: rid(), previousRunId: null, previousRevision: 0 };
    const send = (input: typeof start | { episodeId: string; requestId: string; previousRunId: string; previousRevision: number }) =>
      startMysteryRun(d1(), player(min), input, START);
    const [first, duplicate] = await Promise.all([send(start), send(start)]);
    expect(duplicate.runId).toBe(first.runId);
    await rejects(send({ ...start, requestId: rid() }), 409, 'REVISION');
    const restart = { ...start, previousRunId: first.runId!, requestId: rid() };
    const competing = await Promise.allSettled([send(restart), send({ ...restart, requestId: rid() })]);
    expect(competing.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const newest = await getMysteryState(d1(), player(min), 'ep01', START);
    expect(newest.runId).not.toBe(first.runId);
    await rejects(send(start), 409, 'REVISION');
    await rejects(send({ ...start, previousRunId: newest.runId! }), 409, 'REVISION');
    expect((await getMysteryState(d1(), player(min), 'ep01', START)).runId).toBe(newest.runId);
  });
  it('recovers the same manual save after a lost answer without counting play time twice', async () => {
    const me = session(min);
    await me.start(START);
    const keep = { runId: me.runId, revision: 0, requestId: rid(), sceneId: 'east', addActiveMs: 2500 };
    const saved = await keepMystery(d1(), player(min), keep, START + MINUTE);
    expect(await keepMystery(d1(), player(min), keep, START + 2 * MINUTE)).toEqual(saved);
    expect((await stored(min))!.run.elapsedActiveMs).toBe(2500);
  });
  it('refuses to be told what happened: every step is checked against the stored run', async () => {
    const me = session(min);
    await me.start(START);
    expect((await me.act({ type: 'finish' }, START)).outcome).toMatchObject({ ok: false, reason: 'unmet' });
    expect((await me.act(code('p5', '3142'), START)).outcome).toMatchObject({ ok: false, reason: 'unmet' });
    expect((await me.act(code('p1', '0915'), START)).outcome).toMatchObject({ ok: false, reason: 'unmet', missing: ['inspected'] });
    expect((await me.act({ type: 'readClue', clueId: 'clue_surprise' }, START)).outcome).toMatchObject({ ok: false, reason: 'not_owned' });
    // Extra fields claiming progress are ignored; malformed actions never reach the engine.
    const claimed = await me.act({ ...inspect('north_door'), solvedPuzzleIds: ['p1', 'p2', 'p4', 'p5'], ending: 'true' } as unknown as MysteryAction, START);
    expect(claimed.view.run).toMatchObject({ solvedPuzzleIds: [], ending: null, status: 'playing' });
    for (const action of [null, 'finish', { type: 'win' }, { type: 'submitPuzzle', puzzleId: 'p1', answer: { code: 915 } }])
      await rejects(actMystery(d1(), player(min), { runId: me.runId, revision: me.revision, requestId: rid(), action }, START), 400, 'INVALID_ACTION');
    await rejects(actMystery(d1(), player(min), { runId: me.runId, revision: me.revision, requestId: 'short', action: inspect('north_door') }, START), 400, 'INVALID_REQUEST');
    await rejects(actMystery(d1(), player(min), { runId: 'nope', revision: 0, requestId: rid(), action: inspect('north_door') }, START), 400, 'INVALID_REQUEST');
    await rejects(startMysteryRun(d1(), player(min), { episodeId: 'ep99', requestId: rid() }, START), 404, 'EPISODE_NOT_FOUND');
    await rejects(getMysteryState(d1(), player(min), '__proto__', START), 404, 'EPISODE_NOT_FOUND');
    expect((await stored(min))!.run).toMatchObject({ solvedPuzzleIds: [], wrongAttempts: {}, status: 'playing' });
    expect((await me.state(START)).board).toEqual([]);
  });
  it('judges a repeated request once and refuses one that carries an old revision', async () => {
    const me = session(min);
    await me.start(START);
    await me.play([inspect('north_clock'), inspect('east_note')], START);
    const input = { runId: me.runId, revision: me.revision, requestId: rid('wrong'), action: code('p1', '1509') };
    const first = await actMystery(d1(), player(min), input, START + MINUTE);
    // The answer was lost and asked for again: the same outcome, one wrong answer.
    const replay = await actMystery(d1(), player(min), input, START + 2 * MINUTE);
    expect(replay).toEqual(first);
    expect(first.view.run.wrongAttempts).toEqual({ p1: 1 });
    expect((await stored(min))!.run.wrongAttempts).toEqual({ p1: 1 });
    // Another tab that has not seen that write is told to load the latest.
    await rejects(actMystery(d1(), player(min), { ...input, requestId: rid('stale') }, START + 3 * MINUTE), 409, 'REVISION');
    await rejects(keepMystery(d1(), player(min), { runId: me.runId, revision: input.revision, sceneId: 'west' }, START + 3 * MINUTE), 409, 'REVISION');
    expect((await stored(min))!.revision).toBe(first.revision);
    // Starting again replaces the run: the old one is gone for good.
    const old = me.runId;
    await rejects(me.start(START + 4 * MINUTE), 409, 'REVISION');
    await startMysteryRun(d1(), player(min), { episodeId: 'ep01', requestId: rid(), previousRunId: old, previousRevision: first.revision }, START + 4 * MINUTE);
    await rejects(actMystery(d1(), player(min), { runId: old, revision: first.revision, requestId: rid(), action: inspect('north_door') }, START + 5 * MINUTE), 404, 'RUN_NOT_FOUND');
  });
  it('keeps each player to their own run, and administrators out of play', async () => {
    const me = session(min), other = session(siwon);
    await me.start(START); await other.start(START);
    await me.play(P1, START + MINUTE);
    await rejects(actMystery(d1(), player(siwon), { runId: me.runId, revision: me.revision, requestId: rid(), action: inspect('north_door') }, START), 404, 'RUN_NOT_FOUND');
    await rejects(keepMystery(d1(), player(siwon), { runId: me.runId, revision: me.revision }, START), 404, 'RUN_NOT_FOUND');
    expect((await other.state(START)).view!.run.solvedPuzzleIds).toEqual([]);
    await rejects(startMysteryRun(d1(), admin, { episodeId: 'ep01', requestId: rid() }, START), 403, 'CANNOT_PLAY');
    await rejects(actMystery(d1(), admin, { runId: me.runId, revision: me.revision, requestId: rid(), action: inspect('north_door') }, START), 403, 'CANNOT_PLAY');
    expect(await getMysteryState(d1(), admin, 'ep01', START)).toMatchObject({ status: 'empty', canPlay: false, view: null });
    // A player who has been deactivated can neither start nor go on.
    await db.prepare('UPDATE users SET active = 0 WHERE id = ?').bind(siwon).run();
    await rejects(startMysteryRun(d1(), player(siwon), { episodeId: 'ep01', requestId: rid() }, START), 403, 'CANNOT_PLAY');
    await rejects(other.act(inspect('north_door'), START), 403, 'CANNOT_PLAY');
  });
});

describe('예굼탐정단 server: saving and picking up again', () => {
  it('saves after every action so the run comes back exactly as it was left', async () => {
    const me = session(min);
    await me.start(START);
    const solved = await me.play(P1, START + 2 * MINUTE);
    // Days later, from any device: read the state and go on.
    const later = START + 50 * HOUR;
    const back = await me.state(later);
    expect(back).toMatchObject({ status: 'ready', revision: solved.revision, view: solved.view });
    expect(back.view!.run).toMatchObject({ solvedPuzzleIds: ['p1'], inventoryIds: ['item_battery'], readClueIds: ['clue_exit_order'], updatedAt: START + 2 * MINUTE });
    const done = await me.play([...P2, ...P4, ...P5], later);
    expect(done.view.ending?.id).toBe('normal');
  });
  it('saves the scene and play time on request, never more play time than has passed', async () => {
    const me = session(min);
    await me.start(START);
    const kept = await keepMystery(d1(), player(min), { runId: me.runId, revision: me.revision, sceneId: 'south', addActiveMs: 30_000 }, START + MINUTE);
    expect(kept).toMatchObject({ revision: 1, view: { run: { sceneId: 'south', elapsedActiveMs: 30_000, updatedAt: START + MINUTE } } });
    expect(kept).not.toHaveProperty('outcome');
    // A manual save with nothing new still records when it was made.
    const manual = await keepMystery(d1(), player(min), { runId: me.runId, revision: 1 }, START + 2 * MINUTE);
    expect(manual.view.run).toMatchObject({ sceneId: 'south', elapsedActiveMs: 30_000, updatedAt: START + 2 * MINUTE });
    // Ten hours of "play" claimed for one minute, a negative amount and a made-up scene.
    const inflated = await keepMystery(d1(), player(min), { runId: me.runId, revision: 2, sceneId: 'attic', addActiveMs: 10 * HOUR }, START + 3 * MINUTE);
    expect(inflated.view.run).toMatchObject({ sceneId: 'south', elapsedActiveMs: 30_000 + MINUTE + 2000 });
    const negative = await actMystery(d1(), player(min), { runId: me.runId, revision: 3, requestId: rid(), action: inspect('south_sofa'), addActiveMs: -5000, sceneId: 'west' }, START + 4 * MINUTE);
    expect(negative.view.run).toMatchObject({ sceneId: 'west', elapsedActiveMs: 30_000 + MINUTE + 2000, evidenceIds: ['clue_wrapping_note'] });
  });
  it('does not continue a run from other content, and lets a new start replace it', async () => {
    const me = session(min);
    await me.start(START);
    await me.play(P1, START);
    await db.prepare("UPDATE mystery_runs SET content_version = 'old', state_json = json_set(state_json, '$.contentVersion', 'old') WHERE user_id = ?").bind(min).run();
    expect(await me.state(START + MINUTE)).toMatchObject({ status: 'outdated', view: null, progress: { firstStartedAt: START } });
    await rejects(me.act(inspect('north_door'), START + MINUTE), 409, 'CONTENT_CHANGED');
    await db.prepare("UPDATE mystery_runs SET state_json = '{broken' WHERE user_id = ?").bind(min).run();
    expect((await me.state(START + MINUTE)).status).toBe('outdated');
    await rejects(me.act(inspect('north_door'), START + MINUTE), 409, 'RUN_UNREADABLE');
    const fresh = await me.start(START + 2 * MINUTE);
    expect(fresh).toMatchObject({ status: 'ready', progress: { firstStartedAt: START }, view: { run: { solvedPuzzleIds: [] } } });
  });
});

describe('예굼탐정단 server: the first clear is the record', () => {
  it('puts the first clear on the board with the time since the very first start, restarts included', async () => {
    const me = session(min);
    await me.start(START);
    await me.play([...P1, { type: 'requestHint', puzzleId: 'p2', level: 1 }], START + 5 * MINUTE);
    await me.act(code('p2', '000'), START + 5 * MINUTE);
    // Starting over two hours in does not reset the clock.
    await me.start(START + 2 * HOUR);
    expect((await me.state(START + 2 * HOUR)).progress.firstStartedAt).toBe(START);
    await me.play([inspect('west_books'), inspect('west_note')], START + 2 * HOUR);
    expect((await me.act(code('p2', '111'), START + 2 * HOUR)).outcome).toMatchObject({ ok: false, reason: 'wrong' });
    const cleared = START + 2 * HOUR + 10 * MINUTE;
    const done = await me.play([code('p2', '427'), ...P1, ...P4, ...P5], cleared);
    const first = { runId: me.runId, ending: 'normal', clearedAt: cleared, elapsedMs: 2 * HOUR + 10 * MINUTE, activeMs: 0, hintSteps: 0, wrongAttempts: 1, rewardGold: 0 };
    expect(done.progress).toEqual({ firstStartedAt: START, firstClear: first, endingsSeen: ['normal'] });
    expect(done.board).toEqual([{ username: min, displayName: `${min}님`, startedAt: START, clearedAt: cleared, elapsedMs: 2 * HOUR + 10 * MINUTE, hintSteps: 0, wrongAttempts: 1 }]);
    expect(done.view).toMatchObject({ run: { status: 'completed', ending: 'normal' }, ending: { id: 'normal' } });
    expect(await ledger()).toEqual([]);
    // The finished run is a record: nothing more is judged or saved into it.
    expect((await me.act(inspect('south_photo'), cleared + MINUTE)).outcome).toEqual({ ok: false, reason: 'completed' });
    const frozen = await keepMystery(d1(), player(min), { runId: me.runId, revision: me.revision, sceneId: 'west', addActiveMs: 5000 }, cleared + MINUTE);
    expect(frozen.view.run).toEqual(done.view.run);
    expect(await me.state(cleared + HOUR)).toMatchObject({ status: 'ready', view: { ending: { id: 'normal' } }, progress: { firstClear: first } });
  });
  it('pays 500G for every difficulty star', () => {
    expect(RELEASED_STARS).toBe(2);
    stars.ep01 = RELEASED_STARS;
    expect(mysteryRewardGold('ep01')).toBe(1000);
    stars.ep01 = 5;
    expect(mysteryRewardGold('ep01')).toBe(2500);
    expect(mysteryRewardGold('ep99')).toBe(0);
  });
  it('lets a cleared episode be played again without touching the board, the record or the reward', async () => {
    stars.ep01 = 2;
    const me = session(min);
    await me.start(START);
    const first = await me.play(NORMAL, START + 30 * MINUTE);
    expect(first.progress!.firstClear).toMatchObject({ ending: 'normal', elapsedMs: 30 * MINUTE, rewardGold: 1000 });
    const paid = [{ user_id: min, currency: 'gold', amount: 1000, reason: '예굼탐정단 EP.01 첫 해결', reference: `mystery:ep01:first-clear:${min}`, week_start: null }];
    expect(await ledger()).toEqual(paid);
    expect(await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(min).first()).toEqual({ gold: 1000 });
    const record = first.progress!.firstClear;
    // A quicker replay to the other ending.
    await me.start(START + HOUR);
    const again = await me.play(TRUE, START + HOUR + 3 * MINUTE);
    expect(again.view.ending?.id).toBe('true');
    expect(again.progress).toEqual({ firstStartedAt: START, firstClear: record, endingsSeen: ['normal', 'true'] });
    expect(again.board).toEqual(first.board);
    expect(await ledger()).toEqual(paid);
    expect(await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(min).first()).toEqual({ gold: 1000 });
    // And once more: still one row, one payment.
    await me.start(START + 2 * HOUR);
    await me.play(NORMAL, START + 2 * HOUR + MINUTE);
    expect((await me.state(START + 3 * HOUR)).progress).toEqual({ firstStartedAt: START, firstClear: record, endingsSeen: ['normal', 'true'] });
    expect(await ledger()).toEqual(paid);
  });
  it('pays the reward once even when the finishing request is sent twice or races itself', async () => {
    stars.ep01 = 5;
    const me = session(min);
    await me.start(START);
    await me.play(NORMAL.slice(0, -1), START + MINUTE);
    const input = { runId: me.runId, revision: me.revision, requestId: rid('finish'), action: { type: 'finish' } as MysteryAction };
    const results = await Promise.allSettled([actMystery(d1(), player(min), input, START + 2 * MINUTE), actMystery(d1(), player(min), { ...input, requestId: rid('finish-b') }, START + 2 * MINUTE)]);
    expect(results.filter(result => result.status === 'fulfilled')).not.toHaveLength(0);
    const replay = await actMystery(d1(), player(min), input, START + 9 * MINUTE).catch(() => null);
    if (replay) expect(replay.progress!.firstClear).toMatchObject({ clearedAt: START + 2 * MINUTE });
    expect(await ledger()).toHaveLength(1);
    expect(await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(min).first()).toEqual({ gold: 2500 });
    expect((await me.state(START + HOUR)).progress.firstClear).toMatchObject({ elapsedMs: 2 * MINUTE, rewardGold: 2500 });
  });
  it('lists every player\'s first clear fastest first, and hides players who are no longer active', async () => {
    const a = session(min), b = session(siwon), c = session(yeseo);
    await a.start(START); await b.start(START + HOUR); await c.start(START);
    await a.play(NORMAL, START + 3 * HOUR);
    await b.play(TRUE, START + HOUR + 20 * MINUTE);
    const board = (await getMysteryState(d1(), admin, 'ep01', START + 4 * HOUR)).board;
    expect(board.map(entry => [entry.username, entry.elapsedMs])).toEqual([[siwon, 20 * MINUTE], [min, 3 * HOUR]]);
    // Which ending someone reached is theirs to find out: the board does not say.
    expect(JSON.stringify(board)).not.toMatch(/normal|true|ending/);
    expect((await c.state(START + 4 * HOUR)).board).toEqual(board);
    await db.prepare('UPDATE users SET active = 0 WHERE id = ?').bind(siwon).run();
    expect((await a.state(START + 4 * HOUR)).board.map(entry => entry.username)).toEqual([min]);
  });
});

describe('예굼탐정단 server: the signed-in client', () => {
  /** The four API calls answered by the server functions, as the Worker's routes do. */
  function apiFor(user: string, clock: { now: number }, drop: { next: boolean } = { next: false }): MysteryApi {
    const fail = async <T,>(work: () => Promise<T>): Promise<T> => {
      try { return await work(); } catch (error) {
        if (error instanceof MysteryError) throw Object.assign(new Error(error.message), { status: error.status, code: error.code });
        throw error;
      }
    };
    return {
      season: () => fail(() => getMysterySeason(d1(), player(user))),
      state: episodeId => fail(() => getMysteryState(d1(), player(user), episodeId, clock.now)),
      start: input => fail(() => startMysteryRun(d1(), player(user), { ...input }, clock.now)),
      keep: input => fail(() => keepMystery(d1(), player(user), { ...input }, clock.now)),
      act: input => fail(async () => {
        const response = await actMystery(d1(), player(user), { ...input }, clock.now);
        // The server answered but the answer never arrived.
        if (drop.next) { drop.next = false; throw Object.assign(new Error('연결하지 못했어요.'), { status: 0 }); }
        return response;
      }),
    };
  }
  const clientFor = (user: string, clock: { now: number }, drop?: { next: boolean }) =>
    createServerMysteryClient({ api: apiFor(user, clock, drop), episodeId: 'ep01', newId: () => rid('client') });

  it('plays a whole run through the same interface the preview uses', async () => {
    const clock = { now: START }, client = clientFor(min, clock);
    expect(await client.load()).toEqual({ status: 'empty' });
    expect(client.canPlay()).toBe(true);
    const view = await client.start();
    expect(client.progress().firstStartedAt).toBe(START);
    clock.now = START + 12 * MINUTE;
    let last = view;
    for (const action of TRUE) {
      const result = await client.act(action, rid('ui'), { sceneId: 'east', addActiveMs: 1000 });
      if (result.status !== 'ok') throw new Error(result.status);
      expect(result.outcome.ok, JSON.stringify(action)).toBe(true);
      last = result.view;
    }
    expect(last.ending?.id).toBe('true');
    expect(client.progress().firstClear).toMatchObject({ runId: view.run.runId, ending: 'true', elapsedMs: 12 * MINUTE });
    expect(client.board()).toMatchObject([{ username: min, elapsedMs: 12 * MINUTE }]);
    // A second device opens the game: the finished run and the record are there.
    const elsewhere = clientFor(min, clock);
    expect(await elsewhere.load()).toMatchObject({ status: 'ready', view: { run: { status: 'completed', ending: 'true' } } });
    expect(elsewhere.progress()).toEqual(client.progress());
  });
  it('asks again under the same request when an answer is lost, so nothing is judged twice', async () => {
    const clock = { now: START }, drop = { next: false }, client = clientFor(min, clock, drop);
    await client.load(); await client.start();
    for (const action of [inspect('north_clock'), inspect('east_note')]) await client.act(action, rid('ui'));
    drop.next = true;
    const result = await client.act(code('p1', '1509'), rid('ui'));
    expect(result).toMatchObject({ status: 'ok', outcome: { ok: false, reason: 'wrong' }, view: { run: { wrongAttempts: { p1: 1 } } } });
    expect((await stored(min))!.run.wrongAttempts).toEqual({ p1: 1 });
    expect(await client.act(code('p1', '0915'), rid('ui'))).toMatchObject({ status: 'ok', outcome: { ok: true, solved: ['p1'] } });
  });
  it('reports a conflict instead of writing over progress made on another device', async () => {
    const clock = { now: START }, here = clientFor(min, clock), there = clientFor(min, clock);
    await here.load(); await here.start();
    await there.load();
    expect((await there.act(inspect('north_case'), rid('ui'))).status).toBe('ok');
    expect(await here.act(inspect('south_sofa'), rid('ui'))).toEqual({ status: 'conflict' });
    expect(await here.keep({ sceneId: 'west', force: true })).toEqual({ status: 'conflict' });
    expect((await stored(min))!.run.evidenceIds).toEqual(['clue_inventory']);
    // Loading the latest brings this device back in step.
    expect(await here.load()).toMatchObject({ status: 'ready', view: { run: { evidenceIds: ['clue_inventory'] } } });
    expect(await here.act(inspect('south_sofa'), rid('ui'))).toMatchObject({ status: 'ok', view: { run: { evidenceIds: ['clue_inventory', 'clue_wrapping_note'] } } });
    // A new start elsewhere is a conflict too; a timed save with nothing to keep sends no request at all.
    await there.load(); await there.start();
    expect(await here.keep({})).toMatchObject({ status: 'ok' });
    expect(await here.act(inspect('north_door'), rid('ui'))).toEqual({ status: 'conflict' });
  });
});

describe('예굼탐정단 server: three seasons of six episodes', () => {
  const route = (id: string, ...parts: ('p1' | 'p2' | 'p3' | 'p4' | 'p5')[]) => [...parts.flatMap(part => MYSTERY_ROUTES[id]![part]), { type: 'finish' } as MysteryAction];
  const season = async (user: string) => (await getMysterySeason(d1(), player(user))).episodes.map(entry => [entry.episodeId, entry.unlocked, entry.run, entry.progress.endingsSeen.join('+')]);
  beforeEach(() => { for (const id of EPISODE_IDS) { released[id] = true; stars[id] = 0; } });

  it('opens each episode once the one before it is cleared with any ending, and never before', async () => {
    expect(await season(min)).toEqual([['ep01', true, 'none', ''], ...EPISODE_IDS.slice(1).map(id => [id, false, 'none', ''])]);
    for (const id of EPISODE_IDS.slice(1)) await rejects(startMysteryRun(d1(), player(min), { episodeId: id, requestId: rid() }, START), 403, 'EPISODE_LOCKED');
    // Playing the first one is not enough; it has to be cleared.
    const first = session(min, 'ep01');
    await first.start(START);
    await first.play(MYSTERY_ROUTES.ep01!.p1, START);
    await rejects(startMysteryRun(d1(), player(min), { episodeId: 'ep02', requestId: rid() }, START), 403, 'EPISODE_LOCKED');
    await first.play([...MYSTERY_ROUTES.ep01!.p2, ...MYSTERY_ROUTES.ep01!.p4, ...MYSTERY_ROUTES.ep01!.p5, { type: 'finish' }], START + MINUTE);
    expect((await season(min)).slice(0, 3)).toEqual([['ep01', true, 'completed', 'normal'], ['ep02', true, 'none', ''], ['ep03', false, 'none', '']]);
    // Someone else's clear opens nothing for this player.
    await rejects(startMysteryRun(d1(), player(siwon), { episodeId: 'ep02', requestId: rid() }, START), 403, 'EPISODE_LOCKED');
    const second = session(min, 'ep02');
    await second.start(START + 2 * MINUTE);
    expect((await season(min))[1]).toEqual(['ep02', true, 'playing', '']);
    // Replaying the first episode does not close the second.
    await first.start(START + 3 * MINUTE);
    expect((await season(min)).slice(0, 2)).toEqual([['ep01', true, 'playing', 'normal'], ['ep02', true, 'playing', '']]);
    expect((await getMysterySeason(d1(), admin))).toMatchObject({ canPlay: false });
  });
  it('opens season 2 for a player who cleared EP.06 before it existed, and keeps season 1 as it was', async () => {
    for (const id of EPISODE_IDS.slice(0, 6)) { const run = session(min, id); await run.start(START); await run.play(route(id, 'p1', 'p2', 'p4', 'p5'), START); }
    const before = (await getMysterySeason(d1(), player(min))).episodes;
    expect(before.slice(0, 6).map(entry => entry.progress.firstClear?.ending)).toEqual(Array(6).fill('normal'));
    expect(before.slice(6).filter(entry => entry.unlocked).map(entry => entry.episodeId)).toEqual(['ep07']);
    expect((await session(min, 'ep07').start(START + HOUR)).status).toBe('ready');
    await rejects(startMysteryRun(d1(), player(min), { episodeId: 'ep08', requestId: rid() }, START), 403, 'EPISODE_LOCKED');
    // Season 2 is out (its pictures arrived), and still needs EP.06 cleared first.
    Object.assign(released, RELEASED);
    expect(EPISODE_IDS.every(id => released[id])).toBe(true);
    await rejects(startMysteryRun(d1(), player(siwon), { episodeId: 'ep07', requestId: rid() }, START), 403, 'EPISODE_LOCKED');
  });
  it('opens EP.13 for a returning player and preserves earlier records and the first reward on replay', async () => {
    for (const id of EPISODE_IDS.slice(12)) released[id] = false;
    for (const id of EPISODE_IDS.slice(0, 12)) {
      const run = session(min, id);
      await run.start(START);
      await run.play(route(id, 'p1', 'p2', 'p3', 'p4', 'p5'), START + MINUTE);
    }
    const previous = (await getMysterySeason(d1(), player(min))).episodes.slice(0, 12);
    await rejects(session(min, 'ep13').start(START + HOUR), 403, 'NOT_RELEASED');
    Object.assign(released, RELEASED);
    Object.assign(stars, STARS);
    expect((await season(min)).slice(12).filter(entry => entry[1])).toEqual([['ep13', true, 'none', '']]);
    const run = session(min, 'ep13');
    await run.start(START + HOUR);
    await rejects(session(min, 'ep14').start(START + HOUR), 403, 'EPISODE_LOCKED');
    const first = await run.play(route('ep13', 'p1', 'p2', 'p4', 'p5'), START + HOUR + MINUTE);
    await run.start(START + 2 * HOUR);
    const replay = await run.play(route('ep13', 'p1', 'p2', 'p3', 'p4', 'p5'), START + 2 * HOUR + MINUTE);
    expect(replay.progress).toMatchObject({ firstClear: first.progress!.firstClear, endingsSeen: ['normal', 'true'] });
    expect(await ledger()).toEqual([expect.objectContaining({ amount: 1500, reference: `mystery:ep13:first-clear:${min}` })]);
    expect((await getMysterySeason(d1(), player(min))).episodes.slice(0, 12)).toEqual(previous);
    expect((await session(min, 'ep14').start(START + 3 * HOUR)).status).toBe('ready');
  });
  it('keeps an episode that is not out yet closed, whatever has been cleared', async () => {
    released.ep02 = false;
    const first = session(min, 'ep01');
    await first.start(START);
    await first.play(route('ep01', 'p1', 'p2', 'p4', 'p5'), START);
    expect((await getMysterySeason(d1(), player(min))).episodes[1]).toMatchObject({ episodeId: 'ep02', released: false, unlocked: true });
    await rejects(startMysteryRun(d1(), player(min), { episodeId: 'ep02', requestId: rid() }, START), 403, 'NOT_RELEASED');
    released.ep02 = true;
    expect((await session(min, 'ep02').start(START + MINUTE)).status).toBe('ready');
  });
  it('plays all seasons: normal endings all the way still reach the last true ending, each episode with its own board and reward', async () => {
    Object.assign(stars, STARS);
    let now = START, paid = 0;
    for (const [index, id] of EPISODE_IDS.entries()) {
      const run = session(min, id);
      await run.start(now);
      now += 10 * MINUTE;
      // Only the last episode's optional puzzle is done: nothing earlier is needed for it.
      const last = id === EPISODE_IDS.at(-1);
      const done = await run.play(route(id, ...(last ? ['p1', 'p2', 'p3', 'p4', 'p5'] as const : ['p1', 'p2', 'p4', 'p5'] as const)), now);
      expect(done.view.ending?.id, id).toBe(last ? 'true' : 'normal');
      expect(done.view.bridge === null).toBe(last);
      paid += STARS[id]! * 500;
      expect(done.progress!.firstClear).toMatchObject({ elapsedMs: 10 * MINUTE, rewardGold: STARS[id]! * 500 });
      expect(done.board).toEqual([expect.objectContaining({ username: min, elapsedMs: 10 * MINUTE })]);
      expect(await ledger()).toHaveLength(index + 1);
      now += MINUTE;
    }
    // Season 1 has 19 stars and the next two have 22 each, at 500G a star.
    expect(paid).toBe(9500 + 11000 + 11000);
    expect(await db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(min).first()).toEqual({ gold: paid });
    expect((await ledger()).map(row => row.reference)).toEqual(EPISODE_IDS.map(id => `mystery:${id}:first-clear:${min}`));
    expect(await season(min)).toEqual(EPISODE_IDS.map(id => [id, true, 'completed', id === EPISODE_IDS.at(-1) ? 'true' : 'normal']));
    // Another player's board for an episode they have not reached shows who cleared it, without touching their own lock.
    const other = await getMysteryState(d1(), player(siwon), 'ep06', now);
    expect(other).toMatchObject({ status: 'empty', board: [{ username: min }], progress: { firstClear: null } });
  });
  it('keeps the three correction steps of the last episode across reads, and judges a wrong recording once', async () => {
    for (const id of EPISODE_IDS.slice(0, 5)) { const run = session(min, id); await run.start(START); await run.play(route(id, 'p1', 'p2', 'p4', 'p5'), START); }
    const last = session(min, 'ep06'), parts = MYSTERY_ROUTES.ep06!;
    await last.start(START + HOUR);
    await last.play([...parts.p1, ...parts.p2, ...parts.p4], START + HOUR);
    const step = (name: string): MysteryAction => ({ type: 'submitPuzzle', puzzleId: 'p5', answer: { step: name } });
    expect((await last.act(step('recount'), START + HOUR)).outcome).toMatchObject({ ok: false, reason: 'invalid' });
    await last.play([step('include')], START + HOUR);
    // As after a reload: the first step is still done, the second is next.
    expect((await last.state(START + 2 * HOUR)).view!.run.marks).toEqual(['p5:include']);
    await last.play([step('recount')], START + 2 * HOUR);
    expect((await last.state(START + 2 * HOUR)).view!.run).toMatchObject({ marks: ['p5:include', 'p5:recount'], solvedPuzzleIds: ['p1', 'p2', 'p4'] });
    expect((await last.act({ type: 'finish' }, START + 2 * HOUR)).outcome).toMatchObject({ ok: false, reason: 'unmet' });
    // Back for the optional recording before the last step.
    expect((await last.act({ type: 'submitPuzzle', puzzleId: 'p3', answer: { choices: { file: 'test' } } }, START + 2 * HOUR)).outcome).toMatchObject({ ok: false, reason: 'unmet' });
    await last.play([parts.p3[0]!], START + 2 * HOUR);
    expect((await last.act({ type: 'submitPuzzle', puzzleId: 'p3', answer: { choices: { file: 'test' } } }, START + 2 * HOUR)).outcome).toMatchObject({ ok: false, reason: 'wrong' });
    const done = await last.play([...parts.p3.slice(1), step('publish'), { type: 'finish' }], START + 3 * HOUR);
    // The end of season 1 leads into season 2.
    expect(done.view).toMatchObject({ ending: { id: 'true' }, bridge: { title: '손님의 두 번째 방문' }, run: { wrongAttempts: { p3: 1 } } });
    expect(done.view.solvedNotes.p5).toContain('정정 이력으로 보존');
  });
  it('sends only what a run has earned, in every episode', async () => {
    for (const id of EPISODE_IDS) {
      const run = session(min, id), { rules } = (await import('../shared/mystery/episodes')).EPISODES[id]!;
      const fresh = await run.start(START);
      expect(fresh.view).toMatchObject({ clues: {}, items: {}, hints: {}, solvedNotes: {}, ending: null, bridge: null });
      // Ids and times are random digits, where a short code can turn up by chance: they are left out of the search.
      const sent = JSON.stringify(fresh, (key, value: unknown) => (/Id$|At$|Ms$|^revision$/.test(key) && key !== 'episodeId' ? undefined : value));
      for (const puzzle of Object.values(rules.puzzles)) if (puzzle.kind === 'code') expect(sent.includes(puzzle.answer), `${id} leaks a code`).toBe(false);
      expect(sent).not.toContain(rules.hints.p4[2]);
      await run.play(route(id, 'p1', 'p2', 'p4', 'p5'), START);
    }
  });
  it('gives the signed-in client the season as the server sees it', async () => {
    const clock = { now: START };
    const api = { season: () => getMysterySeason(d1(), player(min)) } as unknown as MysteryApi;
    const { createServerSeason } = await import('../src/mystery/server-client');
    const client = createServerSeason({ api, newId: () => rid('client') });
    expect((await client.season()).episodes.map(entry => entry.unlocked)).toEqual(EPISODE_IDS.map(id => id === 'ep01'));
    expect(client.episode('ep02')).toBe(client.episode('ep02'));
    expect(clock.now).toBe(START);
  });
});
