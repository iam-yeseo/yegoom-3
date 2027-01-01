import { STOCKS, stockInfo } from "../../shared/stocks";
export const stockName = (ticker: string) => stockInfo(ticker)?.name ?? ticker;
export const stockOptions = [["", "고르지 않음"] as const, ...STOCKS.map(stock => [stock.ticker as string, `${stock.name} ${stock.ticker}`] as const)];
