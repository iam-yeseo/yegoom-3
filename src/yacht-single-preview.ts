import { YACHT_RULES } from "../shared/balance";
import { defaultCharacter } from "../shared/characters";
import { kstDateOf } from "../shared/ranking-periods";
import type { CatchmindPlayer, LedgerEntry } from "../shared/types";
import {
  moveYacht, startSingleYacht, yachtLeaders, YachtRuleError, yachtTotals,
  type YachtGame, type YachtInput, type YachtResponse,
} from "../shared/yacht";
import { ApiFailure } from "./api";

const rollDie = () => 1 + Math.floor(Math.random() * 6);
const changed = () => new ApiFailure(409, "그사이에 야추다이스 싱글 판이 바뀌었어요. 새로 불러올게요.", "CHANGED");

function createSinglePreview(viewer: CatchmindPlayer, admin: boolean, enabled = true) {
  const players = admin ? [] : [viewer];
  const friends = Object.entries({ min: 159, siwon: 214, yeseo: 181, sol: 141 })
    .filter(([name]) => name !== viewer.username && name !== viewer.id).slice(0, 2)
    .map(([username, best]) => ({
      player: { id: username, username, displayName: username, photoVersion: null, character: defaultCharacter(username) }, best,
    }));
  const ledger: LedgerEntry[] = [];
  let version = 0, game: YachtGame | null = null;
  let best: number | null = null, rewardDate: string | null = null;
  const response = (serverTime: string): YachtResponse => {
    const leaders = yachtLeaders(best === null ? friends : [...friends, { player: viewer, best }]);
    return { yacht: { version, enabled, players, game, single: { best, rewardDate, leaders } }, serverTime };
  };
  return {
    score: 0, ledger,
    read(_since?: number): YachtResponse {
      return response(new Date().toISOString());
    },
    async mutate(input: YachtInput): Promise<YachtResponse> {
      if (input.action === "takeover") throw new ApiFailure(404, "요청한 야추다이스 싱글 기능이 없어요.", "NOT_FOUND");
      if (admin) throw new ApiFailure(403, "활성 플레이어만 야추다이스 싱글에 참여할 수 있어요.", "CANNOT_PLAY");
      if (input.version !== version) throw changed();
      const now = Date.now(), serverTime = new Date(now).toISOString();
      try {
        if (input.action === "start") {
          if (game?.status === "playing") throw new ApiFailure(409, "이미 진행 중인 판이 있어요.", "GAME_ACTIVE");
          game = startSingleYacht(`preview-yacht-single-${viewer.id}-${version}`, viewer, now, rollDie);
        } else if (input.action === "restart") {
          if (game?.status !== "playing") throw changed();
          game = startSingleYacht(`preview-yacht-single-${viewer.id}-${version}`, viewer, now, rollDie);
        } else {
          if (game?.status !== "playing") throw changed();
          game = moveYacht(game, viewer.id, input, now, rollDie);
        }
      } catch (error) {
        if (error instanceof YachtRuleError) throw new ApiFailure(409, error.message, "INVALID_MOVE");
        throw error;
      }
      version++;
      if (game.status === "ended") best = Math.max(best ?? 0, yachtTotals(game.seats[0]!.card).total);
      const today = kstDateOf(serverTime);
      if ((input.action === "start" || input.action === "restart" || input.action === "roll") && rewardDate !== today) {
        rewardDate = today;
        ledger.unshift({
          id: `yacht-single:${viewer.id}:${today}:gold`, currency: "gold", amount: YACHT_RULES.singleGold,
          reason: "야추다이스 싱글 첫 플레이", createdAt: serverTime,
        });
      }
      return response(serverTime);
    },
  };
}

const tables = new Map<string, ReturnType<typeof createSinglePreview>>();
export function previewSingleYacht(viewer: CatchmindPlayer, admin: boolean, enabled = true) {
  if (admin) return createSinglePreview(viewer, true, enabled);
  let table = tables.get(viewer.id);
  if (!table) { table = createSinglePreview(viewer, false); tables.set(viewer.id, table); }
  return table;
}
