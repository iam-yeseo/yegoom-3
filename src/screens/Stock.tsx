import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Character, CloseIcon, Coin, Segmented, Toolbar } from "../components/UI";
import { BottomBar } from "../components/BottomBar";
import { anim, openSheet, pop, toast, useCountUp, useMountMotion, useOnChange } from "../motion";
import { formatDay, formatRecent, formatTime } from "../format";
import { STOCK_RULES, stockInfo, tradeFee, type StockInfo } from "../../shared/stocks";
import { isLimitDown, isLimitUp } from "../../shared/stock-engine";
import type { MarketClock, StockDetailView, StockMarketView, StockNewsItem, StockQuote, StockTradeResponse } from "../../shared/stock-types";
import { dailyCloses } from "../stock-chart";
import type { StockClient } from "../stock-preview";
import type { PendingStockOrder, StockOrderOutcome, StockOrders } from "../stock-orders";
import { ExpandButton, useExpanded, useListMotion } from "./GameTiles";
import "../password.css";
import "../stock.css";

const won = (n: number) => n.toLocaleString("ko-KR");
/** Mount after the quote is available. The first frame shows the real amount,
 * and only subsequent changes animate from the previously displayed value. */
function QuoteAmount({ value, ms }: { value: number; ms?: number }) {
  return won(useCountUp(value, ms));
}
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${won(Math.abs(n))}`;
const percent = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
const upDown = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "");
const changeOf = (stock: StockQuote) => ((stock.price - stock.prevClose) / stock.prevClose) * 100;
const info = (ticker: string) => stockInfo(ticker)!;
const LIMIT = STOCK_RULES.dailyLimit;
const DAY = 86_400_000;
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
/** "18시", "17시 45분". */
const clockText = (value: string) => formatTime(value).replace(" 00분", "");
const monthDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

/** `again`: read once more after this many milliseconds even though no tick is due. */
type Clocked = { market: MarketClock; serverTime: string; again?: number } | null;
/** A manual retry, coming back to this tab, and the next tick all restart the
 * same schedule. A slower, superseded read must never restore an older quote. */
function useTickPolling(load: (current: () => boolean) => Promise<Clocked>) {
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

/** Only a successful server read advances the timestamp, even on a retry. */
function StaleQuote({ lastUpdate, canTrade = false }: { lastUpdate: string; canTrade?: boolean }) {
  return <div className="stock-stale" role="alert">
    <strong>시세를 새로 불러오지 못했어요</strong>
    <b>마지막 갱신은 <time dateTime={lastUpdate}>{formatRecent(lastUpdate)}</time>이에요.</b>
    <p>지금 보이는 가격은 이전 시세예요. {canTrade ? "최신 가격을 확인하면 다시 사고팔 수 있어요." : "시세를 다시 불러와 최신 정보를 확인해 주세요."}</p>
  </div>;
}

function QuoteRetry({ refresh, refreshing }: { refresh: () => void; refreshing: boolean }) {
  return <BottomBar label="시세 갱신">
    <button className="primary-button" type="button" disabled={refreshing} onClick={refresh}>
      {refreshing ? "시세를 불러오는 중…" : "시세 다시 불러오기"}
    </button>
  </BottomBar>;
}

function badge(stock: StockQuote) {
  if (stock.status === "delisted") return { label: "상장폐지", className: "grey" };
  if (stock.halted) return { label: "거래 정지", className: "grey" };
  if (stock.dayOpen !== null && isLimitUp(stock.price, stock.prevClose)) return { label: "상한가", className: "peach" };
  if (stock.dayOpen !== null && isLimitDown(stock.price, stock.prevClose)) return { label: "하한가", className: "sky" };
  if (stock.status === "warning") return { label: "관리종목", className: "yellow" };
  return null;
}
/** A badge that pulses once with a spreading ring when it appears. */
function Badge({ stock }: { stock: StockQuote }) {
  const tag = badge(stock);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!tag || !ref.current) return;
    pop(ref.current, 1.14, { dur: 700 });
    ref.current.classList.remove("ring");
    void ref.current.offsetWidth;
    ref.current.classList.add("ring");
  }, [tag?.label]);
  if (!tag) return null;
  return <em ref={ref} className={`tab-chip ${tag.className}`}>{tag.label}</em>;
}
/** The company logo (public/stocks/<ticker>.webp). If the image cannot load,
 * the ticker's two letters show on its pastel circle instead. */
function StockBadge({ stock, size = "row", gray }: { stock: StockInfo; size?: "row" | "detail" | "small"; gray?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`stock-badge ${size} ${gray ? "gray" : ""} ${failed ? "" : "logo"}`} style={gray || !failed ? undefined : { background: stock.tint, color: stock.ink }} aria-hidden="true">
      {failed ? stock.badge : <img src={`/stocks/${stock.ticker}.webp`} alt="" draggable={false} decoding="async" onError={() => setFailed(true)} />}
    </span>
  );
}

function StockRow({ stock, go }: { stock: StockQuote; go: (path: string) => void }) {
  const company = info(stock.ticker);
  const delisted = stock.status === "delisted";
  const row = useRef<HTMLButtonElement>(null);
  const price = useCountUp(stock.price, 320);
  const change = changeOf(stock);
  useOnChange(stock.price, (before) => {
    const color = stock.price > before ? "rgba(255,142,122,.16)" : "rgba(140,200,242,.2)";
    anim(row.current, [{ backgroundColor: color }, { backgroundColor: "rgba(255,255,255,0)" }], { dur: 800, ease: "out", fill: "none" });
  });
  return (
    <button ref={row} onClick={() => go(`/stock/${stock.ticker}`)} className={`stock-row ${delisted ? "delisted" : ""}`}>
      <StockBadge stock={company} gray={delisted} />
      <span className="stock-name">
        <span>
          <strong>{company.name}</strong>
          <Badge stock={stock} />
        </span>
        <small>{delisted ? stock.relistOn ? `${monthDay(stock.relistOn)} 재상장` : "거래 중지" : stock.held ? `${won(stock.held)}주 보유` : company.sector}</small>
      </span>
      <span className="stock-price">
        <strong>{delisted ? "—" : won(price)}</strong>
        {!delisted && <small className={upDown(change)}>{percent(change)}</small>}
      </span>
    </button>
  );
}

/** One of my holdings: shares and average price, value now and the return. */
function HoldingRow({ stock, go }: { stock: StockQuote; go: (path: string) => void }) {
  const company = info(stock.ticker);
  const delisted = stock.status === "delisted";
  const value = delisted ? 0 : stock.held * stock.price;
  const pnl = value - stock.costBasis;
  return (
    <button onClick={() => go(`/stock/${stock.ticker}`)} className={`stock-row holding-row ${delisted ? "delisted" : ""}`}>
      <StockBadge stock={company} gray={delisted} />
      <span className="stock-name">
        <span><strong>{company.name}</strong><Badge stock={stock} /></span>
        <small>{won(stock.held)}주 · 평균 {won(Math.round(stock.costBasis / stock.held))}G</small>
      </span>
      <span className="stock-price">
        <strong>{won(value)}G</strong>
        <small className={upDown(pnl)}><span>{signed(pnl)}G</span> <span>({percent(stock.costBasis ? (pnl / stock.costBasis) * 100 : 0)})</span></small>
      </span>
    </button>
  );
}
/** Orders of the list; the button goes round them. */
const SORTS = [
  { id: "up", label: "많이 오른 순", compare: (a: StockQuote, b: StockQuote) => changeOf(b) - changeOf(a) },
  { id: "down", label: "많이 내린 순", compare: (a: StockQuote, b: StockQuote) => changeOf(a) - changeOf(b) },
  { id: "price", label: "비싼 순", compare: (a: StockQuote, b: StockQuote) => b.price - a.price },
  { id: "name", label: "이름 순", compare: (a: StockQuote, b: StockQuote) => info(a.ticker).name.localeCompare(info(b.ticker).name, "ko") },
];
/** Every stock. The delisted ones wait folded under the rest. */
function StockList({ stocks, go }: { stocks: StockQuote[]; go: (path: string) => void }) {
  const [sortId, setSort] = useStored("yegoom3:stock-sort", SORTS.map(entry => entry.id));
  const [open, toggle] = useExpanded("stock-resting");
  const index = Math.max(0, SORTS.findIndex(entry => entry.id === sortId));
  const sort = SORTS[index]!;
  const listed = stocks.filter(stock => stock.status !== "delisted").sort(sort.compare);
  const resting = stocks.filter(stock => stock.status === "delisted");
  const list = useRef<HTMLDivElement>(null);
  useListMotion(list, listed.map(stock => stock.ticker).join());
  return (
    <section className="card tab-card stock-list" aria-label="종목">
      <div className="stock-list-head"><span aria-live="polite">{sort.label}</span>
        <button type="button" onClick={() => setSort(SORTS[(index + 1) % SORTS.length]!.id)}>정렬 바꾸기</button></div>
      <div ref={list}>{listed.map(stock => <StockRow key={stock.ticker} stock={stock} go={go} />)}</div>
      {resting.length > 0 && <>
        <div id="stock-resting">{open && resting.map(stock => <StockRow key={stock.ticker} stock={stock} go={go} />)}</div>
        <ExpandButton label={`쉬는 종목 ${resting.length}개 보기`} open={open} controls="stock-resting" onClick={toggle} />
      </>}
    </section>
  );
}
/** One of a few choices, remembered on this device. */
function useStored(key: string, options: readonly string[]) {
  const [value, setValue] = useState(() => {
    try { return options.find(option => option === localStorage.getItem(key)) ?? options[0]!; } catch { return options[0]!; }
  });
  const change = useCallback((next: string) => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* private mode */ }
  }, [key]);
  return [value, change] as const;
}

/** What the headline is, when it is not plain news. */
function newsLabel({ kind, headline }: StockNewsItem) {
  if (kind === "rumor") return <span className="rumor-label">[찌라시] </span>;
  if (kind === "confirm" || kind === "denied") return <span className="rumor-label">[찌라시 {kind === "confirm" ? "확인" : "부인"}] </span>;
  const limit = kind === "limit_up" ? "상한가" : kind === "limit_down" ? "하한가" : null;
  // Many of these headlines say it themselves.
  if (limit && !headline.includes(limit)) return <span className={kind === "limit_up" ? "up" : "down"}>[{limit}] </span>;
  if (kind === "whale") return <span className="whale-label">[큰손] </span>;
  return null;
}
const MARKET_NEWS: Partial<Record<StockNewsItem["kind"], string>> = { close: "오늘의 시황", weekly: "주간 실적" };
/** One article. The headline opens its text; with `preview` two lines of the
 * text show before that. The company's name leads to its page. */
function NewsRow({ item, go, preview = false, grouped = false }: {
  item: StockNewsItem; go?: (path: string) => void; preview?: boolean;
  /** Listed under its day, so the hour is enough. */
  grouped?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const company = item.ticker ? info(item.ticker) : null;
  const today = kstDay(item.publishAt) === kstDay(new Date().toISOString());
  return (
    <article className={`stock-news-item ${item.kind}`}>
      <header>
        {company ? go
          ? <button type="button" className="news-stock" onClick={() => go(`/stock/${company.ticker}`)}><StockBadge stock={company} size="small" /><span>{company.name}</span></button>
          : <span className="news-stock"><StockBadge stock={company} size="small" /><span>{company.name}</span></span>
          : <span className="news-stock">{MARKET_NEWS[item.kind] ?? "주식 시장"}</span>}
        <time dateTime={item.publishAt}>{grouped || today ? clockText(item.publishAt) : formatRecent(item.publishAt).replace(" 00분", "")}</time>
        {item.effectBp !== null && item.effectBp !== 0 && <b className={upDown(item.effectBp)}>{percent(item.effectBp / 100)}</b>}
      </header>
      <h3><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{newsLabel(item)}{item.headline}</button></h3>
      {(preview || open) && <p className={open ? "open" : undefined}>{item.body}</p>}
    </article>
  );
}

function holdingsTotal(stocks: StockQuote[]) {
  const held = stocks.filter((stock) => stock.held);
  const value = held.reduce((sum, stock) => sum + (stock.status === "delisted" ? 0 : stock.held * stock.price), 0);
  const cost = held.reduce((sum, stock) => sum + stock.costBasis, 0);
  return { value, cost, count: held.length };
}
/** The closing article is written a little after the last tick (the 18:00 Cron
 * asks the AI first), and no tick follows it until the next open. While it is
 * still missing shortly after a trading day's close, the list reads again soon;
 * each of those reads is the short "unchanged" answer until it arrives. */
const CLOSING_WAIT = { every: 30_000, until: 15 * 60_000 };
function awaitingClosingArticle(view: StockMarketView, serverTime: string): boolean {
  const { market } = view;
  const day = weekday(market.date);
  const sinceClose = Date.parse(serverTime) - Date.parse(market.closesAt);
  return !market.open && !market.holiday && day !== 0 && day !== 6 && sinceClose >= 0 && sinceClose < CLOSING_WAIT.until
    && view.closing?.summary?.publishAt !== market.closesAt;
}
function closedLabel(market: MarketClock, serverTime: string) {
  if (market.holiday) return `휴장 · ${market.holiday}`;
  if (weekday(market.date) % 6 === 0) return "주말 휴장";
  return Date.parse(serverTime) < Date.parse(market.opensAt) ? "개장 전" : "장 마감";
}

/** "내일 09시에 열려요", "월요일 09시에 열려요". */
function openingText(market: MarketClock, serverTime: string) {
  if (!market.nextTickAt) return `평일 ${clockText("09:00")}에 열려요`;
  const date = kstDay(market.nextTickAt);
  const ahead = Math.round((Date.parse(date) - Date.parse(kstDay(serverTime))) / DAY);
  const day = ahead <= 0 ? "오늘" : ahead === 1 ? "내일" : ahead < 7 ? WEEKDAYS[weekday(date)] : monthDay(date);
  return `${day} ${clockText(market.nextTickAt)}에 열려요`;
}

/** Toasts for articles published while the screen is open. */
function useNewsToasts() {
  const seen = useRef<Set<string> | null>(null);
  return useCallback((news: StockNewsItem[]) => {
    if (seen.current) {
      const fresh = news.filter((item) => !seen.current!.has(item.id));
      if (fresh[0]) toast(`속보 · ${fresh[0].headline}`, { wrap: true });
    }
    seen.current = new Set([...(seen.current ?? []), ...news.map((item) => item.id)]);
  }, []);
}

/** Automatic re-checks of an order whose result is unknown: at once for one
 * found on arrival, then after these waits. The button asks at any time. */
const RECHECK_DELAYS = [0, 5_000, 15_000, 45_000];
/** This account's order awaiting its result. The order was saved before it was
 * sent, so it is still here after leaving the screen or reloading; asking again
 * sends the same requestId and input, which the server fills at most once. */
function usePendingOrder(orders: StockOrders, account: string, client: StockClient,
  onOutcome: (outcome: StockOrderOutcome, order: PendingStockOrder) => void) {
  const pending = useSyncExternalStore(orders.subscribe, () => orders.pending(account));
  const checking = useSyncExternalStore(orders.subscribe, () => orders.checking(account));
  const [notice, setNotice] = useState("");
  const latest = useRef({ account, onOutcome });
  latest.current = { account, onOutcome };
  const automatic = useRef({ id: "", count: 0 });
  /** An answer for another account (the sign-in changed meanwhile) is not shown here. */
  const settle = useCallback((outcome: StockOrderOutcome | null, order: PendingStockOrder) => {
    if (!outcome || latest.current.account !== account) return outcome;
    setNotice(outcome.status === "unknown" ? outcome.message : "");
    if (outcome.status !== "blocked") latest.current.onOutcome(outcome, order);
    return outcome;
  }, [account]);
  const recheck = useCallback(async () => {
    const order = orders.pending(account);
    if (order) settle(await orders.recheck(account, client.trade), order);
  }, [orders, account, client, settle]);
  const submit = useCallback(async (input: PendingStockOrder["input"]) => {
    // The send itself was the first try; the first automatic re-check waits.
    automatic.current = { id: input.requestId, count: 1 };
    return settle(await orders.submit(account, input, client.trade), { input, createdAt: new Date().toISOString() });
  }, [orders, account, client, settle]);
  useEffect(() => { setNotice(""); }, [account]);
  const pendingId = pending?.input.requestId;
  useEffect(() => {
    if (!pendingId || checking) return;
    const tried = automatic.current.id === pendingId ? automatic.current.count : 0;
    const delay = RECHECK_DELAYS[tried];
    if (delay === undefined) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      automatic.current = { id: pendingId, count: tried + 1 };
      void recheck();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [pendingId, checking, recheck]);
  useEffect(() => {
    // Back online or back on this tab: ask now. Another tab settled it: read again.
    const again = () => { if (document.visibilityState === "visible" && navigator.onLine) void recheck(); };
    const stored = () => orders.reload(account);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("storage", stored);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("storage", stored);
    };
  }, [orders, account, recheck]);
  return { pending, checking, notice, recheck, submit };
}
function orderLabel(order: PendingStockOrder) {
  return `${info(order.input.ticker).name} ${won(order.input.quantity)}주 ${order.input.side === "buy" ? "사기" : "팔기"}`;
}
/** Says so while an order's result is unknown, and offers to ask again. */
function PendingOrderNotice({ order, checking, notice, onRecheck }: { order: PendingStockOrder; checking: boolean; notice: string; onRecheck: () => void }) {
  return (
    <section className="card stock-pending" role="status" aria-label="결과를 확인 중인 주문">
      <strong>{checking ? "주문 결과를 확인하고 있어요" : "주문 결과를 아직 확인하지 못했어요"}</strong>
      <p>{orderLabel(order)} · {formatTime(order.createdAt)} 주문</p>
      <p className="stock-pending-note">{!checking && notice ? notice : "같은 주문으로 다시 확인해요. 이미 체결됐다면 한 번만 체결돼요."}</p>
      <button className="secondary-button" disabled={checking} onClick={onRecheck}>{checking ? "확인 중…" : "주문 결과 다시 확인"}</button>
    </section>
  );
}
function outcomeToast(outcome: StockOrderOutcome) {
  if (outcome.status === "filled") {
    const { trade } = outcome.result;
    toast(`${info(trade.ticker).name} ${won(trade.quantity)}주를 ${won(trade.price)}G에 ${trade.side === "buy" ? "샀어요" : "팔았어요"}`);
  } else if (outcome.status === "rejected") toast(outcome.message || "주문하지 못했어요.", { wrap: true });
}
const accountLost = (outcome: StockOrderOutcome) => outcome.status === "unknown" && (outcome.code === "ACCOUNT_CHANGED" || outcome.code === "UNAUTHENTICATED");

export function StockMarket({ client, orders, account, gold, onBack, go, onTraded, onAccountChanged }: {
  client: StockClient; orders: StockOrders; account: string; gold: number; onBack: () => void; go: (path: string) => void;
  onTraded?: (result: StockTradeResponse) => void; onAccountChanged?: () => void;
}) {
  const [view, setView] = useState<StockMarketView | null>(null);
  const [error, setError] = useState("");
  const versionRef = useRef<string | undefined>(undefined);
  const shown = useRef<StockMarketView | null>(null);
  const announce = useNewsToasts();
  const load = useCallback(async (current: () => boolean): Promise<Clocked> => {
    try {
      const next = await client.market(versionRef.current);
      if (!current()) return null;
      setError("");
      const again = (view: StockMarketView | null) => view && awaitingClosingArticle({ ...view, market: next.market }, next.serverTime) ? CLOSING_WAIT.every : undefined;
      if ("unchanged" in next) {
        setView((current) => current && { ...current, market: next.market, serverTime: next.serverTime });
        return { ...next, again: again(shown.current) };
      }
      versionRef.current = next.version;
      shown.current = next;
      announce(next.news);
      setView(next);
      return { ...next, again: again(next) };
    } catch (failure) {
      if (current()) setError(failure instanceof Error && failure.message || "주식 시장을 불러오지 못했어요.");
      return null;
    }
  }, [client, announce]);
  const polling = useTickPolling(load);
  // An order left unconfirmed on a stock's page is settled from here as well.
  const order = usePendingOrder(orders, account, client, (outcome) => {
    outcomeToast(outcome);
    if (accountLost(outcome)) { onAccountChanged?.(); return; }
    if (outcome.status === "unknown") return;
    if (outcome.status === "filled") onTraded?.(outcome.result);
    // Holdings and gold changed without a price move: read everything again.
    versionRef.current = undefined;
    polling.refresh();
  });
  const pendingNotice = order.pending && <PendingOrderNotice order={order.pending} checking={order.checking} notice={order.notice} onRecheck={() => void order.recheck()} />;
  const [mode, setMode] = useStored("yegoom3:stock-list-mode", ["all", "mine"]);
  const totals = holdingsTotal(view?.stocks ?? []);
  const value = useCountUp(totals.value);
  if (!view) {
    return (
      <div className="stock page" data-tone="lavender">
        <Toolbar title="주식 시장" onBack={onBack} gold={gold} />
        <div className="page-body">
          {pendingNotice}
          <p className="list-empty" role={error ? "alert" : "status"}>{error || "시장을 불러오는 중…"}</p>
          {error && <button className="secondary-button" disabled={polling.refreshing} onClick={polling.refresh}>다시 시도</button>}
        </div>
      </div>
    );
  }
  const { market, closing } = view;
  const pnl = totals.value - totals.cost;
  const dayChange = view.stocks.reduce((sum, stock) => sum + (stock.status === "delisted" || stock.dayOpen === null ? 0 : stock.held * (stock.price - stock.prevClose)), 0);
  const tradedToday = !market.holiday && weekday(market.date) % 6 !== 0 && Date.parse(view.serverTime) >= Date.parse(market.opensAt);
  const mine = view.stocks.filter((stock) => stock.held > 0);
  return (
    <div className="stock page" data-tone={market.open ? "mint" : "lavender"}>
      <Toolbar title="주식 시장" onBack={onBack} gold={view.gold} />
      <div className="page-body">
        {error && <StaleQuote lastUpdate={view.serverTime} canTrade={market.open && view.canTrade} />}
        {pendingNotice}
        <section className="card tab-card stock-mine" aria-label="보유 요약">
          <div className="stock-mine-value"><span>내 주식</span><p><strong>{won(value)}</strong><small>G</small></p></div>
          <Character artKey={market.open ? "axolotl" : "moon"} className="bob-slow" />
          <dl>
            <div><dt>평가손익</dt><dd className={upDown(pnl)}>{totals.count ? `${signed(pnl)}G` : "—"}</dd></div>
            <div><dt>{tradedToday ? "오늘" : "지난 거래일"}</dt><dd className={upDown(dayChange)}>{totals.count ? `${signed(dayChange)}G` : "—"}</dd></div>
          </dl>
        </section>
        {!error && <div className={`market-strip${market.open ? " open" : ""}`}>
          <strong>{market.open ? <><i aria-hidden="true" />장 열림 · {clockText(market.closesAt)}에 닫아요</> : `${closedLabel(market, view.serverTime)} · ${openingText(market, view.serverTime)}`}</strong>
          <span>{clockText(market.opensAt)}~{clockText(market.closesAt)}</span>
        </div>}
        {(closing?.summary || closing?.weekly) && (
          <section className="card tab-card stock-closing" aria-label="시황">
            {closing.summary && <ClosingArticle label="오늘의 시황" item={closing.summary} comment={closing.comment?.body} />}
            {closing.weekly && <ClosingArticle label="주간 실적" item={closing.weekly} />}
          </section>
        )}
        <Segmented label="종목 보기" value={mode}
          options={[{ value: "all", label: "전체 종목" }, { value: "mine", label: `내 주식${mine.length ? ` ${mine.length}` : ""}` }]}
          onChange={setMode} />
        {mode === "all" ? <StockList stocks={view.stocks} go={go} /> : (
          <section className="card tab-card stock-list" aria-label="내 주식">
            {mine.length ? <>
              <div className="stock-list-head"><span>{mine.length}종목</span><span>수익률 <b className={upDown(pnl)}>{percent(totals.cost ? (pnl / totals.cost) * 100 : 0)}</b></span></div>
              {mine.map((stock) => <HoldingRow key={stock.ticker} stock={stock} go={go} />)}
            </> : <p className="list-empty">아직 가진 주식이 없어요.<br />전체 종목에서 골라 보세요.</p>}
          </section>
        )}
        <section className="card tab-card stock-news" aria-label="최근 뉴스">
          <div className="tab-card-head"><h2>최근 뉴스</h2><button type="button" onClick={() => go("/stock/news")}>전체 보기</button></div>
          {view.news.length ? view.news.slice(0, 3).map((item) => <NewsRow key={item.id} item={item} go={go} />) : <p className="list-empty">아직 뉴스가 없어요.</p>}
        </section>
      </div>
      {error && <QuoteRetry {...polling} />}
    </div>
  );
}
/** The day's (or week's) wrap-up: its headline, and the text once opened. The
 * line written for this player shows right away. */
function ClosingArticle({ label, item, comment }: { label: string; item: StockNewsItem; comment?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <article>
      <span className={`tab-chip ${item.kind === "weekly" ? "yellow" : "lavender"}`}>{label}</span>
      <h3><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{item.headline}</button></h3>
      {open && <p>{item.body}</p>}
      {comment && <p className="closing-comment">{comment}</p>}
    </article>
  );
}

type Range = "day" | "week" | "month";
/** How many candles the longer ranges look back. */
const DAYS = { week: 5, month: 22 };
function line(values: number[], width: number, height: number, low: number, high: number, slots = values.length) {
  return values.map((v, i) => `${i ? "L" : "M"}${(slots > 1 ? (i / (slots - 1)) * width : width).toFixed(1)} ${(height - ((v - low) / (high - low || 1)) * height).toFixed(1)}`).join(" ");
}
/** 1일: the latest trading day's 10-minute prices on the 09:00–18:00 axis with
 * the daily limit lines; 1주/1개월: daily closes, plus today's price if trading. */
function Chart({ detail, range }: { detail: StockDetailView; range: Range }) {
  const { stock } = detail;
  const company = info(stock.ticker);
  const day = range === "day";
  const values = (range === "day" ? detail.ticks : dailyCloses(detail, DAYS[range])).map(({ price }) => price);
  const base = day ? stock.prevClose : values[0] ?? stock.price;
  const limits = day ? [Math.floor(stock.prevClose * (1 + LIMIT)), Math.ceil(stock.prevClose * (1 - LIMIT))] : [];
  const all = values.length ? values : [stock.price];
  const low = Math.min(...all, ...limits) * 0.99;
  const high = Math.max(...all, ...limits) * 1.01;
  const slots = day ? 55 : Math.max(all.length, 2);
  const path = line(all, 330, 150, low, high, slots);
  const y = (v: number) => 150 - ((v - low) / (high - low || 1)) * 150;
  const lastX = slots > 1 ? ((all.length - 1) / (slots - 1)) * 330 : 330;
  const rising = all[all.length - 1]! >= base;
  // The colours of the change beside it: at least 3:1 on the card and on the fill under the line.
  const color = rising ? "#B5432F" : "#2F6A99";
  const svg = useMountMotion<SVGSVGElement>((el) => {
    anim(el.querySelector(".chart-line"), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { dur: 900, ease: "inOut" });
    anim(el.querySelector(".chart-area"), [{ opacity: 0 }, { opacity: 1 }], { dur: 500, delay: 400 });
  });
  const label = { day: "하루", week: "최근 1주", month: "최근 1개월" }[range];
  return (
    <svg ref={svg} viewBox="0 0 334 150" role="img" aria-label={`${label} ${company.name} 가격 흐름`}>
      {limits.map((value, i) => <path key={i} d={`M0 ${y(value).toFixed(1)}H334`} stroke={i ? "#D5E8F7" : "#FBDDD5"} strokeWidth="1.5" strokeDasharray="4 5" />)}
      {day && <path d={`M0 ${y(stock.prevClose).toFixed(1)}H334`} stroke="#EDE7E1" strokeWidth="1" />}
      {all.length > 1 && <path className="chart-area" d={`${path} L${lastX.toFixed(1)} 150 L0 150 Z`} fill={rising ? "#FFE9E3" : "#DFF0FB"} />}
      <path className="chart-line" d={path} pathLength={1} strokeDasharray="1" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="chart-end" cx={lastX} cy={y(all[all.length - 1]!)} r="5" fill={color} stroke="#fff" strokeWidth="2.5" />
    </svg>
  );
}
/** Hours along the trading day, each where the price line has it. */
const HOURS = [9, 11, 13, 15, 18];
function ChartCard({ detail }: { detail: StockDetailView }) {
  const [range, setRange] = useState<Range>("day");
  const closes = range === "day" ? [] : dailyCloses(detail, DAYS[range]);
  const axis = range === "day" ? HOURS.map(hour => ({ label: `${String(hour).padStart(2, "0")}시`, at: (hour - 9) / 9 }))
    : closes.filter((_, i) => i === 0 || i === closes.length - 1).map(({ date }, i) => ({ label: monthDay(date), at: i }));
  return (
    <section className="card tab-card stack-card chart-card">
      <Segmented label="차트 기간" options={[{ value: "day", label: "1일" }, { value: "week", label: "1주" }, { value: "month", label: "1개월" }]} value={range} onChange={setRange} />
      <Chart key={range} detail={detail} range={range} />
      <div className="chart-axis">{axis.map(({ label, at }) => <span key={at} style={{ left: `${at * 100}%`, translate: `${at * -100}%` }}>{label}</span>)}</div>
    </section>
  );
}

const orderCost = (price: number, quantity: number) => price * quantity + tradeFee(price * quantity);
/** How many this player can buy or sell in one order: at least 1, so that a
 * price they cannot pay still shows. */
function orderLimit(stock: StockQuote, side: "buy" | "sell", gold: number) {
  if (side === "sell") return Math.max(1, Math.min(STOCK_RULES.maxOrder, stock.held));
  let max = Math.min(STOCK_RULES.maxOrder, STOCK_RULES.maxHolding - stock.held, Math.floor(gold / (stock.price * (1 + STOCK_RULES.fee))));
  // The fee is rounded up to whole gold.
  while (max > 1 && orderCost(stock.price, max) > gold) max--;
  return Math.max(1, max);
}
/** Buying and selling happen in this sheet: how many, what it comes to, and the
 * button that places the order. */
function TradeSheet({ stock, side, gold, busy, blocked, onClose, onTrade }: {
  stock: StockQuote; side: "buy" | "sell"; gold: number; busy: boolean; blocked: string | null; onClose: () => void; onTrade: (quantity: number) => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => openSheet(sheet.current!), []);
  const [qty, setQty] = useState(1);
  const [direction, setDirection] = useState(0);
  const buying = side === "buy";
  const max = orderLimit(stock, side, gold);
  const quantity = Math.min(qty, max);
  const amount = quantity * stock.price;
  const fee = tradeFee(amount);
  const total = buying ? amount + fee : Math.max(0, amount - fee);
  const set = (next: number) => { const to = Math.min(max, Math.max(1, next)); setDirection(Math.sign(to - quantity)); setQty(to); };
  const reason = blocked ?? (!buying && !stock.held ? "보유한 주식이 없어요"
    : buying && stock.held >= STOCK_RULES.maxHolding ? `${STOCK_RULES.maxHolding}주까지 가질 수 있어요`
      : buying && gold < total ? "골드가 부족해요" : null);
  const close = () => { if (!busy) onClose(); };
  const title = `${info(stock.ticker).name} ${buying ? "사기" : "팔기"}`;
  return (
    <dialog className="password-dialog trade-dialog" ref={sheet} aria-label={title} aria-busy={busy}
      onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="trade-sheet">
        <button type="button" className="launch-dialog-close" aria-label="닫기" disabled={busy} onClick={close}><CloseIcon size={20} /></button>
        <div className="trade-title"><h2>{title}</h2><span>보유 {won(stock.held)}주</span></div>
        <div className="qty">
          <button type="button" aria-label="수량 줄이기" disabled={busy || quantity <= 1} onClick={() => set(quantity - 1)}>−</button>
          <output aria-label="수량"><strong key={quantity} className={direction > 0 ? "slide-up" : direction < 0 ? "slide-down" : ""}>{won(quantity)}주</strong></output>
          <button type="button" aria-label="수량 늘리기" disabled={busy || quantity >= max} onClick={() => set(quantity + 1)}>+</button>
        </div>
        <div className="qty-quick" role="group" aria-label="빠른 수량">
          <button type="button" disabled={busy} onClick={() => set(1)}>1주</button>
          <button type="button" disabled={busy || max < 10} onClick={() => set(10)}>10주</button>
          <button type="button" disabled={busy || max < 2} onClick={() => set(Math.floor(max / 2))}>절반</button>
          <button type="button" disabled={busy} onClick={() => set(max)}>최대 {won(max)}주</button>
        </div>
        <dl className="trade-receipt">
          <div><dt>주식 값</dt><dd>{won(amount)}G</dd></div>
          <div><dt>수수료 {STOCK_RULES.fee * 100}%</dt><dd>{buying ? "" : "−"}{won(fee)}G</dd></div>
          {!(buying && gold < total) && <div><dt>{buying ? "사고 나면" : "팔고 나면"}</dt><dd>{buying ? `${won(gold - total)}G 남아요` : `${won(gold + total)}G가 돼요`}</dd></div>}
        </dl>
        <button type="button" className="primary-button" disabled={busy || !!reason} onClick={() => onTrade(quantity)}>
          {busy ? "주문 중…" : reason ?? (buying ? `${won(total)}G로 ${won(quantity)}주 사기` : `${won(total)}G 받고 ${won(quantity)}주 팔기`)}
        </button>
      </div>
    </dialog>
  );
}
/** The company in three lines, and the rest on request. */
function CompanyIntro({ company, note }: { company: StockInfo; note: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card tab-card stock-intro">
      <div className="tab-card-head"><h2>어떤 회사예요?</h2><span>{note}</span></div>
      <p className={open ? undefined : "clamp"} id="stock-intro">{company.intro}</p>
      <button type="button" aria-expanded={open} aria-controls="stock-intro" onClick={() => setOpen(!open)}>{open ? "접기" : "더 읽기"}</button>
    </section>
  );
}
const SHOWN_NEWS = 3;
function CompanyNews({ ticker, news }: { ticker: string; news: StockNewsItem[] }) {
  const [open, toggle] = useExpanded(`stock-news:${ticker}`);
  return (
    <section className="card tab-card stock-news" aria-label="이 회사 뉴스">
      <div className="tab-card-head"><h2>이 회사 뉴스</h2></div>
      <div id="company-news">{news.length ? (open ? news : news.slice(0, SHOWN_NEWS)).map((item) => <NewsRow key={item.id} item={item} />) : <p className="list-empty">아직 뉴스가 없어요.</p>}</div>
      {news.length > SHOWN_NEWS && <ExpandButton label={`뉴스 ${news.length - SHOWN_NEWS}개 더 펼치기`} open={open} controls="company-news" onClick={toggle} />}
    </section>
  );
}

export function StockDetail({ client, orders, account, ticker, onBack, onTraded, onAccountChanged }: {
  client: StockClient; orders: StockOrders; account: string; ticker: string; onBack: () => void;
  onTraded: (result: StockTradeResponse) => void; onAccountChanged?: () => void;
}) {
  const [detail, setDetail] = useState<StockDetailView | null>(null);
  const [error, setError] = useState("");
  const [side, setSide] = useState<"buy" | "sell" | null>(null);
  const [busy, setBusy] = useState(false);
  const announce = useNewsToasts();
  const load = useCallback(async (current: () => boolean): Promise<Clocked> => {
    try {
      const next = await client.detail(ticker);
      if (!current()) return null;
      setDetail(next);
      announce(next.news);
      setError("");
      return next;
    } catch (failure) {
      if (!current()) return null;
      setError(failure instanceof Error && failure.message || "종목을 불러오지 못했어요.");
      // Reopen the order explicitly after the player has seen the fresh price.
      setSide(null);
      return null;
    }
  }, [client, ticker, announce]);
  const polling = useTickPolling(load);
  // Every result of an order lands here, whether it answered at once or was
  // asked again later (after a lost response, another screen or a reload).
  const order = usePendingOrder(orders, account, client, (outcome) => {
    outcomeToast(outcome);
    if (accountLost(outcome)) { onAccountChanged?.(); return; }
    if (outcome.status === "unknown") return;
    if (outcome.status === "filled") {
      const result = outcome.result;
      if (result.trade.ticker === ticker) setDetail((current) => current && { ...current, stock: result.stock, gold: result.gold, trades: [result.trade, ...current.trades.filter((trade) => trade.id !== result.trade.id)].slice(0, 10) });
      onTraded(result);
      if (result.trade.ticker === ticker) return;
    }
    // Refused (the price moved, say) or filled on another stock: show what is true now.
    polling.refresh();
  });
  const company = stockInfo(ticker);
  if (!company) return <div className="stock page"><Toolbar title="주식 시장" onBack={onBack} /><p className="list-empty" role="alert">없는 종목이에요.</p></div>;
  const pendingNotice = order.pending && !busy && <PendingOrderNotice order={order.pending} checking={order.checking} notice={order.notice} onRecheck={() => void order.recheck()} />;
  if (!detail) {
    return (
      <div className="stock page" data-tone="sky">
        <Toolbar title={company.name} onBack={onBack} />
        <div className="page-body">
          {pendingNotice}
          <p className="list-empty" role={error ? "alert" : "status"}>{error || "불러오는 중…"}</p>
          {error && <button className="secondary-button" disabled={polling.refreshing} onClick={polling.refresh}>다시 시도</button>}
        </div>
      </div>
    );
  }
  const { stock, market } = detail;
  if (stock.status === "delisted") {
    const lost = detail.trades.find((trade) => trade.side === "delist");
    return (
      <div className="stock page delisted-page">
        <Toolbar title={company.name} onBack={onBack} gold={detail.gold} />
        <div className="page-body">
          <div className="page-hero stock-hero">
            <div className="page-hero-text">
              <span>{company.sector}</span>
              <p className="gone"><strong>0</strong><small>G</small></p>
              <span className="detail-change"><Badge stock={stock} />{stock.delistedOn ? `${monthDay(stock.delistedOn)} · ` : ""}마지막 {won(stock.price)}G</span>
            </div>
            <StockBadge stock={company} size="detail" gray />
          </div>
          {error && <StaleQuote lastUpdate={detail.serverTime} />}
          {pendingNotice}
          {lost && (
            <section className="card tab-card holding" aria-label="잃은 주식">
              <div><span>보유</span><strong>{won(lost.quantity)}주</strong></div>
              <div><span>평균가</span><strong>{won(Math.round(lost.costBasis / lost.quantity))}G</strong></div>
              <div><span>잃은 골드</span><strong className="down">−{won(lost.costBasis)}G</strong></div>
            </section>
          )}
          {stock.relistOn && <p className="stock-warning" role="note">{monthDay(stock.relistOn)} {clockText("09:00")}에 상장가 {won(company.listingPrice)}G로 다시 상장해요.</p>}
          <CompanyIntro company={company} note={`상장가 ${won(company.listingPrice)}G`} />
          <CompanyNews ticker={ticker} news={detail.news} />
        </div>
        {error ? <QuoteRetry {...polling} /> :
          <BottomBar label="주식 거래"><button type="button" className="primary-button" disabled>거래할 수 없어요</button></BottomBar>}
      </div>
    );
  }
  const change = changeOf(stock);
  // No second order while the first one's result is unknown.
  const awaiting = busy ? "주문 중…" : order.pending ? "이전 주문 결과를 먼저 확인해 주세요" : null;
  const blocked = !detail.canTrade ? "운영자는 거래할 수 없어요"
    : awaiting ?? detail.tradeBlock ?? (!market.open ? closedLabel(market, detail.serverTime) : stock.halted ? "거래 정지 · 겨울 근무 중" : null);
  const submit = async (quantity: number) => {
    if (error || blocked || !side) return;
    setBusy(true);
    // The order id and its whole input are saved before the request leaves. If
    // the answer is lost, the same order is asked again; a new id is only made
    // once this one has been answered.
    await order.submit({ requestId: crypto.randomUUID(), ticker: stock.ticker, side, quantity, expectedVersion: stock.version });
    setBusy(false);
    setSide(null);
  };
  const pnl = stock.held * stock.price - stock.costBasis;
  return (
    <div className="stock page" data-tone="sky">
      <Toolbar title={company.name} onBack={onBack} right={<span className="gold"><Coin /><QuoteAmount value={detail.gold} /><span className="sr-only"> 골드</span></span>} />
      <div className="page-body">
        <div className="page-hero stock-hero">
          <div className="page-hero-text">
            <span>{company.sector}</span>
            <p><strong><QuoteAmount value={stock.price} ms={320} /></strong><small>G</small></p>
            <span className="detail-change">
              <b className={upDown(change)}>{signed(stock.price - stock.prevClose)} ({percent(change)})</b>
              <Badge stock={stock} />
            </span>
          </div>
          <StockBadge stock={company} size="detail" />
        </div>
        {error && <StaleQuote lastUpdate={detail.serverTime} canTrade={!blocked} />}
        {pendingNotice}
        {stock.status === "warning" && <p className="stock-warning" role="note">관리종목이에요. 다음 종가도 {won(Math.ceil(company.listingPrice * STOCK_RULES.delistRatio))}G 아래면 상장폐지돼요.</p>}
        <ChartCard detail={detail} />
        <section className="card tab-card holding" aria-label="내 보유">
          <div><span>보유</span><strong>{won(stock.held)}주</strong></div>
          <div><span>평균가</span><strong>{stock.held ? `${won(Math.round(stock.costBasis / stock.held))}G` : "—"}</strong></div>
          <div><span>평가손익</span><strong className={stock.held ? upDown(pnl) : ""}>{stock.held ? `${signed(pnl)}G` : "—"}</strong></div>
        </section>
        <CompanyIntro company={company} note={`상장가 ${won(company.listingPrice)}G`} />
        <CompanyNews ticker={ticker} news={detail.news} />
      </div>
      {error ? <QuoteRetry {...polling} /> : <BottomBar label="주식 거래" className="stock-bar">
        {blocked ? <button type="button" className="primary-button" disabled>{blocked}</button> : <>
          <button type="button" className="secondary-button half" disabled={!stock.held} title={stock.held ? undefined : "보유한 주식이 없어요"} onClick={() => setSide("sell")}>팔기</button>
          <button type="button" className="primary-button" onClick={() => setSide("buy")}>사기</button>
        </>}
      </BottomBar>}
      {side && <TradeSheet key={side} stock={stock} side={side} gold={detail.gold} busy={busy} blocked={busy ? null : blocked} onClose={() => setSide(null)} onTrade={(quantity) => void submit(quantity)} />}
    </div>
  );
}

const NEWS_FILTERS = [{ value: "all", label: "전체" }, { value: "mine", label: "내 주식" }, { value: "disclosure", label: "공시" }] as const;
type NewsFilter = (typeof NEWS_FILTERS)[number]["value"];
/** Articles of a day shown before the rest unfold, and the fewest a filter
 * tries to find by reading older pages itself. */
const SHOWN_DAY_NEWS = 4, FILTER_FILL = 4, FILTER_PAGES = 4;
/** One day of news under its date. */
function DayNews({ date, items, go }: { date: string; items: StockNewsItem[]; go: (path: string) => void }) {
  const [open, toggle] = useExpanded(`stock-day:${date}`);
  const day = formatDay(`${date}T12:00:00+09:00`), id = `news-${date}`;
  const named = !/\d/.test(day);
  return (
    <section className="stock-day" aria-label={`${day} 뉴스`}>
      <div className="stock-day-head"><h2>{day}</h2><span>{named ? monthDay(date) : WEEKDAYS[weekday(date)]}</span></div>
      <div className="card tab-card stock-news">
        <div id={id}>{(open ? items : items.slice(0, SHOWN_DAY_NEWS)).map((item) => <NewsRow key={item.id} item={item} go={go} preview grouped />)}</div>
        {items.length > SHOWN_DAY_NEWS && <ExpandButton label={`${day} 뉴스 더 펼치기`} open={open} controls={id} onClick={toggle} />}
      </div>
    </section>
  );
}
export function StockNews({ client, onBack, go }: { client: StockClient; onBack: () => void; go: (path: string) => void }) {
  const [news, setNews] = useState<StockNewsItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<NewsFilter>("all");
  const [held, setHeld] = useState<ReadonlySet<string> | null>(null);
  const searched = useRef(0);
  const more = useCallback(async (before?: string) => {
    setBusy(true);
    try {
      const page = await client.news(before);
      setNews((current) => before ? [...(current ?? []), ...page.news] : page.news);
      setNext(page.nextBefore);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "뉴스를 불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  }, [client]);
  useEffect(() => { void more(); }, [more]);
  useEffect(() => {
    if (filter !== "mine" || held) return;
    let alive = true;
    client.market().then(view => { if (alive && !("unchanged" in view)) setHeld(new Set(view.stocks.filter(stock => stock.held > 0).map(stock => stock.ticker))); })
      .catch((failure: unknown) => { if (alive) setError(failure instanceof Error ? failure.message : "내 주식을 불러오지 못했어요."); });
    return () => { alive = false; };
  }, [client, filter, held]);
  const waiting = news === null || (filter === "mine" && !held);
  const shown = (news ?? []).filter(item => filter === "all" || (filter === "disclosure" ? item.kind === "disclosure" : !!item.ticker && !!held?.has(item.ticker)));
  const none = filter === "mine" && held?.size === 0;
  // A filter may match little of the page read so far: look a few pages back.
  const looking = filter !== "all" && !waiting && !none && !error && !!next && shown.length < FILTER_FILL && searched.current < FILTER_PAGES;
  useEffect(() => {
    if (!looking || busy) return;
    searched.current++;
    void more(next!);
  }, [looking, busy, next, more]);
  const days = new Map<string, StockNewsItem[]>();
  for (const item of shown) {
    const date = kstDay(item.publishAt);
    days.set(date, [...(days.get(date) ?? []), item]);
  }
  return (
    <div className="stock page">
      <Toolbar title="주식 뉴스" onBack={onBack} />
      <div className="page-body">
        <Segmented label="뉴스 종류" options={NEWS_FILTERS} value={filter} onChange={(value) => { searched.current = 0; setError(""); setFilter(value); }} />
        {error && <p className="form-message error" role="alert">{error}</p>}
        {waiting && !error && <p className="list-empty" role="status">불러오는 중…</p>}
        {!waiting && !shown.length && !looking && <p className="list-empty">{none ? "아직 가진 주식이 없어요." : filter === "all" ? "아직 뉴스가 없어요." : "최근 뉴스 중에는 없어요."}</p>}
        {[...days].map(([date, items]) => <DayNews key={date} date={date} items={items} go={go} />)}
        {next && !none && !waiting && <button className="secondary-button" disabled={busy} onClick={() => void more(next)}>{busy ? "불러오는 중…" : "지난 뉴스 더 보기"}</button>}
      </div>
    </div>
  );
}
