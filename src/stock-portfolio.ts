import { isLimitDown, isLimitUp } from "../shared/stock-engine";
import { isTradingDay } from "../shared/market-calendar";
import type { MarketClock, StockMarketView, StockQuote } from "../shared/stock-types";
import { formatTime } from "./format";

// What the stock market and the board in 마이룸 both say about my holdings.
export const won = (n: number) => n.toLocaleString("ko-KR");
export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${won(Math.abs(n))}`;
export const percent = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
export const upDown = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "");
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export type Holding = Pick<StockQuote, "ticker" | "held" | "costBasis" | "price" | "status" | "halted" | "prevClose" | "dayOpen">;

/** What to say beside a company's name: its trading is not as usual. */
export function stockTag(stock: Holding) {
  if (stock.status === "delisted") return { label: "상장폐지", className: "grey" };
  if (stock.halted) return { label: "거래 정지", className: "grey" };
  if (stock.dayOpen !== null && isLimitUp(stock.price, stock.prevClose)) return { label: "상한가", className: "peach" };
  if (stock.dayOpen !== null && isLimitDown(stock.price, stock.prevClose)) return { label: "하한가", className: "sky" };
  if (stock.status === "warning") return { label: "관리종목", className: "yellow" };
  return null;
}

// costBasis includes the purchase fee. Use the exact cost, not the rounded average.
function returns(value: number, cost: number) {
  const pnl = value - cost;
  return { value, cost, pnl, rate: cost ? (pnl / cost) * 100 : 0 };
}

export function holdingMetrics(stock: Holding) {
  const value = stock.status === "delisted" ? 0 : stock.held * stock.price;
  const average = stock.held ? Math.round(stock.costBasis / stock.held) : 0;
  return { ...returns(value, stock.costBasis), average };
}

export function holdingsTotal(stocks: readonly Holding[]) {
  let value = 0, cost = 0, count = 0;
  for (const stock of stocks) {
    if (stock.held <= 0) continue;
    value += holdingMetrics(stock).value;
    cost += stock.costBasis;
    count++;
  }
  return { ...returns(value, cost), count };
}

/** How much my holdings moved since the last close. */
export const dayChange = (stocks: readonly Holding[]) =>
  stocks.reduce((sum, stock) => sum + (stock.status === "delisted" || stock.dayOpen === null ? 0 : stock.held * (stock.price - stock.prevClose)), 0);
/** Whether today's prices have moved yet. Before the open, and on days off, the last change is the previous session's. */
export const tradedToday = (market: MarketClock, serverTime: string) =>
  !market.holiday && weekday(market.date) % 6 !== 0 && Date.parse(serverTime) >= Date.parse(market.opensAt);

const DAY = 86_400_000;
export const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);
export const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
export const monthDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
/** "18시", "17시 45분". */
export const clockText = (value: string) => formatTime(value).replace(" 00분", "");

export function closedLabel(market: MarketClock, serverTime: string) {
  if (market.holiday) return `휴장 · ${market.holiday}`;
  if (weekday(market.date) % 6 === 0) return "주말 휴장";
  return Date.parse(serverTime) < Date.parse(market.opensAt) ? "개장 전" : "장 마감";
}

/** "내일 09시에 열려요", "월요일 09시에 열려요". */
function openingText(market: MarketClock, serverTime: string) {
  if (!market.nextTickAt) return `평일 ${clockText("09:00")}에 열려요`;
  const date = kstDay(market.nextTickAt);
  const ahead = Math.round((Date.parse(date) - Date.parse(kstDay(serverTime))) / DAY);
  const day = ahead <= 0 ? "오늘" : ahead === 1 ? "내일" : ahead < 7 ? WEEKDAYS[weekday(date)] : monthDay(date);
  return `${day} ${clockText(market.nextTickAt)}에 열려요`;
}

/** "장 열림 · 18시에 닫아요", "주말 휴장 · 월요일 09시에 열려요". */
export const marketStatus = (market: MarketClock, serverTime: string) => market.open
  ? `장 열림 · ${clockText(market.closesAt)}에 닫아요`
  : `${closedLabel(market, serverTime)} · ${openingText(market, serverTime)}`;

/** "12시 00분 기준"; once trading has stopped, "금요일 18시 00분 기준": when these prices were set. */
export function pricedAt({ market, serverTime, closing }: Pick<StockMarketView, "market" | "serverTime" | "closing">) {
  if (market.open) return `${formatTime(serverTime)} 기준`;
  const today = kstDay(serverTime);
  let day = closing?.summary ? kstDay(closing.summary.publishAt) : today;
  // The day's own holiday can be one that only the server knows of.
  if (!closing?.summary) while (!isTradingDay(day) || (day === market.date && (market.holiday || Date.parse(serverTime) < Date.parse(market.closesAt)))) {
    day = new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
  }
  return `${day === today ? "" : `${WEEKDAYS[weekday(day)]} `}${formatTime(market.closesAt)} 기준`;
}
