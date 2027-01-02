import { ARCADE_GAMES, ARCADE_RULES, PLAY_RULES, arcadeDeadline, arcadeSlot, playClosed, rulesFrom, scoreCounts, type ArcadeGame } from '../shared/balance';
import { ARCADE_JUDGES, arcadePoints } from '../shared/arcade-judge';
import type { ArcadeBoardEntry, ArcadeFinishResponse, ArcadeSet, ArcadeState, ArcadeSummary, ArcadeTryRecord } from '../shared/types';
import { kstDate, weekStart } from './rules';
import { soloSlotStart, soloWindow, soloWindows, type SoloWindow, type SoloWindows } from './solo-hours';
import { checkOfficialStart } from './official-start';
import { arcadePlayMs, coversPlay } from './solo-pace';

// Curling and penalty sets follow the free throw (worker/freethrow.ts): a set
// is played on the device and recorded in one request once its last throw or
// kick is done. Starting uses the slot's chance; a set that is never recorded
// (the player left) ends unfinished at its deadline.

interface Actor { id: string; role: 'player' | 'admin' }
interface SetRow {
  id: string; game: ArcadeGame; request_id: string; slot: number; date: string; deadline_ms: number | null; engine: number; tries: number; made: number;
  points: number; gold: number; inputs_json: string | null; results_json: string | null; finish_token: string | null; created_at: string; finished_at: string | null;
}
interface BoardRow { username: string; slot: number; made: number; results_json: string | null; created_at: string }
export class ArcadeError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const requestIdValid = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
const setIdValid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
// Legacy penalty sets ended after five kicks. Use the saved completion
// marker instead of comparing the old count with today's rules.
const completedRow = (row: Pick<SetRow, 'finished_at'>) => row.finished_at !== null;
const deadlineOf = (row: SetRow) => row.deadline_ms ?? arcadeDeadline(row.game, row.slot);
const SET_COLUMNS = 'id, game, request_id, slot, date, deadline_ms, engine, tries, made, points, gold, inputs_json, results_json, finish_token, created_at, finished_at';

/** Lookup by the exact opening and by the deadline promised at start,
 * including the grace period of an earlier schedule. */
async function recentSet(db: D1Database, game: ArcadeGame, user: Actor, window: SoloWindow, now: number) {
  const rows = (await db.prepare(`SELECT ${SET_COLUMNS} FROM arcade_sets WHERE user_id = ?1 AND game = ?2 AND slot = ?3
    UNION ALL SELECT ${SET_COLUMNS} FROM arcade_sets
      WHERE user_id = ?1 AND game = ?2 AND slot != ?3 AND tries = 0 AND deadline_ms > ?4
    UNION ALL SELECT ${SET_COLUMNS} FROM arcade_sets
      WHERE user_id = ?1 AND game = ?2 AND slot = ?5 AND slot != ?3 AND tries = 0 AND deadline_ms IS NULL`)
    .bind(user.id, game, window.slot, now, arcadeSlot(game, now) - 1).all<SetRow>()).results
    // A legacy Worker can still insert a set between migration and deploy.
    .filter(row => row.slot === window.slot || deadlineOf(row) > now);
  const thisSlot = rows.find(row => row.slot === window.slot) ?? null;
  const previous = rows.sort((a, b) => soloSlotStart(game, b.slot) - soloSlotStart(game, a.slot))[0];
  return { current: thisSlot ?? previous ?? null, thisSlot };
}
function summaryOf(user: Actor, set: SetRow | null, window: SoloWindow, now: number): ArcadeSummary {
  const player = user.role === 'player';
  return {
    available: player && !set,
    played: player && !!set, completed: player && !!set && completedRow(set), made: set && completedRow(set) ? set.made : 0,
    nextSlotAt: window.nextSlotAt, serverNow: now, isAdmin: !player,
  };
}
/** One indexed lookup per tile, in a single statement. */
export async function getArcadeSummaries(db: D1Database, user: Actor, now = Date.now(), windows?: SoloWindows): Promise<Record<ArcadeGame, ArcadeSummary>> {
  const schedule = windows ?? soloWindows(now);
  const sql = ARCADE_GAMES.map(() => `SELECT ${SET_COLUMNS} FROM arcade_sets WHERE user_id = ? AND game = ? AND slot = ?`).join(' UNION ALL ');
  const rows = user.role === 'player'
    ? (await db.prepare(sql).bind(...ARCADE_GAMES.flatMap(game => [user.id, game, schedule[game].slot])).all<SetRow>()).results : [];
  return Object.fromEntries(ARCADE_GAMES.map(game =>
    [game, summaryOf(user, rows.find(row => row.game === game) ?? null, schedule[game], now)])) as Record<ArcadeGame, ArcadeSummary>;
}
function setView(row: SetRow, now: number): ArcadeSet {
  return {
    id: row.id, requestId: row.request_id, slot: row.slot, slotStart: soloSlotStart(row.game, row.slot), deadline: deadlineOf(row),
    engine: row.engine, made: row.made, tries: row.results_json ? JSON.parse(row.results_json) as ArcadeTryRecord[] : [],
    completed: completedRow(row), finished: completedRow(row) || now >= deadlineOf(row), points: row.points, gold: row.gold,
  };
}
export async function getArcadeState(db: D1Database, game: ArcadeGame, user: Actor, now = Date.now()): Promise<ArcadeState> {
  const window = soloWindow(game, now), date = kstDate(new Date(now));
  const [sets, board] = await Promise.all([
    user.role === 'player' ? recentSet(db, game, user, window, now) : Promise.resolve({ current: null, thisSlot: null }),
    db.prepare(`SELECT u.username, s.slot, s.made, s.results_json, s.created_at FROM arcade_sets s JOIN users u ON u.id = s.user_id
      WHERE s.game = ? AND s.date = ? AND s.finished_at IS NOT NULL AND u.role = 'player' AND u.active = 1 ORDER BY u.username`).bind(game, date).all<BoardRow>(),
  ]);
  const today = board.results.map<ArcadeBoardEntry>(row => ({ username: row.username, slot: row.slot, slotStart: soloSlotStart(game, row.slot), made: row.made,
    points: arcadePoints(row.results_json ? JSON.parse(row.results_json) as ArcadeTryRecord[] : [], rulesFrom(ARCADE_RULES, row.created_at)[game].score), completed: true }))
    .sort((a, b) => a.slotStart - b.slotStart);
  return { ...summaryOf(user, sets.thisSlot, window, now), game, date, slot: window.slot, slotStart: window.slotStart, hours: window.hours, current: sets.current ? setView(sets.current, now) : null, today };
}

export async function startArcadeSet(db: D1Database, game: ArcadeGame, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<ArcadeState> {
  if (user.role !== 'player') throw new ArcadeError(403, 'CANNOT_PLAY', '플레이어만 공식 도전을 할 수 있어요. 연습 모드는 누구나 할 수 있어요.');
  checkOfficialStart(input, user.id, ARCADE_RULES[game].engine, ArcadeError);
  if (!requestIdValid(input.requestId)) throw new ArcadeError(400, 'INVALID_SET', '요청 번호가 올바르지 않아요.');
  const prior = () => db.prepare('SELECT game FROM arcade_sets WHERE user_id = ? AND request_id = ?').bind(user.id, input.requestId).first<{ game: string }>();
  // A retried start returns the same set; it never opens a second one.
  const before = await prior();
  if (before) {
    if (before.game !== game) throw new ArcadeError(409, 'REQUEST_CONFLICT', '이미 다른 게임에 사용한 요청 번호예요.');
    return getArcadeState(db, game, user, now);
  }
  const { slot, nextSlotAt } = soloWindow(game, now);
  if (input.expectedSlot !== undefined && input.expectedSlot !== slot) throw new ArcadeError(409, 'SLOT_CHANGED', '도전 시간이 바뀌었어요. 새 기록을 확인해 주세요.');
  if (playClosed(now)) throw new ArcadeError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  // UNIQUE(user_id, game, slot) settles concurrent starts.
  await db.prepare(`INSERT OR IGNORE INTO arcade_sets (id, user_id, game, request_id, slot, date, engine, created_at, deadline_ms)
    SELECT ?, u.id, ?, ?, ?, ?, ?, ?, ? FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1`)
    .bind(crypto.randomUUID(), game, input.requestId, slot, kstDate(new Date(now)), ARCADE_RULES[game].engine, new Date(now).toISOString(), nextSlotAt + ARCADE_RULES[game].graceMs, user.id).run();
  if (!(await prior())) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new ArcadeError(403, 'CANNOT_PLAY', '활성 플레이어만 공식 도전을 할 수 있어요.');
    throw new ArcadeError(409, 'SET_USED', '이번 시간의 공식 도전은 이미 시작했어요. 다음 세트를 기다려 주세요.');
  }
  return getArcadeState(db, game, user, now);
}

/** Records a whole set: every throw or kick, judged again here. */
export async function finishArcadeSet(db: D1Database, game: ArcadeGame, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<ArcadeFinishResponse> {
  if (user.role !== 'player') throw new ArcadeError(403, 'CANNOT_PLAY', '플레이어만 공식 도전을 할 수 있어요.');
  const rules = ARCADE_RULES[game], definition = ARCADE_JUDGES[game];
  if (!setIdValid(input.setId)) throw new ArcadeError(400, 'INVALID_SET', '세트 번호가 올바르지 않아요.');
  if (!Array.isArray(input.inputs) || input.inputs.length !== rules.tries) throw new ArcadeError(400, 'INVALID_SET', `${rules.tries}번의 기록이 모두 필요해요.`);
  const inputs = definition.clean(input.inputs);
  if (!inputs) throw new ArcadeError(400, 'INVALID_SET', '기록이 올바르지 않아요.');
  const setId = input.setId, inputsJson = JSON.stringify(inputs);
  const read = () => db.prepare(`SELECT ${SET_COLUMNS} FROM arcade_sets WHERE id = ? AND user_id = ? AND game = ?`).bind(setId, user.id, game).first<SetRow>();
  const set = await read();
  if (!set) throw new ArcadeError(404, 'SET_NOT_FOUND', '이 세트를 찾을 수 없어요. 화면을 새로고침해 주세요.');
  const respond = async (row: SetRow, replayed: boolean): Promise<ArcadeFinishResponse> => ({ ...await getArcadeState(db, game, user, now), set: setView(row, now), replayed });
  if (completedRow(set)) {
    // A retry of a recorded set (lost response) returns it; a different one is refused.
    if (set.inputs_json === inputsJson) return respond(set, true);
    throw new ArcadeError(409, 'SET_CONFLICT', '이 세트는 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  }
  if (set.engine !== rules.engine) throw new ArcadeError(409, 'ENGINE_CHANGED', '게임이 업데이트됐어요. 이 세트는 마감됐어요.');
  const deadline = deadlineOf(set);
  if (now >= deadline) throw new ArcadeError(409, 'SET_CLOSED', '이 세트의 시간이 끝나서 미완료로 기록됐어요.');
  // Every stone and every kick takes its time on screen.
  if (!coversPlay(set.created_at, now, arcadePlayMs(game, rules.tries))) throw new ArcadeError(400, 'INVALID_SET', '기록이 올바르지 않아요.');
  const results = definition.judge(set.slot, inputs);
  const made = results.filter(result => result.made).length;
  // A set belongs to the KST day it was started on; one recorded after that day
  // closed (23:50) pays gold but no score.
  const pay = rulesFrom(ARCADE_RULES, set.created_at)[game];
  const points = scoreCounts(set.date, now) ? arcadePoints(results, pay.score) : 0, gold = made * pay.gold;
  const date = new Date(now), finishedIso = date.toISOString(), token = crypto.randomUUID();
  const writes: D1PreparedStatement[] = [db.prepare(`UPDATE arcade_sets SET tries = ?, made = ?, points = ?, gold = ?, inputs_json = ?, results_json = ?, finish_token = ?, finished_at = ?
    WHERE id = ? AND user_id = ? AND finished_at IS NULL AND tries = 0 AND engine = ? AND ? < ?
      AND EXISTS (SELECT 1 FROM users WHERE id = arcade_sets.user_id AND role = 'player' AND active = 1)`)
    .bind(rules.tries, made, points, gold, inputsJson, JSON.stringify(results), token, finishedIso, setId, user.id, rules.engine, now, deadline)];
  // Ledger rows are written only when this request recorded the set.
  for (const [currency, amount] of [['score', points], ['gold', gold]] as const) {
    if (amount) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
      SELECT ?, s.user_id, ?, ?, ?, ?, s.finished_at, ? FROM arcade_sets s WHERE s.id = ? AND s.finish_token = ?`)
      .bind(crypto.randomUUID(), currency, amount, definition.reason, `${game}:set:${setId}:${currency}`, currency === 'score' ? weekStart(date) : null, setId, token));
  }
  await db.batch(writes);
  const saved = await read();
  if (!saved || !completedRow(saved)) {
    const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
    if (!active) throw new ArcadeError(403, 'CANNOT_PLAY', '활성 플레이어만 공식 도전을 할 수 있어요.');
    throw new ArcadeError(409, 'SET_CLOSED', '세트 상태가 바뀌었어요. 화면을 새로고침해 주세요.');
  }
  // A concurrent identical request may have won: then this one is a replay.
  if (saved.inputs_json !== inputsJson) throw new ArcadeError(409, 'SET_CONFLICT', '이 세트는 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  return respond(saved, saved.finish_token !== token);
}
