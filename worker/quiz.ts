import { restsOn } from '../shared/game-switches';
import { QUIZ_RULES } from '../shared/balance';
import { rulesAt } from '../shared/live';
import {
  isQuizCursor, quizCut, quizHours, quizRulesOf, quizSchedule, quizUntil,
  type QuizCategory, type QuizEntry, type QuizLevel, type QuizMine, type QuizPaper, type QuizResponse, type QuizResult, type QuizSummary,
} from '../shared/quiz';
import { kstDate, weekStart } from './rules';
import { randomInt } from './shop';

interface Actor { id: string; role: 'player' | 'admin' }
export class QuizError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const PAGE = 8;
/** What the round before `?1` left unclaimed (`?2`: whether it passes that on). A skipped round is not there. */
const CARRY = `COALESCE((SELECT CASE WHEN winners = 0 AND ?2 THEN prize + carry ELSE 0 END FROM quiz_rounds
  WHERE id < ?1 AND carry IS NOT NULL AND skipped = 0 ORDER BY id DESC LIMIT 1), 0)`;

/** Draw the day's rounds together, before anybody can see one. Days nobody
 * and no cron looked at are not made up. The compare-and-set on the newest id
 * keeps two requests from mixing their draws. */
async function schedule(db: D1Database, now: Date) {
  const today = kstDate(now), at = now.toISOString();
  if (quizHours(now.getTime()) === 'after') return;
  const last = await db.prepare('SELECT id FROM quiz_rounds ORDER BY id DESC LIMIT 1').first<{ id: string }>();
  if (last && last.id.slice(0, 10) >= today) return;
  // The game starts with its first questions, not with a day of empty rounds.
  if (!last && !await db.prepare('SELECT 1 FROM quiz_questions LIMIT 1').first()) return;
  const rounds = quizSchedule(today, randomInt).filter(round => round.opensAt >= at);
  if (rounds.length) await db.prepare(`INSERT INTO quiz_rounds (id, opens_at, closes_at, prize, score)
    SELECT value->>'id', value->>'opensAt', value->>'closesAt', value->>'prize', value->>'score' FROM json_each(?)
    WHERE (SELECT id FROM quiz_rounds ORDER BY id DESC LIMIT 1) IS ?`)
    .bind(JSON.stringify(rounds), last?.id ?? null).run();
}

/** Open and settle whatever is due, in play order. Cron and visits both call
 * this. Every step is conditional on the row inside the batch, so a retry or
 * a second request changes nothing and only one of them pays. */
export async function advanceQuiz(db: D1Database, now: Date): Promise<void> {
  await schedule(db, now);
  const at = now.toISOString();
  const due = await db.prepare(`SELECT id, opens_at, closes_at, carry IS NULL AS unopened,
      (SELECT opens_at FROM quiz_rounds p WHERE p.id < quiz_rounds.id AND p.skipped = 0 ORDER BY p.id DESC LIMIT 1) AS before_at,
      EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'quiz' AND enabled = 0) AS off
    FROM quiz_rounds WHERE winners IS NULL AND opens_at <= ?1 AND (carry IS NULL OR closes_at <= ?1) ORDER BY opens_at`)
    .bind(at).all<{ id: string; opens_at: string; closes_at: string; unopened: number; before_at: string | null; off: number }>();
  let before = due.results[0]?.before_at ?? null;
  const batch: D1PreparedStatement[] = [];
  for (const { id, opens_at, closes_at, unopened, off } of due.results) {
    if (unopened) {
      if (!off && !restsOn('quiz', id.slice(0, 10)) && at < closes_at) batch.push(
        db.prepare(`UPDATE quiz_questions SET round_id = ?1
          WHERE id = (SELECT id FROM quiz_questions WHERE round_id IS NULL ORDER BY id LIMIT 1)
            AND EXISTS (SELECT 1 FROM quiz_rounds WHERE id = ?1 AND carry IS NULL)`).bind(id),
        db.prepare(`UPDATE quiz_rounds SET carry = ${CARRY}, question_id = (SELECT id FROM quiz_questions WHERE round_id = ?1)
          WHERE id = ?1 AND carry IS NULL AND EXISTS (SELECT 1 FROM quiz_questions WHERE round_id = ?1)`)
          .bind(id, quizRulesOf({ opensAt: before ?? opens_at }).carry ? 1 : 0),
        db.prepare(`INSERT INTO notifications (kind, audience, payload_json, created_at, reference)
          SELECT 'game', 'all', json_object('kind','quiz','event','open','roundId',id,'total',prize + carry,'carry',carry,'score',score,'closesAt',closes_at),
            opens_at, 'notification:quiz:' || id || ':open' FROM quiz_rounds WHERE id = ? AND question_id IS NOT NULL AND winners IS NULL
          ON CONFLICT (reference) DO NOTHING`).bind(id));
      // Switched off, resting today, past its time, or no question to ask.
      batch.push(db.prepare(`UPDATE quiz_rounds SET carry = 0, winners = 0, token = 'skipped', skipped = 1
        WHERE id = ? AND carry IS NULL`).bind(id));
      continue;
    }
    before = opens_at;
    const token = crypto.randomUUID(), { split, shares, dayGold } = quizRulesOf({ opensAt: opens_at });
    const winner = `FROM quiz_rounds r JOIN quiz_questions q ON q.id = r.question_id
      JOIN quiz_entries e ON e.round_id = r.id AND e.answer = q.answer WHERE r.id = ? AND r.token = ?`;
    batch.push(
      db.prepare(`UPDATE quiz_rounds SET token = ?1, winners = (SELECT COUNT(*) FROM quiz_entries e JOIN quiz_questions q ON q.round_id = e.round_id
          WHERE e.round_id = ?2 AND e.answer = q.answer) WHERE id = ?2 AND winners IS NULL`).bind(token, id),
      // Equal shares, or the percents of ?3 to the fastest. Integer division drops what does not divide, and
      // ?4 is the most one player's prizes may add up to in a day. The ledger disallows zero.
      db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
        SELECT reference, user_id, 'gold', gold, '벼락퀴즈대회 정답', reference, closes_at FROM (
          SELECT reference, user_id, closes_at, CASE WHEN ?4 = 0 THEN share ELSE MIN(share, ?4 - COALESCE((SELECT SUM(amount) FROM ledger l
              WHERE l.reference > ?5 AND l.reference < ?5 || '~' AND l.user_id = won.user_id AND l.currency = 'gold'), 0)) END AS gold
          FROM (SELECT 'quiz:' || r.id || ':gold:' || e.user_id AS reference, e.user_id, r.closes_at, CASE WHEN ?3 = '' THEN (r.prize + r.carry) / r.winners
              ELSE (r.prize + r.carry) * COALESCE(json_extract(?3, '$[' || (ROW_NUMBER() OVER (
                ORDER BY julianday(e.answered_at) - julianday(e.started_at), e.answered_at, e.user_id) - 1) || ']'), 0)
                / MAX(1, (SELECT SUM(value) FROM json_each(?3) WHERE key < r.winners)) END AS share
            FROM quiz_rounds r JOIN quiz_questions q ON q.id = r.question_id
            JOIN quiz_entries e ON e.round_id = r.id AND e.answer = q.answer WHERE r.id = ?1 AND r.token = ?2) won)
        WHERE gold > 0`).bind(id, token, split === 'fast' ? JSON.stringify(shares) : '', dayGold, `quiz:${id.slice(0, 10)}`),
      db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
        SELECT 'quiz:' || r.id || ':score:' || e.user_id, e.user_id, 'score', r.score / r.winners, '벼락퀴즈대회 정답',
          'quiz:' || r.id || ':score:' || e.user_id, r.closes_at, ? ${winner} AND r.score >= r.winners`)
        .bind(weekStart(new Date(closes_at)), id, token),
      // The call to come and solve it says nothing once it has closed.
      db.prepare('DELETE FROM notifications WHERE reference = ?').bind(`notification:quiz:${id}:open`),
      db.prepare(`INSERT INTO notifications (kind, audience, user_id, payload_json, created_at, reference)
        SELECT 'game', 'user', e.user_id, json_object('kind','quiz','event','result','roundId',r.id,'answer',q.answer + 1,
            'winners',r.winners,'total',r.prize + r.carry,
            'gold',COALESCE((SELECT amount FROM ledger WHERE reference = 'quiz:' || r.id || ':gold:' || e.user_id), 0)),
          r.closes_at, 'notification:quiz:' || r.id || ':result:' || e.user_id
        FROM quiz_rounds r JOIN quiz_questions q ON q.id = r.question_id JOIN quiz_entries e ON e.round_id = r.id
        WHERE r.id = ? AND r.token = ?`).bind(id, token),
    );
    if (batch.length >= 30) await db.batch(batch.splice(0));
  }
  if (batch.length) await db.batch(batch);
}

interface SummaryRow {
  id: string | null; opens_at: string; closes_at: string; prize: number; carry: number | null; score: number;
  category: QuizCategory; level: QuizLevel; started_at: string | null; answer: number | null;
  players: number; opened: number | null; last_id: string | null; last_at: string | null; next_carry: number | null;
}
function stateOf(row: SummaryRow, now: number): QuizMine {
  if (!row.started_at) return 'new';
  if (row.answer !== null) return 'answered';
  return now < Date.parse(quizUntil(row.started_at, row.closes_at)) ? 'solving' : 'late';
}
/** Home's few numbers: today's rounds, the last result and one row each. Today's
 * oldest unsettled round that has started is the open one, or one to open or
 * settle first: the first look after a missed cron does so before the wallet
 * is read. Drawing a day settles the days before it, so older ones need no
 * search. Only the cron draws the very first day: a game without rounds costs
 * one statement. */
export async function readQuizSummary(db: D1Database, user: Actor, now: Date): Promise<QuizSummary> {
  const day = kstDate(now), at = now.toISOString();
  const load = async () => (await db.prepare(`SELECT r.id, r.opens_at, r.closes_at, r.prize, r.carry, r.score, q.category, q.level, e.started_at, e.answer,
      (SELECT COUNT(*) FROM quiz_entries WHERE round_id = r.id) AS players, d.opened,
      p.id AS last_id, p.opens_at AS last_at, CASE WHEN p.winners = 0 THEN p.prize + p.carry ELSE 0 END AS next_carry
    FROM (SELECT SUM(question_id IS NOT NULL) AS opened, MIN(CASE WHEN winners IS NULL AND opens_at <= ?1 THEN id END) AS current
        FROM quiz_rounds WHERE id BETWEEN ?2 AND ?3) d
      LEFT JOIN quiz_rounds r ON r.id = d.current
      LEFT JOIN quiz_questions q ON q.id = r.question_id
      LEFT JOIN quiz_entries e ON e.round_id = r.id AND e.user_id = ?4
      LEFT JOIN quiz_rounds p ON p.id = (SELECT id FROM quiz_rounds WHERE winners IS NOT NULL AND skipped = 0 ORDER BY id DESC LIMIT 1)`)
    .bind(at, `${day}:0`, `${day}:9`, user.id).first<SummaryRow>())!;
  let row = await load();
  const due = () => row.id !== null && (row.carry === null || row.closes_at <= at);
  // No sum at all: today has no rounds yet.
  if (due() || (row.opened === null && row.last_id)) {
    await advanceQuiz(db, now);
    row = await load();
  }
  const open = row.id === null || due() ? null : { id: row.id, opensAt: row.opens_at, closesAt: row.closes_at, prize: row.prize, carry: row.carry!,
    total: row.prize + row.carry!, score: row.score, category: row.category, level: row.level };
  const mine = !open || user.role !== 'player' ? null : stateOf(row, now.getTime());
  return {
    open,
    mine, solveUntil: mine === 'solving' ? quizUntil(row.started_at!, row.closes_at) : null,
    players: open ? row.players : 0, openedToday: row.opened ?? 0, carry: !open && row.last_at && quizRulesOf({ opensAt: row.last_at }).carry ? row.next_carry ?? 0 : 0, lastId: row.last_id,
  };
}

const closed = () => new QuizError(409, 'QUIZ_CLOSED', '이 문제는 닫혔어요. 결과를 확인해 보세요.');
const late = (now: Date) => new QuizError(409, 'QUIZ_LATE', `${rulesAt(QUIZ_RULES, now.getTime()).solveMs / 1000}초가 지나서 답을 낼 수 없어요.`);
const denied = () => new QuizError(403, 'CANNOT_PLAY', '활성 플레이어만 문제를 풀 수 있어요.');
const roundIdOf = (input: Record<string, unknown>, now: Date): string => {
  if (typeof input.roundId !== 'string' || !input.roundId.startsWith(`${kstDate(now)}:`)) throw closed();
  return input.roundId;
};

/** The server's clock starts the player's seconds, once. Asking again returns the
 * same start, so a lost response or a second device wins no time. */
async function start(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date) {
  if (user.role !== 'player') throw denied();
  const roundId = roundIdOf(input, now), at = now.toISOString();
  const { meta } = await db.prepare(`INSERT INTO quiz_entries (round_id, user_id, started_at)
    SELECT r.id, u.id, ?1 FROM quiz_rounds r JOIN users u ON u.id = ?2 AND u.role = 'player' AND u.active = 1
    WHERE r.id = ?3 AND r.question_id IS NOT NULL AND r.winners IS NULL AND r.opens_at <= ?1 AND ?1 < r.closes_at
    ON CONFLICT (round_id, user_id) DO NOTHING`).bind(at, user.id, roundId).run();
  if (meta.changes) return;
  const state = await db.prepare(`SELECT r.winners, e.started_at, u.active FROM quiz_rounds r LEFT JOIN users u ON u.id = ?1
    LEFT JOIN quiz_entries e ON e.round_id = r.id AND e.user_id = ?1 WHERE r.id = ?2`)
    .bind(user.id, roundId).first<{ winners: number | null; started_at: string | null; active: number | null }>();
  if (state && !state.active) throw denied();
  if (!state || state.winners !== null || !state.started_at) throw closed();
}

/** One answer, sealed. The write itself requires an unsettled round, so an
 * answer can never slip in after the winners were counted. */
async function answer(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date) {
  const choice = input.answer;
  if (user.role !== 'player') throw denied();
  if (typeof choice !== 'number' || !Number.isInteger(choice) || choice < 0 || choice >= QUIZ_RULES.options) {
    throw new QuizError(400, 'INVALID_ANSWER', '보기 다섯 개 중에서 하나를 골라 주세요.');
  }
  const roundId = roundIdOf(input, now), at = now.toISOString();
  // Today's rules: a change of the seconds never lands inside an open question.
  const earliest = new Date(now.getTime() - rulesAt(QUIZ_RULES, now.getTime()).solveMs - QUIZ_RULES.graceMs).toISOString();
  const { meta } = await db.prepare(`UPDATE quiz_entries SET answer = ?1, answered_at = ?2
    WHERE round_id = ?3 AND user_id = ?4 AND answer IS NULL AND started_at >= ?5
      AND EXISTS (SELECT 1 FROM quiz_rounds r WHERE r.id = ?3 AND r.winners IS NULL AND ?2 < r.closes_at)`)
    .bind(choice, at, roundId, user.id, earliest).run();
  if (meta.changes) return;
  const entry = await db.prepare(`SELECT e.answer, r.winners, r.closes_at FROM quiz_entries e JOIN quiz_rounds r ON r.id = e.round_id
    WHERE e.round_id = ? AND e.user_id = ?`).bind(roundId, user.id).first<{ answer: number | null; winners: number | null; closes_at: string }>();
  if (entry && entry.answer === choice) return; // The first try landed and only its response was lost.
  if (entry && entry.answer !== null) throw new QuizError(409, 'ALREADY_ANSWERED', '이미 답을 냈어요. 한 번 낸 답은 바꿀 수 없어요.');
  if (!entry || entry.winners !== null || entry.closes_at <= at) throw closed();
  throw late(now);
}

interface HistoryRow {
  id: string; opens_at: string; closes_at: string; prize: number; carry: number; score: number; winners: number;
  category: QuizCategory; level: QuizLevel; question: string; options_json: string; answer: number; explanation: string;
  user_id: string | null; display_name: string | null; chosen: number | null; started_at: string | null; answered_at: string | null;
  gold: number | null; points: number | null;
}
async function response(db: D1Database, user: Actor, now: Date, before: string | null): Promise<QuizResponse> {
  const summary = await readQuizSummary(db, user, now), at = now.toISOString();
  const [page, solving, tried, wallet] = await db.batch([
    db.prepare(`SELECT r.*, q.category, q.level, q.question, q.options_json, q.answer, q.explanation,
        e.user_id, u.display_name, e.answer AS chosen, e.started_at, e.answered_at, g.amount AS gold, s.amount AS points
      FROM (SELECT id, opens_at, closes_at, prize, carry, score, winners, question_id FROM quiz_rounds
        WHERE winners IS NOT NULL AND skipped = 0 AND id < ? ORDER BY id DESC LIMIT ?) r
      JOIN quiz_questions q ON q.id = r.question_id
      LEFT JOIN quiz_entries e ON e.round_id = r.id LEFT JOIN users u ON u.id = e.user_id
      LEFT JOIN ledger g ON e.answer = q.answer AND g.reference = 'quiz:' || r.id || ':gold:' || e.user_id
      LEFT JOIN ledger s ON e.answer = q.answer AND s.reference = 'quiz:' || r.id || ':score:' || e.user_id
      ORDER BY r.id DESC, e.answer IS NULL, e.answer <> q.answer, julianday(e.answered_at) - julianday(e.started_at), e.user_id`)
      .bind(before ?? '9999', PAGE + 1),
    // Only someone whose seconds have started may read the question.
    db.prepare(`SELECT e.round_id, e.started_at, e.answer, r.closes_at, q.question, q.options_json
      FROM quiz_entries e JOIN quiz_rounds r ON r.id = e.round_id JOIN quiz_questions q ON q.id = r.question_id
      WHERE e.round_id = ? AND e.user_id = ? AND r.winners IS NULL`).bind(summary.open?.id ?? '', user.id),
    db.prepare(`SELECT e.user_id AS userId, u.display_name AS displayName FROM quiz_entries e JOIN users u ON u.id = e.user_id
      WHERE e.round_id = ? ORDER BY e.started_at, e.user_id`).bind(summary.open?.id ?? ''),
    db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(user.id),
  ]);
  const rounds = new Map<string, QuizResult>();
  for (const row of page!.results as unknown as HistoryRow[]) {
    const total = row.prize + row.carry;
    if (!rounds.has(row.id)) rounds.set(row.id, {
      id: row.id, opensAt: row.opens_at, closesAt: row.closes_at, prize: row.prize, carry: row.carry, total, score: row.score,
      category: row.category, level: row.level, question: row.question, options: JSON.parse(row.options_json) as string[],
      answer: row.answer, explanation: row.explanation, winners: row.winners, entries: [],
    });
    if (row.user_id === null) continue;
    const entry: QuizEntry = {
      userId: row.user_id, displayName: row.display_name!, answer: row.chosen, cut: row.chosen === null && quizCut(row.started_at!, row.closes_at),
      // The grace is for the network, not something to show off.
      seconds: row.answered_at ? Math.min(quizRulesOf({ opensAt: row.opens_at }).solveMs / 1000, Math.max(1, Math.round((Date.parse(row.answered_at) - Date.parse(row.started_at!)) / 1000))) : null,
      gold: row.gold ?? 0, points: row.points ?? 0,
    };
    rounds.get(row.id)!.entries.push(entry);
  }
  const history = [...rounds.values()].slice(0, PAGE);
  const mine = solving!.results[0] as { round_id: string; started_at: string; answer: number | null; closes_at: string; question: string; options_json: string } | undefined;
  const paper: QuizPaper | null = mine ? { roundId: mine.round_id, question: mine.question, options: JSON.parse(mine.options_json) as string[],
    startedAt: mine.started_at, until: quizUntil(mine.started_at, mine.closes_at) } : null;
  return {
    summary, paper, myAnswer: mine?.answer ?? null, tried: tried!.results as unknown as QuizResponse['tried'],
    history, nextBefore: rounds.size > PAGE ? history[PAGE - 1]!.id : null,
    gold: (wallet!.results[0] as { gold: number } | undefined)?.gold ?? 0, viewerId: user.id, serverTime: at,
  };
}

export async function quizRoute(db: D1Database, user: Actor, action: string | undefined, method: string,
  input: Record<string, unknown> | undefined, now: Date, before: string | null = null): Promise<QuizResponse> {
  if (!(action === undefined && method === 'GET') && !((action === 'start' || action === 'answer') && method === 'POST')) {
    throw new QuizError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  }
  if (before !== null && !isQuizCursor(before)) throw new QuizError(400, 'INVALID_CURSOR', '지난 문제 목록을 확인해 주세요.');
  if (action) await advanceQuiz(db, now);
  if (action === 'start') await start(db, user, input ?? {}, now);
  if (action === 'answer') await answer(db, user, input ?? {}, now);
  return response(db, user, now, before);
}

/** A cell that starts like a formula is given a leading apostrophe: the file is also opened in spreadsheet programs
 * that would run it. Numbers are written as they are. */
const cell = (value: string | number) => `"${(typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value)).replace(/"/g, '""')}"`;
const ARCHIVE_ROWS = 5000;
/** Lines newest first, and the newest round among them. */
let archive: { at: number; top: string; rows: string[] } | null = null;
/** The questions asked so far, newest first, for the operator's spreadsheet,
 * which reads this address by itself (`IMPORTDATA`) and so cannot sign in.
 * Only closed rounds, and nobody's name: how many were right, not who. One
 * Worker reads the tables at most once every ten minutes, and after the first
 * time only the rounds closed since: a closed round never changes. A round
 * closed ahead of an earlier one waits for it, so that none is ever skipped. */
export async function quizArchive(db: D1Database, now: number): Promise<string> {
  if (archive && now >= archive.at && now - archive.at < QUIZ_RULES.slotMs) return archive.rows.join('\n');
  const kept = archive && now >= archive.at ? archive.rows : [];
  const { results } = await db.prepare(`SELECT r.id, r.opens_at, r.prize + r.carry AS total, r.score, r.winners,
      (SELECT COUNT(*) FROM quiz_entries WHERE round_id = r.id) AS players,
      q.category, q.level, q.question, q.options_json, q.answer, q.explanation
    FROM quiz_rounds r JOIN quiz_questions q ON q.id = r.question_id
    WHERE r.winners IS NOT NULL AND r.skipped = 0 AND r.id > ?1
      AND r.id < COALESCE((SELECT MIN(id) FROM quiz_rounds WHERE winners IS NULL AND id > ?1), '~')
    ORDER BY r.id DESC LIMIT ${ARCHIVE_ROWS}`).bind(kept.length ? archive!.top : '')
    .all<{ id: string; opens_at: string; total: number; score: number; winners: number; players: number; category: string; level: string;
      question: string; options_json: string; answer: number; explanation: string }>();
  const added = results.map(row => {
    const options = JSON.parse(row.options_json) as string[];
    const local = new Date(Date.parse(row.opens_at) + 9 * 3_600_000).toISOString();
    // Numbered, so the sheet never reads "3-4" or "1/2" as a date.
    return [`${local.slice(0, 10)} ${local.slice(11, 16)}`, row.category, row.level, row.question,
      options.map((option, i) => `${i + 1}. ${option}`).join(' / '), `${row.answer + 1}. ${options[row.answer]}`, row.explanation,
      row.total, row.score, row.players, row.winners].map(cell).join(',');
  });
  archive = { at: now, top: results[0]?.id ?? (kept.length ? archive!.top : ''), rows: [...added, ...kept].slice(0, ARCHIVE_ROWS) };
  return archive.rows.join('\n');
}
/** Tests share one module between databases. */
export const forgetQuizArchive = () => { archive = null; };
