import type { Account, AccountAction, AccountRecords, AccountsResponse, GiftId, NewAccount } from "../../shared/accounts";
import type { AdminState } from "../../shared/admin";
import type { ConsoleHistory, ConsoleSave } from "../../shared/console";
import type { SwitchId } from "../../shared/game-switches";
import type { ReportedPhoto } from "../../shared/myroom";
import { api } from "../api";

export interface EveryoneGift { gift: GiftId; count: number; reason: string; notify: boolean; requestId: string }
/** Everything the operator's screens ask of the server. The preview answers the same calls in the page. */
export interface OpsClient {
  load: () => Promise<AdminState>;
  save: (input: ConsoleSave) => Promise<AdminState>;
  /** Take back a change that has not started yet. */
  cancel: (id: string) => Promise<AdminState>;
  history: (query: { before?: string | null; kind?: string }) => Promise<ConsoleHistory>;
  flip: (id: SwitchId, enabled: boolean) => Promise<AdminState>;
  /** A day the stock market stays closed. reason null opens it again. */
  marketDay: (date: string, reason: string | null) => Promise<AdminState>;
  stockAi: (setting: { enabled?: boolean; provider?: "anthropic" | "openai" }) => Promise<AdminState>;
  hideNews: (id: string, hidden: boolean) => Promise<AdminState>;
  sendNotice: (notice: { title: string; body: string }) => Promise<unknown>;
  accounts: () => Promise<Account[]>;
  accountRecords: (id: string, query: { currency?: "gold" | "score"; before?: string | null }) => Promise<AccountRecords>;
  createAccount: (account: NewAccount) => Promise<AccountsResponse>;
  changeAccount: (id: string, action: AccountAction) => Promise<AccountsResponse>;
  giveEveryone: (gift: EveryoneGift) => Promise<AccountsResponse>;
  photos: () => Promise<ReportedPhoto[]>;
  settlePhoto: (id: string, remove: boolean) => Promise<ReportedPhoto[]>;
}
/** `write` is the app's own gate for changes: one at a time, never over an account that has changed. */
export function serverClient(owner: string, write: <T>(action: () => Promise<T>) => Promise<T>): OpsClient {
  return {
    load: () => api.admin(owner),
    save: input => write(() => api.saveSettings(owner, input)),
    cancel: id => write(() => api.cancelSettings(owner, id)),
    history: query => api.adminHistory(owner, query),
    flip: (id, enabled) => write(() => api.saveGameSwitch(id, enabled, owner)),
    marketDay: (date, reason) => write(() => reason === null ? api.removeMarketHoliday(date, owner) : api.addMarketHoliday(date, reason, owner)),
    stockAi: setting => write(() => api.setStockAi(setting, owner)),
    hideNews: (id, hidden) => write(() => api.setStockNewsHidden(id, hidden, owner)),
    sendNotice: notice => write(() => api.sendNotice(notice, owner)),
    accounts: async () => (await api.accounts(owner)).accounts,
    accountRecords: (id, query) => api.accountRecords(owner, id, query),
    createAccount: account => write(() => api.changeAccount(owner, "", account)),
    changeAccount: (id, action) => write(() => api.changeAccount(owner, id, action)),
    giveEveryone: gift => write(() => api.changeAccount(owner, "everyone", gift)),
    photos: async () => (await api.reportedPhotos(owner)).photos,
    settlePhoto: (id, remove) => write(async () => (await api.settlePhoto(owner, id, remove)).photos),
  };
}
