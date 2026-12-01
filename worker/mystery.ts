import { MYSTERY_RULES, mysteryReleased, mysteryRewardGold } from '../shared/balance';
import { createRun, parseAction, parseRun, totalsOf, transition } from '../shared/mystery/engine';
import { EPISODES } from '../shared/mystery/episodes';
import { EPISODE_IDS, SCENE_ORDER, type BoardEntry, type Ending, type EpisodeProgress, type MysteryRun, type MysteryState, type MysteryView, type MysteryWriteResponse, type Outcome, type SceneId, type SeasonState } from '../shared/mystery/types';
import { viewOf } from '../shared/mystery/view';

// 예굼탐정단 (docs/plan-mystery.md §11). Every action is judged here with the
// shared engine and the run is saved after each one, so nothing the browser
// says about solved puzzles, endings or rewards is ever trusted. A player's
// FIRST clear of an episode is the only one put on the board and rewarded; its
// time runs from the very first start of the episode, whatever was restarted
// in between. Later play-throughs are allowed and change nothing.

interface Actor { id: string; role: 'player' | 'admin' }
interface RunRow {
  run_id: string; content_version: string; state_json: string; revision: number;
  start_request_id: string; last_request_id: string | null; last_keep_request_id: string | null; last_outcome_json: string | null; started_at: string; updated_at: string;
}
interface ProgressRow {
  first_started_at: string; cleared_at: string | null; clear_run_id: string | null; ending: Ending | null;
  elapsed_ms: number | null; active_ms: number | null; hint_steps: number | null; wrong_attempts: number | null; reward_gold: number;
  seen_normal_at: string | null; seen_true_at: string | null;
}
interface BoardRow { username: string; display_name: string; first_started_at: string; cleared_at: string; elapsed_ms: number; hint_steps: number; wrong_attempts: number }

export class MysteryError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const requestIdValid = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
const runIdValid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const RUN_COLUMNS = 'run_id, content_version, state_json, revision, start_request_id, last_request_id, last_keep_request_id, last_outcome_json, started_at, updated_at';
const PROGRESS_COLUMNS = 'first_started_at, cleared_at, clear_run_id, ending, elapsed_ms, active_ms, hint_steps, wrong_attempts, reward_gold, seen_normal_at, seen_true_at';
const ACTIVE_PLAYER = "EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1)";

function episodeOf(id: unknown) {
  const episode = typeof id === 'string' && Object.hasOwn(EPISODES, id) ? EPISODES[id] : undefined;
  if (!episode) throw new MysteryError(404, 'EPISODE_NOT_FOUND', '이 에피소드를 찾을 수 없어요.');
  return episode;
}
const readRun = (db: D1Database, userId: string, episodeId: string) =>
  db.prepare(`SELECT ${RUN_COLUMNS} FROM mystery_runs WHERE user_id = ? AND episode_id = ?`).bind(userId, episodeId).first<RunRow>();
const readProgress = (db: D1Database, userId: string, episodeId: string) =>
  db.prepare(`SELECT ${PROGRESS_COLUMNS} FROM mystery_progress WHERE user_id = ? AND episode_id = ?`).bind(userId, episodeId).first<ProgressRow>();

function progressOf(row: ProgressRow | null): EpisodeProgress {
  if (!row) return { firstStartedAt: null, firstClear: null, endingsSeen: [] };
  return {
    firstStartedAt: Date.parse(row.first_started_at),
    firstClear: row.cleared_at && row.clear_run_id && row.ending ? {
      runId: row.clear_run_id, ending: row.ending, clearedAt: Date.parse(row.cleared_at), elapsedMs: row.elapsed_ms ?? 0, activeMs: row.active_ms ?? 0,
      hintSteps: row.hint_steps ?? 0, wrongAttempts: row.wrong_attempts ?? 0, rewardGold: row.reward_gold,
    } : null,
    endingsSeen: [...(row.seen_normal_at ? ['normal' as const] : []), ...(row.seen_true_at ? ['true' as const] : [])],
  };
}
/** First clears of active players, fastest first. */
async function readBoard(db: D1Database, episodeId: string): Promise<BoardEntry[]> {
  const rows = (await db.prepare(`SELECT u.username, u.display_name, p.first_started_at, p.cleared_at, p.elapsed_ms, p.hint_steps, p.wrong_attempts
    FROM mystery_progress p JOIN users u ON u.id = p.user_id
    WHERE p.episode_id = ? AND p.cleared_at IS NOT NULL AND u.role = 'player' AND u.active = 1
    ORDER BY p.elapsed_ms, p.cleared_at, u.username LIMIT ?`).bind(episodeId, MYSTERY_RULES.boardLimit).all<BoardRow>()).results;
  return rows.map(row => ({ username: row.username, displayName: row.display_name, startedAt: Date.parse(row.first_started_at), clearedAt: Date.parse(row.cleared_at),
    elapsedMs: row.elapsed_ms, hintSteps: row.hint_steps, wrongAttempts: row.wrong_attempts }));
}
/** The stored run as the engine reads it; a row the engine could not have written is refused, never repaired. */
function runOf(row: RunRow, userId: string, episodeId: string): MysteryRun {
  const parsed = parseRun(row.state_json, episodeOf(episodeId).rules, userId);
  if (!parsed.ok) throw new MysteryError(409, parsed.reason === 'version' ? 'CONTENT_CHANGED' : 'RUN_UNREADABLE',
    parsed.reason === 'version' ? '게임 내용이 바뀌어서 이 조사는 이어갈 수 없어요. 새로 시작해 주세요.' : '저장된 조사를 읽지 못했어요. 새로 시작해 주세요.');
  return parsed.run;
}
function viewFor(run: MysteryRun, episodeId: string): MysteryView {
  const { rules, secrets } = episodeOf(episodeId);
  return viewOf(run, rules, secrets);
}

export async function getMysteryState(db: D1Database, user: Actor, episodeId: unknown, now = Date.now()): Promise<MysteryState> {
  const { rules } = episodeOf(episodeId), id = rules.episodeId;
  const player = user.role === 'player';
  const [row, progress, board] = await Promise.all([player ? readRun(db, user.id, id) : null, player ? readProgress(db, user.id, id) : null, readBoard(db, id)]);
  const base = { runId: row?.run_id ?? null, revision: row?.revision ?? 0, progress: progressOf(progress), board, canPlay: player, serverNow: now };
  if (!row) return { status: 'empty', view: null, ...base };
  const parsed = parseRun(row.state_json, rules, user.id);
  // A run from other content (or one that cannot be read) is never continued; only a new start replaces it.
  if (!parsed.ok) return { status: 'outdated', view: null, ...base };
  return { status: 'ready', view: viewFor(parsed.run, id), ...base };
}

/** Where every episode stands for this player: one indexed read of each of the player's two tables. */
export async function getMysterySeason(db: D1Database, user: Actor): Promise<SeasonState> {
  const player = user.role === 'player';
  const [runs, progress] = player ? await Promise.all([
    db.prepare('SELECT episode_id, state_json FROM mystery_runs WHERE user_id = ?').bind(user.id).all<{ episode_id: string; state_json: string }>(),
    db.prepare(`SELECT episode_id, ${PROGRESS_COLUMNS} FROM mystery_progress WHERE user_id = ?`).bind(user.id).all<ProgressRow & { episode_id: string }>(),
  ]) : [{ results: [] }, { results: [] }];
  const episodes: SeasonState['episodes'] = [];
  for (const [index, episodeId] of EPISODE_IDS.entries()) {
    const row = runs.results.find(entry => entry.episode_id === episodeId);
    const parsed = row ? parseRun(row.state_json, EPISODES[episodeId]!.rules, user.id) : null;
    episodes.push({
      episodeId, released: mysteryReleased(episodeId),
      // Any ending of the episode before opens this one; a true ending is never needed.
      unlocked: index === 0 || !!episodes[index - 1]!.progress.firstClear,
      run: parsed?.ok ? parsed.run.status === 'completed' ? 'completed' : 'playing' : 'none',
      progress: progressOf(progress.results.find(entry => entry.episode_id === episodeId) ?? null),
    });
  }
  return { episodes, canPlay: player };
}

export async function startMysteryRun(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<MysteryState> {
  if (user.role !== 'player') throw new MysteryError(403, 'CANNOT_PLAY', '플레이어만 조사를 시작할 수 있어요.');
  const { rules } = episodeOf(input.episodeId), id = rules.episodeId;
  if (!requestIdValid(input.requestId)) throw new MysteryError(400, 'INVALID_REQUEST', '요청 번호가 올바르지 않아요.');
  if (!mysteryReleased(id)) throw new MysteryError(403, 'NOT_RELEASED', '아직 열리지 않은 에피소드예요.');
  const before = EPISODE_IDS[EPISODE_IDS.indexOf(id as typeof EPISODE_IDS[number]) - 1];
  if (before && !(await readProgress(db, user.id, before))?.cleared_at) throw new MysteryError(403, 'EPISODE_LOCKED', '앞 에피소드를 먼저 클리어해 주세요.');
  // Omitting the prior run allows old clients to open an empty slot, never to replace an unseen run.
  const previous = input.previousRunId ?? null, previousRevision = input.previousRevision ?? 0;
  if (previous !== null && !runIdValid(previous) || typeof previousRevision !== 'number' || !Number.isSafeInteger(previousRevision) || previousRevision < 0) {
    throw new MysteryError(400, 'INVALID_REQUEST', '이전 조사 상태를 확인해 주세요.');
  }
  const iso = new Date(now).toISOString();
  const run = createRun(rules, { runId: crypto.randomUUID(), ownerKey: user.id, now });
  const [write] = await db.batch([
    db.prepare(`INSERT INTO mystery_runs (user_id, episode_id, run_id, content_version, state_json, revision, start_request_id, started_at, updated_at)
      SELECT u.id, ?, ?, ?, ?, 0, ?, ?, ? FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1
        AND NOT EXISTS (SELECT 1 FROM mystery_start_receipts WHERE user_id = u.id AND episode_id = ? AND request_id = ?)
        AND (? IS NULL OR EXISTS (SELECT 1 FROM mystery_runs WHERE user_id = u.id AND episode_id = ? AND run_id = ? AND revision = ?))
      ON CONFLICT (user_id, episode_id) DO UPDATE SET run_id = excluded.run_id, content_version = excluded.content_version, state_json = excluded.state_json,
        revision = 0, start_request_id = excluded.start_request_id, last_request_id = NULL, last_keep_request_id = NULL, last_outcome_json = NULL, started_at = excluded.started_at, updated_at = excluded.updated_at
        WHERE mystery_runs.run_id = ? AND mystery_runs.revision = ?`)
      .bind(id, run.runId, rules.contentVersion, JSON.stringify(run), input.requestId, iso, iso, user.id, id, input.requestId, previous, id, previous, previousRevision, previous, previousRevision),
    db.prepare(`INSERT INTO mystery_start_receipts (user_id, episode_id, request_id, run_id)
      SELECT user_id, episode_id, start_request_id, run_id FROM mystery_runs WHERE user_id = ? AND episode_id = ? AND run_id = ?`)
      .bind(user.id, id, run.runId),
    db.prepare(`INSERT OR IGNORE INTO mystery_progress (user_id, episode_id, first_started_at)
      SELECT user_id, episode_id, started_at FROM mystery_runs WHERE user_id = ? AND episode_id = ? AND run_id = ?`).bind(user.id, id, run.runId),
  ]);
  const state = await getMysteryState(db, user, id, now);
  if (!write!.meta.changes) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new MysteryError(403, 'CANNOT_PLAY', '활성 플레이어만 조사를 시작할 수 있어요.');
    const receipt = await db.prepare('SELECT run_id FROM mystery_start_receipts WHERE user_id = ? AND episode_id = ? AND request_id = ?')
      .bind(user.id, id, input.requestId).first<{ run_id: string }>();
    if (!receipt || receipt.run_id !== state.runId) throw staleRevision();
  } else if (state.runId !== run.runId) throw staleRevision();
  return state;
}

/** Scene in view and play time since the last save. Play time can never exceed the time that has actually passed. */
function bookkeep(run: MysteryRun, row: RunRow, input: Record<string, unknown>, now: number): MysteryRun {
  if (run.status !== 'playing') return run;
  const sceneId = (SCENE_ORDER as readonly unknown[]).includes(input.sceneId) ? input.sceneId as SceneId : run.sceneId;
  const asked = typeof input.addActiveMs === 'number' && Number.isFinite(input.addActiveMs) ? Math.round(input.addActiveMs) : 0;
  const add = Math.max(0, Math.min(asked, now - Date.parse(row.updated_at) + 2000));
  return sceneId === run.sceneId && add === 0 ? run : { ...run, sceneId, elapsedActiveMs: run.elapsedActiveMs + add };
}
async function currentRun(db: D1Database, user: Actor, input: Record<string, unknown>) {
  if (user.role !== 'player') throw new MysteryError(403, 'CANNOT_PLAY', '플레이어만 조사할 수 있어요.');
  if (!runIdValid(input.runId)) throw new MysteryError(400, 'INVALID_REQUEST', '조사 번호가 올바르지 않아요.');
  const row = await db.prepare(`SELECT ${RUN_COLUMNS}, episode_id FROM mystery_runs WHERE user_id = ? AND run_id = ?`).bind(user.id, input.runId).first<RunRow & { episode_id: string }>();
  // Replaced by a new start (here or on another device), or never this player's.
  if (!row) throw new MysteryError(404, 'RUN_NOT_FOUND', '이 조사를 찾을 수 없어요. 최신 상태를 불러와 주세요.');
  return row;
}
const staleRevision = () => new MysteryError(409, 'REVISION', '다른 곳에서 진행이 바뀌었어요. 최신 상태를 불러와 주세요.');

/** Judges one action and saves the run. Completing the run for the first time records the clear and its reward in the same write. */
export async function actMystery(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<MysteryWriteResponse> {
  const row = await currentRun(db, user, input), episodeId = row.episode_id;
  if (!requestIdValid(input.requestId)) throw new MysteryError(400, 'INVALID_REQUEST', '요청 번호가 올바르지 않아요.');
  const completion = async (run: MysteryRun) => (run.status === 'completed'
    ? { progress: progressOf(await readProgress(db, user.id, episodeId)), board: await readBoard(db, episodeId) } : {});
  // A lost answer asked for again: the same outcome, judged once.
  if (row.last_request_id === input.requestId && row.last_outcome_json) {
    const run = runOf(row, user.id, episodeId);
    return { view: viewFor(run, episodeId), revision: row.revision, outcome: JSON.parse(row.last_outcome_json) as Outcome, ...await completion(run) };
  }
  if (input.revision !== row.revision) throw staleRevision();
  const action = parseAction(input.action);
  if (!action) throw new MysteryError(400, 'INVALID_ACTION', '요청이 올바르지 않아요.');
  const { rules } = episodeOf(episodeId);
  const stored = runOf(row, user.id, episodeId);
  const { state, outcome } = transition(bookkeep(stored, row, input, now), action, rules);
  const next = state === stored ? stored : { ...state, updatedAt: now };
  const iso = new Date(now).toISOString(), revision = row.revision + 1;
  const statements = [
    db.prepare(`UPDATE mystery_runs SET state_json = ?, revision = ?, last_request_id = ?, last_outcome_json = ?, updated_at = ?
      WHERE user_id = ? AND run_id = ? AND revision = ? AND ${ACTIVE_PLAYER}`)
      .bind(JSON.stringify(next), revision, input.requestId, JSON.stringify(outcome), next === stored ? row.updated_at : iso, user.id, row.run_id, row.revision, user.id),
  ];
  const completed = stored.status === 'playing' && next.status === 'completed' && next.ending;
  if (completed) {
    const progress = await readProgress(db, user.id, episodeId);
    const totals = totalsOf(next), token = crypto.randomUUID(), gold = mysteryRewardGold(episodeId);
    const firstStartedAt = progress ? Date.parse(progress.first_started_at) : Date.parse(row.started_at);
    // Each of these applies only if the run update above was this request's.
    const mine = 'EXISTS (SELECT 1 FROM mystery_runs r WHERE r.user_id = ? AND r.run_id = ? AND r.revision = ? AND r.last_request_id = ?)';
    const own = [user.id, row.run_id, revision, input.requestId] as const;
    statements.push(
      // Written once: a later clear finds cleared_at already set and changes nothing.
      db.prepare(`UPDATE mystery_progress SET cleared_at = ?, clear_run_id = ?, ending = ?, elapsed_ms = ?, active_ms = ?, hint_steps = ?, wrong_attempts = ?, reward_gold = ?, clear_token = ?
        WHERE user_id = ? AND episode_id = ? AND cleared_at IS NULL AND ${mine}`)
        .bind(iso, row.run_id, next.ending, Math.max(0, now - firstStartedAt), totals.elapsedActiveMs, totals.hintSteps, totals.wrongAttempts, gold, token, user.id, episodeId, ...own),
      db.prepare(`UPDATE mystery_progress SET ${next.ending === 'true' ? 'seen_true_at = COALESCE(seen_true_at, ?)' : 'seen_normal_at = COALESCE(seen_normal_at, ?)'}
        WHERE user_id = ? AND episode_id = ? AND ${mine}`).bind(iso, user.id, episodeId, ...own),
      // The ledger row exists only for the request that recorded the first clear, and only when there is gold to pay.
      db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
        SELECT ?, p.user_id, 'gold', p.reward_gold, ?, ?, p.cleared_at, NULL FROM mystery_progress p
        WHERE p.user_id = ? AND p.episode_id = ? AND p.clear_token = ? AND p.reward_gold > 0`)
        .bind(crypto.randomUUID(), `예굼탐정단 EP.${episodeId.slice(2)} 첫 해결`, `mystery:${episodeId}:first-clear:${user.id}`, user.id, episodeId, token),
    );
  }
  const results = await db.batch(statements);
  if (!results[0]!.meta.changes) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new MysteryError(403, 'CANNOT_PLAY', '활성 플레이어만 조사할 수 있어요.');
    throw staleRevision();
  }
  return { view: viewFor(next, episodeId), revision, outcome, ...await completion(next) };
}

/** Saves the scene in view and play time without judging anything (a timed, leaving or manual save). */
export async function keepMystery(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<MysteryWriteResponse> {
  const row = await currentRun(db, user, input), episodeId = row.episode_id;
  const requestId = input.requestId;
  if (requestId !== undefined && !requestIdValid(requestId)) throw new MysteryError(400, 'INVALID_REQUEST', '요청 번호가 올바르지 않아요.');
  if (requestId && requestId === row.last_keep_request_id) return { view: viewFor(runOf(row, user.id, episodeId), episodeId), revision: row.revision };
  if (input.revision !== row.revision) throw staleRevision();
  const stored = runOf(row, user.id, episodeId);
  if (stored.status !== 'playing') return { view: viewFor(stored, episodeId), revision: row.revision };
  const next = { ...bookkeep(stored, row, input, now), updatedAt: now }, revision = row.revision + 1;
  const result = await db.prepare(`UPDATE mystery_runs SET state_json = ?, revision = ?, updated_at = ?, last_keep_request_id = ? WHERE user_id = ? AND run_id = ? AND revision = ? AND ${ACTIVE_PLAYER}`)
    .bind(JSON.stringify(next), revision, new Date(now).toISOString(), requestId ?? null, user.id, row.run_id, row.revision, user.id).run();
  if (!result.meta.changes) {
    const latest = requestId && await currentRun(db, user, input);
    if (latest && latest.last_keep_request_id === requestId) return { view: viewFor(runOf(latest, user.id, episodeId), episodeId), revision: latest.revision };
    throw staleRevision();
  }
  return { view: viewFor(next, episodeId), revision };
}
