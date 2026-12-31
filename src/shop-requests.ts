import type { KujiPurchaseInput, LottoPurchaseInput, SpeettoPurchaseInput, SlotSpinInput, TagDrawInput } from "../shared/types";

export type PendingPurchase =
  | { kind: "kuji"; input: KujiPurchaseInput }
  | { kind: "lotto"; input: LottoPurchaseInput }
  | { kind: "speetto"; input: SpeettoPurchaseInput }
  | { kind: "slot"; input: SlotSpinInput }
  | { kind: "tag"; input: TagDrawInput };
export function savedPending(key: string): PendingPurchase | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as PendingPurchase | null;
    if (!value || typeof value.input?.requestId !== "string") return null;
    if (value.kind === "kuji") {
      // An old pending order may recover a receipt, never authorize a new purchase.
      value.input.expectedCost ??= 0;
      return Number.isSafeInteger(value.input.boardId) && Array.isArray(value.input.positions) ? value : null;
    }
    if (value.kind === "lotto") return Array.isArray(value.input.numbers) && ["gold", "ticket", "free"].includes(value.input.payment) ? value : null;
    if (value.kind === "speetto") return ["gold", "ticket", "free"].includes(value.input.payment) ? value : null;
    if (value.kind === "slot" || value.kind === "tag") {
      // Older tabs saved no price. Recover a paid receipt, but never authorize a new debit.
      value.input.maxGold ??= 0;
      return value;
    }
    return null;
  } catch { return null; }
}

/** Orders one screen family's reads and writes, and owns its loading flag.
 *
 * - At most one read counts: a newer read supersedes an older one, whose late
 *   answer is then ignored (`current()` is false).
 * - A write supersedes the read in flight too, and reads asked for during a
 *   write wait for it. Either way the read is run again after the write,
 *   unless the write's own answer already carries what it would have fetched.
 * - `loading` is on while a read or a write that still counts is in flight and
 *   goes off exactly when the last of them ends: never while another is still
 *   running, and never left on by a superseded request. */
export function createRequestGate<Kind>(setLoading: (loading: boolean) => void) {
  let generation = 0;
  let reading: { generation: number; kind: Kind } | null = null;
  let writing = false;
  let deferred: { kind: Kind } | null = null;
  return {
    writing: () => writing,
    /** Starts a read. Null while a write is in flight: the read runs after it. */
    beginRead(kind: Kind): { current(): boolean; end(): void } | null {
      if (writing) { deferred = { kind }; return null; }
      const mine = ++generation;
      reading = { generation: mine, kind };
      setLoading(true);
      return {
        /** False once a newer read or a write has made this answer stale. */
        current: () => mine === generation,
        end() {
          if (reading?.generation !== mine) return;
          reading = null;
          setLoading(false);
        },
      };
    },
    /** Starts a write; the caller has checked that none is in flight. */
    beginWrite(): { end(covered?: (kind: Kind) => boolean): { kind: Kind } | null } {
      generation++;
      // The read this write overtook would have shown the state before it.
      if (reading) { deferred = { kind: reading.kind }; reading = null; }
      writing = true;
      setLoading(true);
      return {
        /** Ends the write. Returns the read to run next, if one is still owed;
         * loading then stays on for it. */
        end(covered) {
          writing = false;
          const next = deferred;
          deferred = null;
          if (next && !covered?.(next.kind)) return next;
          setLoading(false);
          return null;
        },
      };
    },
    /** State was replaced locally: the read in flight is stale and not owed again. */
    supersedeRead() {
      generation++;
      if (!reading) return;
      reading = null;
      if (!writing) setLoading(false);
    },
  };
}
