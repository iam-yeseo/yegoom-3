import { useCallback, useEffect, useRef } from "react";
import { ANSWER_LIMIT_MS, ApiFailure } from "../api";

/** Bingo and Toilet poll while open. A write supersedes a pending read, and
 * even an unchanged response must belong to the viewer who opened the screen.
 * A read the phone slept through no longer holds back the next one: timers stop
 * while it sleeps, so the request's own time limit would only start again. */
export function useGameViewer(userId: string, clear: () => void, onAccountChanged?: () => void) {
  const callbacks = useRef({ clear, onAccountChanged });
  callbacks.current = { clear, onAccountChanged };
  const sequence = useRef(0);
  /** Reads wait for the request in flight until this time; 0 when there is none. */
  const busyUntil = useRef(0);
  useEffect(() => () => { sequence.current++; busyUntil.current = 0; }, [userId]);

  return useCallback(async <T extends { viewerId: string }>(mode: "read" | "write", send: () => T | Promise<T>): Promise<T | null> => {
    if (mode === "read" && Date.now() < busyUntil.current) return null;
    const current = ++sequence.current;
    busyUntil.current = mode === "read" ? Date.now() + ANSWER_LIMIT_MS : Infinity;
    try {
      const next = await send();
      if (sequence.current !== current) return null;
      if (next.viewerId === userId) return next;
    } catch (error) {
      if (sequence.current !== current) return null;
      if (!(error instanceof ApiFailure && (error.status === 401 || error.code === "ACCOUNT_CHANGED"))) throw error;
    } finally {
      if (sequence.current === current) busyUntil.current = 0;
    }
    callbacks.current.clear();
    callbacks.current.onAccountChanged?.();
    return null;
  }, [userId]);
}
