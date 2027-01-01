import { addTradingDays, kstDateOf, kstTimestamp, nextDate } from "../../shared/market-calendar";
import { resolveSnack, snackArticle, snackMenus, snackRulesOn, type SnackResponse, type SnackResult } from "../../shared/snack";
import { applyEffect } from "../../shared/stock-engine";
import { stockInfo } from "../../shared/stocks";
import type { User } from "../../shared/types";
import { previewSnackSummary } from "./summary";

// Keep the original receipts for a replay, before combining holiday effects.
export interface SnackPreview extends SnackResponse { beforeClose?: SnackResult[] }

export function resetPreview(day: SnackPreview) {
  return previewDay(day.summary.roundDate, day.beforeClose);
}

export function previewDay(date = kstDateOf(Date.now()), history: SnackResult[] = []): SnackPreview {
  const summary = previewSnackSummary(date);
  const serverTime = new Date(kstTimestamp(date, "18:00")).toISOString();
  return { summary, serverTime, menus: snackMenus(date), mine: null, history: history.map(round => ({
    ...round, market: round.market.map(item => ({ ...item, applied: item.applyDate <= date })),
  })) };
}

export function previewOrder(day: SnackPreview, cards: number[], request: number): SnackPreview {
  return { ...day, summary: { ...day.summary, ordered: true, players: 4 },
    mine: { cards, request, orderNo: 4, orderedAt: day.serverTime } };
}

export function advancePreview(day: SnackPreview, user: Pick<User, "id" | "displayName">): SnackPreview {
  const { summary, menus, mine, history } = day;
  const { roundDate, status } = summary;
  if (status === "rest") return previewDay(kstDateOf(Date.parse(summary.nextOpenAt)), history);
  if (status !== "open") return previewDay(nextDate(roundDate), history);
  if (!mine) return day;
  const orders = [
    { userId: "min", displayName: "min", cards: [5, 4, 3, 2, 1], request: 1 },
    { userId: "soeun", displayName: "soeun", cards: [5, 1, 2, 4, 3], request: 2 },
    { userId: "siwon", displayName: "siwon", cards: [5, 2, 1, 3, 4], request: 4 },
    { userId: user.id, displayName: user.displayName, cards: mine.cards, request: mine.request },
  ];
  const applyDate = addTradingDays(roundDate, 1);
  const market = resolveSnack(menus, orders, snackRulesOn(roundDate)).rows.flatMap(({ ticker, effectBp, winner }, index) => {
    if (!ticker) return [];
    const last = history[0]?.market.find(item => item.ticker === ticker);
    const basePrice = (last?.applied ? last.openPrice : last?.basePrice) ?? stockInfo(ticker)!.listingPrice;
    const totalBp = effectBp + (last?.applyDate === applyDate ? last.totalBp : 0);
    return [{ ticker, effectBp, totalBp, applyDate, applied: false, basePrice,
      openPrice: applyEffect(basePrice, basePrice, totalBp / 10000),
      headline: snackArticle(ticker, menus[index], effectBp, winner < 0).headline }];
  });
  const prior = history.slice(0, 2).map(round => ({ ...round, market: round.market.map(item =>
    item.applyDate === applyDate ? { ...item, ...pricesFor(item.ticker) } : item) }));
  function pricesFor(ticker: string) {
    const { totalBp, openPrice } = market.find(item => item.ticker === ticker)!;
    return { totalBp, openPrice };
  }
  return { ...day, beforeClose: history, serverTime: summary.closesAt, summary: { ...summary, status: "closed" },
    history: [{ roundDate, menus, orders, market }, ...prior] };
}
