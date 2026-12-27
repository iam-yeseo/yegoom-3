import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CatchmindAction, CatchmindGalleryResponse, CatchmindInput, CatchmindPlayer, CatchmindPollResponse, CatchmindResponse, CatchmindState, CatchmindSummary, LedgerEntry } from "../shared/types";
import { playWindow } from "../shared/balance";
import { ANSWER_LIMIT_MS, api, ApiFailure } from "./api";
import { offsetFromAnswer } from "./clock";
import { createCatchmindPreview } from "./catchmind-preview";

export interface PendingCatchmind { action: CatchmindAction; input: CatchmindInput }
interface CatchmindContextValue {
  state: CatchmindState | null;
  loading: boolean;
  busy: boolean;
  error: string;
  pending: PendingCatchmind | null;
  /** True from 23:50 to midnight KST on the server's clock: publishing and
   * guessing are closed, whatever the board's permissions say. It follows the
   * clock on its own; no change to the board (or a request) is needed. */
  playClosed: boolean;
  refresh: () => Promise<void>;
  serverNow: () => number;
  myGallery: (before?: number, roundId?: string) => Promise<CatchmindGalleryResponse>;
  gallery: (before?: number) => Promise<CatchmindGalleryResponse>;
  mutate: (action: CatchmindAction, input: CatchmindInput) => Promise<CatchmindResponse>;
}
const Context = createContext<CatchmindContextValue | null>(null);
export function useCatchmind(): CatchmindContextValue {
  const value = useContext(Context);
  if (!value) throw new Error("CatchmindProvider is missing");
  return value;
}
function readPending(key: string): PendingCatchmind | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as PendingCatchmind | null;
    return value && ["claim", "publish", "guess", "end", "next", "skip"].includes(value.action) &&
      typeof value.input?.requestId === "string" && (value.input.roundId === null || typeof value.input.roundId === "string") ? value : null;
  } catch { return null; }
}
/** Screen effects own visible-only polling; this provider owns shared state and
 * the identity of a mutation whose response may have been lost. */
export function CatchmindProvider({ children, preview, viewer, accountKey, transact, onServerRead, onPreviewChange, onAccountChanged }: {
  children: ReactNode;
  preview: boolean;
  viewer: CatchmindPlayer;
  accountKey: string;
  transact: <T>(action: () => Promise<T>) => Promise<T>;
  onServerRead: (state: CatchmindState) => void;
  onAccountChanged: () => void;
  onPreviewChange: (summary: CatchmindSummary, gold: number, score: number, ledger: LedgerEntry[]) => void;
}) {
  const previewEngine = useRef<ReturnType<typeof createCatchmindPreview> | null>(null);
  if (preview && !previewEngine.current) previewEngine.current = createCatchmindPreview(viewer);
  const initial = useRef<CatchmindResponse | null>(null);
  if (previewEngine.current && !initial.current) initial.current = previewEngine.current.read();
  const storageKey = `yegoom3:catchmind:pending:${accountKey}`;
  const [state, setState] = useState<CatchmindState | null>(() => initial.current?.catchmind ?? null);
  const stateRef = useRef(state);
  const version = useRef<number | null>(initial.current?.version ?? null);
  const clockOffset = useRef<number | null>(null);
  const serverNow = useCallback(() => Date.now() + (clockOffset.current ?? 0), []);
  // The play window is time, not board data: it is kept apart from `state`
  // (which only changes with the board's version) and flips at 23:50 and at
  // midnight by the server's clock, with nothing re-created around it.
  const [playClosed, setPlayClosed] = useState(() => playWindow(Date.now()).closed);
  const windowTimer = useRef(0);
  const followPlayWindow = useCallback((known?: { closed: boolean; changesAt: string }) => {
    const play = known ?? playWindow(serverNow());
    setPlayClosed(play.closed);
    window.clearTimeout(windowTimer.current);
    // A little past the boundary, then by the clock alone: this also reaches a
    // drawer who is not polling. Long waits are fine; a sleeping tab is caught
    // up by the visibility handler below.
    const wait = Date.parse(play.changesAt) - serverNow();
    if (Number.isFinite(wait)) windowTimer.current = window.setTimeout(() => followPlayWindow(), Math.max(0, wait) + 500);
  }, [serverNow]);
  /** Every answer carries the server's clock and its play window, both as they
   * were when the server wrote it. An answer can arrive long after that (the
   * tab slept with the request in flight, say), so it is not taken for "now":
   * the clock moves only as far as the answer's time on the way allows, and a
   * window whose flip has passed by that clock is left to the clock. Otherwise
   * an answer written at 23:55 and read after midnight would close the game
   * again until the next read. */
  const sync = useCallback((next: CatchmindPollResponse, sentAt: number) => {
    clockOffset.current = offsetFromAnswer(clockOffset.current, next.serverTime, sentAt, Date.now());
    const play = next.play;
    if (mounted.current) followPlayWindow(play && Date.parse(play.changesAt) > serverNow() ? play : undefined);
  }, [followPlayWindow, serverNow]);
  useEffect(() => {
    followPlayWindow();
    // Timers do not run on time in a hidden or sleeping tab: read the clock again on return.
    const visible = () => { if (document.visibilityState === "visible") followPlayWindow(); };
    document.addEventListener("visibilitychange", visible);
    return () => { window.clearTimeout(windowTimer.current); document.removeEventListener("visibilitychange", visible); };
  }, [followPlayWindow]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingCatchmind | null>(() => preview ? null : readPending(storageKey));
  const pendingRef = useRef(pending);
  const mounted = useRef(true);
  const writeInFlight = useRef(false);
  const deferredRead = useRef(false);
  const generation = useRef(0);
  /** The next read waits for this one, but not past `until`: timers stop while
   * a phone sleeps, so the request's own time limit would only start again. */
  const readInFlight = useRef<{ generation: number; until: number } | null>(null);
  const callbacks = useRef({ transact, onServerRead, onPreviewChange, onAccountChanged, viewerId: viewer.id });
  callbacks.current = { transact, onServerRead, onPreviewChange, onAccountChanged, viewerId: viewer.id };
  const accountInvalid = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++; }; }, []);
  const apply = useCallback((next: CatchmindResponse, sentAt: number) => {
    sync(next, sentAt);
    if (!mounted.current || (stateRef.current && version.current === next.version)) return;
    // A previous round is immutable. Keep its identity through guesses in the
    // current round, while still allowing refreshed profile metadata to appear.
    const previous = stateRef.current?.previousRound;
    const nextState = previous && next.catchmind.previousRound
      && JSON.stringify(previous) === JSON.stringify(next.catchmind.previousRound)
      ? { ...next.catchmind, previousRound: previous } : next.catchmind;
    version.current = next.version;
    stateRef.current = nextState;
    setState(nextState);
    const engine = previewEngine.current;
    if (engine) callbacks.current.onPreviewChange(engine.summary(), engine.gold, engine.score, engine.ledger);
  }, [sync]);
  useEffect(() => {
    const engine = previewEngine.current;
    if (engine) callbacks.current.onPreviewChange(engine.summary(), engine.gold, engine.score, engine.ledger);
  }, []);
  const remember = useCallback((attempt: PendingCatchmind | null) => {
    pendingRef.current = attempt;
    if (mounted.current) setPending(attempt);
    if (preview) return;
    try {
      if (attempt) sessionStorage.setItem(storageKey, JSON.stringify(attempt));
      else sessionStorage.removeItem(storageKey);
    } catch { /* In-memory retry still works when storage is unavailable. */ }
  }, [storageKey, preview]);
  const invalidateAccount = useCallback(() => {
    if (!mounted.current || preview || accountInvalid.current) return;
    accountInvalid.current = true;
    generation.current++;
    stateRef.current = null; version.current = null; pendingRef.current = null;
    setState(null); setPending(null); setLoading(false);
    setError("로그인한 계정이 바뀌었어요. 화면을 새로고침하고 있어요.");
    // Keep the old account's scoped receipt in sessionStorage: its unknown
    // mutation may have committed and must remain retryable after signing back in.
    callbacks.current.onAccountChanged();
  }, [preview]);
  const refresh = useCallback(async () => {
    if (accountInvalid.current) return;
    if (writeInFlight.current) { deferredRead.current = true; return; }
    if (readInFlight.current?.generation === generation.current && Date.now() < readInFlight.current.until) return;
    const current = ++generation.current;
    readInFlight.current = { generation: current, until: Date.now() + ANSWER_LIMIT_MS };
    // Background polling must not redraw an unchanged board merely to show a
    // loading flag. Initial entry still exposes the existing loading state.
    if (!stateRef.current) setLoading(true);
    const sentAt = Date.now();
    try {
      const next = previewEngine.current ? previewEngine.current.read(version.current ?? undefined) : await api.catchmind(version.current ?? undefined);
      if (!mounted.current || current !== generation.current) return;
      if (!previewEngine.current && next.viewerId !== callbacks.current.viewerId) { invalidateAccount(); return; }
      // Same board or not, the clock and the play window are always current.
      if ('unchanged' in next) { sync(next, sentAt); setError(""); return; }
      const changed = version.current !== next.version || !stateRef.current;
      apply(next, sentAt);
      setError("");
      if (!previewEngine.current && changed) callbacks.current.onServerRead(next.catchmind);
    } catch (e) {
      if (!mounted.current || current !== generation.current) return;
      if (e instanceof ApiFailure && e.status === 401) { invalidateAccount(); return; }
      setError(e instanceof Error ? e.message : "판을 불러오지 못했어요.");
    } finally {
      if (readInFlight.current?.generation === current) readInFlight.current = null;
      if (mounted.current && current === generation.current) setLoading(false);
    }
  }, [apply, sync, invalidateAccount]);
  const mutate = useCallback(async (action: CatchmindAction, input: CatchmindInput): Promise<CatchmindResponse> => {
    if (accountInvalid.current) throw new Error("로그인한 계정을 다시 확인하고 있어요.");
    if (writeInFlight.current) throw new Error("요청을 확인하고 있어요. 잠시 기다려 주세요.");
    const attempt = { action, input };
    if (pendingRef.current && JSON.stringify(pendingRef.current) !== JSON.stringify(attempt)) throw new Error("이전 요청 결과를 먼저 다시 확인해 주세요.");
    generation.current++;
    writeInFlight.current = true;
    setBusy(true);
    setLoading(false);
    setError("");
    remember(attempt);
    try {
      // `transact` may hold the request back behind another: it leaves when this runs.
      let sentAt = Date.now();
      const next = await callbacks.current.transact(async () => {
        sentAt = Date.now();
        return previewEngine.current ? previewEngine.current.mutate(action, input)
          : api.catchmindAction(action, { ...input, expectedUserId: callbacks.current.viewerId });
      });
      if (!previewEngine.current && next.viewerId !== callbacks.current.viewerId) {
        invalidateAccount(); throw new Error("로그인한 계정이 바뀌었어요. 화면을 새로고침하고 있어요.");
      }
      apply(next, sentAt);
      remember(null);
      return next;
    } catch (e) {
      if (e instanceof ApiFailure && (e.code === 'ACCOUNT_CHANGED' || e.status === 401)) {
        invalidateAccount(); throw e;
      }
      if (accountInvalid.current) throw e;
      if (preview || e instanceof ApiFailure && e.status >= 400 && e.status < 500) remember(null);
      if (mounted.current) setError(e instanceof Error ? e.message : "요청 결과를 확인하지 못했어요. 다시 확인해 주세요.");
      throw e;
    } finally {
      writeInFlight.current = false;
      if (mounted.current) setBusy(false);
      if (mounted.current && deferredRead.current) { deferredRead.current = false; void refresh(); }
    }
  }, [apply, remember, preview, refresh, invalidateAccount]);
  const gallery = useCallback(async (before?: number) => previewEngine.current ? previewEngine.current.gallery(before) : api.catchmindGallery(before), []);
  const myGallery = useCallback(async (before?: number, roundId?: string) => previewEngine.current
    ? previewEngine.current.gallery(before, true, roundId)
    : api.myCatchmindGallery(viewer.id, before, roundId), [viewer.id]);
  const value = useMemo(() => ({ state, loading, busy, error, pending, playClosed, refresh, mutate, gallery, myGallery, serverNow }),
    [state, loading, busy, error, pending, playClosed, refresh, mutate, gallery, myGallery, serverNow]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
