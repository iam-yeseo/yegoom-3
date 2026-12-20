import { useCallback, useEffect, useRef } from "react";
import { ApiFailure } from "../api";

/** Bingo and Toilet poll while open. A write supersedes a pending read, and
 * even an unchanged response must belong to the viewer who opened the screen. */
export function useGameViewer(userId: string, clear: () => void, onAccountChanged?: () => void) {
  const callbacks = useRef({ clear, onAccountChanged });
  callbacks.current = { clear, onAccountChanged };
  const sequence = useRef(0);
  const pending = useRef(false);
  useEffect(() => () => { sequence.current++; pending.current = false; }, [userId]);

  return useCallback(async <T extends { viewerId: string }>(mode: "read" | "write", send: () => T | Promise<T>): Promise<T | null> => {
    if (mode === "read" && pending.current) return null;
    const current = ++sequence.current;
    pending.current = true;
    try {
      const next = await send();
      if (sequence.current !== current) return null;
      if (next.viewerId === userId) return next;
    } catch (error) {
      if (sequence.current !== current) return null;
      if (!(error instanceof ApiFailure && (error.status === 401 || error.code === "ACCOUNT_CHANGED"))) throw error;
    } finally {
      if (sequence.current === current) pending.current = false;
    }
    callbacks.current.clear();
    callbacks.current.onAccountChanged?.();
    return null;
  }, [userId]);
}
