import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DAILY_FREE, LOTTO_RULES, SHOP_HISTORY_DAYS, SPEETTO_RULES, lottoDrawAt, lottoPrize } from "../../shared/balance";
import { rulesAt } from "../../shared/live";
import { limitText, priceBefore, shopPrice } from "../../shared/shop-rules";
import type { KujiSummary, LottoTicket, ShopKind, ShopPayment, SpeettoTicket } from "../../shared/types";
import { Chevron, TabHeader, Toolbar, art, artSrc } from "../components/UI";
import { BottomBar } from "../components/BottomBar";
import { ResultDialog, useTicketQuantity } from "../components/BuyBar";
import { InfoRow, PageHero } from "../components/Page";
import { Price } from "../components/Price";
import { usePurchaseConfirm } from "../components/PurchaseConfirm";
import { ScratchTicket } from "../components/ScratchTicket";
import { anim, confetti, reduced, shake, toast, tween, useCountUp } from "../motion";
import { ticketCount, useShop } from "../shop";
import { SHOP_ART } from "../shop-art";
import { usePlayClosed } from "../play-window";
import { kujiOffer, kujiStock, previewKuji } from "../kuji-offer";
import { kstParts } from "../sample";
import { formatDate, formatTime } from "../format";
import { ExpandButton, useExpanded } from "./GameTiles";
import "../tabs.css";
import "../lottery.css";
import "./desktop-tabs.css";

const won = (value: number) => `${value.toLocaleString("ko-KR")}G`;
/** "2026-11-04" as "11월 4일". */
const shortDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
/** The line over the pay button: what is held, or why nothing can be bought. */
function heldLine(kind: "lotto" | "speetto", price: number, shop: ReturnType<typeof useShop>) {
  if (!shop.canPurchase || shop.loading) return null;
  const held = ticketCount(kind, shop), free = shop.free?.[kind] ?? 0;
  if (held > 0) return `보유 ${held}장${free > 0 ? ` · 오늘 무료 ${free}장` : ""}`;
  return shop.gold < price ? "골드와 이용권이 부족해요" : "이용권을 다 써서 골드로 사요";
}
function ShopNotice({ kind, error }: { kind?: ShopKind; error?: string }) {
  const shop = useShop();
  const message = error || shop.error;
  return <>
    {!shop.canPurchase && !shop.loading && <p className="subtle-note">운영자 계정은 구매에 참여하지 않아요.</p>}
    {kind && shop.off.includes(kind) && <p className="subtle-note" role="status">{shop.closedText(kind)}</p>}
    {shop.loading && <p className="subtle-note" role="status">상점 정보를 불러오는 중…</p>}
    {message && <div className="shop-error"><p className="form-message error" role="alert">{message}</p><button className="text-button" onClick={() => void shop.refresh(kind).catch(() => {})}>다시 불러오기</button></div>}
    {shop.pending && <p className="subtle-note" role="status">아직 확인하지 못한 구매가 있어요. {shop.pending.kind === kind ? "같은 결제 버튼을 눌러 구매를 다시 확인해 주세요." : "해당 게임에서 구매를 다시 확인해 주세요."}</p>}
  </>;
}
/** One button: an 이용권 while any is held (today's free ones first, then owned),
 * gold only when none is left. A purchase still awaiting its receipt can only be
 * retried with the payment it was sent with; a pre-merge 'free' purchase
 * retries through the 이용권 button. */
function PayButton({ price, tickets, quantity, available, busy, pending, gold, wait, onPay }: {
  price: number; tickets: number; quantity: number; available: boolean; busy: boolean; pending: ShopPayment | null; gold: number;
  /** What is still missing before anything can be bought. */
  wait?: string; onPay(payment: ShopPayment): void;
}) {
  const useTicket = pending ? pending !== "gold" : tickets > 0;
  // The visible text names the action, including an in-flight or lost receipt.
  // Keep the remaining balance or the original amount as extra context only.
  if (useTicket) return <button className="primary-button"
    aria-description={busy ? `이용권 ${quantity}장` : pending ? undefined : `이용권 보유 ${tickets}장`}
    disabled={!available || !!wait} onClick={() => onPay(pending === "free" ? "free" : "ticket")}>
    {wait ?? (busy ? "구매 확인 중…" : pending ? `이용권 ${quantity}장 구매 다시 확인` : `이용권 ${quantity}장 쓰기`)}</button>;
  return <button className="primary-button"
    aria-description={wait || busy || pending ? `결제 금액 ${won(price)}` : undefined}
    disabled={!available || !!wait || !pending && gold < price} onClick={() => onPay("gold")}>
    {wait ?? (busy ? "구매 확인 중…" : pending ? "골드 구매 다시 확인" : `${won(price)}로 1장 사기`)}</button>;
}
/** Fetch once on entry; the provider keeps purchase state across navigation. */
function useLoadShop(kind?: ShopKind) {
  const shop = useShop();
  const latest = useRef(shop);
  latest.current = shop;
  useEffect(() => { void latest.current.refresh(kind).catch(() => {}); }, [kind]);
  return shop;
}
/** Short descriptions keep the shelf easy to scan at phone and desktop widths. */
const ITEMS = [
  { kind: "lotto", title: "데일리 로또", unit: "1장", desc: "오늘의 행운 번호를 골라요." },
  { kind: "speetto", title: "스피또", unit: "1장", desc: "한 칸씩 긁어 당첨을 확인해요." },
  { kind: "slot", title: "슬롯머신", unit: "1회", desc: "같은 그림 세 개를 맞춰요." },
  { kind: "tag", title: "별명 태그", unit: "1회", desc: "이름 옆에 나만의 태그를 달아요." },
] as const;
/** How many of today's free uses are left on the shelf, before anything else. */
function FreeToday({ compact = false }: { compact?: boolean }) {
  const shop = useShop();
  const limits = shop.freeLimits ?? DAILY_FREE;
  const open = ITEMS.filter(({ kind }) => limits[kind] > 0 && !shop.off.includes(kind));
  if (!shop.canPurchase || !shop.free || !open.length) return null;
  const left = open.reduce((sum, { kind }) => sum + (shop.free?.[kind] ?? 0), 0);
  return <p className={`shop-free${left ? "" : " used"}`} role="note">
    <strong>{left ? `오늘 무료 이용권 ${left}장${compact ? "" : "이 남았어요"}` : "오늘 무료 이용권을 다 썼어요"}</strong>
    <span>{!left ? "자정이 지나면 새로 채워져요" : compact ? "자정까지 사용" : "무료부터 먼저 쓰고, 남은 건 자정에 사라져요"}</span>
  </p>;
}
/** Hours when it opens again today; "쉬는 중" when the operator stopped it. */
const closedChip = (kind: ShopKind, shop: ReturnType<typeof useShop>) => {
  const text = shop.closedText(kind);
  return text.endsWith("팔아요.") ? text.replace(" 팔아요.", " 판매") : "잠시 쉬는 중이에요";
};
interface ShelfProps { go: (path: string) => void; gold: number; kuji: KujiSummary | null }

/** Kuji has a shared board, a fixed price and no daily free tickets. */
function KujiCard({ go, gold, kuji, desktop }: ShelfProps & { desktop: boolean }) {
  const shop = useShop();
  const closed = usePlayClosed();
  const board: KujiSummary = kuji ?? (shop.kuji ? { ...shop.kuji, name: shop.kuji.rewards.name } : previewKuji(kstParts().hour >= 18));
  const offer = kujiOffer({ gold, gamesOff: shop.off }, board,
    { closed, canPurchase: shop.canPurchase, pending: shop.pending?.kind });
  return <button type="button" data-product="kuji" className={`card shop-item${shop.off.includes("kuji") ? " paused" : ""}`} onClick={() => go("/shop/kuji")}>
    <span className="shop-icon" style={{ background: art.drop.tint }}><img src={artSrc("drop")} alt="" width={50} height={50} decoding="async" /></span>
    <span className="shop-item-text"><strong>예굼쿠지</strong><span>{board.name ? `지금은 ${board.name}이 열려 있어요.` : "남은 경품을 보고 뽑아요."}</span></span>
    <span className="shop-item-meta">
      <span className="tab-chip lavender">{kujiStock(offer.remaining)}</span>
      <span className={`tab-chip ${offer.available ? "mint" : "grey"}`}>{shop.off.includes("kuji") ? closedChip("kuji", shop) : offer.blocked ?? "뽑기 가능"}</span>
      <b>1장 <Price kind="kuji" price={offer.nextPrice} before={board.name ? null : priceBefore("kuji")} /></b>
    </span>
    {desktop && <Chevron direction="right" size={26} />}
  </button>;
}

function ShopCards(props: ShelfProps & { desktop: boolean }) {
  const { go, desktop } = props;
  const shop = useShop();
  return <div className="shop-item-list">
    {ITEMS.map(({ kind, title, unit, desc }) => {
      const paused = shop.off.includes(kind);
      const held = shop.canPurchase && !paused ? ticketCount(kind, shop) : 0;
      const free = shop.free?.[kind] ?? 0;
      return <button type="button" key={kind} data-product={kind} className={`card shop-item${paused ? " paused" : ""}`} onClick={() => go(`/shop/${kind}`)}>
        <span className="shop-icon" style={{ background: SHOP_ART[kind].tint }}><img src={SHOP_ART[kind].src} alt="" width={50} height={50} decoding="async" /></span>
        <span className="shop-item-text"><strong>{title}</strong><span>{desc}</span></span>
        <span className="shop-item-meta">
          {paused ? <span className="tab-chip grey">{closedChip(kind, shop)}</span> : shop.canPurchase && <>
            <span className="tab-chip lavender">보유 {held}장</span>
            {free > 0 && <span className="tab-chip mint">오늘 무료 {free}장</span>}
          </>}
          {/* All of them, then the ones gone at midnight, then what it costs once they are used up. */}
          <b>{held > 0 ? "다 쓰면" : unit} <Price kind={kind} /></b>
        </span>
        {desktop && <Chevron direction="right" size={26} />}
      </button>;
    })}
    <KujiCard {...props} />
  </div>;
}
export function ShopMain({ pcSide, ...shelf }: ShelfProps & { pcSide?: ReactNode }) {
  useLoadShop();
  if (pcSide) return <div className="shop-main pc-main-grid">
    <div className="tab-body">
      <ShopNotice />
      <section className="card pc-shelf">
        <header className="tab-header"><h1>상점</h1><FreeToday compact /></header>
        <ShopCards {...shelf} desktop />
      </section>
    </div>
    <aside className="pc-rail">{pcSide}</aside>
  </div>;
  return <div className="shop-main">
    <TabHeader title="상점" gold={shelf.gold} />
    <div className="tab-body">
      <FreeToday />
      <ShopCards {...shelf} desktop={false} />
      <ShopNotice />
    </div>
  </div>;
}

const winColors = ["#FFD866", "#F47C66", "#B9A3F0", "#8CC8F2", "#8FD9C0"];
const winText = ["#5C4300", "var(--on-coral)", "var(--text)", "var(--text)", "var(--text)"];
function clock(seconds: number) {
  const safe = Math.max(0, seconds);
  return [Math.floor(safe / 3600), Math.floor((safe % 3600) / 60), safe % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}
/** The shop's stamp is fixed until the next response, so the offset is measured
 * once per stamp (when it arrives) and the clock then runs on the device's. */
function useServerNow(serverTime: string) {
  const kept = useRef<{ stamp: string; offset: number } | null>(null);
  if (kept.current?.stamp !== serverTime) kept.current = { stamp: serverTime, offset: Date.parse(serverTime) - Date.now() };
  const offset = kept.current.offset;
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(timer);
  }, [offset]);
  return now;
}
/** The KST calendar day of a moment. */
const kstDate = (time: number) => new Date(time + 9 * 3_600_000).toISOString().slice(0, 10);
const ballStyle = (index: number) => ({ background: winColors[index % winColors.length], color: winText[index % winText.length] });
/** The winning balls; `animate` rolls them in one at a time. */
function DrawBalls({ numbers, animate, onDone }: { numbers: number[]; animate: boolean; onDone?: () => void }) {
  const [rolled, setRolled] = useState(animate && !reduced() ? 0 : numbers.length);
  const draw = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (rolled >= numbers.length) { const timer = window.setTimeout(() => done.current?.(), animate && !reduced() ? 500 : 0); return () => window.clearTimeout(timer); }
    const timer = window.setTimeout(() => setRolled(n => n + 1), rolled ? 700 : 450);
    return () => window.clearTimeout(timer);
  }, [rolled, numbers.length, animate]);
  useEffect(() => {
    if (animate && rolled && !reduced()) anim(draw.current?.children[rolled - 1], [
      { translate: "-220px 0", rotate: "-200deg", opacity: 0 },
      { translate: "0 0", rotate: "0deg", opacity: 1 },
    ], { dur: 560, ease: "out" });
  }, [rolled, animate]);
  return <div className="draw-balls" ref={draw}>{numbers.map((number, i) => <i key={number} style={{ ...ballStyle(i), visibility: i < rolled ? "visible" : "hidden" }}>{number}</i>)}</div>;
}
function DrawNumbers({ numbers, onReplay }: { numbers: number[]; onReplay: () => void }) {
  return <section className="card tab-card lotto-draw" aria-label="오늘 당첨 번호">
    <div className="tab-card-head"><h2>오늘 당첨 번호</h2><button type="button" aria-label="추첨 다시 보기" onClick={onReplay}>다시 보기</button></div>
    <DrawBalls numbers={numbers} animate={false} />
  </section>;
}
const drawShownKey = (accountKey: string, date: string) => `yegoom3:lotto-draw-shown:${accountKey}:${date}`;
/** The first visit after a draw reveals its numbers one ball at a time, then
 * says how my tickets for that draw did. */
function DrawDialog({ date, numbers, tickets, onClose }: { date: string; numbers: number[]; tickets: LottoTicket[]; onClose: () => void }) {
  const [done, setDone] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const mine = tickets.filter(ticket => ticket.drawDate === date && ticket.matches !== null);
  const prize = mine.reduce((sum, ticket) => sum + (ticket.prize ?? 0), 0);
  const best = mine.reduce<number | null>((rank, ticket) => ticket.rank !== null && (rank === null || ticket.rank < rank) ? ticket.rank : rank, null);
  useEffect(() => {
    if (!done) return;
    anim(summary.current, [{ translate: "0 10px", opacity: 0 }, { translate: "0 0", opacity: 1 }], { dur: 320, ease: "out", fill: "none" });
    if (prize > 0) confetti(summary.current, { spread: 140 });
  }, [done, prize]);
  return <ResultDialog label="데일리 로또 당첨 번호" className="lotto-draw-dialog" onClose={onClose}>
    <small className="result-dialog-eyebrow">{formatDate(date)} 추첨</small>
    <h2>당첨 번호를 공개해요</h2>
    <DrawBalls numbers={numbers} animate onDone={() => setDone(true)} />
    <div className="lotto-draw-summary" ref={summary} role="status" style={{ visibility: done ? "visible" : "hidden" }}>
      {!mine.length ? <p>이번 추첨에 산 표가 없어요.</p>
        : prize > 0 ? <p><strong>{best}등 당첨! +{won(prize)}</strong><br />내 표 {mine.length}장 중 {mine.filter(ticket => ticket.prize).length}장이 당첨됐어요.</p>
        : <p><strong>아쉽지만 낙첨이에요</strong><br />내 표 {mine.length}장 · 내일 또 도전해요.</p>}
    </div>
    <button type="button" className="primary-button" onClick={onClose}>{done ? "확인" : "건너뛰기"}</button>
  </ResultDialog>;
}
/** Keep the server's order within each purchase day, newest days first. */
function purchaseGroups<T extends { purchaseDate: string; prize: number | null }>(tickets: T[], visiblePrize = (ticket: T) => ticket.prize ?? 0) {
  const groups = new Map<string, { date: string; tickets: T[]; prize: number }>();
  for (const ticket of tickets) {
    let group = groups.get(ticket.purchaseDate);
    if (!group) { group = { date: ticket.purchaseDate, tickets: [], prize: 0 }; groups.set(ticket.purchaseDate, group); }
    group.tickets.push(ticket);
    group.prize += visiblePrize(ticket);
  }
  return [...groups.values()].sort((left, right) => right.date.localeCompare(left.date));
}
const LottoTicketRow = memo(function LottoTicketRow({ ticket, number }: { ticket: LottoTicket; number: number }) {
  const settled = ticket.matches !== null;
  const result = settled ? ticket.rank ? `${ticket.rank}등 · +${won(ticket.prize ?? 0)}` : "꽝" : "추첨 전";
  return <li className="lotto-ticket" data-ticket-id={ticket.id} aria-label={`${number}번째 표`}>
    <div className="ticket-balls" aria-label="선택 번호">{ticket.numbers.map(value => {
      const index = ticket.winningNumbers?.indexOf(value) ?? -1;
      return <i key={value} data-n={value} style={index >= 0 ? ballStyle(index) : undefined}>{value}</i>;
    })}</div>
    <span className="ticket-outcome"><strong className={`ticket-result ${ticket.prize ? "gain" : "none"}`}>{result}</strong>
      {ticket.drawDate !== ticket.purchaseDate && <small className="ticket-date">{shortDay(ticket.drawDate)} 추첨</small>}
    </span>
  </li>;
});
/** Days shown before the older ones unfold. */
const SHOWN_DAYS = 3;
/** One closed row per purchase day; pressing it unfolds that day's tickets. */
const LottoHistory = memo(function LottoHistory({ tickets, loading, open, onToggle }: {
  tickets: LottoTicket[]; loading: boolean; open: ReadonlySet<string>; onToggle: (date: string, open: boolean) => void;
}) {
  const groups = useMemo(() => purchaseGroups(tickets), [tickets]);
  const [all, toggleAll] = useExpanded("lotto-days");
  return <section className="card tab-card lotto-tickets" aria-label="내 표">
    <div className="tab-card-head"><h2>내 표</h2><span>최근 {SHOP_HISTORY_DAYS}일</span></div>
    {groups.length > 0 && <div className="ticket-days" id="lotto-days">{(all ? groups : groups.slice(0, SHOWN_DAYS)).map(group => <details className="ticket-day" data-purchase-date={group.date} key={group.date} open={open.has(group.date)}
      onToggle={event => onToggle(group.date, event.currentTarget.open)}>
      <summary className="record-row">
        <span className="record-text"><strong>{shortDay(group.date)}</strong><small>{group.tickets.length}장</small></span>
        {group.prize > 0 ? <span className="tab-chip peach">+{won(group.prize)}</span>
          : <span className="record-none">{group.tickets.some(ticket => ticket.matches === null) ? "추첨 전" : "꽝"}</span>}
        <Chevron direction="right" size={16} width={3.2} />
      </summary>
      {open.has(group.date) && <ol className="ticket-list">{group.tickets.map((ticket, index) => <LottoTicketRow key={ticket.id} ticket={ticket} number={index + 1} />)}</ol>}
    </details>)}</div>}
    {!tickets.length && !loading && <p className="list-empty">아직 산 표가 없어요.</p>}
    {groups.length > SHOWN_DAYS && <ExpandButton label="지난 표 더 보기" open={all} controls="lotto-days" onClick={toggleAll} />}
  </section>;
});

export function Lotto({ onBack }: { gold?: number; onBack: () => void }) {
  const shop = useLoadShop("lotto");
  const [picks, setPicks] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pendingClick = useRef(false);
  const [confirmSheet, ask] = usePurchaseConfirm();
  const lottoTickets = ticketCount("lotto", shop);
  const balls = useRef<HTMLDivElement>(null);
  const now = useServerNow(shop.serverTime);
  const round = shop.lotto;
  const pending = shop.pending?.kind === "lotto" ? shop.pending.input : null;
  const selected = pending?.numbers ?? picks;
  const target = round ? lottoDrawAt(round.targetDrawDate) : null;
  const left = target === null ? null : Math.max(0, Math.ceil((target - now) / 1000));
  const expired = left === 0;
  const requestedDraw = useRef("");
  const latest = useRef(shop);
  latest.current = shop;
  useEffect(() => {
    if (!round || !expired || requestedDraw.current === round.targetDrawDate) return;
    requestedDraw.current = round.targetDrawDate;
    void latest.current.refresh("lotto").catch(() => {});
  }, [round?.targetDrawDate, expired]);
  // Today's numbers open in a modal the first time this device sees them.
  const draw = round?.todayDraw.numbers ? { date: round.todayDraw.date, numbers: round.todayDraw.numbers } : null;
  const [drawOpen, setDrawOpen] = useState(false);
  useEffect(() => {
    if (!draw) return;
    const key = drawShownKey(shop.accountKey, draw.date);
    try {
      if (localStorage.getItem(key) === "1") return;
      localStorage.setItem(key, "1");
    } catch { /* Without storage the modal shows on each visit. */ }
    setDrawOpen(true);
  }, [draw?.date, shop.accountKey]);
  const [openDates, setOpenDates] = useState<ReadonlySet<string>>(() => new Set());
  const toggleDate = useRef((date: string, open: boolean) => setOpenDates(previous => {
    if (previous.has(date) === open) return previous;
    const next = new Set(previous);
    if (open) next.add(date); else next.delete(date);
    return next;
  })).current;
  const frozen = busy || Boolean(shop.pending) || !shop.canPurchase || shop.off.includes("lotto");
  const { quantity, controls, reset } = useTicketQuantity(lottoTickets, pending, frozen || shop.loading);
  const full = selected.length === LOTTO_RULES.pickCount;
  function showLine() {
    const grid = balls.current;
    const pay = document.querySelector("body > .lotto-actions");
    if (!grid || !pay || picks.length) return;
    const covered = grid.getBoundingClientRect().bottom + 8 - pay.getBoundingClientRect().top;
    if (covered > 0) window.scrollBy({ top: covered, behavior: reduced() ? "instant" : "smooth" });
  }
  function pickBall(button: HTMLElement, number: number, on: boolean) {
    if (frozen) return;
    if (!on && full) { shake(button.firstElementChild); toast("고른 번호를 하나 지우고 다시 골라 주세요."); return; }
    showLine();
    setPicks(previous => on ? previous.filter(value => value !== number) : [...previous, number]);
    setError("");
  }
  function completeLine() {
    const next = [...picks];
    const remaining = Array.from({ length: LOTTO_RULES.maxNumber }, (_, i) => i + 1).filter(n => !picks.includes(n));
    while (next.length < LOTTO_RULES.pickCount) next.push(remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0]);
    return next;
  }
  function autoPick() {
    if (frozen) return;
    showLine();
    const next = completeLine();
    setPicks(next);
    next.slice(picks.length).forEach((number, i) => anim(balls.current?.children[number - 1]?.firstElementChild,
      [{ scale: ".8" }, { scale: "1.1" }, { scale: "1" }], { dur: 220, delay: reduced() ? 0 : i * 65, fill: "none" }));
    setError("");
  }
  const available = Boolean(round) && shop.canPurchase && !shop.off.includes("lotto") && !busy && !shop.loading && (full || quantity > 1)
    && (!expired || Boolean(pending)) && (!shop.pending || Boolean(pending));
  async function purchase(payment: ShopPayment) {
    if (pendingClick.current || !available) return;
    pendingClick.current = true;
    const numbers = pending?.numbers ?? completeLine().sort((a, b) => a - b);
    if (!pending && !(await ask({
      title: quantity > 1 ? `데일리 로또 ${quantity}장을 살까요?` : "데일리 로또를 살까요?",
      cost: payment === "gold" ? `골드 ${won(shopPrice("lotto"))}` : `이용권 ${quantity}장`,
      detail: quantity > 1 ? <>첫 장 {numbers.join(" · ")}<br />나머지 {quantity - 1}장은 자동으로 골라요.</>
        : `고른 번호 ${numbers.join(" · ")}`,
    }))) { pendingClick.current = false; return; }
    setBusy(true);
    setError("");
    try {
      const result = await shop.buyLotto(pending ?? { requestId: crypto.randomUUID(), numbers, payment, ...(quantity > 1 && { quantity }), ...(payment === "gold" && { maxGold: shopPrice("lotto") }) });
      setPicks([]);
      reset();
      if (result.purchase) toggleDate(result.purchase.purchaseDate, true);
      toast(quantity > 1 ? `데일리 로또 ${quantity}장을 샀어요` : "데일리 로또를 샀어요");
    } catch (e) { setError(e instanceof Error ? e.message : "구매를 확인하지 못했어요. 같은 결제 버튼으로 다시 시도해 주세요."); }
    finally { pendingClick.current = false; setBusy(false); }
  }
  const missing = LOTTO_RULES.pickCount - selected.length;
  const drawClock = formatTime(rulesAt(LOTTO_RULES, target ?? now).drawTime);
  const drawDay = !round ? "" : round.targetDrawDate === kstDate(now) ? "오늘 " : round.targetDrawDate === kstDate(now + 86_400_000) ? "내일 " : `${shortDay(round.targetDrawDate)} `;
  return <div className="lotto page" data-tone="sky">
    <Toolbar title="데일리 로또" onBack={onBack} gold={shop.gold} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <div className="lotto-top">
          <PageHero caption="다음 추첨까지"><strong role="timer">{left === null ? "—" : clock(left)}</strong></PageHero>
          <span className="tab-chip sky lotto-target">{drawDay}{drawClock} 추첨</span>
        </div>
        <section className="card tab-card stack-card lotto-picker" aria-label="번호 고르기">
          <div className="tab-card-head"><h2>번호 {LOTTO_RULES.pickCount}개 고르기</h2>
            <span className="lotto-count" aria-live="polite">{selected.length} / {LOTTO_RULES.pickCount}</span>
            <button type="button" className="small-button" disabled={frozen || full} onClick={autoPick}>자동</button></div>
          <div className="lotto-sheet">
            <div className="balls" ref={balls}>{Array.from({ length: LOTTO_RULES.maxNumber }, (_, i) => {
              const number = i + 1, on = selected.includes(number);
              return <button type="button" key={number} aria-label={`번호 ${number}`} aria-pressed={on} disabled={frozen} data-nopress
                onClick={event => pickBall(event.currentTarget, number, on)}><span>{number}</span></button>;
            })}</div>
            <button className="lotto-reset" type="button" disabled={frozen || !selected.length} onClick={() => { setPicks([]); setError(""); }}>
              <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 3v5h5M3 8a7 7 0 1 1 .8 5"/></svg>전체 해제
            </button>
          </div>
          <div className="lotto-picks" role="group" aria-label="고른 번호">
            {Array.from({ length: LOTTO_RULES.pickCount }, (_, i) => {
              const number = selected[i];
              return number === undefined ? <span key={i} aria-hidden="true" /> :
                <button type="button" key={i} disabled={frozen} aria-label={`${number}번 선택 해제`}
                  onClick={event => pickBall(event.currentTarget, number, true)}>{number}
                  <svg aria-hidden="true" viewBox="0 0 12 12"><path d="m2 2 8 8M2 10l8-8" /></svg>
                </button>;
            })}
          </div>
        </section>
      </div>
      <div className="game-panel">
        <ShopNotice kind="lotto" error={error} />
        <BottomBar desktopInline className="lotto-actions" label="데일리 로또 구매" above={controls}
          note={pending || quantity === 1 ? heldLine("lotto", shopPrice("lotto"), shop) : selected.length ? "고른 번호는 첫 장에, 나머지는 자동으로 골라요" : "모두 자동으로 골라요"}>
          <PayButton quantity={quantity} price={shopPrice("lotto")} tickets={lottoTickets} available={available} busy={busy} pending={pending?.payment ?? null} gold={shop.gold}
            wait={full || pending || quantity > 1 || !shop.canPurchase ? undefined : selected.length ? `${missing}개 더 골라 주세요` : `번호 ${missing}개를 골라 주세요`} onPay={payment => void purchase(payment)} />
        </BottomBar>
        {draw && <DrawNumbers numbers={draw.numbers} onReplay={() => setDrawOpen(true)} />}
        <LottoHistory tickets={round?.tickets ?? []} loading={shop.loading} open={openDates} onToggle={toggleDate} />
        <section className="card setting-list"><InfoRow label="당첨금 보기" title="데일리 로또 당첨금" value={`${LOTTO_RULES.pickCount}개 맞으면 ${won(lottoPrize(LOTTO_RULES.pickCount))}`}>
          <dl className="rule-table">{Object.entries(LOTTO_RULES.prizes).reverse().map(([matches, prize]) => <div key={matches}><dt>{matches}개 맞음</dt><dd>{prize ? won(prize) : "당첨금 없음"}</dd></div>)}</dl>
          <ul className="rule-list">
            <li>숫자 {LOTTO_RULES.maxNumber}개 가운데 {LOTTO_RULES.pickCount}개를 골라요.</li>
            <li>매일 {formatTime(LOTTO_RULES.drawTime)}에 추첨해요. 그 뒤에 사는 표는 다음 날 추첨해요.</li>
            <li>당첨금은 표를 산 때의 금액으로 드려요.</li>
            {limitText("lotto") && <li>{limitText("lotto")}</li>}
            <li>오늘 받은 무료 이용권부터 쓰고, 남은 무료 이용권은 자정에 사라져요.</li>
          </ul>
        </InfoRow></section>
      </div>
    </div>
    {drawOpen && draw && <DrawDialog date={draw.date} numbers={draw.numbers} tickets={round?.tickets ?? []} onClose={() => setDrawOpen(false)} />}
    {confirmSheet}
  </div>;
}

function SpeettoSymbols({ ticket }: { ticket: SpeettoTicket }) {
  return <div className="speetto-result-symbols">{ticket.cells.map((key, i) =>
    <span key={i} style={{ background: art[key].tint }}><img className="character" src={artSrc(key)} alt={art[key].name} /></span>)}</div>;
}

/** "토끼, 방울, 달빛", or "만타 3개" when they match. */
const symbolLine = (cells: SpeettoTicket["cells"]) => cells.every(key => key === cells[0]) ? `${art[cells[0]].name} 3개` : cells.map(key => art[key].name).join(", ");
/** Today's tickets shown before the rest unfold. */
const SHOWN_TICKETS = 4;

/** Only the tickets opened together count towards this result, not earlier wins. */
function SpeettoResultDialog({ tickets, onClose }: { tickets: SpeettoTicket[]; onClose: () => void }) {
  const ticket = tickets[0];
  const multiple = tickets.length > 1;
  const wins = tickets.filter(entry => entry.won).length;
  const total = tickets.reduce((sum, entry) => sum + entry.prize, 0);
  const heading = useRef<HTMLHeadingElement>(null);
  const [prize, setPrize] = useState(reduced() ? total : 0);
  useEffect(() => {
    if (!total) return;
    confetti(heading.current, { spread: 140 });
    return tween(0, total, 900, value => setPrize(Math.round(value)));
  }, [total]);
  return <ResultDialog label="스피또 결과" className={`speetto-result-dialog ${wins ? "won" : "lost"}`} onClose={onClose}>
    <small className="result-dialog-eyebrow">예굼 스피또 · {multiple ? `${tickets.length}장 중 ${wins}장 당첨` : `No. ${ticket.id.slice(-8)}`}</small>
    {!multiple && <SpeettoSymbols ticket={ticket} />}
    <h2 ref={heading} role="status">{wins ? `${multiple ? "총 당첨금" : "당첨!"} +${prize.toLocaleString("ko-KR")}G` : "아쉽지만 낙첨이에요"}</h2>
    {multiple ? <ol className="speetto-results" aria-label="복권별 결과">
      {tickets.map(entry => <li key={entry.id}>
        <SpeettoSymbols ticket={entry} />
        {entry.won ? <strong>+{won(entry.prize)}</strong> : <span>꽝</span>}
      </li>)}
    </ol> : <p>{ticket.won ? `같은 캐릭터 ${new Set(ticket.cells).size === 1 ? 3 : 2}개! 당첨금은 살 때 이미 골드에 들어왔어요.` : "같은 캐릭터가 모이지 않았어요. 다음 장을 긁어 봐요."}</p>}
    <button type="button" className="primary-button" autoFocus onClick={onClose}>확인</button>
  </ResultDialog>;
}

export function Speetto({ onBack }: { gold?: number; onBack: () => void }) {
  const shop = useLoadShop("speetto");
  const shownGold = useCountUp(shop.gold);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [result, setResult] = useState<SpeettoTicket[] | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [all, toggleAll] = useExpanded("speetto-tickets");
  const resultTimer = useRef(0);
  const scratchCard = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pendingClick = useRef(false);
  const [confirmSheet, ask] = usePurchaseConfirm();
  const speettoTickets = ticketCount("speetto", shop);
  // Scratched here counts at once, whatever an older read still in flight says.
  const [scratched, setScratched] = useState<ReadonlySet<string>>(() => new Set());
  const loaded = shop.speetto?.tickets;
  const tickets = useMemo(() => (loaded ?? []).map(entry => entry.revealed || !scratched.has(entry.id) ? entry : { ...entry, revealed: true }), [loaded, scratched]);
  const prize = tickets.reduce((sum, entry) => sum + (entry.revealed ? entry.prize : 0), 0);
  const covered = tickets.filter(entry => !entry.revealed);
  // The one I chose; otherwise the newest still covered, so nothing scratched is offered again.
  const ticket = tickets.find(entry => entry.id === selectedId) ?? covered[0] ?? tickets[0];
  const pending = shop.pending?.kind === "speetto" ? shop.pending.input : null;
  const available = Boolean(shop.speetto) && shop.canPurchase && !shop.off.includes("speetto") && !busy && !revealing && !shop.loading && (!shop.pending || Boolean(pending));
  const { quantity, controls, reset } = useTicketQuantity(speettoTickets, pending, !available);
  useEffect(() => () => window.clearTimeout(resultTimer.current), []);
  function reveal(entry: SpeettoTicket) {
    if (entry.revealed) return;
    // Scratched on the server too: another device shows it open, never covered again.
    // Keep this ticket on screen: the default would otherwise move on to the next covered one.
    setSelectedId(entry.id);
    setScratched(previous => new Set(previous).add(entry.id));
    void shop.revealSpeetto(entry.id);
    window.clearTimeout(resultTimer.current);
    // The symbols pop in first; the result follows in a modal.
    resultTimer.current = window.setTimeout(() => setResult([entry]), reduced() ? 0 : 1000);
  }
  async function revealAll() {
    if (revealing || !covered.length || pendingClick.current) return;
    window.clearTimeout(resultTimer.current);
    setRevealing(true);
    setError("");
    try {
      const ids = covered.map(entry => entry.id);
      await shop.revealSpeetto(ids);
      setScratched(previous => new Set([...previous, ...ids]));
      setSelectedId(ids[0]);
      setResult(covered);
    } catch (e) { setError(e instanceof Error ? e.message : "스피또를 긁지 못했어요. 다시 시도해 주세요."); }
    finally { setRevealing(false); }
  }
  function select(id: string) {
    setSelectedId(id);
    requestAnimationFrame(() => scratchCard.current?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }));
  }
  async function purchase(payment: ShopPayment) {
    if (pendingClick.current || !available) return;
    pendingClick.current = true;
    let scratchNow = quantity > 1;
    if (!pending && !(await ask({
      title: quantity > 1 ? `스피또 ${quantity}장을 살까요?` : "스피또를 살까요?",
      cost: payment === "gold" ? `골드 ${won(shopPrice("speetto"))}` : `이용권 ${quantity}장`,
      detail: quantity > 1 && <label className="scratch-now">
        <input type="checkbox" defaultChecked onChange={event => { scratchNow = event.currentTarget.checked; }} />
        구매한 {quantity}장 바로 긁기
      </label>,
    }))) { pendingClick.current = false; return; }
    setBusy(true);
    setError("");
    try {
      const next = await shop.buySpeetto(pending ?? { requestId: crypto.randomUUID(), payment, ...(quantity > 1 && { quantity, reveal: scratchNow }), ...(payment === "gold" && { maxGold: shopPrice("speetto") }) });
      reset();
      const first = next.purchase;
      if (!first) return;
      const purchased = next.purchases ?? [first];
      // Yesterday's receipt can only be viewed here, outside today's history.
      const past = !next.speetto.tickets.some(entry => entry.id === first.id);
      if (!past) select(first.id);
      if (past || purchased.every(entry => entry.revealed)) {
        window.clearTimeout(resultTimer.current);
        setResult(purchased);
        const hidden = purchased.filter(entry => !entry.revealed);
        if (hidden.length) void shop.revealSpeetto(hidden.map(entry => entry.id)).catch(() => {});
      } else {
        toast(quantity > 1 ? `스피또 ${quantity}장을 샀어요` : "스피또를 샀어요");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "구매를 확인하지 못했어요. 같은 결제 버튼으로 다시 시도해 주세요."); }
    finally { pendingClick.current = false; setBusy(false); }
  }
  const shown = all ? tickets : tickets.slice(0, SHOWN_TICKETS);
  return <div className="speetto page" data-tone="peach">
    <Toolbar title="스피또" onBack={onBack} gold={shownGold} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <PageHero caption="같은 캐릭터 3개면"><h2>{won(SPEETTO_RULES.prize)} 당첨</h2></PageHero>
        {ticket ? <div ref={scratchCard} className="scratch-ticket-slot" inert={revealing}><ScratchTicket key={ticket.id} ticket={ticket} revealed={ticket.revealed} onReveal={() => reveal(ticket)}>
          {(covered.length > 1 || covered.length === 1 && ticket.revealed) &&
            <button type="button" className="small-button" disabled={revealing || busy || shop.loading} onClick={() => void revealAll()}>
              {revealing ? "긁는 중…" : `남은 ${covered.length}장 모두 긁기`}
            </button>}
        </ScratchTicket></div> : !shop.loading && <section className="card tab-card stack-card scratch-card">
          <div className="tab-card-head"><h2>지금 긁는 표</h2></div>
          <div className="scratch-area" aria-hidden="true"><div className="scratch-symbols empty"><span>?</span><span>?</span><span>?</span></div></div>
          <p className="scratch-hint">표를 사면 여기에서 바로 긁을 수 있어요.</p>
        </section>}
      </div>
      <div className="game-panel">
        <ShopNotice kind="speetto" error={error} />
        <BottomBar desktopInline label="스피또 구매" above={controls} note={heldLine("speetto", shopPrice("speetto"), shop)}>
          <PayButton quantity={quantity} price={shopPrice("speetto")} tickets={speettoTickets} available={available} busy={busy} pending={pending?.payment ?? null} gold={shop.gold} onPay={payment => void purchase(payment)} />
        </BottomBar>
        <section className="card tab-card speetto-history" aria-label="오늘 산 표">
          <div className="tab-card-head"><h2>오늘 산 표</h2><span>{prize > 0 && <b className="speetto-total">+{won(prize)}</b>}{tickets.length}장</span></div>
          <ol className="record-list" id="speetto-tickets">{shown.map(entry => {
            const label = entry.revealed ? entry.won ? `+${won(entry.prize)}` : "꽝" : "긁기 전";
            return <li key={entry.id}><button type="button" className="record-row speetto-ticket-row" data-ticket-id={entry.id} aria-pressed={ticket?.id === entry.id}
              aria-label={`${formatTime(entry.createdAt)}에 산 스피또 · ${label}`} onClick={() => select(entry.id)}>
              <span className="record-text"><time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time><small>{entry.revealed ? symbolLine(entry.cells) : "아직 안 긁었어요"}</small></span>
              {entry.revealed && entry.won ? <span className="tab-chip peach">{label}</span> : <span className={entry.revealed ? "record-none" : "tab-chip lavender"}>{label}</span>}
            </button></li>;
          })}</ol>
          {!tickets.length && !shop.loading && <p className="list-empty">오늘 산 표가 아직 없어요.</p>}
          {tickets.length > SHOWN_TICKETS && <ExpandButton label={`${tickets.length - SHOWN_TICKETS}장 더 보기`} open={all} controls="speetto-tickets" onClick={toggleAll} />}
        </section>
        <p className="page-note">{SPEETTO_RULES.pairPercent > 0
          ? <>같은 캐릭터 3개 {SPEETTO_RULES.winPercent}%, 2개 {SPEETTO_RULES.pairPercent}%({won(SPEETTO_RULES.pairPrize)}).</> : <>당첨 확률 {SPEETTO_RULES.winPercent}%.</>} 당첨금은 살 때 바로 들어와요.{limitText("speetto") && <><br />{limitText("speetto")}</>}</p>
      </div>
    </div>
    {result && <SpeettoResultDialog tickets={result} onClose={() => setResult(null)} />}
    {confirmSheet}
  </div>;
}
