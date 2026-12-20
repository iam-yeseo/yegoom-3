import type { AdminBingoConfig } from "../shared/admin";
import { BINGO_RULES, PLAY_RULES, playClosed, playWindow } from "../shared/balance";
import { CELLS, bingoLines, bingoTopicProblem, bingoWordsProblem, cleanBingoTopic, cleanBingoWord, firstBingoTurn, nextBingoTurn, randomBingoBoard, validBingoShuffleId, type BingoSeat } from "../shared/bingo";
import { BINGO_CHOICES, DEFAULT_BINGO_ITEM_COUNT, bingoMarks, bingoPlusView, endBingoTurn, newBingoPlus, playBingoPlus, validBingoItems, type BingoMove, type BingoPlus } from "../shared/bingo-plus";
import type { BingoAction, BingoCall, BingoInput, BingoItem, BingoPollResponse, BingoResponse, BingoStatus, BingoSummary, CatchmindPlayer, LedgerEntry } from "../shared/types";
import { ApiFailure } from "./api";

/** The pool the preview "AI" answers with, whatever the topic. */
const SAMPLE_WORDS = ["떡볶이", "순대", "튀김", "김밥", "라면", "쫄면", "어묵", "만두", "핫도그", "토스트", "주먹밥", "돈가스", "우동", "잔치국수", "비빔밥",
  "오므라이스", "제육덮밥", "김치찌개", "된장찌개", "떡꼬치", "닭강정", "컵밥", "계란말이", "군만두", "냉면", "칼국수", "수제비", "볶음밥", "카레", "식혜",
  "라볶이", "쫄볶이", "치즈김밥", "참치김밥", "유부초밥", "떡국", "콩국수", "비빔국수", "물만두", "찐빵", "호떡", "붕어빵", "계란빵", "꼬마김밥", "순두부찌개",
  "부대찌개", "육개장", "감자튀김", "오징어튀김", "슬러시",
  "샌드위치", "크로켓", "샐러드", "계란찜", "옥수수", "잡채", "김치전", "왕만두", "팥빙수", "쥐포",
  "모둠튀김", "감자전", "호박전", "닭꼬치", "떡갈비", "불고기", "연유빵", "김치볶음밥", "유부우동", "야채김밥",
  "치즈라면", "새우튀김", "콘치즈", "야채죽", "고구마튀김", "기름떡볶이", "찐옥수수", "달걀빵", "어묵탕", "팥죽",
  "짜장면", "짬뽕", "탕수육", "떡만둣국", "김치만두", "팥호빵", "빵가루새우", "가래떡", "설탕꽈배기", "소떡소떡",
  "양념치킨", "고기만두", "냉국수", "소시지빵", "참치마요", "계란볶음밥", "비빔만두", "꿀떡", "닭발", "달고나"];
const BOT_TOPICS = ["분식집 메뉴", "편의점 간식", "학교 앞 맛집"];
/** A preview friend takes two polls to move. Leave the final boards up a little longer. */
const BOT_MS = 1400;
const RESULT_MS = 12_000;
const changed = () => new ApiFailure(409, "그사이에 빙고판이 바뀌었어요. 새로 불러올게요.");
interface Game { id: string; number: number; leaderId: string; topic: string; lines: number; words: string[]; source: "ai" | "manual"; status: BingoStatus;
  turnId: string | null; turnStartedAt: number | null; calls: BingoCall[]; createdAt: number; startedAt: number | null; endedAt: number | null;
  plus: BingoPlus;
  boards: Map<string, { cells: string[]; rank: number | null; points: number }> }

/** The friends in #/preview use the same item and call rules as the Worker. */
export function createBingoPreview(viewer: CatchmindPlayer, admin = false) {
  const friends: CatchmindPlayer[] = (["min", "siwon"] as const).filter(name => name !== viewer.username)
    .map(username => ({ id: username, username, displayName: username, photoVersion: null, character: username === "min" ? "axolotl" : "cat" }));
  const people = new Map<string, CatchmindPlayer>([viewer, ...friends].map(person => [person.id, person]));
  const order = [...people.values()].sort((a, b) => (a.username < b.username ? -1 : 1));
  const ledger: LedgerEntry[] = [];
  let game: Game | null = null, leaderId: string | null = null, waitingSince: number | null = null, version = 1, score = 0, opened = 0;
  let wordCount: number = BINGO_RULES.words, itemCount = DEFAULT_BINGO_ITEM_COUNT;
  const sampleWords = () => SAMPLE_WORDS.slice(0, wordCount);
  let seed = 20261120;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 0x100000000);
  const shuffled = <T,>(list: readonly T[]) => { const copy = [...list]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j]!, copy[i]!]; } return copy; };
  const live = () => !!game && (game.status === "filling" || game.status === "playing");
  const seats = (): BingoSeat[] => (game ? [...game.boards].map(([userId, board]) => ({ userId, username: people.get(userId)!.username, cells: board.cells, rank: board.rank, active: true })) : []);
  const nextLeader = (from: string) => { const index = order.findIndex(person => person.id === from); return order[(index + 1) % order.length]!.id; };
  function submit(table: Game, id: string, cells: string[], hand: BingoItem[]) {
    table.boards.set(id, { cells: [...cells], rank: null, points: 0 });
    table.plus.players[id] = { hand: [...hand], stamped: [] };
  }
  function open(leader: string, topic: string, lines: number, words: string[], source: "ai" | "manual", now: number) {
    game = { id: crypto.randomUUID(), number: ++opened, leaderId: leader, topic, lines, words, source, status: "filling", turnId: null, turnStartedAt: null,
      calls: [], createdAt: now, startedAt: null, endedAt: null, boards: new Map(), plus: newBingoPlus(itemCount) };
    leaderId = leader; waitingSince = null;
    for (const friend of friends) {
      const preferred: BingoItem[] = friend.username === "min" ? ["stamp", "freeze"] : ["box", "shield"];
      const choices = [...preferred, ...BINGO_CHOICES.filter(item => !preferred.includes(item))];
      submit(game, friend.id, shuffled(words).slice(0, CELLS), choices.slice(0, itemCount));
    }
    version++;
  }
  function start(now: number) {
    if (!game) return;
    const first = firstBingoTurn(seats(), people.get(game.leaderId)!.username) ?? seats()[0]!;
    game.status = "playing"; game.turnId = first.userId; game.turnStartedAt = now; game.startedAt = now; version++;
  }
  function move(userId: string, action: BingoMove, now: number) {
    if (!game) return;
    const at = new Date(now).toISOString();
    const result = playBingoPlus(game.plus, seats(), game.lines, new Set(game.calls.map(entry => entry.word)), userId, at, action, random);
    if ("problem" in result) throw new ApiFailure(400, result.problem);
    game.plus = result.plus;
    if (result.changedBoard) game.boards.get(result.changedBoard.userId)!.cells = result.changedBoard.cells;
    if ("word" in action) game.calls.push({ word: action.word, by: userId, at });
    version++;
    const settled = result.settlement;
    if (!settled) return;
    for (const place of settled.ranked) {
      const board = game.boards.get(place.userId)!;
      board.rank = place.rank; board.points = place.points;
      if (place.userId === viewer.id && place.points) {
        score += place.points;
        ledger.unshift({ id: `preview-bingo-${game.id}`, currency: "score", amount: place.points, reason: `빙고 플러스 ${place.rank}등`, createdAt: at });
      }
    }
    if (settled.ended) { game.status = "ended"; game.turnId = null; game.turnStartedAt = null; game.endedAt = now; leaderId = nextLeader(game.leaderId); waitingSince = now; }
    else { game.turnId = settled.next!.userId; game.turnStartedAt = now; }
  }
  /** Use a starter item if possible, then call unless the item already won. */
  function friendTurn(table: Game, userId: string, now: number) {
    const player = table.plus.players[userId]!, cells = table.boards.get(userId)!.cells;
    const called = new Set(table.calls.map(entry => entry.word));
    const available = () => {
      const inventory = table.plus.players[userId]!, marked = bingoMarks(called, inventory);
      return (word: string) => !marked.has(word) && word !== inventory.frozen;
    };
    if (!player.locked && !player.used) {
      if (player.hand.includes("stamp")) {
        const index = cells.findIndex(available());
        move(userId, { item: "stamp", cells: [index] }, now);
      } else if (player.hand.includes("box")) move(userId, { item: "box" }, now);
      else if (player.hand.includes("freeze")) {
        const targets = seats().filter(seat => seat.userId !== userId && seat.rank === null && !table.plus.players[seat.userId]?.protected);
        const target = targets.find(seat => seat.userId === viewer.id) ?? targets[0];
        if (target) move(userId, { item: "freeze", targetId: target.userId }, now);
      }
    }
    if (table.turnId !== userId) return;
    const words = cells.filter(available());
    move(userId, { word: words[Math.floor(random() * words.length)]! }, now);
  }
  function advance(now: number) {
    for (let guard = 0; guard < 60; guard++) {
      if (game?.status === "playing" && game.turnId && game.turnId !== viewer.id && now - (game.turnStartedAt ?? now) >= BOT_MS) {
        if (playClosed(now)) break;
        const due = (game.turnStartedAt ?? now) + BOT_MS;
        friendTurn(game, game.turnId, playClosed(due) ? now : due);
      } else if (!live() && leaderId && leaderId !== viewer.id && waitingSince !== null) {
        const opensAt = waitingSince + (game?.status === "ended" ? RESULT_MS : BOT_MS * 2);
        if (now < opensAt) break;
        open(leaderId, BOT_TOPICS[opened % BOT_TOPICS.length]!, opened % 2 ? 5 : 3, sampleWords(), "ai", opensAt);
      } else break;
    }
  }
  function summary(): BingoSummary {
    const name = (id: string | null | undefined) => { const person = id ? people.get(id) : null; return person ? { username: person.username, displayName: person.displayName } : null; };
    const winner = game?.status === "ended" ? [...game.boards].find(([, board]) => board.rank === 1)?.[0] : null;
    return { status: !game || game.status === "cancelled" ? "idle" : game.status, topic: game && game.status !== "cancelled" ? game.topic : null,
      leader: name(live() ? game!.leaderId : leaderId), turn: name(game?.status === "playing" ? game.turnId : null), winner: name(winner),
      joined: !!game?.boards.has(viewer.id), players: game?.boards.size ?? 0 };
  }
  function respond(now: number): BingoResponse {
    const called = new Set(game ? game.calls.map(entry => entry.word) : []), mine = game?.boards.get(viewer.id);
    const iso = (time: number | null | undefined) => (typeof time === "number" ? new Date(time).toISOString() : null);
    const startAt = game?.status === "filling" ? game.createdAt + BINGO_RULES.skipAfterMs : null;
    const skipAt = game?.status === "playing" ? (game.turnStartedAt ?? now) + BINGO_RULES.skipAfterMs : !live() && leaderId && waitingSince !== null ? waitingSince + BINGO_RULES.skipAfterMs : null;
    return {
      version, viewerId: viewer.id, serverTime: new Date(now).toISOString(), play: playWindow(now),
      bingo: {
        game: game ? {
          id: game.id, number: game.number, leader: people.get(game.leaderId)!, topic: game.topic, lines: game.lines, words: game.words, source: game.source, status: game.status,
          turn: game.turnId ? people.get(game.turnId)! : null, turnStartedAt: iso(game.turnStartedAt), calls: [...game.calls],
          itemCount: game.plus.itemCount ?? DEFAULT_BINGO_ITEM_COUNT,
          plus: game.plus.itemCount ? bingoPlusView(game.plus, viewer.id) : undefined,
          seats: [...game.boards].map(([userId, board]) => {
            const player = game!.plus.players[userId]!, marked = bingoMarks(called, player);
            const visible = game!.status === "ended" || userId === viewer.id;
            return { player: people.get(userId)!, marked: board.cells.filter(cell => marked.has(cell)).length, lines: bingoLines(board.cells, marked),
              rank: board.rank, points: board.points, cells: visible ? [...board.cells] : null, stamped: visible ? [...player.stamped] : undefined,
              active: true, protected: !!player.protected };
          }).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || (a.player.username < b.player.username ? -1 : 1)),
          createdAt: iso(game.createdAt)!, startedAt: iso(game.startedAt), endedAt: iso(game.endedAt),
        } : null,
        leader: live() || !leaderId ? null : people.get(leaderId)!, waitingSince: live() ? null : iso(waitingSince),
        canCreate: !admin && !live() && (!leaderId || leaderId === viewer.id), canFill: !admin && game?.status === "filling",
        canStart: !admin && game?.status === "filling" && game.boards.size >= BINGO_RULES.minPlayers && (game.leaderId === viewer.id || (!!mine && now >= (startAt ?? Infinity))),
        canCall: !admin && game?.status === "playing" && game.turnId === viewer.id,
        canSkip: !admin && skipAt !== null && now >= skipAt && (game?.status === "playing" ? !!mine && game.turnId !== viewer.id : !live() && leaderId !== viewer.id),
        canCancel: !admin && game?.status === "filling" && game.leaderId === viewer.id,
        startAvailableAt: iso(startAt), skipAvailableAt: iso(skipAt), wordCount, itemCount,
      },
    };
  }
  return {
    get score() { return score; }, get ledger() { return ledger; }, get wordCount() { return wordCount; }, summary,
    configure(config: AdminBingoConfig) {
      const nextItems = config.itemCount ?? itemCount;
      if (wordCount === config.wordCount && itemCount === nextItems) return;
      wordCount = config.wordCount;
      itemCount = nextItems;
      if (!live()) version++;
    },
    read(since?: number): BingoPollResponse {
      const now = Date.now(); advance(now);
      return since === version ? { unchanged: true, version, viewerId: viewer.id, serverTime: new Date(now).toISOString(), play: playWindow(now) } : respond(now);
    },
    async mutate(action: BingoAction, raw: BingoInput): Promise<BingoResponse> {
      const now = Date.now(), input = raw as unknown as Record<string, unknown>;
      if (raw.expectedUserId !== undefined && raw.expectedUserId !== viewer.id) throw new ApiFailure(409, "로그인한 계정이 바뀌었어요.", "ACCOUNT_CHANGED");
      advance(now);
      if (admin) throw new ApiFailure(403, "플레이어만 빙고 플러스에 참여할 수 있어요.");
      if (action === "recover") return respond(now);
      if (action === "create") {
        const problem = bingoTopicProblem(input.topic) ?? (input.words === undefined ? null : bingoWordsProblem(input.words, wordCount));
        if (problem) throw new ApiFailure(400, problem);
        if (live() || (leaderId && leaderId !== viewer.id)) throw new ApiFailure(409, "이미 진행 중인 빙고가 있어요.");
        open(viewer.id, cleanBingoTopic(input.topic as string), input.lines === 5 ? 5 : 3, input.words ? (input.words as string[]).map(cleanBingoWord) : sampleWords(), input.words ? "manual" : "ai", now);
        return respond(now);
      }
      if ((action === "item" || input.expectedVersion !== undefined) && input.expectedVersion !== version) throw changed();
      if (action === "skip" && !live()) {
        if (!leaderId || input.expectedTurnId !== leaderId) throw changed();
        if (leaderId === viewer.id || waitingSince === null || now < waitingSince + BINGO_RULES.skipAfterMs) throw new ApiFailure(409, "10분이 지나면 리더 차례를 넘길 수 있어요.");
        leaderId = nextLeader(leaderId); waitingSince = now; version++;
        return respond(now);
      }
      if (!game || !live() || game.id !== input.gameId) throw changed();
      if (action === "board") {
        if (game.status !== "filling") throw new ApiFailure(409, "빙고가 이미 시작돼서 판을 바꿀 수 없어요.", "ALREADY_STARTED");
        const count = game.plus.itemCount ?? DEFAULT_BINGO_ITEM_COUNT;
        const saved = game.boards.get(viewer.id);
        const invalidBoard = () => new ApiFailure(400, "빙고판을 다시 섞고 제출해 주세요.", "INVALID_BOARD");
        if ("cells" in input) throw invalidBoard();
        let cells: string[];
        if (validBingoShuffleId(input.shuffleId)) {
          const before = version;
          cells = await randomBingoBoard(game.words, game.id, viewer.id, input.shuffleId);
          if (before !== version) throw changed();
        } else if (input.shuffleId === undefined && count && saved && input.items !== undefined) {
          cells = saved.cells;
        } else throw invalidBoard();
        const previousHand = count ? game.plus.players[viewer.id]?.hand : [];
        const items = input.items === undefined ? previousHand : input.items;
        if (items === undefined) throw new ApiFailure(409, `새로고침하고 시작 아이템 ${count}개를 골라 주세요.`, "ITEMS_REQUIRED");
        if (!validBingoItems(items, count)) throw new ApiFailure(400, count ? `시작 아이템 ${count}개를 중복 없이 골라 주세요.` : "이 판은 아이템 없이 진행해요.", "INVALID_ITEMS");
        submit(game, viewer.id, cells, items);
        start(now);
      } else if (action === "cancel") {
        if (game.status !== "filling" || game.leaderId !== viewer.id) throw new ApiFailure(403, "판을 채우는 동안에만 리더가 취소할 수 있어요.");
        game.status = "cancelled"; game.endedAt = now; leaderId = nextLeader(game.leaderId); waitingSince = now; version++;
      } else if (action === "start") {
        if (game.status === "filling") {
          if (game.boards.size < BINGO_RULES.minPlayers) throw new ApiFailure(409, `판을 낸 사람이 ${BINGO_RULES.minPlayers}명은 있어야 시작할 수 있어요.`);
          if (game.leaderId !== viewer.id && !(game.boards.has(viewer.id) && now >= game.createdAt + BINGO_RULES.skipAfterMs))
            throw new ApiFailure(403, "리더가 시작하거나, 판을 낸 사람이 10분 뒤에 시작할 수 있어요.");
          start(now);
        }
      } else if (action === "skip") {
        if (game.status !== "playing" || !game.turnId || game.turnId !== input.expectedTurnId) throw changed();
        if (!game.boards.has(viewer.id)) throw new ApiFailure(403, "이번 판에 참여한 사람만 할 수 있어요.");
        if (game.turnId === viewer.id || now < (game.turnStartedAt ?? now) + BINGO_RULES.skipAfterMs) throw new ApiFailure(409, "10분이 지나면 차례를 넘길 수 있어요.");
        const next = nextBingoTurn(seats(), people.get(game.turnId)!.username);
        if (!next) throw changed();
        endBingoTurn(game.plus, game.turnId);
        game.turnId = next.userId; game.turnStartedAt = now; version++;
      } else {
        if (playClosed(now)) throw new ApiFailure(409, PLAY_RULES.closedMessage);
        if (game.status !== "playing" || game.turnId !== viewer.id) throw new ApiFailure(403, "지금은 내 차례가 아니에요.");
        if (action === "item" && !game.plus.itemCount) throw new ApiFailure(409, "이 판은 아이템 없이 진행해요.");
        move(viewer.id, action === "item"
          ? { item: input.item, targetId: input.targetId, row: input.row, cells: input.cells }
          : { word: typeof input.word === "string" ? input.word : "" }, now);
      }
      return respond(now);
    },
  };
}
export type BingoPreview = ReturnType<typeof createBingoPreview>;
const engines = new Map<string, BingoPreview>();
/** One preview table per preview identity for the page session. */
export function previewBingo(viewer: CatchmindPlayer, admin: boolean, config?: AdminBingoConfig): BingoPreview {
  const key = `${admin ? "admin" : "player"}:${viewer.username}`;
  let engine = engines.get(key);
  if (!engine) { engine = createBingoPreview(viewer, admin); engines.set(key, engine); }
  if (config) engine.configure(config);
  return engine;
}
/** The home row before the preview has opened anything. */
export const previewBingoSummary = (): BingoSummary => ({ status: "idle", topic: null, leader: null, turn: null, winner: null, joined: false, players: 0 });
