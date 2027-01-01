import type { AdminState } from "../../shared/admin";
import { changesProblem, readLive, startsAt, type ConsoleChange } from "../../shared/console";
import { CONSOLE_FIELDS } from "../../shared/console-fields";
import { SWITCHES, switchGameName, type GameSwitches } from "../../shared/game-switches";
import { liveValue, setLiveRows, type LiveRow } from "../../shared/live";
import type { OpsClient } from "./client";
import { kstDay } from "./dates";

const NAME = "운영 미리보기";
/** The preview's own operator: saved values count in this page at once, and nothing is sent anywhere. */
export function createPreviewClient(onSwitches: (switches: GameSwitches) => void): OpsClient {
  let rows: LiveRow[] = [], changes: ConsoleChange[] = [], serial = 0;
  let owners: { row: LiveRow; id: string }[] = [];
  let switches = Object.fromEntries(SWITCHES.map(item => [item.id, true])) as GameSwitches;
  let marketHolidays: AdminState["marketHolidays"] = [];
  let ai: AdminState["stock"]["ai"] = { enabled: true, provider: "openai", keys: { anthropic: false, openai: false }, keyConfigured: false, today: { calls: 0, costMicroUsd: 0 }, month: { calls: 0, costMicroUsd: 0 } };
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
    sendNotice: async () => undefined,
    photos: async () => [],
    settlePhoto: async () => [],
  };
}
export const previewSwitchName = switchGameName;
