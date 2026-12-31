import { ATTENDANCE_RULES, CATCHMIND_RULES, GAME_RULES, PREDICTION_REWARDS, KUJI_RULES, LOTTO_RULES, SPEETTO_RULES, kujiCost, lottoPrize, lottoRank, nextPredictionOpenAt, predictionDayOff, predictionDayOffReason, predictionPoints } from "../shared/balance";
import { defaultPredictionRules, predictionPointsForRules } from "../shared/game-settings";
import type { PredictionRules } from "../shared/admin";
import { defaultCharacter } from "../shared/characters";
import type { AttendanceState, GameHistoryRound, GameId, GameResult, GameState, LedgerEntry } from "../shared/types";
import type { ArtKey } from "./components/UI";

// Unimplemented games remain preview-only; prediction rewards use the shared rules.
export const BALANCE = {
  attendanceGold: ATTENDANCE_RULES.dailyGold,
  participationGold: PREDICTION_REWARDS.participationGold,
  firstPlaceGold: PREDICTION_REWARDS.firstGold,
  catchmind: { points: CATCHMIND_RULES.score, gold: CATCHMIND_RULES.gold, hintAfter: CATCHMIND_RULES.hintAfter, endAfter: CATCHMIND_RULES.endAfter },
  kuji: { price: KUJI_RULES.basePrice, raisedPrice: KUJI_RULES.higherPrice, raiseFrom: KUJI_RULES.basePriceCount + 1, boughtToday: 4 },
  lotto: { price: LOTTO_RULES.price, picks: LOTTO_RULES.pickCount, max: LOTTO_RULES.maxNumber, drawTime: LOTTO_RULES.drawTime, drawHour: Number(LOTTO_RULES.drawTime.slice(0, 2)), drawMinute: Number(LOTTO_RULES.drawTime.slice(3, 5)) },
  speetto: { price: SPEETTO_RULES.price, prize: SPEETTO_RULES.prize },
};

/** 1-based place by closeness; equal differences share a place. */
export const rankOf = (results: GameResult[], result: GameResult) =>
  results.findIndex((r) => r.difference === result.difference) + 1;
export const KST = "Asia/Seoul";
const kstFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: KST, year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23",
});
export function kstParts(date = new Date()) {
  const parts = Object.fromEntries(
    kstFormat
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
    parts.weekday,
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    /** 0 = Monday … 6 = Sunday */
    weekday,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}
export const weekdayNames = ["월", "화", "수", "목", "금", "토", "일"];
export function kstDateText(date = new Date()) {
  const t = kstParts(date);
  return `${t.month}월 ${t.day}일 ${weekdayNames[t.weekday]}요일`;
}
/** Weekdays 09:00–18:00 KST. Public holidays are not known yet. */
export function marketOpen(date = new Date()) {
  const t = kstParts(date);
  return t.weekday < 5 && t.hour >= 9 && t.hour < 18;
}

export interface Stock {
  id: string;
  name: string;
  art: ArtKey;
  price: number;
  change: number | null;
  held: number;
  average: number;
}
export const LIMIT = 15;
export const stocks: Stock[] = [
  { id: "upa", name: "우파전자", art: "axolotl", price: 2480, change: 15.0, held: 4, average: 1860 },
  { id: "nyang", name: "냥냥푸드", art: "cat", price: 1120, change: 3.2, held: 0, average: 0 },
  { id: "tokki", name: "토끼항공", art: "bunny", price: 920, change: 6.1, held: 2, average: 860 },
  { id: "manta", name: "만타해운", art: "manta", price: 3050, change: 0.8, held: 0, average: 0 },
  { id: "star", name: "별숭이게임즈", art: "monkey", price: 860, change: -1.4, held: 0, average: 0 },
  { id: "moon", name: "달빛엔터", art: "moon", price: 1780, change: -4.6, held: 1, average: 1900 },
  { id: "bbang", name: "빵빵제과", art: "bread", price: 410, change: -15.0, held: 0, average: 0 },
  { id: "bang", name: "방울바이오", art: "drop", price: 0, change: null, held: 8, average: 200 },
];

/** Sample week used by the logged-out preview. */
export const previewScores: Record<string, number> = {
  siwon: 412,
  yeseo: 340,
  min: 285,
  soeun: 198,
};
export const previewLastWeek = [
  { username: "siwon", score: 512 },
  { username: "yeseo", score: 470 },
  { username: "min", score: 401 },
  { username: "soeun", score: 268 },
];
export const previewGold = 12480;

export type CommutePreview = "author" | "result";
export const previewViewer = (id: GameId, scene?: CommutePreview) => id === "commute" && scene === "author" ? GAME_RULES.commute.author : "yeseo";
const commuteNames: Record<string, string> = { soeun: "소은", siwon: "시원", yeseo: "예서" };
export const previewName = (username: string) => commuteNames[username] ?? username;
const previewPlayers = (id: GameId) => id === "commute" ? ["yeseo", "siwon"] : ["yeseo", "min", "siwon"].filter(name => name !== GAME_RULES[id].author);
const koreanDate = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
/**
 * Prediction rounds shown to the logged-out preview, fixed to the design's
 * frames. Explicit commute scenes work even on a rest day, using the next open date.
 */
export function previewGame(id: GameId, rules: PredictionRules = defaultPredictionRules(id), scene?: CommutePreview): GameState {
  const { title, author: authorUsername } = GAME_RULES[id];
  const viewer = previewViewer(id, scene);
  const today = koreanDate(Date.now());
  const others = previewPlayers(id);
  const participants = viewer === authorUsername ? others : [...others.filter(name => name !== viewer), viewer];
  const base: GameState = {
    id,
    title,
    authorUsername,
    authorDisplayName: id === "commute" ? previewName(authorUsername) : authorUsername,
    photo: null,
    rules,
    deadline: rules.deadline,
    roundDate: scene && predictionDayOff(today) ? koreanDate(nextPredictionOpenAt(today)) : today,
    phase: "open",
    hint: id === "luck" ? "비 와도 기분 좋음. 점심이 맛있었다" : "",
    prediction: null,
    answer: null,
    ...(id === "commute" && viewer !== authorUsername ? {} : { answerEntered: id !== "luck" && id !== "commute" }),
    results: [],
    // Others first and the viewer last, as in the design.
    participants: participants.map((username) => ({
      playerId: username,
      username,
      displayName: id === "commute" ? previewName(username) : username,
      photoVersion: null,
      submitted: id !== "luck" && username !== viewer,
    })),
    canPredict: viewer !== authorUsername,
    canEditAnswer: viewer === authorUsername,
    canTakeLeave: viewer === authorUsername && id !== "wake",
    canReveal: false,
  };
  const reason = predictionDayOffReason(base.roundDate);
  if (reason || !rules.enabled) return {
    ...base, phase: "closed",
    canPredict: false, canEditAnswer: false, canReveal: false, canTakeLeave: false,
    participants: base.participants.map(player => ({ ...player, submitted: false })),
    dayOff: reason ? { reason, nextOpenAt: new Date(nextPredictionOpenAt(base.roundDate)).toISOString() } : null,
  };
  if (id === "commute" && scene === "result") return previewCommuteResult({ ...base, prediction: "08:30:00", answer: "08:30:12", arrivalMethod: "gps" });
  if (id !== "offwork") return base;
  return {
    ...base,
    phase: "revealed",
    answer: "18:12:30",
    prediction: "18:12:45",
    canPredict: false, canTakeLeave: false,
    results: previewResults(id, "18:12:30", ["18:12:45", "18:13:31"], rules),
  };
}

export function previewCommuteResult(game: GameState): GameState {
  return {
    ...game, phase: "revealed", answerEntered: true, canPredict: false, canEditAnswer: false, canReveal: false, canTakeLeave: false,
    revealedAt: new Date(`${game.roundDate}T18:00:00+09:00`).toISOString(), commuteBaseline: 8 * 3600 + 30 * 60,
    results: previewResults("commute", game.answer!, [game.prediction ?? "08:30:00", "08:31:18"], game.rules),
  };
}

export function previewLeave(game: GameState): GameState {
  return { ...game, phase: "closed", answer: null, answerEntered: false, canPredict: false, canEditAnswer: false, canReveal: false, canTakeLeave: false,
    dayOff: { reason: "leave", nextOpenAt: new Date(nextPredictionOpenAt(game.roundDate)).toISOString() } };
}

function previewResults(id: GameId, answer: string, values: string[], rules: PredictionRules = defaultPredictionRules(id)): GameResult[] {
  const players = previewPlayers(id);
  const numeric = (value: string) => id === "luck" ? Number(value) : value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  const differences = values.map(value => Math.abs(numeric(value) - numeric(answer)));
  const minimum = Math.min(...differences);
  return values.map((value, i) => {
    const firstGold = differences[i] === minimum ? rules.firstGold : 0;
    return { playerId: players[i], username: players[i], displayName: id === "commute" ? previewName(players[i]) : players[i], photoVersion: null, character: defaultCharacter(players[i]), value, difference: differences[i],
      score: predictionPointsForRules(rules, differences[i]), isFirst: differences[i] === minimum,
      participationGold: rules.participationGold, firstGold, gold: rules.participationGold + firstGold };
  }).sort((a, b) => a.difference - b.difference);
}
/** Three published rounds; the skipped day illustrates that unplayed days do not count. */
export function previewHistory(id: GameId): GameHistoryRound[] {
  const morning = id === "wake" || id === "commute";
  const answer = id === "luck" ? "70" : morning ? "08:31:00" : "18:02:30";
  const values = id === "luck" ? ["70", "77"] : morning ? ["08:31:00", "08:32:01"] : ["18:02:30", "18:03:31"];
  const dates: string[] = [];
  for (let days = 1; dates.length < 4; days++) {
    const date = koreanDate(Date.now() - days * 86_400_000);
    if (!predictionDayOff(date)) dates.push(date);
  }
  return [dates[0], dates[1], dates[3]].map((roundDate, i) => ({
    roundDate,
    ...(id === "commute" ? { arrivalMethod: i === 1 ? "manual" as const : "gps" as const } : {}),
    answer,
    results: previewResults(id, answer, i === 1 ? [values[0], values[0]] : values),
  }));
}

/** Sample gold and score history for the preview's 내 정보 screen. */
export function previewLedger(attendance: AttendanceState): LedgerEntry[] {
  const today = Date.now();
  const yesterday = today - 86_400_000;
  const at = (base: number, time: string) => {
    const t = kstParts(new Date(base));
    const day = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
    return new Date(`${day}T${time}:00+09:00`).toISOString();
  };
  const rows: [number, string, string, number, "gold" | "score"][] = [
    [yesterday, LOTTO_RULES.drawTime.slice(0, 5), `데일리 로또 ${lottoRank(4)}등`, lottoPrize(4), "gold"],
    [today, "13:06", "캐릭터 뽑기", -200, "gold"],
    [today, "13:02", "예굼쿠지 4장", -kujiCost(0, 4), "gold"],
    [today, "11:20", "데일리 로또 2장", -LOTTO_RULES.price * 2, "gold"],
    [yesterday, "17:48", "주식 매도 · 우파전자", 3140, "gold"],
    [today, "13:06", "캐릭터 뽑기", 30, "score"],
    [today, "08:47", "기상시간 맞히기", predictionPoints("wake", 0), "score"],
    [today, "08:47", "기상시간 1등", PREDICTION_REWARDS.firstGold, "gold"],
    [today, "08:10", "기상시간 참여", PREDICTION_REWARDS.participationGold, "gold"],
    [yesterday, "18:00", "주식 수익 1위", 40, "score"],
    [yesterday, "18:00", "행운 점수 맞히기", predictionPoints("luck", 1), "score"],
    [yesterday, "08:31", "기상시간 맞히기", predictionPoints("wake", 61), "score"],
  ];
  const entries: LedgerEntry[] = rows.map(([base, time, reason, amount, currency], i) => ({
    id: `preview-${i}`,
    currency,
    amount,
    reason,
    createdAt: at(base, time),
  }));
  if (attendance.claimed) entries.unshift({
    id: `preview-attendance-${attendance.today}`, currency: "gold", amount: attendance.reward,
    reason: "출석 체크", createdAt: new Date(`${attendance.today}T09:12:00+09:00`).toISOString(),
  });
  return entries;
}
