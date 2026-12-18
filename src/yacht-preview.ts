import { YACHT_RULES } from "../shared/balance";
import { defaultCharacter } from "../shared/characters";
import type { CatchmindPlayer, LedgerEntry } from "../shared/types";
import {
  moveYacht, startYacht, YACHT_CATEGORIES, yachtResults, YachtRuleError, yachtScore,
  type YachtCategory, type YachtGame, type YachtInput, type YachtPollResponse, type YachtResponse,
} from "../shared/yacht";
import { ApiFailure } from "./api";

const STEP_MS = 550;
const rollDie = () => 1 + Math.floor(Math.random() * 6);

/** Friends lock a repeated face and try again unless they have a strong
 * combination already. Leave Choice for later when a more specific slot fits. */
function friendStep(game: YachtGame, at: number): YachtGame {
  const actor = game.turnId!;
  if (!game.rolls) return moveYacht(game, actor, { action: "roll" }, at, rollDie);
  const { card } = game.seats.find(seat => seat.player.id === actor)!;
  const options = YACHT_CATEGORIES.filter(category => card[category] === undefined);
  const value = (category: YachtCategory) => yachtScore(category, game.dice) * (category === "choice" ? 0.5 : 1);
  const best = options.reduce((a, b) => value(b) > value(a) ? b : a);
  if (game.rolls === YACHT_RULES.rolls || value(best) >= YACHT_RULES.smallStraight || new Set(game.dice).size === 1) {
    return moveYacht(game, actor, { action: "score", category: best }, at, rollDie);
  }
  const count = (face: number) => game.dice.filter(die => die === face).length;
  const keep = [...game.dice].sort((a, b) => count(b) - count(a) || b - a)[0];
  let next = game;
  for (const [index, face] of game.dice.entries()) {
    if (game.held[index] !== (face === keep)) next = moveYacht(next, actor, { action: "hold", index }, at, rollDie);
  }
  return moveYacht(next, actor, { action: "roll" }, at, rollDie);
}

function createYachtPreview(viewer: CatchmindPlayer, admin: boolean, enabled = true) {
  const friends = ["min", "siwon", "yeseo"].filter(name => name !== viewer.username).slice(0, 2)
    .map(username => ({ id: username, username, displayName: username, photoVersion: null, character: defaultCharacter(username) }));
  const players = admin ? friends : [viewer, ...friends];
  const ledger: LedgerEntry[] = [];
  let game: YachtGame | null = null, version = 0, opened = 0, score = 0, waitingForTakeover = false;

  function advance(now: number) {
    while (game?.status === "playing" && game.controllerId !== viewer.id && !waitingForTakeover && now >= game.lastActionAt + STEP_MS) {
      game = friendStep(game, game.lastActionAt + STEP_MS);
      version++;
      if (game.status === "ended") {
        const mine = yachtResults(game).find(row => row.userId === viewer.id)!;
        score += mine.points;
        ledger.unshift({ id: game.id, currency: "score", amount: mine.points, reason: `야추다이스 ${mine.rank}등`, createdAt: new Date(game.lastActionAt).toISOString() });
      }
    }
  }
  const response = (now: number): YachtResponse => ({ yacht: { version, enabled, players, game }, serverTime: new Date(now).toISOString() });
  return {
    get score() { return score; },
    get ledger() { return ledger; },
    read(since?: number): YachtPollResponse {
      const now = Date.now();
      advance(now);
      return version === since ? { unchanged: true, serverTime: new Date(now).toISOString() } : response(now);
    },
    async mutate(input: YachtInput): Promise<YachtResponse> {
      const now = Date.now();
      advance(now);
      if (admin) throw new ApiFailure(403, "플레이어만 야추다이스에 참여할 수 있어요.");
      if (input.version !== version) throw new ApiFailure(409, "그사이에 야추다이스 판이 바뀌었어요. 새로 불러올게요.", "CHANGED");
      if (input.action === "restart") throw new ApiFailure(404, "요청한 야추다이스 기능이 없어요.", "NOT_FOUND");
      if (input.action === "start") {
        if (game?.status === "playing") throw new ApiFailure(409, "이미 진행 중인 판이 있어요.");
        game = startYacht(`preview-yacht-${++opened}`, players, viewer.id, now);
      } else {
        if (!game) throw new ApiFailure(409, "먼저 새 판을 시작해 주세요.");
        try { game = moveYacht(game, viewer.id, input, now, rollDie); }
        catch (error) {
          if (error instanceof YachtRuleError) throw new ApiFailure(409, error.message, "INVALID_MOVE");
          throw error;
        }
        // Only the first friend's first turn demonstrates an idle player.
        // Let the viewer take over immediately without waiting ten real minutes.
        waitingForTakeover = opened === 1 && input.action === "score" && game.round === 1 && game.lastScore?.for === viewer.id;
        if (waitingForTakeover) game = { ...game, lastActionAt: now - YACHT_RULES.skipAfterMs };
      }
      version++;
      return response(now);
    },
  };
}

const tables = new Map<string, ReturnType<typeof createYachtPreview>>();
export function previewYacht(viewer: CatchmindPlayer, admin: boolean, adminEnabled = true) {
  // The read-only admin preview reflects the switch without modifying a player's demo.
  if (admin) return createYachtPreview(viewer, true, adminEnabled);
  let table = tables.get(viewer.id);
  if (!table) { table = createYachtPreview(viewer, false); tables.set(viewer.id, table); }
  return table;
}
