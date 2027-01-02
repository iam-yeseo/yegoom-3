import { QUIZ_RULES, YACHT_RULES } from "../shared/balance";
import { chapters } from "../shared/season";
import { soloClockLabel } from "../shared/solo-hours";
import { quizAt, quizHours, quizTime } from "../shared/quiz";
import { vaultClosingTime } from "../shared/vault";
import type { GameState } from "../shared/types";
import { formatTime, openingDay } from "./format";
import { honorific } from "./names";
import type { santaPhase } from "../shared/balance";
import type { HomeData } from "./screens/Home";

/** What home says about each game: the short line under its icon, and what is
 * waiting for the reader right now. Nothing here draws or fetches. */

/** The bare nickname: these lines have no room for a nickname tag. */
export type NameOf = (username: string, fallback: string) => string;
type Person = { username: string; displayName: string } | null;

/** Names that fit under a 60px icon. The full names stay on the game screens. */
export const SHORT_NAMES: Record<string, string> = {
  wake: "기상 시간", commute: "출근 시간", offwork: "퇴근 시간", luck: "행운 점수", catchmind: "캐치마인드", vault: "금고 털기", quiz: "벼락퀴즈", snack: "예기요", bingo: "빙고",
  yacht: "야추다이스", toilet: "변기 폭파",
  bungeo: "붕어빵", santa: "산타 배달", subway: "초속 0cm", escape: "방탈출", mystery: "탐정단", claw: "캐릭터 뽑기",
  freethrow: "자유투", curling: "컬링", penalty: "승부차기", "yacht-single": "야추 싱글", stock: "주식 시장",
};
export const PAUSED = "쉬는 중";
/** From 23:50 to midnight nothing can be started. */
const CLOSED = "자정 오픈";
/** "/play/bingo" and "/game/wake" both end in the game's id. */
export const gameIdOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const HOUR = 3_600_000;
/** "17시", "9시 30분": these lines are short, so an even hour stays bare. */
const clock = (time: string) => formatTime(time).replace(/^0/, "").replace(" 00분", "");
const turnOf = (person: Person, me: string, nameOf: NameOf) =>
  !person ? "진행 중" : person.username === me ? "내 차례" : `${honorific(nameOf(person.username, person.displayName))} 차례`;

function scheduledReveal(game: GameState, serverTime: string): string {
  const time = game.rules.revealTime;
  if (!time || Date.parse(serverTime) >= Date.parse(`${game.roundDate}T${time}+09:00`)) return "";
  return `${Number(time.slice(0, 2))}시 공개`;
}

function predictionStatus(game: GameState, me: string, serverTime: string): string {
  if (game.dayOff) return "휴무";
  if (!game.rules.enabled) return PAUSED;
  if (game.phase === "revealed") {
    const mine = game.results.find(result => result.username === me);
    return mine ? `+${mine.score}점` : "결과 공개";
  }
  if (game.authorUsername === me) {
    if (game.id === "commute") return game.answerEntered ? "출근 확정" : "출근 확인";
    return game.answerEntered ? "출제 완료" : "내가 출제";
  }
  if (game.phase === "closed") return scheduledReveal(game, serverTime) || "결과 대기";
  return game.prediction === null ? "예측 가능" : "예측 완료";
}

/** The line under a 같이 하기 game. */
export function togetherStatus(id: string, data: HomeData, nameOf: NameOf, { closed }: { closed: boolean }): string {
  const text = openStatus(id, data, nameOf);
  return closed && ["예측 가능", "도전 가능", "출제 가능", "시작 가능", "첫 판 열기"].includes(text) ? CLOSED : text;
}
function openStatus(id: string, data: HomeData, nameOf: NameOf): string {
  if (data.gamesOff.includes(id)) return PAUSED;
  const me = data.username;
  const prediction = data.games.find(game => game.id === id);
  if (prediction) return predictionStatus(prediction, me, data.serverTime);
  switch (id) {
    case "catchmind": {
      const { status, drawer, turn } = data.catchmind;
      if (status === "draft") return "그리는 중";
      if (status === "open") return drawer?.username === me ? "내 그림" : "도전 가능";
      if (turn) return turnOf(turn, me, nameOf);
      return status === "ended" ? "정답 공개" : "출제 가능";
    }
    case "vault": {
      const { open, mine, completedToday, roundsToday } = data.vault;
      if (open) return mine === null ? "모집 중" : "참여 완료";
      return completedToday && completedToday >= roundsToday ? "오늘 마감" : "깜짝 개방";
    }
    case "quiz": {
      const { open, mine, openedToday } = data.quiz;
      if (open) return mine === "new" ? `${open.total.toLocaleString("ko-KR")}G` : mine === "solving" ? "푸는 중" : mine ? "공개 대기" : "진행 중";
      const hours = quizHours(Date.parse(data.serverTime));
      return hours === "before" ? `${QUIZ_RULES.firstHour}시부터` : hours === "after" ? "오늘 마감" : openedToday ? `${openedToday}번 열림` : "대기 중";
    }
    case "snack": {
      const { status, ordered } = data.snack;
      if (status === "rest") return "휴무";
      if (status === "cancelled") return "주문 취소";
      if (status === "closed") return ordered ? "배달 도착" : "결과 공개";
      return ordered ? "주문 완료" : "주문 가능";
    }
    case "bingo": {
      const { status, joined, turn, leader } = data.bingo;
      if (status === "filling") return joined ? "제출 완료" : "모집 중";
      if (status === "playing") return turnOf(turn, me, nameOf);
      return !leader ? "첫 판 열기" : leader.username === me ? "내가 리더" : "새 판 대기";
    }
    case "yacht": {
      const { enabled, status, controller } = data.yacht;
      if (!enabled) return PAUSED;
      return status === "playing" ? turnOf(controller, me, nameOf) : status === "ended" ? "결과 공개" : "시작 가능";
    }
    case "toilet": {
      const { status, slots, turn } = data.toilet;
      if (status === "closed") return CLOSED;
      if (!slots) return "2명부터";
      return status === "burst" ? "펑! 끝" : status === "void" ? "이번 판 무효" : turnOf(turn, me, nameOf);
    }
    default: return "";
  }
}

/** Nothing to wait for: whoever comes first opens the round. */
const FREE = ["출제 가능", "시작 가능", "첫 판 열기"];
export const canStart = (status: string) => FREE.includes(status);
/** What a game in 기다리는 중 is waiting for: a full line, unlike the few
 * letters under an icon. */
export function waitingText(id: string, status: string, data: HomeData): string {
  const game = data.games.find(entry => entry.id === id);
  if (game && !game.dayOff && status !== PAUSED) {
    const opens = scheduledReveal(game, data.serverTime);
    if (game.phase === "revealed") return status.startsWith("+") ? `결과 공개 · ${status}` : status;
    if (game.authorUsername === data.username) {
      const label = id === "commute" ? status : "내가 출제";
      return opens ? `${label} · ${opens}` : label;
    }
    if (game.phase === "open" && game.prediction !== null)
      return `내 예측 ${id === "luck" ? `${game.prediction}점` : formatTime(game.prediction)}`;
  }
  if (id === "snack" && status !== PAUSED) {
    if (data.snack.status === "rest") return `휴무 · ${openingDay(data.snack.nextOpenAt)} 0시 오픈`;
    if (status === "주문 완료") return `주문 완료 · ${clock(data.snack.closesAt)} 배달`;
  }
  if (id === "quiz" && data.quiz.open && (data.quiz.mine === "answered" || data.quiz.mine === "late")) return `${quizTime(data.quiz.open.closesAt)}에 정답 공개`;
  return id === "vault" && data.vault.open && data.vault.mine !== null ? `${status} · ${vaultClosingTime(data.vault.open.closesAt)} 마감` : status;
}

const nextAt = (time: number, now: number) => {
  const label = soloClockLabel(time, now);
  return label.includes(" ") ? label : `다음 ${label}`;
};
/** The line under a 혼자 하기 game, and whether it can still be played for today. */
export function soloStatus(id: string, data: HomeData, { phase, closed }: { phase: ReturnType<typeof santaPhase>; closed: boolean }): { text: string; todo: boolean } {
  const say = (text: string, todo = false) => ({ text, todo: todo && !closed });
  if (data.gamesOff.includes(id)) return say(PAUSED);
  const set = (summary: { available: boolean; nextSlotAt: number; serverNow: number; isAdmin: boolean }, ready: string, admin = "연습 모드") =>
    summary.isAdmin ? say(admin) : summary.available ? say(closed ? CLOSED : ready, true) : say(nextAt(summary.nextSlotAt, summary.serverNow));
  switch (id) {
    case "bungeo": return say(closed ? "영업 마감" : "실험실");
    case "santa":
      if (phase !== "play") return say(phase === "recap" ? "결산 공개" : "결산 준비 중");
      if (!data.santa.isAdmin && !data.santa.available && data.santa.nextSlotAt >= data.santa.endsAt) return say("올해 배달 끝");
      return set(data.santa, "출발 가능", "기록 보기");
    case "subway": return set(data.subway, "운행 가능", "기록 보기");
    case "escape": return say(`${chapters.length}편 공개`);
    case "mystery": return say("시즌 1~3");
    case "claw": return data.claw.isAdmin ? say("무제한") : data.claw.coins ? say(`${data.claw.coins}번 남음`, true) : say("3회 1,000G");
    case "freethrow": return set(data.freethrow, "도전 가능");
    case "curling": return set(data.arcade.curling, "도전 가능");
    case "penalty": return set(data.arcade.penalty, "도전 가능");
    case "yacht-single": return say(data.claw.isAdmin || !YACHT_RULES.singleGold ? "리더보드" : `첫 굴림 ${YACHT_RULES.singleGold}G`);
    case "stock": return say(!data.stock ? "준비 중" : data.stock.open ? "장 열림" : data.stock.holiday ? "휴장" : "장 마감");
    default: return say("");
  }
}

export interface Todo {
  id: string;
  sub: string;
  /** What the button says. */
  action: string;
  /** Closing soon, or already late. */
  urgent: boolean;
  /** When it closes. A turn the others are waiting for counts as an hour away;
   * something with no closing time comes last. */
  at: number;
}
/** The games waiting for this player, most urgent first. */
export function gameTodos(data: HomeData, nameOf: NameOf, now: number): Todo[] {
  const me = data.username;
  const list: Todo[] = [];
  const add = (id: string, sub: string, action: string, at: number, urgent = false) => {
    if (!data.gamesOff.includes(id)) list.push({ id, sub, action, at, urgent });
  };
  const waiting = now + HOUR, someday = Infinity;

  for (const game of data.games) {
    if (game.dayOff || !game.rules.enabled || game.phase === "revealed") continue;
    const at = Date.parse(`${game.roundDate}T${game.rules.deadline}+09:00`);
    const minutes = Math.ceil((at - now) / 60_000);
    const closing = minutes > 60 ? `${clock(game.rules.deadline)} 마감` : `${minutes}분 뒤 마감`;
    if (game.id === "commute" && game.authorUsername === me && game.canEditAnswer && !game.answerEntered)
      add(game.id, "회사에 도착하면 알려 주세요", "출근 확인", now, true);
    else if (game.canEditAnswer && !game.answerEntered)
      add(game.id, minutes > 0 ? `내가 출제 · ${closing}` : "정답을 기다리고 있어요", game.id === "wake" ? "알리기" : "출제하기", at, minutes <= 60);
    else if (game.canPredict && game.prediction === null && minutes > 0)
      add(game.id, closing, "예측하기", at, minutes <= 60);
  }
  const { catchmind, vault, bingo, yacht, toilet } = data, quiz = quizAt(data.quiz, now);
  // My own seconds, once started, usually end long before the round does.
  if (quiz.open && (quiz.mine === "new" || quiz.mine === "solving"))
    add("quiz", `${quiz.open.total.toLocaleString("ko-KR")}G · ${quiz.mine === "new" ? `${quizTime(quiz.open.closesAt)} 마감` : "시간이 가고 있어요"}`,
      quiz.mine === "new" ? "풀기" : "이어 풀기", Date.parse(quiz.solveUntil ?? quiz.open.closesAt), true);
  if (data.snack?.status === "open" && !data.snack.ordered && !data.claw?.isAdmin) {
    const at = Date.parse(data.snack.closesAt), minutes = Math.ceil((at - now) / 60_000);
    if (minutes > 0) add("snack", minutes > 60 ? `${clock(data.snack.closesAt)} 주문 마감` : `${minutes}분 뒤 주문 마감`, "주문하기", at, minutes <= 60);
  }
  if (vault.open && vault.mine === null)
    add("vault", `${vault.open.total.toLocaleString("ko-KR")}G · ${vaultClosingTime(vault.open.closesAt)} 마감`, "참여하기", Date.parse(vault.open.closesAt), true);
  if (toilet.turn?.username === me && toilet.slots && (toilet.status === "waiting" || toilet.status === "playing"))
    add("toilet", `내 차례 · 수위 ${toilet.pushes}/${toilet.slots}`, "볼일 보기", waiting);
  if (yacht.enabled && yacht.status === "playing" && yacht.controller?.username === me)
    add("yacht", `${yacht.round}라운드 · 내 차례`, "굴리기", waiting);
  if (bingo.status === "playing" && bingo.turn?.username === me) add("bingo", "내가 단어를 지울 차례", "지우기", waiting);
  if (catchmind.status === "open" && catchmind.drawer?.username !== me)
    add("catchmind", `${catchmind.drawer ? `${honorific(nameOf(catchmind.drawer.username, catchmind.drawer.displayName))}의 그림` : "새 그림"} · 오답 ${catchmind.wrongCount}회`, "맞히기", someday);
  else if (catchmind.status === "draft" && catchmind.drawer?.username === me) add("catchmind", "그리던 그림이 있어요", "이어 그리기", someday);
  else if ((catchmind.status === "idle" || catchmind.status === "ended") && catchmind.turn?.username === me) add("catchmind", "내가 그릴 차례", "그리기", someday);
  if (bingo.status === "filling" && !bingo.joined) add("bingo", `「${bingo.topic}」 빙고판을 채워 주세요`, "채우기", someday);
  else if (bingo.status !== "filling" && bingo.status !== "playing" && bingo.leader?.username === me) add("bingo", "이번 판은 내가 리더", "판 열기", someday);

  // Infinity minus Infinity is no number: compare instead of subtracting.
  return list.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1));
}
