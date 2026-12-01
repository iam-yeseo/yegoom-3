// 예굼탐정단 — the signed-in client: the Worker judges every action and keeps the
// run, so it can be picked up again on any device. This file holds no answers.
import { NO_PROGRESS, type BoardEntry, type EpisodeProgress, type MysteryActInput, type MysteryKeepInput, type MysteryStartInput, type MysteryState, type MysteryView, type MysteryWriteResponse, type SeasonState } from "../../shared/mystery/types";
import type { ActResult, MysteryClient, MysterySeason } from "./client";

/** The four requests, as src/api.ts makes them. A failure carries the HTTP status and the server's code. */
export interface MysteryApi {
  season(): Promise<SeasonState>;
  state(episodeId: string): Promise<MysteryState>;
  start(input: MysteryStartInput): Promise<MysteryState>;
  act(input: MysteryActInput): Promise<MysteryWriteResponse>;
  keep(input: MysteryKeepInput): Promise<MysteryWriteResponse>;
}
interface Failure { status?: number; code?: string }
/** Answers that mean "this run is no longer what you think it is": load the latest. */
const stale = (error: unknown) => {
  const { status, code } = (error ?? {}) as Failure;
  return status === 409 || status === 404 && code === "RUN_NOT_FOUND";
};
/** The request may or may not have arrived (no answer came back). */
const unanswered = (error: unknown) => ((error ?? {}) as Failure).status === 0 && ((error ?? {}) as Failure).code !== "OFFLINE";

export function createServerMysteryClient(options: { api: MysteryApi; episodeId: string; newId: () => string }): MysteryClient {
  const { api, episodeId, newId } = options;
  let view: MysteryView | null = null;
  let revision = 0;
  let currentRunId: string | null = null;
  let progress: EpisodeProgress = { ...NO_PROGRESS, endingsSeen: [] };
  let board: BoardEntry[] = [];
  let canPlay = true;
  let lastRequest: { id: string; result: ActResult } | null = null;

  const take = (state: MysteryState) => {
    view = state.status === "ready" ? state.view : null;
    currentRunId = state.runId ?? view?.run.runId ?? null;
    revision = state.revision; progress = state.progress; board = state.board; canPlay = state.canPlay;
  };
  const wrote = (response: MysteryWriteResponse) => {
    view = response.view; revision = response.revision;
    if (response.progress) progress = response.progress;
    if (response.board) board = response.board;
  };
  /** A lost answer is asked for once more under the same request id, which the server replays. */
  async function twice<T>(send: () => Promise<T>): Promise<T> {
    try { return await send(); } catch (error) {
      if (!unanswered(error)) throw error;
      return send();
    }
  }

  return {
    async load() {
      const state = await api.state(episodeId);
      take(state);
      return state.status === "ready" && state.view ? { status: "ready", view: state.view } : { status: state.status === "outdated" ? "outdated" : "empty" };
    },
    async start() {
      const input = { episodeId, requestId: newId(), previousRunId: currentRunId, previousRevision: revision };
      const state = await twice(() => api.start(input));
      take(state); lastRequest = null;
      if (!state.view) throw new Error("새 조사를 시작하지 못했어요.");
      return state.view;
    },
    async act(action, requestId, extra, expectedRunId) {
      if (expectedRunId && view?.run?.runId !== expectedRunId) return { status: "conflict" };
      if (lastRequest?.id === requestId) return lastRequest.result;
      if (!view) return { status: "no_run" };
      const input: MysteryActInput = { runId: view.run.runId, revision, requestId, action, ...extra };
      let response: MysteryWriteResponse;
      try { response = await twice(() => api.act(input)); } catch (error) {
        if (stale(error)) return { status: "conflict" };
        throw error;
      }
      wrote(response);
      const result: ActResult = { status: "ok", view: response.view, outcome: response.outcome! };
      lastRequest = { id: requestId, result };
      return result;
    },
    async keep(patch, expectedRunId) {
      if (expectedRunId && view?.run?.runId !== expectedRunId) return { status: "conflict" };
      if (!view) return { status: "no_run" };
      // A finished run takes no more bookkeeping, and an unchanged one needs no request.
      if (view.run.status !== "playing" || !patch.force && !patch.addActiveMs && (patch.sceneId ?? view.run.sceneId) === view.run.sceneId) return { status: "ok", view };
      const input = { runId: view.run.runId, revision, requestId: newId(), sceneId: patch.sceneId, addActiveMs: patch.addActiveMs };
      try { wrote(await twice(() => api.keep(input))); } catch (error) {
        if (stale(error)) return { status: "conflict" };
        throw error;
      }
      return { status: "ok", view: view! };
    },
    progress: () => progress,
    board: () => board,
    persistent: () => true,
    changedElsewhere: () => false,
    canPlay: () => canPlay,
  };
}

/** The signed-in season: the Worker says where each episode stands. */
export function createServerSeason(options: { api: MysteryApi; newId: () => string }): MysterySeason {
  const clients = new Map<string, MysteryClient>();
  return {
    season: () => options.api.season(),
    episode(episodeId) {
      let client = clients.get(episodeId);
      if (!client) { client = createServerMysteryClient({ ...options, episodeId }); clients.set(episodeId, client); }
      return client;
    },
  };
}
