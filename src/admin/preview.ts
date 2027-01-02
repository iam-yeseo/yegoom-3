import type { AdminState } from "../../shared/admin";
import { changesProblem, readLive, startsAt, type ConsoleChange } from "../../shared/console";
import { CONSOLE_FIELDS } from "../../shared/console-fields";
import { SWITCHES, switchGameName, type GameSwitches } from "../../shared/game-switches";
import { liveValue, setLiveRows, type LiveRow } from "../../shared/live";
import { giftText, type Account, type AccountRecord, type AccountsResponse, type GiftId } from "../../shared/accounts";
import type { OpsPost } from "../../shared/posts";
import type { Report } from "../../shared/reports";
import type { OpsClient } from "./client";
import { kstDay } from "./dates";

const NAME = "운영 미리보기";
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
/** Nobody real: the practice screen has its own people. */
const people = (): Account[] => ([["haneul", "하늘", "bunny", 1284, 18450, 24], ["bori", "보리", "bread", 1102, 7320, 110], ["dotori", "도토리", "drop", 968, 24100, 1900], ["gamja", "감자", "axolotl", 720, 3080, 6], ["saebyeok", "새벽", "moon", 95, 1200, 18_000]] as const)
  .map(([id, displayName, character, score, gold, minutes]) => ({ id, username: id, displayName, character, photoVersion: null, score, gold, tickets: { speetto: 2, lotto: 1, tag: 0 }, lastSeen: ago(minutes), suspended: id === "saebyeok", rankHidden: false, chatOff: false, temporaryUntil: null }));
const sampleRecords = (): AccountRecord[] => ([["출석 2일째", "gold", 100, 24], ["기상 시간 맞히기 예측", "gold", 100, 25], ["데일리 로또 2개 맞힘", "gold", 500, 1500], ["컬링", "score", 3, 1700], ["스피또 구매", "gold", -300, 1820]] as const)
  .map(([reason, currency, amount, minutes], index) => ({ id: `sample-${index}`, reason, currency, amount, createdAt: ago(minutes) }));
/** The preview's own operator: saved values count in this page at once, and nothing is sent anywhere. */
export function createPreviewClient(onSwitches: (switches: GameSwitches) => void): OpsClient {
  let rows: LiveRow[] = [], changes: ConsoleChange[] = [], serial = 0;
  let owners: { row: LiveRow; id: string }[] = [];
  let switches = Object.fromEntries(SWITCHES.map(item => [item.id, true])) as GameSwitches;
  let marketHolidays: AdminState["marketHolidays"] = [];
  let ai: AdminState["stock"]["ai"] = { enabled: true, provider: "openai", keys: { anthropic: false, openai: false }, keyConfigured: false, today: { calls: 0, costMicroUsd: 0 }, month: { calls: 0, costMicroUsd: 0 } };
  let posts: OpsPost[] = [{ id: "post-sample-1", title: "주말에 벼락퀴즈가 쉬어요", summary: "월요일 아침에 새 문제로 다시 만나요", lines: [], at: Date.now() - 3 * 86_400_000, pinned: true, push: false, by: NAME }];
  let reports: Report[] = [{ kind: "guestbook", id: 1, name: "감자", text: "방이 이게 뭐야, 다시 꾸며", photo: false, people: 1, reasons: ["upsetting"], firstAt: Date.now() - 5 * 3_600_000, hiddenAt: null },
    { kind: "chat", id: 2, name: "새벽", text: "보리 전화번호 아는 사람? 여기 적어 둘게", photo: false, people: 2, reasons: ["privacy"], firstAt: Date.now() - 3_600_000, hiddenAt: null }];
  let accounts = people();
  const records = new Map<string, AccountRecord[]>();
  const recordsOf = (id: string) => records.get(id) ?? sampleRecords();
  const give = (account: Account, gift: GiftId, count: number, reason: string): Account => {
    if (gift !== "gold") return { ...account, tickets: { ...account.tickets, [gift]: account.tickets[gift] + count } };
    records.set(account.id, [{ id: `gift-${++serial}`, currency: "gold", amount: count, reason: reason || "운영자가 보낸 선물", createdAt: ago(0) }, ...recordsOf(account.id)]);
    return { ...account, gold: account.gold + count };
  };
  const temporary = (accountId: string): AccountsResponse => ({ accounts, temporary: { accountId, password: "abcd-2345-efgh", until: ago(-24 * 60) } });
  const state = (): AdminState => {
    const now = Date.now(), planned = new Map<string, AdminState["planned"][number]>();
    for (const { row, id } of owners) if (row.at > now) {
      const key = `${id}:${row.at}`, item = planned.get(key) ?? { id, at: new Date(row.at).toISOString(), values: {}, adminName: NAME };
      item.values[row.key] = row.value; planned.set(key, item);
    }
    return { serverTime: new Date(now).toISOString(), today: kstDay(now), version: serial, switches, marketHolidays, stock: { ai, news: [] },
      planned: [...planned.values()].sort((a, b) => a.at.localeCompare(b.at)),
      values: Object.fromEntries([...CONSOLE_FIELDS].map(([key, { card }]) => [key, liveValue(key, startsAt(card.when, now))])) };
  };
  const log = (target: string, before: Record<string, unknown>, after: Record<string, unknown>, at: number, note = "") => {
    const id = `preview-${++serial}`;
    changes = [{ id, target, before, after, adminName: NAME, note, effectiveFrom: new Date(at).toISOString(), createdAt: new Date().toISOString(), canceledAt: null }, ...changes];
    return id;
  };
  const put = () => { rows = owners.map(({ row }) => row); setLiveRows(rows); };
  return {
    load: async () => state(),
    async save({ changes: sent, at, note }) {
      const now = Date.now(), wanted = at ? Date.parse(at) : null, values = Object.fromEntries(Object.entries(sent).map(([key, change]) => [key, change.to]));
      const times = Object.fromEntries(Object.keys(values).map(key => [key, startsAt(CONSOLE_FIELDS.get(key)!.card.when, now, wanted)]));
      const last = Math.max(...Object.values(times)), problem = changesProblem(CONSOLE_FIELDS, values, readLive(last));
      if (problem) throw new Error(problem);
      const before = Object.fromEntries(Object.keys(values).map(key => [key, liveValue(key, times[key])]));
      const id = log(`console:${CONSOLE_FIELDS.get(Object.keys(values)[0]!)!.subject.id}`, before, values, last, note);
      owners = [...owners, ...Object.entries(values).map(([key, value]) => ({ id, row: { key, at: times[key]!, value } }))];
      put();
      return state();
    },
    async cancel(id) {
      const now = Date.now();
      owners = owners.filter(item => item.id !== id || item.row.at <= now);
      changes = changes.map(change => change.id === id ? { ...change, canceledAt: new Date().toISOString() } : change);
      put();
      return state();
    },
    history: async ({ kind }) => ({ changes: changes.filter(change => !kind || change.target.startsWith(`${kind}:`)), nextBefore: null }),
    async flip(id, enabled) {
      log(`switch:${id}`, { enabled: switches[id] }, { enabled }, Date.now());
      switches = { ...switches, [id]: enabled };
      onSwitches(switches);
      return state();
    },
    async marketDay(date, reason) {
      marketHolidays = [...marketHolidays.filter(day => day.date !== date), ...(reason === null ? [] : [{ date, reason }])].sort((a, b) => a.date.localeCompare(b.date));
      return state();
    },
    async stockAi(setting) { ai = { ...ai, ...setting }; return state(); },
    hideNews: async () => state(),
    posts: async () => posts,
    async savePost({ at, id = `post-${crypto.randomUUID()}`, ...rest }) {
      const input = { ...rest, id };
      const old = posts.find(post => post.id === input.id);
      posts = [{ ...input, lines: input.lines.filter(Boolean), at: old && old.at <= Date.now() ? old.at : at ? Date.parse(at) : Date.now(), by: NAME }, ...posts.filter(post => post.id !== input.id)].sort((a, b) => b.at - a.at);
      log(`post:${input.id}`, old ? { title: old.title } : {}, { title: input.title, pinned: input.pinned }, Date.now());
      return posts;
    },
    async removePost(id) {
      const old = posts.find(post => post.id === id);
      posts = posts.filter(post => post.id !== id);
      log(`post:${id}`, { title: old?.title }, { title: old?.title, deleted: true }, Date.now());
      return posts;
    },
    accounts: async () => accounts,
    accountRecords: async (id, { currency }) => ({ records: recordsOf(id).filter(row => !currency || row.currency === currency), nextBefore: null }),
    async createAccount({ username, displayName, gold }) {
      if (accounts.some(account => account.username === username)) throw new Error("이미 있는 아이디예요. 다른 아이디를 골라 주세요.");
      const id = `new-${++serial}`;
      accounts = [...accounts, { ...people()[0]!, id, username, displayName, character: null, score: 0, gold, tickets: { speetto: 0, lotto: 0, tag: 0 }, lastSeen: null, temporaryUntil: ago(-24 * 60) }];
      records.set(id, gold ? [{ id: `gift-${serial}`, currency: "gold", amount: gold, reason: "정착금", createdAt: ago(0) }] : []);
      log(`account:${id}`, {}, { name: displayName, created: username, gold: gold || undefined }, Date.now());
      return temporary(id);
    },
    async changeAccount(id, action) {
      const account = accounts.find(entry => entry.id === id)!, { displayName: name } = account;
      const put = (next: Account) => { accounts = accounts.map(entry => entry.id === id ? next : entry); };
      const write = (after: Record<string, unknown>, before: Record<string, unknown> = {}, note = "") => log(`account:${id}`, before, { name, ...after }, Date.now(), note);
      if (action.action === "correct") {
        records.set(id, [{ id: `correct-${++serial}`, currency: action.currency, amount: action.amount, reason: action.reason, createdAt: ago(0) }, ...recordsOf(id)]);
        put({ ...account, [action.currency]: account[action.currency] + action.amount }); write({ [action.currency]: action.amount }, {}, action.reason);
      } else if (action.action === "gift") { put(give(account, action.gift, action.count, action.reason)); write({ gift: giftText(action.gift, action.count) }, {}, action.reason); }
      else if (action.action === "password") { put({ ...account, temporaryUntil: ago(-24 * 60) }); write({ password: true }); return temporary(id); }
      else if (action.action === "logout") write({ logout: true });
      else if (action.action === "rename") { put({ ...account, displayName: action.displayName }); log(`account:${id}`, { name }, { name: action.displayName }, Date.now()); }
      else { const key = ({ suspend: "suspended", hideRank: "rankHidden", stopChat: "chatOff" } as const)[action.action]; put({ ...account, [key]: action.on }); write({ [key]: action.on }, { name, [key]: !action.on }); }
      return { accounts };
    },
    async giveEveryone({ gift, count, reason }) {
      accounts = accounts.map(account => account.suspended ? account : give(account, gift, count, reason));
      log("account:everyone", {}, { gift: giftText(gift, count) }, Date.now(), reason);
      return { accounts };
    },
    photos: async () => [],
    settlePhoto: async () => [],
    reports: async () => reports,
    async settleReport(kind, id, action) {
      reports = reports.flatMap(item => item.kind !== kind || item.id !== id ? [item] : action === "keep" ? [] : [{ ...item, hiddenAt: action === "hide" ? Date.now() : null }]).filter(item => action !== "show" || item.kind !== kind || item.id !== id);
      return reports;
    },
  };
}
export const previewSwitchName = switchGameName;
