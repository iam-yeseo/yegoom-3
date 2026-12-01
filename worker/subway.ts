import { PLAY_RULES, SUBWAY_RULES, playClosed, subwayDeadline, subwayGold, subwaySlot, subwaySlotStart } from '../shared/balance';
import { cleanSubwayInputs, simulateRun, subwayCourse, subwayReason } from '../shared/subway-engine';
import type { SubwayBoardEntry, SubwayFinishResponse, SubwayKind, SubwayRun, SubwayState, SubwaySummary } from '../shared/types';
import { kstDate } from './rules';

// A run is driven on the device and recorded in one request once the train
// stands (docs/plan-subway.md §3). Starting uses the hour's chance; a run that
// is never recorded (the player left) ends unfinished at its deadline. The game
// pays gold only, so nothing here touches the weekly score.

interface Actor { id: string; role: 'player' | 'admin' }
interface RunRow {
  id: string; request_id: string; slot: number; engine: number; inputs_json: string | null;
  kind: SubwayKind | null; error_cm: number | null; gold: number; finish_token: string | null; created_at: string; finished_at: string | null;
}
interface BoardRow { username: string; slot: number; kind: SubwayKind; error_cm: number; gold: number }

export class SubwayError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const requestIdValid = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
const runIdValid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const { engine } = SUBWAY_RULES;
const runDay = (slot: number) => kstDate(new Date(subwaySlotStart(slot)));
const completedRow = (row: Pick<RunRow, 'finished_at'>) => row.finished_at !== null;
const finishedAt = (row: Pick<RunRow, 'slot' | 'finished_at'>, now: number) => completedRow(row) || now >= subwayDeadline(row.slot);
const RUN_COLUMNS = 'id, request_id, slot, engine, inputs_json, kind, error_cm, gold, finish_token, created_at, finished_at';

/** This hour's run, or the previous hour's while it can still be recorded. */
async function recentRun(db: D1Database, user: Actor, now: number): Promise<{ current: RunRow | null; thisSlot: RunRow | null }> {
  const slot = subwaySlot(now);
  const rows = (await db.prepare(`SELECT ${RUN_COLUMNS} FROM subway_runs WHERE user_id = ? AND slot >= ? ORDER BY slot DESC`)
    .bind(user.id, slot - 1).all<RunRow>()).results;
  const thisSlot = rows.find(row => row.slot === slot) ?? null;
  const previous = rows.find(row => row.slot === slot - 1 && !finishedAt(row, now)) ?? null;
  return { current: thisSlot ?? previous, thisSlot };
}
function summaryOf(user: Actor, runs: { thisSlot: RunRow | null }, now: number): SubwaySummary {
  const player = user.role === 'player', run = runs.thisSlot, done = !!run && completedRow(run);
  return {
    // The last ten minutes of the day take no new run, like every other game.
    available: player && !run && !playClosed(now),
    played: player && !!run, completed: player && done,
    kind: done ? run.kind : null, errorCm: done ? run.error_cm : null, gold: done ? run.gold : 0,
    nextSlotAt: subwaySlotStart(subwaySlot(now) + 1), serverNow: now, isAdmin: !player,
  };
}

/** Bootstrap reads one indexed range of this player's rows; nothing is written. */
export async function getSubwaySummary(db: D1Database, user: Actor, now = Date.now()): Promise<SubwaySummary> {
  return summaryOf(user, user.role === 'player' ? await recentRun(db, user, now) : { thisSlot: null }, now);
}

function runView(row: RunRow, now: number): SubwayRun {
  return {
    id: row.id, requestId: row.request_id, slot: row.slot, slotStart: subwaySlotStart(row.slot), deadline: subwayDeadline(row.slot),
    engine: row.engine, completed: completedRow(row), finished: finishedAt(row, now), kind: row.kind, errorCm: row.error_cm, gold: row.gold,
  };
}

export async function getSubwayState(db: D1Database, user: Actor, now = Date.now()): Promise<SubwayState> {
  const slot = subwaySlot(now), date = kstDate(new Date(now));
  const [runs, board] = await Promise.all([
    user.role === 'player' ? recentRun(db, user, now) : Promise.resolve({ current: null, thisSlot: null }),
    db.prepare(`SELECT u.username, r.slot, r.kind, r.error_cm, r.gold FROM subway_runs r JOIN users u ON u.id = r.user_id
      WHERE r.date = ? AND r.finished_at IS NOT NULL AND u.role = 'player' AND u.active = 1 ORDER BY r.slot, u.username`).bind(date).all<BoardRow>(),
  ]);
  const today: SubwayBoardEntry[] = board.results.map(row => ({ username: row.username, slot: row.slot, slotStart: subwaySlotStart(row.slot), kind: row.kind, errorCm: row.error_cm, gold: row.gold }));
  return { ...summaryOf(user, runs, now), date, slot, slotStart: subwaySlotStart(slot), current: runs.current ? runView(runs.current, now) : null, today };
}

export async function startSubwayRun(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<SubwayState> {
  if (user.role !== 'player') throw new SubwayError(403, 'CANNOT_PLAY', '플레이어만 열차를 운행할 수 있어요.');
  if (input.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new SubwayError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 새로고침해 주세요.');
  if (!requestIdValid(input.requestId)) throw new SubwayError(400, 'INVALID_RUN', '요청 번호가 올바르지 않아요.');
  const prior = () => db.prepare('SELECT slot FROM subway_runs WHERE user_id = ? AND request_id = ?').bind(user.id, input.requestId).first<{ slot: number }>();
  // A retried start returns the same run; it never opens a second one.
  if (await prior()) return getSubwayState(db, user, now);
  if (input.expectedSlot !== undefined && input.expectedSlot !== subwaySlot(now)) throw new SubwayError(409, 'SLOT_CHANGED', '도전 시간이 바뀌었어요. 새 기록을 확인해 주세요.');
  if (playClosed(now)) throw new SubwayError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  const slot = subwaySlot(now);
  // UNIQUE(user_id, slot) settles concurrent starts.
  await db.prepare(`INSERT OR IGNORE INTO subway_runs (id, user_id, request_id, slot, date, engine, created_at)
    SELECT ?, u.id, ?, ?, ?, ?, ? FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1`)
    .bind(crypto.randomUUID(), input.requestId, slot, runDay(slot), engine, new Date(now).toISOString(), user.id).run();
  if (!(await prior())) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new SubwayError(403, 'CANNOT_PLAY', '활성 플레이어만 열차를 운행할 수 있어요.');
    throw new SubwayError(409, 'RUN_USED', '이번 시간의 열차는 이미 출발했어요. 다음 열차를 기다려 주세요.');
  }
  return getSubwayState(db, user, now);
}

/** Records a run: every brake handle move, simulated again here. */
export async function finishSubwayRun(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<SubwayFinishResponse> {
  if (user.role !== 'player') throw new SubwayError(403, 'CANNOT_PLAY', '플레이어만 열차를 운행할 수 있어요.');
  if (!runIdValid(input.runId)) throw new SubwayError(400, 'INVALID_RUN', '운행 번호가 올바르지 않아요.');
  const runId = input.runId;
  const read = () => db.prepare(`SELECT ${RUN_COLUMNS} FROM subway_runs WHERE id = ? AND user_id = ?`).bind(runId, user.id).first<RunRow>();
  const run = await read();
  if (!run) throw new SubwayError(404, 'RUN_NOT_FOUND', '이 운행을 찾을 수 없어요. 화면을 새로고침해 주세요.');
  const course = subwayCourse(run.slot);
  const inputs = cleanSubwayInputs(input.inputs, course);
  if (!inputs) throw new SubwayError(400, 'INVALID_RUN', '운행 기록이 올바르지 않아요.');
  const inputsJson = JSON.stringify(inputs);
  const respond = async (row: RunRow, replayed: boolean): Promise<SubwayFinishResponse> => ({ ...await getSubwayState(db, user, now), run: runView(row, now), replayed });
  if (completedRow(run)) {
    // A retry of a recorded run (lost response) returns it; a different one is refused.
    if (run.inputs_json === inputsJson) return respond(run, true);
    throw new SubwayError(409, 'RUN_CONFLICT', '이 운행은 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  }
  if (run.engine !== engine) throw new SubwayError(409, 'ENGINE_CHANGED', '게임이 업데이트됐어요. 이 운행은 마감됐어요.');
  const deadline = subwayDeadline(run.slot);
  if (now >= deadline) throw new SubwayError(409, 'RUN_CLOSED', '이 운행의 시간이 끝나서 미완료로 기록됐어요.');
  // One simulation; the browser has already shown the same stop.
  const result = simulateRun(course, inputs);
  const gold = subwayGold(result.kind, result.errorCm);
  const finishedIso = new Date(now).toISOString(), token = crypto.randomUUID();
  await db.batch([
    db.prepare(`UPDATE subway_runs SET inputs_json = ?, kind = ?, error_cm = ?, ticks = ?, gold = ?, finish_token = ?, finished_at = ?
      WHERE id = ? AND user_id = ? AND finished_at IS NULL AND engine = ? AND ? < ?
        AND EXISTS (SELECT 1 FROM users WHERE id = subway_runs.user_id AND role = 'player' AND active = 1)`)
      .bind(inputsJson, result.kind, result.errorCm, result.ticks, gold, token, finishedIso, runId, user.id, engine, now, deadline),
    // The ledger row is written only when this request recorded the run.
    db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
      SELECT ?, r.user_id, 'gold', r.gold, ?, ?, r.finished_at, NULL FROM subway_runs r WHERE r.id = ? AND r.finish_token = ?`)
      .bind(crypto.randomUUID(), subwayReason(result.kind, result.errorCm), `subway:run:${runId}:gold`, runId, token),
  ]);
  const saved = await read();
  if (!saved || !completedRow(saved)) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new SubwayError(403, 'CANNOT_PLAY', '활성 플레이어만 열차를 운행할 수 있어요.');
    throw new SubwayError(409, 'RUN_CLOSED', '운행 상태가 바뀌었어요. 화면을 새로고침해 주세요.');
  }
  // A concurrent identical request may have won: then this one is a replay.
  if (saved.inputs_json !== inputsJson) throw new SubwayError(409, 'RUN_CONFLICT', '이 운행은 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  return respond(saved, saved.finish_token !== token);
}
