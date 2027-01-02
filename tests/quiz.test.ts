import { describe, expect, it } from 'vitest';
import { QUIZ_RULES } from '../shared/balance';
import { setLiveRows } from '../shared/live';
import { notificationText, type NotificationPayload } from '../shared/notifications';
import { isQuizCursor, isQuizId, nextQuizSlot, quizAt, quizCursor, quizCut, quizHours, quizKey, quizPeople, quizSchedule, quizShare, quizTime, quizUntil, shuffleOptions, usableQuestion, type QuizSummary } from '../shared/quiz';
import { agreed, readQuestions } from '../worker/quiz-ai';

const DAY = '2026-12-24';
/** A small seeded generator: the same numbers every run. */
function seeded(seed: number) {
  let state = seed;
  return (max: number) => { state = (state * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor(state / 2_147_483_648 * max); };
}
const good = { category: '스포츠', level: '보통', question: '첫 근대 올림픽이 열린 도시는 어디일까요?', options: ['아테네', '파리', '런던', '로마', '베를린'], answer: 0, explanation: '1896년 그리스 아테네에서 열렸어요. 신전도 구경 왔어요.' };

describe('하루 추첨', () => {
  const days = Array.from({ length: 400 }, (_, i) => quizSchedule(DAY, seeded(i + 1)));
  it('opens 10 to 20 times, between 9 and 22, and uses every count', () => {
    const counts = new Set(days.map(day => day.length));
    expect([...counts].sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    for (const round of days.flat()) {
      expect(round.opensAt >= `${DAY}T00:00:00.000Z` && round.closesAt <= `${DAY}T13:00:00.000Z`).toBe(true);
      expect(Date.parse(round.closesAt) - Date.parse(round.opensAt)).toBe(10 * 60_000);
      // The cron runs every ten minutes, so a round can open only on that mark.
      expect(Date.parse(round.opensAt) % (10 * 60_000)).toBe(0);
      expect(isQuizId(round.id)).toBe(true);
    }
    const opens = days.flat().map(round => round.id.slice(11)).sort();
    expect([opens[0], opens.at(-1)]).toEqual(['0900', '2150']);
  });
  it('keeps a round closed before the next opens, in id order', () => {
    for (const day of days) day.forEach((round, i) => {
      const next = day[i + 1];
      if (!next) return;
      expect(next.id > round.id).toBe(true);
      expect(Date.parse(next.opensAt) - Date.parse(round.closesAt)).toBeGreaterThanOrEqual(10 * 60_000);
    });
  });
  it('draws prizes and points that two or three winners split evenly', () => {
    const rounds = days.flat();
    for (const { prize, score } of rounds) {
      expect(prize >= 60 && prize <= 1_200 && prize % 2 === 0 && prize % 3 === 0).toBe(true);
      expect(score >= 3 && score <= 18 && score % 2 === 0 && score % 3 === 0).toBe(true);
    }
    expect(Math.min(...rounds.map(round => round.prize))).toBe(60);
    expect(Math.max(...rounds.map(round => round.prize))).toBe(1_200);
    expect([...new Set(rounds.map(round => round.score))].sort((a, b) => a - b)).toEqual([6, 12, 18]);
  });
  it('shares equally and drops what four people cannot divide', () => {
    expect([1, 2, 3].map(count => quizShare(666, count))).toEqual([666, 333, 222]);
    expect(quizShare(666, 4)).toBe(166);
    expect(quizShare(666, 0)).toBe(0);
  });
});

describe('시각과 말', () => {
  it('gives twenty seconds, fewer when the round closes first', () => {
    expect(QUIZ_RULES.solveMs).toBe(20_000);
    const closes = `${DAY}T05:20:00.000Z`;
    expect(quizUntil(`${DAY}T05:10:00.000Z`, closes)).toBe(`${DAY}T05:10:20.000Z`);
    expect(quizUntil(`${DAY}T05:19:50.000Z`, closes)).toBe(closes);
    expect([`${DAY}T05:19:40.000Z`, `${DAY}T05:19:41.000Z`].map(startedAt => quizCut(startedAt, closes))).toEqual([false, true]);
  });
  it('reads an older summary by the clock: my time and the round both run out on their own', () => {
    const at = (time: string) => Date.parse(`${DAY}T${time}Z`);
    const open = { id: `${DAY}:1410`, opensAt: `${DAY}T05:10:00.000Z`, closesAt: `${DAY}T05:20:00.000Z`, prize: 720, carry: 0, total: 720, score: 12, category: '음식', level: '보통' } as const;
    const summary: QuizSummary = { open, mine: 'solving', solveUntil: `${DAY}T05:11:20.000Z`, players: 1, openedToday: 1, carry: 0, lastId: null };
    expect(quizAt(summary, at('05:11:19'))).toBe(summary);
    expect(quizAt(summary, at('05:11:20'))).toEqual({ ...summary, mine: 'late', solveUntil: null });
    for (const mine of ['new', 'answered', null] as const) expect(quizAt({ ...summary, mine, solveUntil: null }, at('05:19:59'))).toMatchObject({ open, mine });
    expect(quizAt(summary, at('05:20:00'))).toEqual({ ...summary, open: null, mine: null, solveUntil: null, players: 0 });
  });
  it('knows the hours, the next slot and the id of a round', () => {
    expect([`${DAY}T08:59:59+09:00`, `${DAY}T09:00:00+09:00`, `${DAY}T21:59:59+09:00`, `${DAY}T22:00:00+09:00`].map(at => quizHours(Date.parse(at))))
      .toEqual(['before', 'open', 'open', 'after']);
    const at = Date.parse(`${DAY}T14:10:00+09:00`);
    expect(nextQuizSlot(at)).toBe(at + QUIZ_RULES.slotMs);
    expect(nextQuizSlot(at - 1)).toBe(at);
    expect(quizTime(new Date(at).toISOString())).toBe('14시 10분');
    expect(quizTime(`${DAY}T13:00:00.000Z`)).toBe('22시');
    expect(['2026-12-24:1410', '2026-12-24:0850', '2026-12-24:1415', '2026-12-24:2400', "2026-12-24:1410' OR 1"].map(isQuizId)).toEqual([true, true, false, false, false]);
    expect(isQuizCursor(quizCursor('2026-12-24:1410')) && isQuizCursor('2026-12-24:1410') && !isQuizCursor('~')).toBe(true);
    expect([1, 2, 3, 12].map(quizPeople)).toEqual(['한 명', '두 명', '세 명', '12 명']);
  });
  it('words an opening and a result without giving the answer away early', () => {
    const say = (payload: NotificationPayload) => notificationText({ id: 1, actorId: null, payload, createdAt: '', unread: true }, () => '');
    expect(say({ kind: 'quiz', event: 'open', roundId: `${DAY}:1410`, total: 720, carry: 480, score: 12, closesAt: `${DAY}T05:20:00.000Z` }))
      .toMatchObject({ title: '벼락퀴즈가 열렸어요! 상금 720G', body: '지난 문제의 480G까지 얹혔어요. 14시 20분까지, 풀 시간은 20초!', link: '#/play/quiz' });
    const result = { kind: 'quiz', event: 'result', roundId: `${DAY}:1410`, answer: 2, total: 720 } as const;
    expect(say({ ...result, winners: 2, gold: 360 })).toMatchObject({ title: '벼락퀴즈 정답! 360G를 받았어요', body: '두 명이 720G를 나눴어요.', link: `#/play/quiz/${DAY}:1410` });
    expect(say({ ...result, winners: 1, gold: 720 }).body).toContain('통째로');
    expect(say({ ...result, winners: 2, gold: 0 }).body).toBe('정답은 2번이에요. 해설도 확인해 보세요.');
    expect(say({ ...result, winners: 0, gold: 0 }).body).toContain('720G가 다음 문제로');
    // Whether a prize waits is a rule of the round that left it, whenever the notice is read.
    setLiveRows([{ key: 'quiz.carry', at: Date.parse(`${DAY}T14:10:00+09:00`), value: false }]);
    try {
      expect(say({ ...result, winners: 0, gold: 0 }).body).toBe('정답은 2번이에요. 아무도 못 맞혀서 상금은 사라졌어요.');
      expect(say({ ...result, roundId: `${DAY}:1400`, winners: 0, gold: 0 }).body).toContain('720G가 다음 문제로');
    } finally { setLiveRows([]); }
  });
});

describe('문제 거르기', () => {
  it('accepts five different options with one answer', () => {
    expect(usableQuestion(good)).toEqual(good);
    expect(usableQuestion({ ...good, options: good.options.map(option => ` ${option}  `) })?.options).toEqual(good.options);
  });
  it.each([
    ['four options', { options: good.options.slice(1) }],
    ['six options', { options: [...good.options, '서울'] }],
    ['the same option written twice', { options: ['8분 20초', '8분20초.', '1분', '1시간', '하루'] }],
    ['an answer outside the options', { answer: 5 }],
    ['no answer', { answer: null }],
    ['an unknown category', { category: '연예' }],
    ['an unknown level', { level: '불가능' }],
    ['an option about the options', { options: ['아테네', '파리', '런던', '로마', '정답 없음'] }],
    ['an explanation that names a place that will be shuffled', { explanation: '정답은 1번이에요. 아테네에서 열렸어요.' }],
    ['an empty explanation', { explanation: '' }],
  ])('refuses %s', (_, change) => { expect(usableQuestion({ ...good, ...change })).toBeNull(); });
  it('keeps the answer with its text while the order changes', () => {
    const places = new Set<number>();
    for (let i = 1; i <= 60; i++) {
      const item = shuffleOptions(usableQuestion(good)!, seeded(i));
      expect(item.options[item.answer]).toBe('아테네');
      expect([...item.options].sort()).toEqual([...good.options].sort());
      places.add(item.answer);
    }
    expect(places.size).toBe(5);
  });
  it('drops repeats of the bank, of the same batch and of an answer already used', () => {
    const answer = (questions: unknown[]) => JSON.stringify({ questions });
    const other = { ...good, question: '올림픽 발상지로 불리는 나라의 수도는 어디일까요?' };
    const fresh = { ...good, question: '에펠탑이 있는 도시는 어디일까요?', answer: 1, explanation: '1889년에 세운 탑이 파리에 있어요.' };
    expect(readQuestions(answer([good, good, other, fresh]), []).map(item => item.question)).toEqual([good.question, fresh.question]);
    expect(readQuestions(answer([good, fresh]), [{ question: '첫 근대 올림픽이 열린 도시는 어디일까요', category: '스포츠', level: '보통', reply: '다른 답' }]).map(item => item.question)).toEqual([fresh.question]);
    for (const text of [null, '', '{', '[]', '{"questions":{}}', '{"questions":[null,1,"a"]}']) expect(readQuestions(text, [])).toEqual([]);
  });
  it('keeps only what the second reader solved to the same single answer', () => {
    const items = Array.from({ length: 6 }, (_, i) => ({ ...usableQuestion(good)!, question: `문제 ${i}` }));
    const verdict = (number: number, correct: unknown, sound = true) => ({ number, correct, sound });
    const kept = agreed(items, JSON.stringify({ results: [
      verdict(1, [1]), verdict(2, [2]), verdict(3, [1, 4]), verdict(4, []), verdict(5, [1], false),
    ] }));
    // 6 was never checked.
    expect(kept.map(item => item.question)).toEqual(['문제 0']);
    expect(agreed(items, JSON.stringify({ results: [verdict(1, [1]), verdict(1, [2])] }))).toEqual([]);
    expect(agreed(items, null)).toEqual([]);
  });
  it('compares by letters and digits', () => {
    expect(quizKey('8분 20초!')).toBe(quizKey('8분20초'));
    expect(quizKey('+')).not.toBe(quizKey('-'));
  });
});
