import { cleanOlympic, judgeOlympic, olympicSeed, type OlympicDetail } from '../shared/olympics/judge';
import {
  HALF_NAME, MEDAL_NAME, OLYMPICS, OLYMPIC_END, OLYMPIC_LAST_DATE, OLYMPIC_SPORTS, OLYMPIC_START, OLYMPIC_TAGS, OLYMPIC_TAG_PAYMENT, RESUMABLE, SPORT_NAME,
  ceremoniesDue, ceremonyAt, isOlympicDate, isOlympicHalf, isOlympicSport, olympicMoment, type OlympicHalf, type OlympicSport,
} from '../shared/olympics/rules';
import { dayMedals, finalsOf, standingsOf, type RankableAttempt } from '../shared/olympics/standings';
import type {
  OlympicAttempt, OlympicDayResult, OlympicEntry, OlympicFinal, OlympicFinishResponse, OlympicRow, OlympicStartResponse, OlympicsState, OlympicsSummary,
} from '../shared/olympics/types';
import { notify } from './notifications';
import { checkOfficialStart } from './official-start';
import { coversPlay } from './solo-pace';

// 제1회 예굼 올림픽 (docs/plan-olympics.md). A game is played on the device and
// played again here from its inputs with the same engine. Starting uses the
// session's chance. Medals are given once, at 22:00, from what was recorded by
// then; until then only who has played is told, never what they scored.

interface Actor { id: string; role: 'player' | 'admin' }
interface AttemptRow {
  id: string; user_id: string; request_id: string; date: string; half: OlympicHalf; sport: OlympicSport; engine: number; inputs_json: string;
  detail_json: string | null; score: number | null; tie: number | null; finish_token: string | null; created_at: string; finished_at: string | null;
}
interface MedalRow { date: string; sport: OlympicSport; user_id: string; place: number; points: number; gold: number }
interface FinalRow { user_id: string; place: number; points: number; golds: number; silvers: number; bronzes: number; gold: number; tag: string | null }

export class OlympicsError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const requestIdValid = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
const attemptIdValid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const COLUMNS = 'id, user_id, request_id, date, half, sport, engine, inputs_json, detail_json, score, tie, finish_token, created_at, finished_at';
const ACTIVE_PLAYER = "SELECT id FROM users WHERE role = 'player' AND active = 1 ORDER BY username";

const attemptView = (row: AttemptRow): OlympicAttempt => ({
  id: row.id, requestId: row.request_id, sport: row.sport, half: row.half, date: row.date,
  // A finished game is not played on: its inputs stay on the server.
  inputs: row.finished_at ? [] : JSON.parse(row.inputs_json) as unknown[],
  finished: row.finished_at !== null, finishedAt: row.finished_at,
  detail: row.detail_json ? JSON.parse(row.detail_json) as OlympicDetail : null,
});
/** What I may still play in the session that is on: not started, or left halfway in a sport that waits. */
function leftOf(mine: readonly { sport: OlympicSport; half: OlympicHalf; finished_at: string | null }[], half: OlympicHalf | null): number {
  if (!half) return 0;
  return OLYMPIC_SPORTS.filter(sport => {
    const played = mine.find(row => row.sport === sport && row.half === half);
    return !played || (!played.finished_at && RESUMABLE[sport]);
  }).length;
}
/** The ceremony whose medals are news right now: tonight's, or the last one for a day after the event. */
function newsDate(now: number): string | null {
  const moment = olympicMoment(now);
  if (moment.phase === 'ceremony') return moment.date;
  return moment.phase === 'ended' && now < OLYMPIC_END + OLYMPICS.afterglowMs ? OLYMPIC_LAST_DATE : null;
}
async function tonightOf(db: D1Database, userId: string, now: number): Promise<OlympicsSummary['tonight']> {
  const date = newsDate(now);
  if (!date) return null;
  const row = await db.prepare(`SELECT c.date, COALESCE(SUM(m.place = 1), 0) AS gold, COALESCE(SUM(m.place = 2), 0) AS silver, COALESCE(SUM(m.place = 3), 0) AS bronze, COALESCE(SUM(m.gold), 0) AS reward
    FROM olympic_ceremonies c LEFT JOIN olympic_medals m ON m.date = c.date AND m.user_id = ? WHERE c.date = ? GROUP BY c.date`)
    .bind(userId, date).first<NonNullable<OlympicsSummary['tonight']>>();
  return row ?? null;
}
const readChampions = async (db: D1Database, now: number): Promise<string[]> => (now < OLYMPIC_END ? []
  : (await db.prepare('SELECT user_id FROM olympic_finals WHERE place = 1 ORDER BY user_id').all<{ user_id: string }>()).results.map(row => row.user_id));

/** The home card, for as long as there is one: from the release until a day
 * after the last ceremony. Null means the event has nothing to say here. The
 * caller has already settled what is due (bootstrap reads the gold after it). */
export async function readOlympicsSummary(db: D1Database, user: Actor, now: number): Promise<OlympicsSummary | null> {
  if (now >= OLYMPIC_END + OLYMPICS.afterglowMs) return null;
  const moment = olympicMoment(now), base = { ...moment, serverNow: now, isAdmin: user.role !== 'player' };
  if (now < OLYMPIC_START) return { ...base, left: 0, tonight: null, champions: [] };
  const [mine, tonight, champions] = await Promise.all([
    moment.half ? db.prepare('SELECT sport, half, finished_at FROM olympic_attempts WHERE user_id = ? AND date = ? AND half = ?')
      .bind(user.id, moment.date, moment.half).all<Pick<AttemptRow, 'sport' | 'half' | 'finished_at'>>() : null,
    tonightOf(db, user.id, now), readChampions(db, now),
  ]);
  return { ...base, left: user.role === 'player' ? leftOf(mine?.results ?? [], moment.half) : 0, tonight, champions };
}

export async function getOlympicsState(db: D1Database, user: Actor, now = Date.now()): Promise<OlympicsState> {
  await settleOlympics(db, now);
  const moment = olympicMoment(now);
  const [mine, entries, medals, ceremonies, players, finals, tonight] = await Promise.all([
    moment.date ? db.prepare(`SELECT ${COLUMNS} FROM olympic_attempts WHERE user_id = ? AND date = ?`).bind(user.id, moment.date).all<AttemptRow>() : null,
    moment.date ? db.prepare(`SELECT a.user_id, a.sport, a.half FROM olympic_attempts a JOIN users u ON u.id = a.user_id
      WHERE a.date = ? AND a.finished_at IS NOT NULL AND u.role = 'player' AND u.active = 1`).bind(moment.date).all<Pick<AttemptRow, 'user_id' | 'sport' | 'half'>>() : null,
    db.prepare('SELECT date, sport, user_id, place, points, gold FROM olympic_medals').all<MedalRow>(),
    db.prepare('SELECT date FROM olympic_ceremonies ORDER BY date').all<{ date: string }>(),
    db.prepare(ACTIVE_PLAYER).all<{ id: string }>(),
    now >= OLYMPIC_END ? db.prepare('SELECT user_id, place, points, golds, silvers, bronzes, gold, tag FROM olympic_finals ORDER BY place, user_id').all<FinalRow>() : null,
    tonightOf(db, user.id, now),
  ]);
  const ids = players.results.map(player => player.id), settled = ceremonies.results.map(row => row.date);
  const placed = medals.results.map(row => ({ userId: row.user_id, place: row.place, points: row.points }));
  const today = new Map<string, OlympicEntry>(ids.map(userId => [userId, { userId, am: [], pm: [] }]));
  for (const row of entries?.results ?? []) today.get(row.user_id)?.[row.half].push(row.sport);
  const attempts = mine?.results ?? [];
  return {
    ...moment, serverNow: now, isAdmin: user.role !== 'player', left: user.role === 'player' ? leftOf(attempts, moment.half) : 0,
    tonight, champions: finals?.results.filter(row => row.place === 1).map(row => row.user_id) ?? [],
    mine: attempts.map(attemptView), entries: [...today.values()],
    standings: standingsOf(ids, placed), settled,
    daily: settled.flatMap(date => ids.map(userId => ({ date, userId, points: medals.results.filter(row => row.date === date && row.user_id === userId).reduce((sum, row) => sum + row.points, 0) }))),
    finals: finals?.results.length ? finals.results.map<OlympicFinal>(row => ({ userId: row.user_id, place: row.place, points: row.points, gold: row.golds, silver: row.silvers, bronze: row.bronzes, reward: row.gold, tag: row.tag })) : null,
  };
}

/** Everyone's records of a day, once its medals are out. */
export async function getOlympicDay(db: D1Database, date: unknown, now = Date.now()): Promise<OlympicDayResult> {
  if (!isOlympicDate(date)) throw new OlympicsError(400, 'INVALID_DATE', '올림픽 날짜를 확인해 주세요.');
  await settleOlympics(db, now);
  if (!await db.prepare('SELECT 1 FROM olympic_ceremonies WHERE date = ?').bind(date).first()) throw new OlympicsError(409, 'NOT_SETTLED', '이날 결과는 밤 10시 시상 때 열려요.');
  const rows = (await db.prepare('SELECT sport, user_id, place, points, gold, half, detail_json FROM olympic_medals WHERE date = ? ORDER BY place, user_id')
    .bind(date).all<MedalRow & { half: OlympicHalf; detail_json: string }>()).results;
  return { date, sports: OLYMPIC_SPORTS.map(sport => ({ sport, rows: rows.filter(row => row.sport === sport)
    .map<OlympicRow>(row => ({ userId: row.user_id, place: row.place, points: row.points, gold: row.gold, half: row.half, detail: JSON.parse(row.detail_json) as OlympicDetail })) })) };
}

export async function startOlympicGame(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<OlympicStartResponse> {
  if (user.role !== 'player') throw new OlympicsError(403, 'CANNOT_PLAY', '플레이어만 올림픽에 참가할 수 있어요. 연습은 누구나 할 수 있어요.');
  checkOfficialStart(input, user.id, OLYMPICS.engine, OlympicsError);
  if (!requestIdValid(input.requestId) || !isOlympicSport(input.sport)) throw new OlympicsError(400, 'INVALID_GAME', '시작할 종목을 확인해 주세요.');
  const requestId = input.requestId, sport = input.sport;
  const prior = () => db.prepare(`SELECT ${COLUMNS} FROM olympic_attempts WHERE user_id = ? AND request_id = ?`).bind(user.id, requestId).first<AttemptRow>();
  const respond = async (row: AttemptRow): Promise<OlympicStartResponse> => ({ state: await getOlympicsState(db, user, now), attempt: attemptView(row) });
  // A retried start returns the same game; it never opens a second one.
  const known = await prior();
  if (known) return respond(known);
  const moment = olympicMoment(now);
  if (moment.phase !== 'play') throw new OlympicsError(409, 'SESSION_CLOSED', moment.phase === 'before' ? '올림픽은 1월 4일 0시에 시작해요.' : moment.phase === 'ended' ? '제1회 예굼 올림픽이 끝났어요.' : '오늘 경기는 밤 10시에 끝났어요. 자정에 다시 열려요.');
  if ((input.date !== undefined && input.date !== moment.date) || (input.half !== undefined && (!isOlympicHalf(input.half) || input.half !== moment.half))) {
    throw new OlympicsError(409, 'SESSION_CHANGED', '경기 시간이 바뀌었어요. 기회는 그대로예요. 다시 시작해 주세요.');
  }
  // UNIQUE(user_id, date, sport, half) settles concurrent starts.
  await db.prepare(`INSERT OR IGNORE INTO olympic_attempts (id, user_id, request_id, date, half, sport, engine, created_at)
    SELECT ?, u.id, ?, ?, ?, ?, ?, ? FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1`)
    .bind(crypto.randomUUID(), requestId, moment.date, moment.half, sport, OLYMPICS.engine, new Date(now).toISOString(), user.id).run();
  const created = await prior();
  if (!created) throw new OlympicsError(409, 'GAME_USED', `${HALF_NAME[moment.half!]} ${SPORT_NAME[sport]} 기회는 이미 썼어요. 화면을 새로고침해 주세요.`);
  return respond(created);
}

async function openAttempt(db: D1Database, user: Actor, input: Record<string, unknown>, now: number) {
  if (user.role !== 'player') throw new OlympicsError(403, 'CANNOT_PLAY', '플레이어만 올림픽에 참가할 수 있어요.');
  if (!attemptIdValid(input.attemptId)) throw new OlympicsError(400, 'INVALID_GAME', '경기 번호가 올바르지 않아요.');
  const attemptId = input.attemptId;
  const read = () => db.prepare(`SELECT ${COLUMNS} FROM olympic_attempts WHERE id = ? AND user_id = ?`).bind(attemptId, user.id).first<AttemptRow>();
  const row = await read();
  if (!row) throw new OlympicsError(404, 'GAME_NOT_FOUND', '이 경기를 찾을 수 없어요. 화면을 새로고침해 주세요.');
  if (row.engine !== OLYMPICS.engine) throw new OlympicsError(409, 'ENGINE_CHANGED', '게임이 업데이트됐어요. 화면을 새로고침해 주세요.');
  const inputs = cleanOlympic(row.sport, input.inputs);
  if (typeof inputs === 'string') throw new OlympicsError(400, 'INVALID_GAME', inputs);
  return { row, inputs, json: JSON.stringify(inputs), read, closed: now >= ceremonyAt(row.date) };
}
/** Shots already told to the server cannot be taken again. */
const extendsSaved = (saved: string, inputs: readonly unknown[]): boolean => {
  const before = JSON.parse(saved) as unknown[];
  return before.length <= inputs.length && before.every((entry, index) => JSON.stringify(entry) === JSON.stringify(inputs[index]));
};
/** A record written after its evening's medals were given would never count. */
const STILL_OPEN = 'finished_at IS NULL AND NOT EXISTS (SELECT 1 FROM olympic_ceremonies c WHERE c.date = olympic_attempts.date)';

/** Keeps a resumable game as it stands after every shot. It is only judged once,
 * when it is finished: playing it all again after each shot would add up. */
export async function saveOlympicGame(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<{ saved: number }> {
  const { row, inputs, json, closed } = await openAttempt(db, user, input, now);
  if (!RESUMABLE[row.sport]) throw new OlympicsError(400, 'NOT_RESUMABLE', '이 종목은 이어서 할 수 없어요.');
  if (row.finished_at) throw new OlympicsError(409, 'GAME_FINISHED', '이미 기록한 경기예요. 화면을 새로고침해 주세요.');
  if (closed) throw new OlympicsError(409, 'GAME_CLOSED', '밤 10시가 지나서 이 경기는 기록되지 않아요.');
  if (!extendsSaved(row.inputs_json, inputs)) throw new OlympicsError(409, 'GAME_CONFLICT', '다른 화면에서 이어 한 경기예요. 화면을 새로고침해 주세요.');
  await db.prepare(`UPDATE olympic_attempts SET inputs_json = ? WHERE id = ? AND user_id = ? AND json_array_length(inputs_json) < ? AND ${STILL_OPEN}`)
    .bind(json, row.id, user.id, inputs.length).run();
  return { saved: inputs.length };
}

/** Records the game by playing its inputs again. */
export async function finishOlympicGame(db: D1Database, user: Actor, input: Record<string, unknown>, now = Date.now()): Promise<OlympicFinishResponse> {
  const { row, inputs, json, read, closed } = await openAttempt(db, user, input, now);
  const respond = async (saved: AttemptRow, replayed: boolean): Promise<OlympicFinishResponse> => ({ state: await getOlympicsState(db, user, now), attempt: attemptView(saved), replayed });
  if (row.finished_at) {
    // A retry of a recorded game (lost response) returns it; a different one is refused.
    if (row.inputs_json === json) return respond(row, true);
    throw new OlympicsError(409, 'GAME_CONFLICT', '이 경기는 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  }
  if (closed) throw new OlympicsError(409, 'GAME_CLOSED', '밤 10시가 지나서 이 경기는 기록되지 않아요.');
  if (!extendsSaved(row.inputs_json, inputs)) throw new OlympicsError(409, 'GAME_CONFLICT', '다른 화면에서 이어 한 경기예요. 화면을 새로고침해 주세요.');
  const result = judgeOlympic(row.sport, inputs, olympicSeed(row.sport, row.date, row.half, row.id));
  if (typeof result === 'string') throw new OlympicsError(400, 'INVALID_GAME', result);
  if (RESUMABLE[row.sport] && !result.complete) throw new OlympicsError(400, 'NOT_FINISHED', '끝까지 해야 기록할 수 있어요.');
  if (!coversPlay(row.created_at, now, result.playedMs)) throw new OlympicsError(400, 'INVALID_GAME', '경기 시간이 올바르지 않아요.');
  const token = crypto.randomUUID();
  await db.prepare(`UPDATE olympic_attempts SET inputs_json = ?, detail_json = ?, score = ?, tie = ?, finish_token = ?, finished_at = ?
    WHERE id = ? AND user_id = ? AND ${STILL_OPEN} AND EXISTS (SELECT 1 FROM users WHERE id = olympic_attempts.user_id AND role = 'player' AND active = 1)`)
    .bind(json, JSON.stringify(result.detail), result.rank?.score ?? null, result.rank?.tie ?? null, token, new Date(now).toISOString(), row.id, user.id).run();
  const saved = await read();
  if (!saved?.finished_at) throw new OlympicsError(409, 'GAME_CLOSED', '시상이 시작돼서 이 경기는 기록되지 않았어요.');
  // A concurrent identical request may have won: then this one is a replay.
  if (saved.inputs_json !== json) throw new OlympicsError(409, 'GAME_CONFLICT', '이 경기는 이미 다르게 기록됐어요. 화면을 새로고침해 주세요.');
  return respond(saved, saved.finish_token !== token);
}

/** A batch that lost the race for the day: its plain INSERT hit the primary key, so D1 rolled all of it back. */
/** A game finished between reading the records and giving the medals: the count in the claim no longer matches, and D1 rolled all of it back. */
const lateRecord = (error: unknown) => error instanceof Error && /NOT NULL constraint failed: olympic_ceremonies\.settled_at/.test(error.message);
const lostRace = (error: unknown) => error instanceof Error && /UNIQUE constraint failed: olympic_ceremonies\.date/.test(error.message);
const OPEN_REFERENCE = `notification:olympics:${OLYMPICS.edition}:open`;

/** Announces the opening, and gives every evening's medals that are due and not
 * given yet, oldest first. The last evening also closes the event with the
 * final places. One indexed read when there is nothing to do. */
export async function settleOlympics(db: D1Database, now: number): Promise<void> {
  if (now < OLYMPIC_START) return;
  const createdAt = new Date(now).toISOString();
  const due = ceremoniesDue(now);
  const [known, opened] = await Promise.all([
    db.prepare('SELECT date FROM olympic_ceremonies').all<{ date: string }>(),
    // The bell keeps a month; long after the opening there is nothing to announce again.
    now < OLYMPIC_END ? db.prepare('SELECT 1 FROM notifications WHERE reference = ?').bind(OPEN_REFERENCE).first() : true,
  ]);
  if (!opened) await notify(db, { kind: 'game', audience: 'all', payload: { kind: 'olympics', event: 'open' }, reference: OPEN_REFERENCE, createdAt }).run();
  const settled = new Set(known.results.map(row => row.date));
  for (const date of due) if (!settled.has(date)) await settleDay(db, date, createdAt);
}
const RECORDS = `FROM olympic_attempts a JOIN users u ON u.id = a.user_id
  WHERE a.date = ? AND a.finished_at IS NOT NULL AND a.score IS NOT NULL AND u.role = 'player' AND u.active = 1`;
async function settleDay(db: D1Database, date: string, createdAt: string, tries = 3): Promise<void> {
  const [records, players, earlier] = await Promise.all([
    db.prepare(`SELECT a.user_id, a.sport, a.half, a.score, a.tie, a.detail_json ${RECORDS}`)
      .bind(date).all<{ user_id: string; sport: OlympicSport; half: OlympicHalf; score: number; tie: number; detail_json: string }>(),
    db.prepare(ACTIVE_PLAYER).all<{ id: string }>(),
    date === OLYMPIC_LAST_DATE ? db.prepare('SELECT date, sport, user_id, place, points, gold FROM olympic_medals').all<MedalRow>() : null,
  ]);
  const ids = players.results.map(player => player.id);
  const medals = dayMedals(records.results.map<RankableAttempt>(row => ({ userId: row.user_id, sport: row.sport, half: row.half, score: row.score, tie: row.tie, detail: JSON.parse(row.detail_json) as OlympicDetail })));
  const writes: D1PreparedStatement[] = [
    // First on purpose: the whole evening commits under one claim, and only for the records read above.
    db.prepare(`INSERT INTO olympic_ceremonies (date, settled_at) VALUES (?, CASE WHEN (SELECT COUNT(*) ${RECORDS}) = ? THEN ? END)`)
      .bind(date, date, records.results.length, createdAt),
  ];
  const pay = (userId: string, amount: number, reason: string, reference: string) => db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    VALUES (?, ?, 'gold', ?, ?, ?, ?)`).bind(crypto.randomUUID(), userId, amount, reason, reference, createdAt);
  for (const medal of medals) {
    writes.push(db.prepare('INSERT INTO olympic_medals (date, sport, user_id, place, points, gold, half, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(date, medal.sport, medal.userId, medal.place, medal.points, medal.gold, medal.half, JSON.stringify(medal.detail)));
    if (medal.gold) writes.push(pay(medal.userId, medal.gold, `올림픽 ${SPORT_NAME[medal.sport]} ${MEDAL_NAME[medal.place - 1] ?? `${medal.place}등`}`, `olympics:medal:${date}:${medal.sport}:${medal.userId}`));
  }
  for (const userId of ids) {
    const mine = medals.filter(medal => medal.userId === userId), count = (place: number) => mine.filter(medal => medal.place === place).length;
    writes.push(notify(db, { kind: 'game', audience: 'user', userId, reference: `notification:olympics:${date}:${userId}`, createdAt,
      payload: { kind: 'olympics', event: 'ceremony', date, medals: [count(1), count(2), count(3)], gold: mine.reduce((sum, medal) => sum + medal.gold, 0) } }));
  }
  if (earlier) {
    const finals = finalsOf(ids, [...earlier.results.map(row => ({ userId: row.user_id, place: row.place, points: row.points })), ...medals]);
    const champions = finals.filter(final => final.place === 1).map(final => final.userId);
    for (const final of finals) {
      writes.push(db.prepare('INSERT INTO olympic_finals (user_id, place, points, golds, silvers, bronzes, gold, tag, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(final.userId, final.place, final.points, final.gold, final.silver, final.bronze, final.reward, final.tag, createdAt));
      if (final.reward) writes.push(pay(final.userId, final.reward, `${OLYMPICS.title} 최종 ${final.place}위`, `olympics:final:${OLYMPICS.edition}:${final.userId}`));
      const tag = OLYMPIC_TAGS[final.place - 1];
      if (tag) {
        // The date is not a day, so this row never counts toward the daily draws.
        writes.push(db.prepare(`INSERT OR IGNORE INTO nickname_tags (id, user_id, request_id, grade, text, equipped, date, created_at, payment) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`)
          .bind(crypto.randomUUID(), final.userId, `olympics-${OLYMPICS.edition}-${final.userId}`, tag.grade, tag.text, `olympics-${OLYMPICS.edition}`, createdAt, OLYMPIC_TAG_PAYMENT),
        notify(db, { kind: 'game', audience: 'user', userId: final.userId, reference: `notification:olympics:tag:${OLYMPICS.edition}:${final.userId}`, createdAt,
          payload: { kind: 'olympics', event: 'tag', text: tag.text } }));
      }
    }
    for (const userId of champions.length ? ids : []) {
      const final = finals.find(entry => entry.userId === userId);
      writes.push(notify(db, { kind: 'game', audience: 'user', userId, reference: `notification:olympics:final:${OLYMPICS.edition}:${userId}`, createdAt,
        payload: { kind: 'olympics', event: 'final', champions, place: final?.place ?? null, gold: final?.reward ?? 0 } }));
    }
  }
  try { await db.batch(writes); }
  catch (error) {
    if (lateRecord(error) && tries > 1) return settleDay(db, date, createdAt, tries - 1);
    if (!lostRace(error)) throw error;
  }
}
