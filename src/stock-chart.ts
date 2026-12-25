import type { StockDetailView } from "../shared/stock-types";

/** One close a trading day, oldest first, for the 1주 and 1개월 lines: the price now is the last tick's day's, until that
 * day has its candle. The line and the dates under it both read from here, so they cannot tell different days. */
export function dailyCloses({ daily, ticks, stock }: Pick<StockDetailView, "daily" | "ticks"> & { stock: { price: number } }, days: number) {
  const closes = daily.slice(-days).map(({ date, close }) => ({ date, price: close }));
  const last = ticks[ticks.length - 1];
  if (last) {
    const date = new Date(last.at + 9 * 3_600_000).toISOString().slice(0, 10);
    if (!closes.length || date > closes[closes.length - 1]!.date) closes.push({ date, price: stock.price });
  }
  return closes;
}
