import { useLayoutEffect, useMemo } from "react";
import type { ArcadeGame } from "../shared/balance";
import type { ArcadeState, FreeThrowState, OfficialStartInput, SantaState } from "../shared/types";
import { ApiFailure, notSent, refusedByServer } from "./api";

type Game = ArcadeGame | "freethrow" | "santa";
type State = ArcadeState | FreeThrowState | SantaState;

function matches<S extends State>(game: Game, state: S, input: OfficialStartInput): state is S & { current: NonNullable<S["current"]> } {
  const set = state?.current;
  // A fresh opening may be available while the preceding game is still
  // within its promised finish window. Only that exact receipt can resume.
  if (!set || set.slot !== input.expectedSlot
    || (state.slot === input.expectedSlot ? state.available !== false
      : !(set.slotStart < state.slotStart && state.serverNow < set.deadline))
    || set.engine !== input.expectedEngine || set.requestId !== input.requestId || typeof set.id !== "string" || !set.id
    || set.completed !== false || set.finished !== false) return false;
  if (game === "santa") return "drops" in set && Array.isArray(set.drops) && set.drops.length === 0;
  if (game === "freethrow") return "shots" in set && Array.isArray(set.shots) && set.shots.length === 0;
  return "game" in state && state.game === game && "tries" in set && Array.isArray(set.tries) && set.tries.length === 0;
}

/** Keep an unconfirmed start in the tab that requested it. A bare unfinished
 * set on the server is never an invitation to restart an abandoned game. */
export function createOfficialStart(game: Game, userId: string, engine: number, demo: boolean) {
  const key = `yegoom3:start:player:${game}:${userId}`;
  let pending: OfficialStartInput | null = null;
  let generation = 0;
  if (!demo) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      // Before the engine check, tabs stored just the account, slot and id.
      if (saved?.expectedUserId === userId && (saved.expectedEngine === undefined || saved.expectedEngine === engine)
        && Number.isSafeInteger(saved.expectedSlot) && typeof saved.requestId === "string" && saved.requestId)
        pending = { requestId: saved.requestId, expectedUserId: userId, expectedSlot: saved.expectedSlot, expectedEngine: engine };
    } catch { /* Storage may be unavailable. */ }
  }
  function remember(input: OfficialStartInput | null) {
    pending = input;
    if (demo) return;
    try {
      if (input) sessionStorage.setItem(key, JSON.stringify(input));
      else sessionStorage.removeItem(key);
    } catch { /* Still retry in memory. */ }
  }
  function canRetry(state: State | null) {
    return !!state && !!pending && ((pending.expectedSlot === state.slot && state.available) || matches(game, state, pending));
  }
  async function confirm<S extends State>(state: S, start: (input: OfficialStartInput) => Promise<S>) {
    const retry = canRetry(state);
    if (!retry && !state.available) return null;
    const input = retry ? pending! : { requestId: crypto.randomUUID(), expectedSlot: state.slot, expectedUserId: userId, expectedEngine: engine };
    const active = ++generation;
    remember(input);
    // One immediate recheck for a broken response. If it too is lost, the
    // player can confirm the same id after reconnecting or reloading.
    for (let attempt = 0; ; attempt++) {
      try {
        const next = await start(input);
        if (generation !== active) return null;
        if (!matches(game, next, input))
          throw new ApiFailure(0, "시작 기록을 확인하지 못했어요. 다시 확인해 주세요.", "INVALID_RESPONSE");
        remember(null);
        return next;
      } catch (error) {
        if (generation !== active) return null;
        if (refusedByServer(error, retry || attempt > 0) || (!retry && !attempt && notSent(error))) remember(null);
        if (attempt || !pending || !(error instanceof ApiFailure) || notSent(error)
          || (error.status > 0 && error.status < 500)) throw error;
      }
    }
  }
  return { canRetry, confirm, cancel: () => { generation++; } };
}

export function useOfficialStart(game: Game, userId: string, engine: number, demo: boolean) {
  const start = useMemo(() => createOfficialStart(game, userId, engine, demo), [game, userId, engine, demo]);
  // A response after navigation must leave the receipt intact for the next visit.
  useLayoutEffect(() => start.cancel, [start]);
  return start;
}
