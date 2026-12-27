import { useCallback, useEffect, useState } from "react";
import type { MarketClock } from "../shared/stock-types";

/** `again`: read once more after this many milliseconds even though no tick is due. */
export type Clocked = { market: MarketClock; serverTime: string; again?: number } | null;
/** A manual retry, coming back to this tab, and the next tick all restart the
 * same schedule. A slower, superseded read must never restore an older quote. */
export function useTickPolling(load: (current: () => boolean) => Promise<Clocked>) {
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    let generation = 0;
    let timer = 0;
    let retryAfter = 30_000;
    const run = async () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      const id = ++generation;
      const current = () => id === generation;
      setRefreshing(true);
      const result = await load(current);
      if (!current()) return;
      setRefreshing(false);
      if (!result) {
        timer = window.setTimeout(run, retryAfter);
        retryAfter = Math.min(2 * retryAfter, 300_000);
        return;
      }
      retryAfter = 30_000;
      if (!result.market.nextTickAt && result.again === undefined) return;
      const serverNow = Date.parse(result.serverTime);
      const wait = result.market.nextTickAt ? Date.parse(result.market.nextTickAt) - serverNow + 5_000 : Infinity;
      timer = window.setTimeout(run, Math.min(Math.max(Math.min(wait, result.again ?? Infinity), 5_000), 6 * 3_600_000));
    };
    void run();
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    return () => {
      generation++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
    };
  }, [load, attempt]);
  return { refresh, refreshing };
}
