import { FREETHROW_RULES, PLAY_RULES, freeThrowDeadline, freeThrowSlot, playClosed, rulesFrom, scoreCounts } from '../shared/balance';
import { cleanShots, replayShots } from '../shared/freethrow-physics';
import type {
  FreeThrowBoardEntry, FreeThrowFinishResponse, FreeThrowSet, FreeThrowShotRecord, FreeThrowState, FreeThrowSummary,
} from '../shared/types';
import { kstDate, weekStart } from './rules';
import { checkOfficialStart } from './official-start';
import { soloWindow, soloSlotStart, type SoloWindow, type SoloWindows } from './solo-hours';
import { coversPlay } from './solo-pace';
export { cleanShots };

// An official set is thrown on the device for 30 seconds and recorded in one
// request once its last ball lands (docs/plan-freethrow.md §3). Starting uses
// the slot's chance; a set that is never recorded (the player left) ends
// unfinished at its deadline.

interface Actor { id: string; role: 'player' | 'admin' }
interface SetRow {
  id: string; request_id: string; slot: number; date: string; deadline_ms: number | null; engine: number; shots: number; made: number;
  points: number; gold: number; inputs_json: string | null; results_json: string | null; finish_token: string | null; created_at: string; finished_at: string | null;
}
interface BoardRow { username: string; slot: number; made: number }

export class FreeThrowError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const requestIdValid = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
const setIdValid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const { engine, fixedEngine } = FREETHROW_RULES;
const completedRow = (row: SetRow) => row.finished_at !== null;
const deadlineOf = (row: SetRow) => row.deadline_ms ?? freeThrowDeadline(row.slot);
const SET_COLUMNS = 'id, request_id, slot, date, deadline_ms, engine, shots, made, points, gold, inputs_json, results_json, finish_token, created_at, finished_at';

/** The player's set in this window, or the most recent one still in
 * grace. Keep any deadline promised when the player started. */
async function recentSet(db: D1Database, user: Actor, window: SoloWindow, now: number) {
  const rows = (await db.prepare(`SELECT ${SET_COLUMNS} FROM freethrow_sets WHERE user_id = ?1 AND slot = ?2
    UNION ALL SELECT ${SET_COLUMNS} FROM freethrow_sets
      WHERE user_id = ?1 AND slot != ?2 AND finished_at IS NULL AND deadline_ms > ?3
    UNION ALL SELECT ${SET_COLUMNS} FROM freethrow_sets
      WHERE user_id = ?1 AND slot = ?4 AND slot != ?2 AND finished_at IS NULL AND deadline_ms IS NULL`)
    .bind(user.id, window.slot, now, freeThrowSlot(now) - 1).all<SetRow>()).results
    // A legacy Worker can still insert a set between migration and deploy.
    .filter(row => row.slot === window.slot || deadlineOf(row) > now);
  const thisSlot = rows.find(row => row.slot === window.slot) ?? null;
  const previous = rows.sort((a, b) => soloSlotStart('freethrow', b.slot) - soloSlotStart('freethrow', a.slot))[0];
  return { current: thisSlot ?? previous ?? null, thisSlot };
}
function summaryOf(user: Actor, set: SetRow | null, window: SoloWindow, now: number): FreeThrowSummary {
  const player = user.role === 'player';
  return {
    available: player && !set,
    played: player && !!set, completed: player && !!set && completedRow(set), made: set && completedRow(set) ? set.made : 0,
    nextSlotAt: window.nextSlotAt, serverNow: now, isAdmin: !player,
  };
}

/** Bootstrap only needs the set in the current window. */
export async function getFreeThrowSummary(db: D1Database, user: Actor, now = Date.now(), windows?: SoloWindows): Promise<FreeThrowSummary> {
  const window = windows?.freethrow ?? soloWindow('freethrow', now);
  const set = user.role === 'player' ? await db.prepare(`SELECT ${SET_COLUMNS} FROM freethrow_sets WHERE user_id = ? AND slot = ?`)
    .bind(user.id, window.slot).first<SetRow>() : null;
  return summaryOf(user, set, window, now);
}

function setView(row: SetRow, now: number): FreeThrowSet {
  return {
    id: row.id, requestId: row.request_id, slot: row.slot, slotStart: soloSlotStart('freethrow', row.slot), deadline: deadlineOf(row),
    engine: row.engine, made: row.made, shots: row.results_json ? JSON.parse(row.results_json) as FreeThrowShotRecord[] : [],
    completed: completedRow(row), finished: completedRow(row) || now >= deadlineOf(row), points: row.points, gold: row.gold,
  };
}

export async function getFreeThrowState(db: D1Database, user: Actor, now = Date.now()): Promise<FreeThrowState> {
  const window = soloWindow('freethrow', now), date = kstDate(new Date(now));
  const [sets, board] = await Promise.all([
    user.role === 'player' ? recentSet(db, user, window, now) : Promise.resolve({ current: null, thisSlot: null }),
    db.prepare(`SELECT u.username, s.slot, s.made FROM freethrow_sets s JOIN users u ON u.id = s.user_id
      WHERE s.date = ? AND s.finished_at IS NOT NULL AND u.role = 'player' AND u.active = 1 ORDER BY u.username`).bind(date).all<BoardRow>(),
  ]);
  const today = board.results.map<FreeThrowBoardEntry>(row => ({ username: row.username, slot: row.slot, slotStart: soloSlotStart('freethrow', row.slot), made: row.made, completed: true }))
    .sort((a, b) => a.slotStart - b.slotStart);
  return { ...summaryOf(user, sets.thisSlot, window, now), date, slot: window.slot, slotStart: window.slotStart, hours: window.hours, current: sets.current ? setView(sets.current, now) : null, today };
}

export async function startFreeThrowSet(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<FreeThrowState> {
  if (user.role !== 'player') throw new FreeThrowError(403, 'CANNOT_PLAY', '플레이어만 공식 도전을 할 수 있어요. 연습 모드는 누구나 던질 수 있어요.');
  checkOfficialStart(input, user.id, engine, FreeThrowError);
  if (!requestIdValid(input.requestId)) throw new FreeThrowError(400, 'INVALID_SET', '요청 번호가 올바르지 않아요.');
  const prior = () => db.prepare('SELECT slot FROM freethrow_sets WHERE user_id = ? AND request_id = ?').bind(user.id, input.requestId).first<{ slot: number }>();
  // A retried start returns the same set; it never opens a second one.
  if (await prior()) return getFreeThrowState(db, user, now);
  const { slot, nextSlotAt } = soloWindow('freethrow', now);
  if (input.expectedSlot !== undefined && input.expectedSlot !== slot) throw new FreeThrowError(409, 'SLOT_CHANGED', '도전 시간이 바뀌었어요. 새 기록을 확인해 주세요.');
  if (playClosed(now)) throw new FreeThrowError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  // An old tab would show a stationary basket for a new moving-hoop set.
  if (input.expectedEngine !== engine) throw new FreeThrowError(409, 'ENGINE_CHANGED', '자유투가 업데이트됐어요. 도전 기회는 그대로예요. 새로고침 후 시작해 주세요.');
  // UNIQUE(user_id, slot) settles concurrent starts.
  await db.prepare(`INSERT OR IGNORE INTO freethrow_sets (id, user_id, request_id, slot, date, engine, created_at, deadline_ms)
    SELECT ?, u.id, ?, ?, ?, ?, ?, ? FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1`)
    .bind(crypto.randomUUID(), input.requestId, slot, kstDate(new Date(now)), engine, new Date(now).toISOString(), nextSlotAt + FREETHROW_RULES.graceMs, user.id).run();
  if (!(await prior())) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new FreeThrowError(403, 'CANNOT_PLAY', '활성 플레이어만 공식 도전을 할 수 있어요.');
    throw new FreeThrowError(409, 'SET_USED', '이번 시간의 공식 도전은 이미 시작했어요. 다음 세트를 기다려 주세요.');
  }
  return getFreeThrowState(db, user, now);
}

/** Records the set by replaying each swipe at its release time. */
export async function finishFreeThrowSet(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<FreeThrowFinishResponse> {
  if (user.role !== 'player') throw new FreeThrowError(403, 'CANNOT_PLAY', '플레이어만 공식 도전을 할 수 있어요.');
  if (!setIdValid(input.setId)) throw new FreeThrowError(400, 'INVALID_SET', '세트 번호가 올바르지 않아요.');
  const shots = cleanShots(input.shots);
  if (typeof shots === 'string') throw new FreeThrowError(400, 'INVALID_SET', shots);
  const setId = input.setId, inputsJson = JSON.stringify(shots);
  const read = () => db.prepare(`SELECT ${SET_COLUMNS} FROM freethrow_sets WHERE id = ? AND user_id = ?`).bind(setId, user.id).first<SetRow>();
  const set = await read();
  if (!set) throw new FreeThrowError(404, 'SET_NOT_FOUND', '이 세트를 찾을 수 없어요. 화면을 새로고침해 주세요.');
  const respond = async (row: SetRow, replayed: boolean): Promise<FreeThrowFinishResponse> => ({ ...await getFreeThrowState(db, user, now), set: setView(row, now), replayed });
  if (completedRow(set)) {
    // A retry of a recorded set (lost response) returns it; a different one is refused.
    if (set.inputs_json === inputsJson) return respond(set, true);
    throw new FreeThrowError(409, 'SET_CONFLICT', '이 세트는 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  }
  // Engine 3 differs only in how far a throw leans, and replayShots still knows how.
  if (set.engine < fixedEngine || set.engine > engine) throw new FreeThrowError(409, 'ENGINE_CHANGED', '게임이 업데이트됐어요. 이 세트는 마감됐어요.');
  const deadline = deadlineOf(set);
  if (now >= deadline) throw new FreeThrowError(409, 'SET_CLOSED', '이 세트의 시간이 끝나서 미완료로 기록됐어요.');
  // The last ball cannot leave the hand later than the time since the set started.
  if (!coversPlay(set.created_at, now, shots.at(-1)?.t ?? 0)) throw new FreeThrowError(400, 'INVALID_SET', '던진 시간이 올바르지 않아요.');
  const results = replayShots(shots, set.slot, set.engine);
  const made = results.filter(result => result.made).length;
  const { goalScore, goalGold } = rulesFrom(FREETHROW_RULES, set.created_at);
  const points = scoreCounts(set.date, now) ? made * goalScore : 0, gold = made * goalGold;
  const date = new Date(now), finishedIso = date.toISOString(), token = crypto.randomUUID();
  const writes: D1PreparedStatement[] = [db.prepare(`UPDATE freethrow_sets SET shots = ?, made = ?, points = ?, gold = ?, inputs_json = ?, results_json = ?, finish_token = ?, finished_at = ?
    WHERE id = ? AND user_id = ? AND finished_at IS NULL AND engine = ? AND ? < ?
      AND EXISTS (SELECT 1 FROM users WHERE id = freethrow_sets.user_id AND role = 'player' AND active = 1)`)
    .bind(shots.length, made, points, gold, inputsJson, JSON.stringify(results), token, finishedIso, setId, user.id, set.engine, now, deadline)];
  // Ledger rows are written only when this request recorded the set.
  const reason = set.engine === fixedEngine ? '자유투 대결 골' : '자유투 익스트림 골';
  for (const [currency, amount] of [['score', points], ['gold', gold]] as const) {
    if (amount) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
      SELECT ?, s.user_id, ?, ?, ?, ?, s.finished_at, ? FROM freethrow_sets s WHERE s.id = ? AND s.finish_token = ?`)
      .bind(crypto.randomUUID(), currency, amount, reason, `freethrow:set:${setId}:${currency}`, currency === 'score' ? weekStart(date) : null, setId, token));
  }
  await db.batch(writes);
  const saved = await read();
  if (!saved || !completedRow(saved)) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new FreeThrowError(403, 'CANNOT_PLAY', '활성 플레이어만 공식 도전을 할 수 있어요.');
    throw new FreeThrowError(409, 'SET_CLOSED', '세트 상태가 바뀌었어요. 화면을 새로고침해 주세요.');
  }
  // A concurrent identical request may have won: then this one is a replay.
  if (saved.inputs_json !== inputsJson) throw new FreeThrowError(409, 'SET_CONFLICT', '이 세트는 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  return respond(saved, saved.finish_token !== token);
}
