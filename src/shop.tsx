import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Inventory, KujiPurchaseInput, KujiResponse, KujiState, LedgerEntry, LottoNotice, LottoPurchaseInput, LottoResponse, LottoState, ShopKind, ShopState, SpeettoPurchaseInput, SpeettoResponse, SpeettoState, SlotResponse, SlotSpinInput, SlotState, NicknameTagState, NicknameTagView, TagDrawInput, TagEvolveInput, TagResponse } from "../shared/types";
import { MAX_TICKET_BATCH, lottoDrawAt } from "../shared/balance";
import { restsNow } from "../shared/game-switches";
import { closedMessage } from "../shared/guides";
import { outsideHours } from "../shared/shop-rules";
import { useTick } from "./play-window";
import { noticeDate } from "./lotto-notice";
import { accountChanged, api, refusedByServer } from "./api";
import { createShopPreview } from "./shop-preview";
import { createRequestGate, savedPending, type PendingPurchase } from "./shop-requests";

type ShopResponse = ShopState | KujiResponse | LottoResponse | SpeettoResponse | SlotResponse | TagResponse;
type ReadKind = ShopKind | "shop";
/** Whether a write's answer already holds what a read of `kind` would fetch. */
const SECTION: Record<ShopKind, string> = { kuji: "kuji", lotto: "lotto", speetto: "speetto", slot: "slot", tag: "tags" };
const covers = (answer: ShopResponse, kind: ReadKind) => kind === "shop" || SECTION[kind] in answer;
interface ShopContextValue extends ShopState {
  /** Names this account's device-local notes (e.g. which draw was already shown). */
  accountKey: string;
  /** Products the operator has stopped selling for now (`kuji`, `lotto`, `speetto`, `slot`, `tag`). */
  off: readonly string[];
  /** Why a product in `off` is not sold, in words. */
  closedText: (kind: ShopKind) => string;
  kuji: KujiState | null;
  lotto: LottoState | null;
  speetto: SpeettoState | null;
  slot: SlotState | null;
  tags: NicknameTagState | null;
  loading: boolean;
  error: string;
  pending: PendingPurchase | null;
  refresh: (kind?: ShopKind) => Promise<void>;
  buyKuji: (input: KujiPurchaseInput) => Promise<KujiResponse>;
  buyLotto: (input: LottoPurchaseInput) => Promise<LottoResponse>;
  buySpeetto: (input: SpeettoPurchaseInput) => Promise<SpeettoResponse>;
  spinSlot: (input: SlotSpinInput) => Promise<SlotResponse>;
  drawTag: (input: TagDrawInput) => Promise<TagResponse>;
  /** Not a purchase: wearing or removing a tag never changes a balance. */
  equipTag: (tagId: string | null) => Promise<TagResponse>;
  discardTag: (tagId: string) => Promise<TagResponse>;
  /** One evolution attempt; the request id makes a retry return the same result. */
  evolveTag: (input: TagEvolveInput) => Promise<TagResponse>;
  /** Records that a speetto was scratched, so it stays open on every device. */
  revealSpeetto: (ticketId: string | string[]) => Promise<void>;
  claimPreviewLaunchGift: () => { inventory: Inventory; awarded: boolean };
}
const SHOP_KINDS: readonly ShopKind[] = ["kuji", "lotto", "speetto", "slot", "tag"];
const ShopContext = createContext<ShopContextValue | null>(null);
export function useShop(): ShopContextValue {
  const value = useContext(ShopContext);
  if (!value) throw new Error("ShopProvider is missing");
  return value;
}
/** The same screens consume server state or an isolated, serverless preview. */
export function ShopProvider({ children, preview, accountKey, off = [], initial, previewGoldBonus, previewGameGold, previewAttendanceDate, transact, onPreviewChange, onServerRead, onAccountChanged }: {
  children: ReactNode;
  preview: boolean;
  accountKey: string;
  off?: readonly string[];
  initial: ShopState;
  previewGoldBonus: number;
  previewGameGold: number;
  previewAttendanceDate: string;
  transact: <T>(action: () => Promise<T>) => Promise<T>;
  onPreviewChange: (state: ShopResponse, ledger: LedgerEntry[], score: number, lottoNotice: LottoNotice | null, tag: NicknameTagView | null) => void;
  onServerRead: (state: ShopResponse) => void;
  onAccountChanged: () => void;
}) {
  const storageKey = `yegoom3:shop:pending:${accountKey}`;
  const previewEngine = useRef<ReturnType<typeof createShopPreview> | null>(null);
  if (preview && !previewEngine.current) previewEngine.current = createShopPreview(initial.gold, previewGoldBonus, previewAttendanceDate);
  const latestPreviewBonus = useRef({ amount: previewGoldBonus, date: previewAttendanceDate, gameGold: previewGameGold });
  latestPreviewBonus.current = { amount: previewGoldBonus, date: previewAttendanceDate, gameGold: previewGameGold };
  const syncPreview = useCallback(() => {
    previewEngine.current?.setAttendanceBonus(latestPreviewBonus.current.amount, latestPreviewBonus.current.date);
    previewEngine.current?.setGameGoldBonus(latestPreviewBonus.current.gameGold);
    return previewEngine.current;
  }, []);
  const [state, setState] = useState<ShopState>(() => previewEngine.current?.read() ?? initial);
  const [kuji, setKuji] = useState<KujiState | null>(null);
  const [lotto, setLotto] = useState<LottoState | null>(null);
  const [speetto, setSpeetto] = useState<SpeettoState | null>(null);
  const [slot, setSlot] = useState<SlotState | null>(null);
  const [tags, setTags] = useState<NicknameTagState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingPurchase | null>(() => preview ? null : savedPending(storageKey));
  const pendingRef = useRef(pending);
  const mounted = useRef(true);
  // Reads, purchases and tag changes all pass this gate, so `loading` is cleared
  // by whichever of them ends last, and by nothing while another still runs.
  const gateRef = useRef<ReturnType<typeof createRequestGate<ReadKind>> | null>(null);
  gateRef.current ??= createRequestGate<ReadKind>(value => { if (mounted.current) setLoading(value); });
  const gate = gateRef.current;
  const callbacks = useRef({ transact, onPreviewChange, onServerRead, onAccountChanged });
  callbacks.current = { transact, onPreviewChange, onServerRead, onAccountChanged };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    // A bootstrap refresh after a purchase replaces the wallet. It carries today's
    // free uses too; keep the last known ones if an older caller omits them, so
    // the merged 이용권 count never drops to owned tickets only.
    if (!preview && !gate.writing()) setState(current => ({ ...initial, free: initial.free ?? current.free, freeLimits: initial.freeLimits ?? current.freeLimits }));
  }, [preview, initial.gold, initial.inventory.lottoTickets, initial.inventory.speettoTickets, initial.inventory.tagTickets, initial.canPurchase, initial.serverTime,
    initial.free?.lotto, initial.free?.speetto, initial.free?.slot, initial.free?.tag,
    initial.freeLimits?.lotto, initial.freeLimits?.speetto, initial.freeLimits?.slot, initial.freeLimits?.tag]);
  const remember = useCallback((value: PendingPurchase | null) => {
    pendingRef.current = value;
    if (mounted.current) setPending(value);
    if (preview) return;
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* In-memory retry still works when browser storage is unavailable. */ }
  }, [preview, storageKey]);
  const apply = useCallback((next: ShopResponse) => {
    if (!mounted.current) return;
    setState(current => ({ gold: next.gold, inventory: next.inventory, canPurchase: next.canPurchase, serverTime: next.serverTime,
      free: next.free ?? current.free, freeLimits: next.freeLimits ?? current.freeLimits }));
    if ("kuji" in next) setKuji(next.kuji);
    if ("lotto" in next) setLotto(next.lotto);
    if ("speetto" in next) setSpeetto(next.speetto);
    if ("slot" in next) setSlot(next.slot);
    if ("tags" in next) setTags(next.tags);
    if (previewEngine.current) callbacks.current.onPreviewChange(next, previewEngine.current.ledger, previewEngine.current.score, previewEngine.current.lottoNotice(new Date(next.serverTime)), previewEngine.current.equippedTag);
  }, []);
  useEffect(() => {
    const engine = syncPreview();
    if (engine) apply(engine.read());
  }, [previewGoldBonus, previewGameGold, previewAttendanceDate, syncPreview, apply]);
  useEffect(() => {
    if (!preview) return;
    const now = Date.now();
    const todayDraw = lottoDrawAt(noticeDate(now));
    const nextDraw = todayDraw > now ? todayDraw : todayDraw + 86_400_000;
    const timer = window.setTimeout(() => {
      const engine = syncPreview();
      if (engine) apply(engine.read());
    }, nextDraw - now);
    return () => clearTimeout(timer);
  }, [preview, state.serverTime, syncPreview, apply]);
  const refresh = useCallback(async (kind?: ShopKind) => {
    // During a write the read is owed: the gate hands it back when the write ends.
    const read = gate.beginRead(kind ?? "shop");
    if (!read) return;
    try {
      const engine = syncPreview();
      const next = engine ? engine.read(kind)
        : await (kind ? api[kind](accountKey) : api.shop(accountKey));
      // An answer overtaken by a newer read or a write never replaces their state.
      if (!mounted.current || !read.current()) return;
      apply(next);
      setError("");
      if (!previewEngine.current) callbacks.current.onServerRead(next);
    } catch (e) {
      if (!mounted.current || !read.current()) return;
      if (accountChanged(e)) callbacks.current.onAccountChanged();
      setError(e instanceof Error ? e.message : "상점을 불러오지 못했어요.");
    } finally {
      read.end();
    }
  }, [accountKey, apply, syncPreview, gate]);
  /** One write at a time (callers check first). It overtakes any read in
   * flight; that read, or one asked for meanwhile, runs again afterwards unless
   * this write's answer already carries it (always, after a failure). */
  const write = useCallback(async <T extends ShopResponse>(action: () => Promise<T>): Promise<T> => {
    const writing = gate.beginWrite();
    let answer: ShopResponse | null = null;
    try {
      const next = await callbacks.current.transact(action);
      apply(next);
      answer = next;
      return next;
    } finally {
      const owed = writing.end(kind => answer !== null && covers(answer, kind));
      if (owed && mounted.current) void refresh(owed.kind === "shop" ? undefined : owed.kind);
    }
  }, [apply, refresh, gate]);
  const purchase = useCallback(async <T extends ShopResponse>(attempt: PendingPurchase, action: () => Promise<T>): Promise<T> => {
    if (gate.writing()) throw new Error("구매를 확인하고 있어요. 잠시 기다려 주세요.");
    const previous = pendingRef.current;
    if (previous && JSON.stringify(previous) !== JSON.stringify(attempt)) {
      throw new Error("진행 중인 구매 화면에서 구매 결과를 먼저 확인해 주세요.");
    }
    remember(attempt);
    setError("");
    try {
      const next = await write(action);
      remember(null);
      return next;
    } catch (e) {
      // A lost response may follow a committed purchase. Keep the same request
      // and payload across routes/reloads until its persisted receipt is read.
      // The operator switch is checked before receipt lookup. A pause rejects
      // a new attempt but cannot settle a purchase from before the pause.
      if (preview || refusedByServer(e, previous !== null)) remember(null);
      if (mounted.current) setError(e instanceof Error ? e.message : "구매 결과를 확인하지 못했어요. 다시 확인해 주세요.");
      throw e;
    }
  }, [preview, remember, write, gate]);
  const buyKuji = useCallback((input: KujiPurchaseInput) => purchase({ kind: "kuji", input }, async () => {
    const engine = syncPreview();
    return engine ? engine.buyKuji(input) : api.buyKuji(input, accountKey);
  }), [accountKey, purchase, syncPreview]);
  const buyLotto = useCallback((input: LottoPurchaseInput) => purchase({ kind: "lotto", input }, async () => {
    const engine = syncPreview();
    return engine ? engine.buyLotto(input) : api.buyLotto(input, accountKey);
  }), [accountKey, purchase, syncPreview]);
  const buySpeetto = useCallback((input: SpeettoPurchaseInput) => purchase({ kind: "speetto", input }, async () => {
    const engine = syncPreview();
    return engine ? engine.buySpeetto(input) : api.buySpeetto(input, accountKey);
  }), [accountKey, purchase, syncPreview]);
  const spinSlot = useCallback((input: SlotSpinInput) => purchase({ kind: "slot", input }, async () => {
    const engine = syncPreview();
    return engine ? engine.spinSlot(input) : api.spinSlot(input, accountKey);
  }), [accountKey, purchase, syncPreview]);
  const drawTag = useCallback((input: TagDrawInput) => purchase({ kind: "tag", input }, async () => {
    const engine = syncPreview();
    return engine ? engine.drawTag(input) : api.drawTag(input, accountKey);
  }), [accountKey, purchase, syncPreview]);
  /** Wearing, discarding and evolving are writes like a purchase (they end
   * through the same gate) but keep no pending request: their own screens ask
   * again. `failure` is the provider-level message, where one is shown. */
  const changeTags = useCallback(async (action: () => Promise<TagResponse>, failure?: string): Promise<TagResponse> => {
    if (gate.writing() || pendingRef.current) throw new Error("진행 중인 구매 결과를 먼저 확인해 주세요.");
    setError("");
    try {
      return await write(action);
    } catch (e) {
      if (failure && mounted.current) setError(e instanceof Error ? e.message : failure);
      throw e;
    }
  }, [write, gate]);
  const equipTag = useCallback((tagId: string | null) => changeTags(async () => {
    const engine = syncPreview();
    return engine ? engine.equipTag(tagId) : api.equipTag(tagId, accountKey);
  }, "별명 태그를 바꾸지 못했어요."), [accountKey, changeTags, syncPreview]);
  const discardTag = useCallback((tagId: string) => changeTags(async () => {
    const engine = syncPreview();
    return engine ? engine.discardTag(tagId) : api.discardTag(tagId, accountKey);
  }, "별명 태그를 버리지 못했어요."), [accountKey, changeTags, syncPreview]);
  const evolveTag = useCallback((input: TagEvolveInput) => changeTags(async () => {
    const engine = syncPreview();
    return engine ? engine.evolveTag(input) : api.evolveTag(input, accountKey);
  }), [accountKey, changeTags, syncPreview]);
  const revealSpeetto = useCallback(async (ticketId: string | string[]) => {
    const engine = syncPreview();
    const checkAccount = (error: unknown) => {
      if (mounted.current && accountChanged(error)) callbacks.current.onAccountChanged();
    };
    const markRevealed = (ids: Set<string>) => {
      setSpeetto(current => current && { tickets: current.tickets.map(ticket => ids.has(ticket.id) ? { ...ticket, revealed: true } : ticket) });
    };
    if (typeof ticketId === "string") {
      // Manual scratching opens immediately, even while the save is in flight.
      markRevealed(new Set([ticketId]));
      if (engine) engine.revealSpeetto(ticketId);
      else await api.revealSpeetto({ ticketId }, accountKey).catch(checkAccount);
      return;
    }
    // A day's tickets may span several purchases. Save specific IDs so another
    // device's newer tickets stay covered. A failed batch can be retried.
    for (let i = 0; i < ticketId.length; i += MAX_TICKET_BATCH) {
      const ticketIds = ticketId.slice(i, i + MAX_TICKET_BATCH);
      if (engine) engine.revealSpeetto(ticketIds);
      else await api.revealSpeetto({ ticketIds }, accountKey).catch(error => {
        checkAccount(error);
        throw error;
      });
      markRevealed(new Set(ticketIds));
    }
  }, [accountKey, syncPreview]);
  const claimPreviewLaunchGift = useCallback(() => {
    const engine = syncPreview();
    if (!engine) throw new Error("미리보기에서만 사용할 수 있어요.");
    if (gate.writing() || pendingRef.current) throw new Error("진행 중인 구매 결과를 먼저 확인해 주세요.");
    gate.supersedeRead();
    const result = engine.claimLaunchGift();
    apply(result.state);
    return { inventory: result.state.inventory, awarded: result.awarded };
  }, [syncPreview, apply, gate]);
  // Outside its hours a product is closed like one the operator has turned off. A purchase whose
  // receipt was lost can still be asked about.
  const now = useTick(30_000);
  const shut = SHOP_KINDS.filter(kind => pending?.kind !== kind && outsideHours(kind, now));
  const closedText = (kind: ShopKind) => (off.includes(kind) ? null : outsideHours(kind, now)) ?? closedMessage(kind, restsNow(kind) ? "rest" : "off");
  return <ShopContext.Provider value={{ ...state, accountKey, off: [...off, ...shut], closedText, kuji, lotto, speetto, slot, tags, loading, error, pending, refresh, buyKuji, buyLotto, buySpeetto, spinSlot, drawTag, equipTag, discardTag, evolveTag, revealSpeetto, claimPreviewLaunchGift }}>{children}</ShopContext.Provider>;
}

/** One 이용권 count per item: today's free uses (spent first, reset at KST
 * midnight) plus owned tickets. The slot machine has only the daily ones. */
export function ticketCount(kind: "lotto" | "speetto" | "slot" | "tag", state: Pick<ShopState, "inventory" | "free">): number {
  const free = state.free?.[kind] ?? 0;
  if (kind === "lotto") return free + state.inventory.lottoTickets;
  if (kind === "speetto") return free + state.inventory.speettoTickets;
  if (kind === "tag") return free + state.inventory.tagTickets;
  return free;
}
