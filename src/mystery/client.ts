// 예굼탐정단 — the one interface the screens use to play. Two clients implement
// it: the preview's (local-client.ts: judges in the browser, saves on this
// device) and the signed-in one (server-client.ts: the Worker judges and saves).
import type { BoardEntry, Bookkeeping, EpisodeProgress, MysteryAction, MysteryView, Outcome, SeasonState } from "../../shared/mystery/types";

export type LoadResult =
  | { status: "empty" }
  | { status: "ready"; view: MysteryView }
  /** A save exists but cannot be read; it is left untouched until a new run is started. */
  | { status: "corrupt" }
  /** A save from older content: it cannot be continued. */
  | { status: "outdated" };
export type ActResult =
  | { status: "ok"; view: MysteryView; outcome: Outcome }
  /** The run changed somewhere else (another tab or device): nothing was written. */
  | { status: "conflict" }
  | { status: "no_run" };
export type KeepResult = { status: "ok"; view: MysteryView } | { status: "conflict" } | { status: "no_run" };

export interface MysteryClient {
  load(): Promise<LoadResult>;
  /** Starts a new run, replacing any run in progress. Records are kept. */
  start(): Promise<MysteryView>;
  /** Judges one action and saves the result. A repeated requestId returns the
   * first answer again. `extra` rides along so one request also saves the
   * scene in view and the play time since the last save. */
  act(action: MysteryAction, requestId: string, extra?: Bookkeeping, expectedRunId?: string): Promise<ActResult>;
  /** Saves viewer bookkeeping that is not a game action. `force` saves even
   * when nothing changed (a manual save). */
  keep(patch: Bookkeeping & { force?: boolean }, expectedRunId?: string): Promise<KeepResult>;
  /** This player's record, as of the last answer from `load`, `start` or `act`. */
  progress(): EpisodeProgress;
  /** Everyone's first clears, fastest first, as of the last `load` or completed run. */
  board(): BoardEntry[];
  /** False when the run cannot be stored (it then lives in memory only). */
  persistent(): boolean;
  /** True when the stored run is known to be no longer the one this client last wrote. */
  changedElsewhere(): boolean;
  /** False for an account that may only look (an administrator). */
  canPlay(): boolean;
}

/** The whole season: where each episode stands, and a client for playing one of them. */
export interface MysterySeason {
  season(): Promise<SeasonState>;
  /** The same client every time for the same episode, so a run kept only in memory survives going back to the list. */
  episode(episodeId: string): MysteryClient;
}
