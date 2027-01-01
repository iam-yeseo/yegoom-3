import type { ConsoleState } from './console';
import type { MarketHoliday } from './stock-types';
export interface AdminStockState {
  ai: { enabled: boolean; provider: 'anthropic' | 'openai'; keys: { anthropic: boolean; openai: boolean }; keyConfigured: boolean;
    today: { calls: number; costMicroUsd: number }; month: { calls: number; costMicroUsd: number } };
  news: { id: string; ticker: string | null; kind: string; headline: string; publishAt: string; source: 'ai' | 'template'; hidden: boolean }[];
}
/** Everything the operator's screens start from. Accounts and the change history are read on their own. */
export interface AdminState extends ConsoleState {
  today: string;
  /** Administrator-added market holidays from today on. */
  marketHolidays: MarketHoliday[];
  /** Stock AI switch and spend, and recently published news (never future news). */
  stock: AdminStockState;
}
