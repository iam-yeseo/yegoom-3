import type { OlympicDayResult, OlympicFinishResponse, OlympicStartInput, OlympicStartResponse, OlympicsState } from "../../shared/olympics/types";
import type { OlympicHalf, OlympicSport } from "../../shared/olympics/rules";
import { api } from "../api";
import type { OlympicsPreview } from "./preview";

/** Where the event comes from: the server, or the preview's own engine. */
export interface OlympicsClient {
  state(): Promise<OlympicsState>;
  day(date: string): Promise<OlympicDayResult>;
  start(input: OlympicStartInput): Promise<OlympicStartResponse>;
  save(attemptId: string, inputs: readonly unknown[]): Promise<unknown>;
  finish(attemptId: string, inputs: readonly unknown[]): Promise<OlympicFinishResponse>;
}
type Transact = <T>(action: () => Promise<T>) => Promise<T>;
export const serverOlympics = (owner: string, transact: Transact): OlympicsClient => ({
  state: () => api.olympics(owner), day: date => api.olympicDay(owner, date),
  start: input => transact(() => api.startOlympic(input)),
  save: (attemptId, inputs) => api.saveOlympic(owner, attemptId, inputs),
  finish: (attemptId, inputs) => transact(() => api.finishOlympic(owner, attemptId, inputs)),
});
export const localOlympics = (engine: OlympicsPreview): OlympicsClient => engine;

/** A game's inputs as this device knows them. `live` is still being played;
 * otherwise it is over and waits for the server's answer. */
export interface KeptGame { attemptId: string; sport: OlympicSport; half: OlympicHalf; date: string; inputs: unknown[]; live: boolean; /** Which tab plays it, and when it last said so. */ tab: string; at: number }
const LIVE_MS = 20_000;
/** Kept until the server has the record, so a reload, a lost answer or a closed
 * app re-sends it. A game of a sport that cannot wait is recorded as far as it got. */
export function keptGames(owner: string, preview: boolean) {
  const key = `yegoom3:olympics:games:${owner}`;
  const tab = tabId();
  let memory: KeptGame[] = [];
  function read(): KeptGame[] {
    if (preview) return memory;
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
      return Array.isArray(value) ? value.filter((game): game is KeptGame => typeof game?.attemptId === "string" && Array.isArray(game.inputs)) : [];
    } catch { return memory; }
  }
  function write(games: KeptGame[]) {
    memory = games;
    if (preview) return;
    try { if (games.length) localStorage.setItem(key, JSON.stringify(games)); else localStorage.removeItem(key); } catch { /* Memory still holds them. */ }
  }
  return {
    all: read,
    of: (attemptId: string) => read().find(game => game.attemptId === attemptId) ?? null,
    keep(game: Omit<KeptGame, "tab" | "at">) { write([...read().filter(other => other.attemptId !== game.attemptId), { ...game, tab, at: Date.now() }]); },
    drop(attemptId: string) { write(read().filter(game => game.attemptId !== attemptId)); },
    /** Still on in another tab: not ours to close. */
    playedElsewhere: (game: KeptGame) => game.live && game.tab !== tab && Date.now() - game.at < LIVE_MS,
  };
}
export type KeptGames = ReturnType<typeof keptGames>;
let ownTab = "";
function tabId() {
  if (ownTab) return ownTab;
  try { ownTab = sessionStorage.getItem("yegoom3:olympics:tab") ?? ""; } catch { /* A new one below. */ }
  if (!ownTab) { ownTab = crypto.randomUUID(); try { sessionStorage.setItem("yegoom3:olympics:tab", ownTab); } catch { /* This visit only. */ } }
  return ownTab;
}

/** A start whose answer was lost asks again with the same id: it opens the same
 * game and never a second one. */
export function keptStart(owner: string, preview: boolean) {
  const key = (sport: OlympicSport) => `yegoom3:olympics:start:${owner}:${sport}`;
  const memory = new Map<OlympicSport, { requestId: string; date: string; half: OlympicHalf }>();
  function read(sport: OlympicSport) {
    if (memory.has(sport) || preview) return memory.get(sport) ?? null;
    try { const value = JSON.parse(sessionStorage.getItem(key(sport)) ?? "null"); return typeof value?.requestId === "string" ? value as { requestId: string; date: string; half: OlympicHalf } : null; } catch { return null; }
  }
  return {
    read,
    keep(sport: OlympicSport, value: { requestId: string; date: string; half: OlympicHalf }) { memory.set(sport, value); if (!preview) try { sessionStorage.setItem(key(sport), JSON.stringify(value)); } catch { /* Memory holds it. */ } },
    drop(sport: OlympicSport) { memory.delete(sport); if (!preview) try { sessionStorage.removeItem(key(sport)); } catch { /* Nothing kept. */ } },
  };
}
