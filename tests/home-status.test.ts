import { describe, expect, it } from "vitest";
import { previewGame } from "../src/sample";
import { gameIdOf, gameTodos, kujiOffer, soloStatus, togetherStatus } from "../src/home-status";
import { gameRows } from "../src/screens/GameLists";
import type { HomeData } from "../src/screens/Home";
import type { QuizSummary } from "../shared/quiz";
import type { GameState } from "../shared/types";

const NOW = Date.parse("2026-12-24T09:20:00+09:00");
const nameOf = (_: string, fallback: string) => fallback;
const other = { userId: "u-siwon", username: "siwon", displayName: "시원" };
const mine = { userId: "u-me", username: "me", displayName: "나" };

const prediction = (id: GameState["id"], deadline: string, change: Partial<GameState> = {}): GameState => ({
  ...previewGame(id), roundDate: "2026-12-24", phase: "open", authorUsername: "siwon", answerEntered: true, canEditAnswer: false, canPredict: true,
  prediction: null, results: [], ...change, rules: { ...previewGame(id).rules, enabled: true, deadline },
});
const quiz = (change: Partial<QuizSummary> = {}): QuizSummary =>
  ({ open: null, mine: null, solveUntil: null, players: 0, openedToday: 0, carry: 0, lastId: null, ...change });
const struck: QuizSummary["open"] = { id: "2026-12-24:0920", opensAt: "2026-12-24T09:20:00+09:00", closesAt: "2026-12-24T09:30:00+09:00",
  prize: 240, carry: 480, total: 720, score: 12, category: "음식", level: "보통" };
function data(change: Record<string, unknown> = {}): HomeData {
  return {
    username: "me", gamesOff: [], games: [],
    catchmind: { status: "idle", drawer: null, turn: null, wrongCount: 0 },
    vault: { open: null, mine: null, completedToday: 0, roundsToday: 4 },
    quiz: quiz(),
    bingo: { status: "idle", joined: false, turn: null, leader: null, topic: "" },
    yacht: { enabled: true, status: "idle", controller: null, round: 1 },
    toilet: { status: "waiting", slots: 0, pushes: 0, turn: null },
    kuji: { remaining: 12 },
    ...change,
  } as unknown as HomeData;
}
const todos = (change: Record<string, unknown>, now = NOW) => gameTodos(data(change), nameOf, now);

describe("gameTodos", () => {
  it("puts the closest deadline first and things without one last", () => {
    const list = todos({
      catchmind: { status: "open", drawer: other, turn: null, wrongCount: 2 },
      bingo: { status: "playing", joined: true, turn: mine, leader: other, topic: "과일" },
      games: [prediction("luck", "17:00"), prediction("wake", "10:30")],
      vault: { open: { total: 28750, closesAt: "2026-12-24T10:00:00+09:00" }, mine: null, completedToday: 0, roundsToday: 4 },
    });
    // The vault closes at 10:00, a turn others wait for counts as an hour away (10:20), then 10:30 and 17:00.
    expect(list.map(todo => todo.id)).toEqual(["vault", "bingo", "wake", "luck", "catchmind"]);
    expect(list.map(todo => todo.sub)).toEqual(["28,750G · 10시 마감", "내가 단어를 지울 차례", "10시 30분 마감", "17시 마감", "시원님의 그림 · 오답 2회"]);
    expect(list.filter(todo => todo.urgent).map(todo => todo.id)).toEqual(["vault"]);
  });

  it("counts down the last hour and drops a guess once it is late", () => {
    const wake = { games: [prediction("wake", "10:30")] };
    expect(todos(wake, NOW + 10 * 60_000)[0]).toMatchObject({ sub: "60분 뒤 마감", urgent: true });
    expect(todos(wake, NOW + 69 * 60_000 + 30_000)[0]).toMatchObject({ sub: "1분 뒤 마감", urgent: true });
    expect(todos(wake, NOW + 70 * 60_000)).toEqual([]);
  });

  it("asks for the struck question first, and only while it can still be solved", () => {
    const wake = [prediction("wake", "09:40")];
    const list = todos({ games: wake, quiz: quiz({ open: struck, mine: "new" }) });
    expect(list.map(todo => todo.id)).toEqual(["quiz", "wake"]);
    expect(list[0]).toMatchObject({ sub: "720G · 9시 30분 마감", action: "풀기", urgent: true });
    expect(todos({ quiz: quiz({ open: struck, mine: "solving" }) })[0]).toMatchObject({ action: "이어 풀기", urgent: true });
    // My own seconds end long before the round: the row says so, and leaves when they are over.
    const running = { quiz: quiz({ open: struck, mine: "solving", solveUntil: "2026-12-24T09:20:20+09:00" }) };
    expect(todos(running)[0]).toMatchObject({ sub: "720G · 시간이 가고 있어요", at: NOW + 20_000 });
    expect(todos(running, NOW + 20_000)).toEqual([]);
    for (const mine of ["answered", "late", null] as const) expect(todos({ quiz: quiz({ open: struck, mine }) }), String(mine)).toEqual([]);
    expect(todos({ quiz: quiz({ open: struck, mine: "new" }) }, Date.parse(struck!.closesAt))).toEqual([]);
    expect(todos({ quiz: quiz({ open: struck, mine: "new" }), gamesOff: ["quiz"] })).toEqual([]);
  });

  it("keeps asking the author for an answer after the deadline", () => {
    const own = { games: [prediction("luck", "17:00", { authorUsername: "me", canPredict: false, canEditAnswer: true, answerEntered: false })] };
    expect(todos(own)[0]).toMatchObject({ sub: "내가 출제 · 17시 마감", action: "출제하기", urgent: false });
    expect(todos(own, Date.parse("2026-12-24T17:30:00+09:00"))[0]).toMatchObject({ sub: "정답을 기다리고 있어요", urgent: true });
  });

  it("leaves out finished games, other people's turns and games that are switched off", () => {
    expect(todos({
      games: [prediction("wake", "10:30", { prediction: "08:30:00" })],
      vault: { open: { total: 100, closesAt: "2026-12-24T10:00:00+09:00" }, mine: 0, completedToday: 0, roundsToday: 4 },
      catchmind: { status: "open", drawer: mine, turn: null, wrongCount: 0 },
      bingo: { status: "playing", joined: true, turn: other, leader: mine, topic: "과일" },
      yacht: { enabled: false, status: "playing", controller: mine, round: 3 },
    })).toEqual([]);
    const off = { bingo: { status: "filling", joined: false, turn: null, leader: other, topic: "과일" } };
    expect(todos(off).map(todo => todo.id)).toEqual(["bingo"]);
    expect(todos({ ...off, gamesOff: ["bingo"] })).toEqual([]);
  });
});

describe("optional Kuji draws", () => {
  const user = { gold: 300, gamesOff: [], serverTime: new Date(NOW).toISOString() };
  const board = { boardId: 3, remaining: 12, nextPrice: 300 };
  const active = { now: NOW, closed: false, canPurchase: true };

  it("offers a new board on entry and keeps the optional draw out of 지금 할 일", () => {
    for (const kuji of [board, { ...board, boardId: null, remaining: 100 }, { ...board, remaining: 0 }]) {
      const offer = kujiOffer(user, kuji, active);
      expect(offer.available).toBe(true);
      const row = gameRows([], "me", data().catchmind, offer).find(item => item.path === "/play/kuji");
      expect(row).toMatchObject({ chip: "draw", sub: kuji.remaining ? `${kuji.remaining}칸 남음` : "새 판 열기", right: "1장 300G" });
      expect(todos({ ...user, kuji })).toEqual([]);
    }
  });

  it("uses the next single ticket price and resets it at KST midnight", () => {
    const higher = { ...board, nextPrice: 400 };
    expect(kujiOffer(user, higher, active)).toMatchObject({ available: false, blocked: "골드 부족 · 400G 필요" });
    expect(kujiOffer({ ...user, gold: 400 }, higher, active).available).toBe(true);
    expect(kujiOffer(user, higher, { ...active, now: Date.parse("2026-12-25T00:00:00+09:00") }))
      .toMatchObject({ available: true, nextPrice: 300 });
  });

  it("withholds the draw for pauses, closing time, operators and unconfirmed purchases", () => {
    expect(kujiOffer({ ...user, gamesOff: ["kuji"] }, board, active).blocked).toBe("쉬는 중");
    expect(kujiOffer(user, board, { ...active, closed: true }).blocked).toBe("자정 오픈");
    expect(kujiOffer(user, board, { ...active, canPurchase: false }).available).toBe(false);
    expect(kujiOffer(user, board, { ...active, pending: "kuji" }).blocked).toBe("구매 결과 확인");
    expect(kujiOffer(user, board, { ...active, pending: "lotto" }).available).toBe(false);
  });
});

describe("status lines", () => {
  const together = (id: string, change: Record<string, unknown> = {}) => togetherStatus(id, data(change), nameOf, { evening: false, closed: false });
  it("says whose turn it is and whether the player is done", () => {
    expect(together("wake", { games: [prediction("wake", "10:30")] })).toBe("예측 가능");
    expect(together("wake", { games: [prediction("wake", "10:30", { prediction: "08:30:00" })] })).toBe("예측 완료");
    expect(together("yacht", { yacht: { enabled: true, status: "playing", controller: other, round: 1 } })).toBe("시원님 차례");
    expect(together("yacht", { yacht: { enabled: true, status: "playing", controller: mine, round: 1 } })).toBe("내 차례");
    expect(together("kuji")).toBe("12칸 남음");
    expect(together("bingo", { gamesOff: ["bingo"] })).toBe("쉬는 중");
  });

  it("says what the lightning quiz is doing, open or not", () => {
    const at = (change: Partial<QuizSummary>, serverTime = "2026-12-24T09:20:00+09:00") => together("quiz", { quiz: quiz(change), serverTime });
    expect(["new", "solving", "answered", "late", null].map(mine => at({ open: struck, mine: mine as QuizSummary["mine"] })))
      .toEqual(["720G", "푸는 중", "공개 대기", "공개 대기", "진행 중"]);
    expect([at({}), at({ openedToday: 5 }), at({}, "2026-12-24T08:59:00+09:00"), at({ openedToday: 12 }, "2026-12-24T22:00:00+09:00")])
      .toEqual(["대기 중", "5번 열림", "9시부터", "오늘 마감"]);
    const row = (change: Partial<QuizSummary>) => {
      const { chip, sub, right } = gameRows([], "me", data().catchmind, null, undefined, undefined, undefined, undefined, [], undefined, quiz(change)).find(item => item.path === "/play/quiz")!;
      return [chip, sub, right];
    };
    expect(row({ open: struck, mine: "new" })).toEqual(["solve", "720G · 12점", "9시 30분"]);
    expect(row({ open: struck, mine: "answered", players: 3 })).toEqual(["reveal", "세 명이 도전했어요", "9시 30분"]);
    expect(row({ carry: 480 })).toEqual(["waiting", "다음 문제에 480G가 얹혀요", ""]);
    expect(row({ openedToday: 5 })).toEqual(["waiting", "오늘 5번 열렸어요", ""]);
  });

  it("marks a solo game only while it can still be played", () => {
    const set = (available: boolean) => ({ arcade: { penalty: { available, nextSlotAt: NOW + 3_600_000, serverNow: NOW, isAdmin: false } } });
    const line = (change: Record<string, unknown>, closed = false) => soloStatus("penalty", data(change), { phase: "play", closed });
    expect(line(set(true))).toEqual({ text: "도전 가능", todo: true });
    expect(line(set(true), true)).toEqual({ text: "자정 오픈", todo: false });
    expect(line(set(false)).todo).toBe(false);
    expect(line(set(false)).text).toMatch(/^(다음|내일) /);
    expect(line({ ...set(true), gamesOff: ["penalty"] })).toEqual({ text: "쉬는 중", todo: false });
  });

  it("reads the game out of its path", () => {
    expect([gameIdOf("/game/wake"), gameIdOf("/play/yacht-single"), gameIdOf("/stock")]).toEqual(["wake", "yacht-single", "stock"]);
  });
});
