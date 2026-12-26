import { KUJI_RULES } from "../shared/balance";
import { kstDateOf } from "../shared/ranking-periods";
import type { KujiSummary, ShopKind } from "../shared/types";

export const kujiStock = (remaining: number) => remaining ? `${remaining}칸 남음` : "새 판 열기";
export const previewKuji = (evening: boolean): KujiSummary =>
  ({ boardId: null, remaining: evening ? 41 : 63, nextPrice: KUJI_RULES.basePrice });

/** Opening Kuji creates a fresh board when the last ticket has gone. The
 * price is per player and KST day, including purchases on previous boards. */
export function kujiOffer(data: { gold: number; gamesOff: readonly string[]; serverTime: string }, board: KujiSummary,
  { now, closed, canPurchase, pending }: { now: number; closed: boolean; canPurchase: boolean; pending?: ShopKind }) {
  const nextPrice = kstDateOf(data.serverTime) < kstDateOf(new Date(now).toISOString()) ? KUJI_RULES.basePrice : board.nextPrice;
  const blocked = data.gamesOff.includes("kuji") ? "잠시 쉬는 중이에요"
    : !canPurchase ? "관람만 가능"
    : pending === "kuji" ? "구매 결과 확인"
    : pending ? "다른 구매 확인 중"
    : closed ? "자정 오픈"
    : data.gold < nextPrice ? `골드 부족 · ${nextPrice}G 필요`
    : null;
  return { ...board, nextPrice, available: blocked === null, blocked };
}
