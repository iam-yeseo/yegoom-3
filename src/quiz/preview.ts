import type { LedgerEntry, User } from "../../shared/types";
import { quizCut, quizPrize, quizRulesOf, quizShare, quizUntil, type QuizEntry, type QuizQuestion, type QuizResponse, type QuizResult, type QuizRound } from "../../shared/quiz";
import { previewQuizSummary } from "./summary";

/** 벼락퀴즈대회 without a server: the same rules over a few sample questions. */
export interface QuizPreview extends QuizResponse { delta: number; score: number; ledger: LedgerEntry[]; round: number }

const ask = (category: QuizQuestion["category"], level: QuizQuestion["level"], question: string, options: string[], answer: number, explanation: string): QuizQuestion =>
  ({ category, level, question, options, answer, explanation });
const NEXT: QuizQuestion[] = [
  ask("과학/IT", "보통", "햇빛이 태양을 떠나 지구에 닿기까지 걸리는 시간은 약 얼마일까요?", ["약 8초", "약 1분", "약 8분 20초", "약 1시간", "약 하루"], 2,
    "태양과 지구 사이는 약 1억 5천만 km이고, 빛은 1초에 약 30만 km를 가요. 나누면 500초, 곧 8분 20초쯤이에요. 지금 쬐는 햇빛은 8분 전에 출발한 햇빛이에요."),
  ask("문화/예술", "쉬움", "빈센트 반 고흐가 그린 그림은 무엇일까요?", ["모나리자", "절규", "게르니카", "별이 빛나는 밤", "진주 귀고리를 한 소녀"], 3,
    "1889년 생레미의 요양원에서 그린 밤하늘이에요. 별이 그렇게 빙빙 도는데도 멀미약은 그려 넣지 않았어요."),
  ask("경제/비즈니스", "쉬움", "물건값이 전반적으로 계속 오르는 현상을 무엇이라고 할까요?", ["디플레이션", "인플레이션", "디노미네이션", "리세션", "로테이션"], 1,
    "돈의 가치가 떨어지면서 물가가 꾸준히 오르는 현상이에요. 월급만 이 소식을 늦게 듣는 편이에요."),
];
const PAST: [string, QuizQuestion, number, number, [string, number | null, number][]][] = [
  ["1320", ask("스포츠", "매우 어려움", "1896년 제1회 아테네 올림픽에서 1위 선수가 받은 메달은 무엇으로 만들었을까요?", ["금", "은", "동", "철", "주석"], 1,
    "첫 올림픽의 1위는 은메달과 올리브 가지를 받았어요. 1위에게 금메달을 주는 방식은 1904년 세인트루이스 대회에서 시작됐어요. 은메달이 가장 기쁜 메달이던 시절이에요."),
    480, 18, [["me", 0, 9], ["siwon", null, 0]]],
  ["1150", ask("음식", "어려움", "이탈리아 말로 '식사 전'이라는 뜻의 전채 요리는 무엇일까요?", ["돌체", "콘토르노", "안티파스토", "세콘도", "젤라토"], 2,
    "안티는 '앞', 파스토는 '식사'예요. 여기서 배를 채우면 뒤에 나올 파스타가 서운해해요."),
    360, 6, [["me", 2, 14], ["min", 2, 17], ["siwon", 0, 8]]],
  ["1030", ask("역사/지리", "매우 쉬움", "대한민국에서 가장 높은 산은 어디일까요?", ["지리산", "설악산", "덕유산", "한라산", "계방산"], 3,
    "제주도 한라산이 1,947m로 가장 높아요. 지리산은 1,915m라서 아깝게 구름 한 겹 차이예요."),
    600, 12, [["min", 3, 5], ["me", 0, 3]]],
  ["0940", ask("넌센스", "보통", "세상에서 가장 뜨거운 과일은 무엇일까요?", ["망고", "천도복숭아", "파인애플", "수박", "감귤"], 1,
    "천도가 넘는 복숭아라서 천도복숭아예요. 냉장고에 넣어도 이름은 식지 않아요."),
    1_020, 18, [["siwon", 1, 11]]],
];
const iso = (at: number) => new Date(at).toISOString();

function settle(round: QuizRound, item: QuizQuestion, tries: [string, string, number | null, number][], cut = false): QuizResult {
  const winners = tries.filter(([, , answer]) => answer === item.answer).length;
  const entries = tries.map(([userId, displayName, answer, seconds]): QuizEntry => ({ userId, displayName, answer, seconds: answer === null ? null : seconds, cut: answer === null && cut,
    gold: 0, points: answer === item.answer ? quizShare(round.score, winners) : 0 }));
  const place = (entry: QuizEntry) => entry.answer === item.answer ? 0 : entry.answer === null ? 2 : 1;
  entries.sort((a, b) => place(a) - place(b) || (a.seconds ?? 0) - (b.seconds ?? 0));
  for (const [index, entry] of entries.slice(0, winners).entries()) entry.gold = quizPrize(round.total, winners, index, quizRulesOf(round));
  return { ...round, question: item.question, options: item.options, answer: item.answer, explanation: item.explanation, winners, entries };
}
export function createQuizPreview(user: User): QuizPreview {
  const now = Date.now(), summary = previewQuizSummary(now);
  const day = new Date(Date.parse(`${summary.open!.id.slice(0, 10)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const history = PAST.map(([time, item, prize, score, tries]) => {
    const opens = Date.parse(`${day}T${time.slice(0, 2)}:${time.slice(2)}:00+09:00`);
    return settle({ id: `${day}:${time}`, opensAt: iso(opens), closesAt: iso(opens + 600_000), prize, carry: 0, total: prize, score, category: item.category, level: item.level }, item,
      tries.map(([id, answer, seconds]) => id === "me" ? [user.id, user.displayName, answer, seconds] : [id, id, answer, seconds]));
  });
  const player = user.role === "player";
  return { summary: { ...summary, mine: player ? "new" : null, lastId: history[0]!.id }, paper: null, myAnswer: null,
    tried: ["siwon", "min"].map(id => ({ userId: id, displayName: id })),
    history, nextBefore: null, gold: user.gold, viewerId: user.id, serverTime: iso(now), delta: 0, score: 0, ledger: [], round: 0 };
}
const itemOf = (state: QuizPreview) => NEXT[state.round % NEXT.length]!;
export function startPreview(state: QuizPreview, user: User): QuizPreview {
  const { open, mine } = state.summary, now = Date.now();
  if (!open || mine !== "new" || now >= Date.parse(open.closesAt)) return state;
  const item = itemOf(state), until = quizUntil(iso(now), open.closesAt);
  return { ...state, serverTime: iso(now), tried: [...state.tried, { userId: user.id, displayName: user.displayName }],
    summary: { ...state.summary, mine: "solving", solveUntil: until, players: state.summary.players + 1 },
    paper: { roundId: open.id, question: item.question, options: item.options, startedAt: iso(now), until } };
}
export const answerPreview = (state: QuizPreview, answer: number): QuizPreview => state.summary.mine === "solving"
  ? { ...state, myAnswer: answer, serverTime: iso(Date.now()), summary: { ...state.summary, mine: "answered", solveUntil: null },
    // Kept so that the result can say how long it took.
    paper: state.paper && { ...state.paper, until: iso(Date.now()) } } : state;
export const latePreview = (state: QuizPreview): QuizPreview => state.summary.mine === "solving"
  ? { ...state, serverTime: iso(Date.now()), summary: { ...state.summary, mine: "late", solveUntil: null } } : state;
export function closePreview(state: QuizPreview, user: User): QuizPreview {
  const { open, openedToday } = state.summary;
  if (!open) return state;
  const item = itemOf(state), at = iso(Date.now());
  const tries: [string, string, number | null, number][] = [["siwon", "siwon", item.answer, 14], ["min", "min", (item.answer + 1) % 5, 9]];
  if (state.paper) tries.push([user.id, user.displayName, state.myAnswer,
    Math.max(1, Math.round((Date.parse(state.paper.until) - Date.parse(state.paper.startedAt)) / 1000))]);
  // The second sample round is one nobody gets right, so its prize rolls over.
  const result = settle(open, item, state.round % 3 === 1 ? tries.map(([id, name, answer, seconds]) => [id, name, id === "siwon" ? (item.answer + 2) % 5 : answer, seconds]) : tries,
    !!state.paper && (quizCut(state.paper.startedAt, open.closesAt) || Date.parse(at) < Date.parse(state.paper.until)));
  const own = result.entries.find(entry => entry.userId === user.id);
  const paid: LedgerEntry[] = own?.gold ? [
    { id: `quiz-${state.round}-gold`, currency: "gold", amount: own.gold, reason: "벼락퀴즈대회 정답", createdAt: at },
    ...(own.points ? [{ id: `quiz-${state.round}-score`, currency: "score" as const, amount: own.points, reason: "벼락퀴즈대회 정답", createdAt: at }] : []),
  ] : [];
  return { ...state, serverTime: at, paper: null, myAnswer: null, tried: [], history: [result, ...state.history],
    gold: user.gold + (own?.gold ?? 0), delta: state.delta + (own?.gold ?? 0), score: state.score + (own?.points ?? 0), ledger: [...paid, ...state.ledger],
    summary: { open: null, mine: null, solveUntil: null, players: 0, openedToday, carry: result.winners || !quizRulesOf(result).carry ? 0 : result.total, lastId: result.id } };
}
export function reopenPreview(state: QuizPreview, user: User): QuizPreview {
  const round = state.round + 1, item = NEXT[round % NEXT.length]!, now = Date.now();
  const opened = Math.floor(now / 60_000) * 60_000, minutes = 9 * 60 + 10 * (round % 78);
  const id = `${new Date(now + 9 * 3_600_000).toISOString().slice(0, 10)}:${String(Math.floor(minutes / 60)).padStart(2, "0")}${String(minutes % 60).padStart(2, "0")}`;
  const prize = 60 + 6 * Math.floor(Math.random() * 191), carry = state.summary.carry;
  return { ...state, round, serverTime: iso(now), tried: [],
    summary: { open: { id, opensAt: iso(opened), closesAt: iso(opened + 600_000), prize, carry, total: prize + carry, score: 6 * (1 + Math.floor(Math.random() * 3)), category: item.category, level: item.level },
      mine: user.role === "player" ? "new" : null, solveUntil: null, players: 0, openedToday: state.summary.openedToday + 1, carry: 0, lastId: state.summary.lastId } };
}
