import { RESUMABLE, type OlympicSport } from "../../shared/olympics/rules";

/** Where this device keeps games until the server has them (client.ts). */
export const gamesKey = (owner: string) => `yegoom3:olympics:games:${owner}`;
/** A tab that plays says so more often than this. */
export const LIVE_MS = 20_000;
/** Whether a game of today that is over still waits to be sent. The Olympic
 * screens send it as they open; home only has to say so. */
export function hasUnsent(owner: string, date: string | null): boolean {
  try {
    const games = JSON.parse(localStorage.getItem(gamesKey(owner)) ?? "[]") as { sport: OlympicSport; date: string; live: boolean; at: number }[];
    return Array.isArray(games) && games.some(game => game?.date === date && (!game.live || (!RESUMABLE[game.sport] && Date.now() - game.at > LIVE_MS)));
  } catch { return false; }
}
