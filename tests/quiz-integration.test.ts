import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { AI_RULES, QUIZ_RULES } from '../shared/balance';
import { isToastWorthy } from '../shared/notifications';
import { quizCursor, type QuizResponse } from '../shared/quiz';
import { readNotificationSummary, readNotifications } from '../worker/notifications';
import { advanceQuiz, forgetQuizArchive, quizArchive, quizRoute, readQuizSummary } from '../worker/quiz';
import { refillQuiz } from '../worker/quiz-ai';
import type { AiWriter } from '../worker/stock-ai';
import { seedPushDatabase } from './push-database';

let mf: Miniflare, db: D1Database;
const DAY = '2026-12-24', SECOND = 1000, MINUTE = 60 * SECOND;
const at = (time: string, day = DAY) => Date.parse(`${day}T${time}+09:00`);
const FIRST = `${DAY}:1410`, NEXT = `${DAY}:1430`, THIRD = `${DAY}:1500`;
const OPEN = at('14:10:00'), CLOSE = at('14:20:00');
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });

beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
  forgetQuizArchive();
});
afterEach(async () => { await mf.dispose(); });

const question = (n: number, answer = 2) => db.prepare(`INSERT INTO quiz_questions (category, level, question, question_key, options_json, answer, explanation, created_at)
  VALUES ('과학/IT', '보통', ?, ?, '["가","나","다","라","마"]', ?, ?, '2026-12-23T00:00:00.000Z')`).bind(`${n}번째 문제일까요?`, `q${n}`, answer, `${n}번째 해설이에요.`).run();
const round = (id: string, prize = 720, score = 12) => {
  const opens = Date.parse(`${id.slice(0, 10)}T${id.slice(11, 13)}:${id.slice(13)}:00+09:00`);
  return db.prepare('INSERT INTO quiz_rounds (id, opens_at, closes_at, prize, score) VALUES (?, ?, ?, ?, ?)')
    .bind(id, new Date(opens).toISOString(), new Date(opens + 10 * MINUTE).toISOString(), prize, score).run();
};
/** Two rounds today, and one tomorrow so the day is never drawn again. */
async function rounds() {
  for (let n = 1; n <= 4; n++) await question(n);
  await round(FIRST); await round(NEXT, 300, 6); await round(THIRD, 60, 18);
}
const read = (id: string, now: number, before: string | null = null) => quizRoute(db, actor(id), undefined, 'GET', undefined, new Date(now), before);
const start = (id: string, now = OPEN, roundId: unknown = FIRST) => quizRoute(db, actor(id), 'start', 'POST', { roundId }, new Date(now));
const answer = (id: string, choice: unknown, now = OPEN + 10 * SECOND, roundId: unknown = FIRST) => quizRoute(db, actor(id), 'answer', 'POST', { roundId, answer: choice }, new Date(now));
const solve = async (id: string, choice: number, now = OPEN, roundId = FIRST) => { await start(id, now, roundId); return answer(id, choice, now + 10 * SECOND, roundId); };
const tick = (now: number) => advanceQuiz(db, new Date(now));
const paid = async () => (await db.prepare("SELECT user_id AS id, currency, amount, week_start AS week FROM ledger WHERE reference GLOB 'quiz:*' ORDER BY user_id, currency").all()).results;
const inbox = async (id: string, now: number) => (await readNotifications(db, id, null, new Date(now))).notifications.map(item => item.payload);
const switchQuiz = (enabled: boolean) => db.prepare(`INSERT INTO game_switches (game_id, enabled, updated_at, updated_by) VALUES ('quiz', ?, '2026-12-24T00:00:00.000Z', 'admin')
  ON CONFLICT(game_id) DO UPDATE SET enabled = excluded.enabled`).bind(enabled ? 1 : 0).run();

describe('벼락퀴즈대회 in D1', () => {
  it('waits for the first questions, then draws one day at a time even on competing ticks', async () => {
    await tick(at('00:00:00'));
    expect(await db.prepare('SELECT COUNT(*) AS n FROM quiz_rounds').first('n')).toBe(0);
    await question(1);
    await Promise.all([tick(at('00:00:00')), tick(at('00:00:00')), readQuizSummary(db, actor('min'), new Date(at('00:00:01')))]);
    const today = (await db.prepare('SELECT id, prize, score, carry FROM quiz_rounds ORDER BY id').all<{ id: string; carry: null }>()).results;
    expect(today.length).toBeGreaterThanOrEqual(10);
    expect(today.length).toBeLessThanOrEqual(20);
    expect(today.every(row => row.id.startsWith(DAY) && row.carry === null)).toBe(true);
    await tick(at('00:10:00'));
    expect(await db.prepare('SELECT COUNT(*) AS n FROM quiz_rounds').first('n')).toBe(today.length);
    await tick(at('00:00:00', '2026-12-25'));
    expect(await db.prepare("SELECT COUNT(*) AS n FROM quiz_rounds WHERE id > '2026-12-25'").first('n')).toBeGreaterThanOrEqual(10);
    // Nothing about the coming rounds reaches a player.
    const view = await read('min', at('08:00:00'));
    expect(view.summary).toEqual({ open: null, mine: null, solveUntil: null, players: 0, openedToday: 0, carry: 0, lastId: null });
    expect(JSON.stringify(view)).not.toContain(`${DAY}:`);
  });

  it('keeps the question from everyone until their own 20 seconds start', async () => {
    await rounds();
    const lobby = await read('min', OPEN);
    expect(lobby.summary).toMatchObject({ open: { id: FIRST, prize: 720, carry: 0, total: 720, score: 12, category: '과학/IT', level: '보통' }, mine: 'new', players: 0, openedToday: 1 });
    expect(lobby.paper).toBeNull();
    expect(JSON.stringify(lobby)).not.toContain('번째');
    const begun = await start('min', OPEN + 5 * SECOND);
    expect(begun.paper).toEqual({ roundId: FIRST, question: '1번째 문제일까요?', options: ['가', '나', '다', '라', '마'],
      startedAt: new Date(OPEN + 5 * SECOND).toISOString(), until: new Date(OPEN + 25 * SECOND).toISOString() });
    expect(begun.summary).toMatchObject({ mine: 'solving', solveUntil: begun.paper!.until, players: 1 });
    // Not the answer, not the explanation, and nothing at all to the others.
    expect(JSON.stringify(begun)).not.toContain('해설');
    const other = await read('siwon', OPEN + 6 * SECOND);
    expect(JSON.stringify(other)).not.toContain('번째');
    expect(other.tried).toEqual([{ userId: 'min', displayName: 'min' }]);
    const sealed = await answer('min', 2, OPEN + 15 * SECOND);
    expect(sealed).toMatchObject({ summary: { mine: 'answered', solveUntil: null }, myAnswer: 2, history: [] });
    expect(JSON.stringify(await read('siwon', OPEN + 16 * SECOND))).not.toMatch(/번째|myAnswer":\d/);
  });

  it('runs one 20-second clock per player, whatever the device or page does', async () => {
    await rounds();
    await start('min', OPEN);
    // Leaving, coming back and pressing again all keep the first start.
    expect((await start('min', OPEN + 12 * SECOND)).paper!.until).toBe(new Date(OPEN + 20 * SECOND).toISOString());
    expect((await read('min', OPEN + 21 * SECOND)).summary).toMatchObject({ mine: 'late', solveUntil: null });
    await expect(answer('min', 2, OPEN + 23 * SECOND)).rejects.toMatchObject({ code: 'QUIZ_LATE' });
    // A choice sent in time and slowed by the network still counts.
    await start('siwon', OPEN);
    expect((await answer('siwon', 2, OPEN + 21 * SECOND)).summary.mine).toBe('answered');
    // Starting ten seconds before the end leaves ten seconds.
    expect((await start('yeseo', CLOSE - 10 * SECOND)).paper!.until).toBe(new Date(CLOSE).toISOString());
    await expect(answer('yeseo', 2, CLOSE)).rejects.toMatchObject({ code: 'QUIZ_CLOSED' });
    const [result] = (await read('min', CLOSE)).history;
    expect(result!.entries.map(entry => [entry.userId, entry.answer, entry.seconds, entry.gold, entry.cut]))
      .toEqual([['siwon', 2, 20, 720, false], ['min', null, null, 0, false], ['yeseo', null, null, 0, true]]);
  });

  it('seals one answer: a lost response may retry, a change may not', async () => {
    await rounds();
    await solve('min', 1);
    expect((await answer('min', 1, OPEN + 12 * SECOND)).myAnswer).toBe(1);
    await expect(answer('min', 2, OPEN + 12 * SECOND)).rejects.toMatchObject({ code: 'ALREADY_ANSWERED' });
    await start('siwon');
    const tries = await Promise.allSettled([0, 1, 2, 3, 4].map(choice => answer('siwon', choice)));
    expect(tries.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    await expect(answer('yeseo', 2)).rejects.toMatchObject({ code: 'QUIZ_CLOSED' });
    for (const bad of [5, -1, 1.5, '2', null, undefined]) await expect(answer('siwon', bad)).rejects.toMatchObject({ code: 'INVALID_ANSWER' });
    for (const bad of [null, 1, `${DAY}:1430`, '2026-12-23:1410', `${DAY}:9999`]) await expect(start('yeseo', OPEN, bad)).rejects.toMatchObject({ code: 'QUIZ_CLOSED' });
    await expect(start('admin')).rejects.toMatchObject({ code: 'CANNOT_PLAY' });
    await db.prepare("UPDATE users SET active = 0 WHERE id = 'yeseo'").run();
    await expect(start('yeseo')).rejects.toMatchObject({ code: 'CANNOT_PLAY' });
  });

  it('splits the prize and the points between the winners once, whoever settles', async () => {
    await rounds();
    await solve('yeseo', 2); await solve('siwon', 2, OPEN + MINUTE); await solve('min', 1);
    await tick(CLOSE - 1);
    expect(await paid()).toEqual([]);
    await Promise.all([tick(CLOSE), tick(CLOSE), read('min', CLOSE), readQuizSummary(db, actor('siwon'), new Date(CLOSE))]);
    const share = (id: string) => [{ id, currency: 'gold', amount: 360, week: null }, { id, currency: 'score', amount: 6, week: '2026-12-21' }];
    expect(await paid()).toEqual([...share('siwon'), ...share('yeseo')]);
    const view = await read('min', CLOSE + SECOND);
    expect(view.summary).toMatchObject({ open: null, mine: null, carry: 0, lastId: FIRST, openedToday: 1 });
    expect(view.history).toHaveLength(1);
    expect(view.history[0]).toMatchObject({ id: FIRST, question: '1번째 문제일까요?', answer: 2, explanation: '1번째 해설이에요.', winners: 2, total: 720 });
    expect(view.history[0]!.entries.map(entry => [entry.userId, entry.answer, entry.gold, entry.points])).toEqual([['siwon', 2, 360, 6], ['yeseo', 2, 360, 6], ['min', 1, 0, 0]]);
    expect((await read('yeseo', CLOSE)).gold).toBe(360);
    await expect(answer('min', 2, CLOSE + SECOND)).rejects.toMatchObject({ code: 'ALREADY_ANSWERED' });
  });

  it('rolls an unclaimed prize over, never the points, across days and skipped rounds', async () => {
    await rounds();
    await solve('min', 0);
    await tick(CLOSE);
    expect((await read('min', CLOSE)).summary).toMatchObject({ open: null, carry: 720 });
    await tick(at('14:30:00'));
    expect((await read('min', at('14:30:00'))).summary).toMatchObject({ open: { id: NEXT, prize: 300, carry: 720, total: 1020, score: 6 }, carry: 0 });
    // Nobody even tried: it still rolls over.
    await tick(at('14:40:00'));
    await switchQuiz(false);
    await tick(at('15:00:00'));
    await switchQuiz(true);
    expect((await read('min', at('15:05:00'))).summary).toMatchObject({ open: null, carry: 1020, openedToday: 2 });
    await round('2026-12-25:0900', 60, 18);
    await tick(at('09:00:00', '2026-12-25'));
    await solve('siwon', 2, at('09:00:00', '2026-12-25'), '2026-12-25:0900');
    await tick(at('09:10:00', '2026-12-25'));
    expect(await paid()).toEqual([{ id: 'siwon', currency: 'gold', amount: 1080, week: null }, { id: 'siwon', currency: 'score', amount: 18, week: '2026-12-21' }]);
    expect((await read('min', at('09:10:00', '2026-12-25'))).summary.carry).toBe(0);
  });

  it('skips a round with no question left or that nobody could see, and keeps the prize', async () => {
    await question(1);
    await round(FIRST); await round(NEXT, 300, 6); await round(THIRD, 60, 18);
    await tick(OPEN); await tick(CLOSE);
    await tick(at('14:30:00'));
    expect((await read('min', at('14:30:00'))).summary).toMatchObject({ open: null, carry: 720, openedToday: 1 });
    await question(2);
    // The cron missed 15:00 to 15:10 altogether.
    await tick(at('15:10:00'));
    const rows = (await db.prepare('SELECT id, skipped, question_id FROM quiz_rounds ORDER BY id').all()).results;
    expect(rows).toEqual([{ id: FIRST, skipped: 0, question_id: 1 }, { id: NEXT, skipped: 1, question_id: null }, { id: THIRD, skipped: 1, question_id: null }]);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM quiz_questions WHERE round_id IS NULL').first('n')).toBe(1);
  });

  it('lets an open round finish after the game is switched off', async () => {
    await rounds();
    await start('min');
    await switchQuiz(false);
    expect((await answer('min', 2)).summary.mine).toBe('answered');
    await tick(CLOSE);
    expect(await paid()).toHaveLength(2);
    await tick(at('14:30:00'));
    expect((await read('min', at('14:30:00'))).summary.open).toBeNull();
  });

  it('calls everyone while it is open, then tells only those who tried', async () => {
    await rounds();
    await tick(OPEN); await tick(OPEN);
    const [toast] = (await readNotificationSummary(db, 'siwon', new Date(OPEN + SECOND))).notifications.recent;
    expect(toast!.payload).toEqual({ kind: 'quiz', event: 'open', roundId: FIRST, total: 720, carry: 0, score: 12, closesAt: new Date(CLOSE).toISOString() });
    expect(isToastWorthy(toast!, 'siwon', OPEN + SECOND)).toBe(true);
    await solve('yeseo', 2); await solve('min', 1); await start('admin').catch(() => undefined);
    await tick(CLOSE);
    // A call to a closed round would only lead to a shut door.
    expect(await inbox('siwon', CLOSE)).toEqual([]);
    expect(await inbox('yeseo', CLOSE)).toEqual([{ kind: 'quiz', event: 'result', roundId: FIRST, answer: 3, winners: 1, total: 720, gold: 720 }]);
    expect(await inbox('min', CLOSE)).toEqual([{ kind: 'quiz', event: 'result', roundId: FIRST, answer: 3, winners: 1, total: 720, gold: 0 }]);
  });

  it('pages the past and finds the round a notice points to', async () => {
    for (let n = 1; n <= 20; n++) await question(n);
    const ids = Array.from({ length: 11 }, (_, i) => `${DAY}:${String(9 + i).padStart(2, '0')}00`);
    for (const id of ids) await round(id);
    for (const id of ids) { const opens = Date.parse(`${DAY}T${id.slice(11, 13)}:00:00+09:00`); await tick(opens); await tick(opens + 10 * MINUTE); }
    const now = at('21:00:00');
    const first = await read('min', now), second = await read('min', now, first.nextBefore);
    expect([...first.history, ...second.history].map(result => result.id)).toEqual([...ids].reverse());
    expect([first.history.length, second.nextBefore]).toEqual([8, null]);
    expect((await read('min', now, quizCursor(ids[3]!))).history[0]!.id).toBe(ids[3]);
    await expect(read('min', now, "'; DROP TABLE users")).rejects.toMatchObject({ code: 'INVALID_CURSOR' });
    await expect(quizRoute(db, actor('min'), 'answer', 'GET', undefined, new Date(now))).rejects.toMatchObject({ code: 'METHOD_NOT_ALLOWED' });
  });

  it('gives the spreadsheet closed questions only, with nobody’s name', async () => {
    await rounds();
    await db.prepare(`UPDATE quiz_questions SET question = '"따옴표"와 =1+1 그리고, 쉼표?' WHERE id = 1`).run();
    await solve('min', 2); await start('siwon');
    expect(await quizArchive(db, OPEN)).toBe('');
    await tick(CLOSE);
    // The same ten minutes are served from memory.
    expect(await quizArchive(db, OPEN + MINUTE)).toBe('');
    const csv = await quizArchive(db, CLOSE);
    expect(csv).toBe('"2026-12-24 14:10","과학/IT","보통","""따옴표""와 =1+1 그리고, 쉼표?","1. 가 / 2. 나 / 3. 다 / 4. 라 / 5. 마","3. 다","1번째 해설이에요.","720","12","2","1"');
    expect(csv).not.toMatch(/min|siwon/);
  });

  it('reads only the rounds closed since the last time, and writes no cell a spreadsheet would run', async () => {
    await rounds();
    await db.prepare(`UPDATE quiz_questions SET question = '=HYPERLINK("https://example.com","눌러 봐")' WHERE id = 1`).run();
    await tick(OPEN); await tick(CLOSE);
    const first = await quizArchive(db, CLOSE);
    expect(first.split('\n')).toHaveLength(1);
    expect(first).toContain(`"'=HYPERLINK(""https://example.com"",""눌러 봐"")"`);
    // A closed round is not read again: a change to it does not show until this Worker starts over.
    await db.prepare(`UPDATE quiz_questions SET explanation = '고친 해설' WHERE id = 1`).run();
    const next = at('14:30:00');
    await tick(next); await tick(next + 10 * MINUTE);
    const second = (await quizArchive(db, next + 10 * MINUTE)).split('\n');
    expect(second).toHaveLength(2);
    expect(second[1]).toBe(first);
    expect(second[0]).toMatch(/^"2026-12-24 14:30",/);
    forgetQuizArchive();
    expect((await quizArchive(db, next + 10 * MINUTE)).split('\n')[1]).toContain('고친 해설');
  });
});

describe('문제 만들기', () => {
  const NOW = at('09:10:00');
  const written = (count: number, from = 0) => JSON.stringify({ questions: Array.from({ length: count }, (_, i) => ({ category: '음식', level: '쉬움', question: `${from + i}번 음식은 무엇일까요?`,
    options: [`답${from + i}`, '나', '다', '라', '마'], answer: 0, explanation: '아주 맛있는 음식이에요. 배가 고프네요.' })) });
  const usage = { input: 1_000, output: 2_000, cacheWrite: 0, cacheRead: 0 };
  /** Solves each question the way an honest checker would: by looking for the real answer. */
  const honest = (prompt: string) => JSON.stringify({ results: prompt.split('\n\n').map((block, i) => ({ number: i + 1, sound: true,
    correct: block.split('\n').slice(1).flatMap((line, n) => /\) 답\d+$/.test(line) ? [n + 1] : []) })) });
  const fake = (write: (call: number) => string | null, check = honest) => {
    let calls = 0;
    return vi.fn<AiWriter>(async ({ prompt }) => ({ text: prompt.startsWith('서로 다른') ? write(calls++) : check(prompt), refused: false, fallback: false, usage }));
  };
  const left = () => db.prepare('SELECT COUNT(*) AS n FROM quiz_questions WHERE round_id IS NULL').first('n');

  it('writes, checks and banks a batch, then stops when there are enough', async () => {
    const writer = fake(call => written(12, call * 12));
    expect(await refillQuiz(db, writer, new Date(NOW))).toBe(12);
    expect(writer).toHaveBeenCalledTimes(2);
    expect(writer.mock.calls.map(([request]) => request.timeoutMs)).toEqual([AI_RULES.timeoutMs, AI_RULES.timeoutMs]);
    // The checker is never shown which option was marked.
    expect(writer.mock.calls[1]![0].prompt).not.toMatch(/answer|정답/);
    const row = await db.prepare('SELECT options_json, answer FROM quiz_questions LIMIT 1').first<{ options_json: string; answer: number }>();
    expect((JSON.parse(row!.options_json) as string[])[row!.answer]).toMatch(/^답\d+$/);
    expect(await refillQuiz(db, writer, new Date(NOW + 10 * MINUTE))).toBe(12);
    expect(writer.mock.calls[2]![0].prompt).toContain('0번 음식은 무엇일까요? → 답0');
    expect(await refillQuiz(db, writer, new Date(NOW + 20 * MINUTE))).toBe(0);
    expect(writer).toHaveBeenCalledTimes(4);
    expect(await left()).toBe(24);
  });
  it('banks nothing the checker disagrees with, or that arrives broken', async () => {
    expect(await refillQuiz(db, fake(() => written(12), prompt => JSON.stringify({ results: prompt.split('\n\n').map((_, i) => ({ number: i + 1, correct: [1, 2], sound: true })) })), new Date(NOW))).toBe(0);
    expect(await refillQuiz(db, fake(() => '{"questions":['), new Date(NOW + 10 * MINUTE))).toBe(0);
    expect(await refillQuiz(db, fake(() => null), new Date(NOW + 20 * MINUTE))).toBe(0);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await refillQuiz(db, async () => { throw new Error('down'); }, new Date(NOW + 30 * MINUTE))).toBe(0);
    expect(quiet).toHaveBeenCalledWith('Quiz questions failed', 'Error');
    quiet.mockRestore();
    expect(await left()).toBe(0);
  });
  it('stays inside its own share of the day and leaves the morning to the stock news', async () => {
    const writer = fake(() => '{"questions":[]}');
    expect(await refillQuiz(db, writer, new Date(at('08:50:00')))).toBe(0);
    expect(await refillQuiz(db, undefined, new Date(NOW))).toBe(0);
    expect(writer).not.toHaveBeenCalled();
    // Calls that never reported what they used keep their whole estimate.
    const silent = vi.fn<AiWriter>(async () => ({ text: null, refused: true, fallback: false, usage: null }));
    for (let i = 0; i < 12; i++) await refillQuiz(db, silent, new Date(NOW + i * 10 * MINUTE));
    const spent = await db.prepare('SELECT cost_micro_usd AS cost FROM ai_usage WHERE date = ?').bind(DAY).first<{ cost: number }>();
    expect(spent!.cost).toBeLessThanOrEqual(QUIZ_RULES.ai.dayMicroUsd);
    expect(silent.mock.calls.length).toBeGreaterThan(0);
    // Two full rounds of calls fit into what the day has left after the stock news.
    expect(QUIZ_RULES.ai.dayMicroUsd).toBeLessThanOrEqual(AI_RULES.dailyCapMicroUsd / 2);
    await refillQuiz(db, fake(() => written(12)), new Date(at('09:00:00', '2026-12-25')));
    expect(await left()).toBe(12);
  });
  it('asks for nothing while the game is switched off, and once when two crons meet', async () => {
    const writer = fake(call => written(12, call * 12));
    await switchQuiz(false);
    await refillQuiz(db, writer, new Date(NOW));
    expect(writer).not.toHaveBeenCalled();
    await switchQuiz(true);
    await Promise.all([refillQuiz(db, writer, new Date(NOW)), refillQuiz(db, writer, new Date(NOW))]);
    expect(writer).toHaveBeenCalledTimes(2);
    expect(await left()).toBe(12);
  });
});

it('gives settings saved before the game existed its kind of push, switched on', async () => {
  const response: QuizResponse = await read('min', OPEN);
  expect(response.history).toEqual([]);
  const saved = JSON.stringify({ categories: { bingo: false, results: true }, quietEnabled: true, quietStart: '23:00', quietEnd: '08:00' });
  await db.prepare("INSERT INTO push_preferences (user_id, preferences_json) VALUES ('min', ?)").bind(saved).run();
  await db.prepare("UPDATE push_preferences SET preferences_json = json_set(preferences_json, '$.categories.quiz', json('true'))").run();
  expect(JSON.parse((await db.prepare("SELECT preferences_json AS json FROM push_preferences").first<{ json: string }>())!.json).categories).toEqual({ bingo: false, results: true, quiz: true });
});
