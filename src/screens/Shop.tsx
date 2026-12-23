import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DAILY_FREE, LOTTO_RULES, NICKNAME_TAG_RULES, SHOP_HISTORY_DAYS, SLOT_RULES, SPEETTO_RULES } from "../../shared/balance";
import { SHOP_OFF_MESSAGE } from "../../shared/game-switches";
import type { LottoTicket, ShopKind, ShopPayment, SpeettoTicket } from "../../shared/types";
import { TabHeader, Toolbar, art, artSrc } from "../components/UI";
import "../tabs.css";
import { BottomBar } from "../components/BottomBar";
import { ResultDialog, useTicketQuantity } from "../components/BuyBar";
import { usePurchaseConfirm } from "../components/PurchaseConfirm";
import { ScratchTicket } from "../components/ScratchTicket";
import { anim, confetti, reduced, shake, toast, tween, useCountUp } from "../motion";
import { ticketCount, useShop } from "../shop";
import { formatDate, formatTime } from "../format";

/** What is held for the item being bought, on its own page. */
function InventoryCard({ kind }: { kind: "lotto" | "speetto" }) {
  const shop = useShop();
  const limits = shop.freeLimits ?? DAILY_FREE;
  return <section className="card inventory-card" aria-label="보유 이용권">
    <h2>보유 이용권</h2>
    <p>
      <span>{kind === "lotto" ? "데일리 로또 이용권" : "스피또 이용권"}{shop.canPurchase && <small className="inventory-note">{limits[kind] > 0
        ? `오늘 무료 ${shop.free?.[kind] ?? 0}/${limits[kind]}장 남음` : "오늘 무료 지급 없음"}</small>}</span>
      <strong>{ticketCount(kind, shop)}장</strong>
    </p>
    {shop.canPurchase && limits[kind] > 0 && <p className="inventory-note">오늘 받은 무료 이용권부터 써요. 남은 무료 이용권은 자정에 사라져요.</p>}
  </section>;
}
function ShopNotice({ kind, error }: { kind?: ShopKind; error?: string }) {
  const shop = useShop();
  const message = error || shop.error;
  return <>
    {!shop.canPurchase && !shop.loading && <p className="subtle-note">운영자 계정은 구매에 참여하지 않아요.</p>}
    {kind && shop.off.includes(kind) && <p className="subtle-note" role="status">{SHOP_OFF_MESSAGE}</p>}
    {shop.loading && <p className="subtle-note" role="status">상점 정보를 불러오는 중…</p>}
    {message && <div className="shop-error"><p className="form-message error" role="alert">{message}</p><button className="text-button" onClick={() => void shop.refresh(kind).catch(() => {})}>다시 불러오기</button></div>}
    {shop.pending && <p className="subtle-note" role="status">아직 확인하지 못한 구매가 있어요. {shop.pending.kind === kind ? "같은 결제 버튼을 눌러 구매를 다시 확인해 주세요." : "해당 게임에서 구매를 다시 확인해 주세요."}</p>}
  </>;
}
/** One button: an 이용권 while any is held (today's free ones first, then owned),
 * gold only when none is left. A purchase still awaiting its receipt can only be
 * retried with the payment it was sent with; a pre-merge 'free' purchase
 * retries through the 이용권 button. */
function PayButton({ price, tickets, quantity, available, busy, pending, gold, onPay }: {
  price: number; tickets: number; quantity: number; available: boolean; busy: boolean; pending: ShopPayment | null; gold: number; onPay(payment: ShopPayment): void;
}) {
  const useTicket = pending ? pending !== "gold" : tickets > 0;
  if (useTicket) return <button className="primary-button" aria-label={`이용권으로 사기 · ${quantity}장 · ${pending && !busy ? "구매 다시 확인" : `보유 ${tickets}장`}`}
    disabled={!available} onClick={() => onPay(pending === "free" ? "free" : "ticket")}>
    {busy ? "구매 확인 중…" : pending ? `이용권 ${quantity}장 구매 다시 확인` : <><span>이용권 {quantity}장 사용</span><small>보유 {tickets}장</small></>}</button>;
  return <button className="primary-button" aria-label={`골드로 사기 · ${price}G`}
    disabled={!available || !pending && gold < price} onClick={() => onPay("gold")}>
    {busy ? "구매 확인 중…" : `골드 ${price.toLocaleString("ko-KR")}G로 구매`}</button>;
}
/** Fetch once on entry; the provider keeps purchase state across navigation. */
function useLoadShop(kind?: ShopKind) {
  const shop = useShop();
  const latest = useRef(shop);
  latest.current = shop;
  useEffect(() => { void latest.current.refresh(kind).catch(() => {}); }, [kind]);
  return shop;
}
/** The shelf, with the shop tab descriptions (operations update 2026-11-07). */
const ITEMS = [
  { kind: "lotto", title: "데일리 로또", price: `1장 ${LOTTO_RULES.price}G`, desc: "혹시 당첨되겠어? 라는 생각은 버리고 일단 사 보세요!" },
  { kind: "speetto", title: "스피또", price: `1장 ${SPEETTO_RULES.price}G`, desc: "언제 17시 30분까지 기다립니까? 지금 바로 긁어서 당첨되세요!" },
  { kind: "slot", title: "슬롯머신", price: `1회 ${SLOT_RULES.price}G`, desc: "카지노 가는 게 죄책감이 든다면 예굼방 아케이드에서." },
  { kind: "tag", title: "별명 태그", price: `1회 ${NICKNAME_TAG_RULES.price}G`, desc: "나를 가장 잘 나타내는 그 한 단어를 바로 내 이름 옆에 달아 보세요." },
] as const;
const itemIcons = {
  lotto: <span className="shop-icon shop-icon-lotto" aria-hidden="true"><i /><i /><i /></span>,
  speetto: <span className="shop-icon shop-icon-speetto" aria-hidden="true"><i><b /></i></span>,
  slot: <span className="shop-icon shop-icon-slot" aria-hidden="true"><i /><i /><i /></span>,
  tag: <span className="shop-icon shop-icon-tag" aria-hidden="true"><i /></span>,
};
/** How many of today's free uses are left on the shelf, before anything else. */
function FreeToday() {
  const shop = useShop();
  const limits = shop.freeLimits ?? DAILY_FREE;
  const open = ITEMS.filter(({ kind }) => limits[kind] > 0 && !shop.off.includes(kind));
  if (!shop.canPurchase || !shop.free || !open.length) return null;
  const left = open.reduce((sum, { kind }) => sum + (shop.free?.[kind] ?? 0), 0);
  return <p className={`shop-free${left ? "" : " used"}`} role="note">
    <strong>{left ? `오늘 무료 이용권 ${left}장이 남았어요` : "오늘 무료 이용권을 다 썼어요"}</strong>
    <span>{left ? "무료부터 먼저 쓰고, 남은 건 자정에 사라져요" : "자정이 지나면 새로 채워져요"}</span>
  </p>;
}
function ShopCards({ go }: { go: (path: string) => void }) {
  const shop = useShop();
  return <div className="shop-item-list">
    {ITEMS.map(({ kind, title, price, desc }) => {
      const paused = shop.off.includes(kind);
      const free = shop.free?.[kind] ?? 0;
      return <button type="button" key={kind} className={`card shop-item${paused ? " paused" : ""}`} onClick={() => go(`/shop/${kind}`)}>
        {itemIcons[kind]}
        <span className="shop-item-text"><strong>{title}</strong><span>{desc}</span></span>
        <span className="shop-item-meta">
          {paused ? <span className="tab-chip grey">잠시 쉬는 중이에요</span> : shop.canPurchase && <>
            <span className="tab-chip lavender">보유 {ticketCount(kind, shop)}장</span>
            {free > 0 && <span className="tab-chip mint">오늘 무료 {free}장</span>}
          </>}
          <b>{price}</b>
        </span>
      </button>;
    })}
  </div>;
}
export function ShopMain({ go, gold, admin }: { go: (path: string) => void; gold: number;
  /** The operator's sales switches, shown above the shelf. */
  admin?: ReactNode }) {
  useLoadShop();
  return <div className="shop-main">
    <TabHeader title="상점" gold={gold} />
    <div className="tab-body">
      {admin}
      <FreeToday />
      <ShopCards go={go} />
      <ShopNotice />
    </div>
  </div>;
}

const winColors = ["#FFD866", "#FF8E7A", "#B9A3F0", "#8CC8F2", "#8FD9C0"];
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
const ballStyle = (index: number) => ({ background: winColors[index % winColors.length], color: index % winColors.length ? "#fff" : "#5C4300" });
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
function DrawNumbers({ date, numbers, onReplay }: { date: string; numbers: number[]; onReplay: () => void }) {
  return <section className="card lotto-draw" aria-label="오늘의 당첨 번호"><div className="draw">
    <span>{formatDate(date)} 당첨 번호</span>
    <DrawBalls numbers={numbers} animate={false} />
    <button type="button" className="text-button" onClick={onReplay}>추첨 다시 보기</button>
  </div></section>;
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
    <div className="draw"><DrawBalls numbers={numbers} animate onDone={() => setDone(true)} /></div>
    <div className="lotto-draw-summary" ref={summary} role="status" style={{ visibility: done ? "visible" : "hidden" }}>
      {!mine.length ? <p>이번 추첨에 산 표가 없어요.</p>
        : prize > 0 ? <p><strong>{best}등 당첨! +{prize.toLocaleString("ko-KR")}G</strong><br />내 표 {mine.length}장 중 {mine.filter(ticket => ticket.prize).length}장이 당첨됐어요.</p>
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
function HistoryHeading({ date, tickets, prize }: { date: string; tickets: number; prize: number }) {
  return <div className="shop-history-heading"><h3>{formatDate(date)} <span>· {tickets}장</span></h3>{prize > 0 && <strong>당첨 +{prize.toLocaleString("ko-KR")}G</strong>}</div>;
}
const LottoTicketRow = memo(function LottoTicketRow({ ticket, number }: { ticket: LottoTicket; number: number }) {
  const settled = ticket.matches !== null;
  const result = settled ? ticket.rank ? `${ticket.rank}등 · +${(ticket.prize ?? 0).toLocaleString("ko-KR")}G` : "낙첨" : "추첨 대기";
  return <li className="ticket lotto-ticket-row" data-ticket-id={ticket.id}>
    <span className="shop-ticket-order" aria-label={`${number}번째 표`}>{number}</span>
    <div className="ticket-balls" aria-label="선택 번호">{ticket.numbers.map(value => {
      const index = ticket.winningNumbers?.indexOf(value) ?? -1;
      return <i key={value} data-n={value} style={index >= 0 ? { background: winColors[index], color: index ? "#fff" : "#5C4300" } : undefined}>{String(value).padStart(2, "0")}</i>;
    })}</div>
    <span className="ticket-outcome"><strong className={`ticket-result ${ticket.prize ? "gain" : "none"}`}>{result}</strong>
      {ticket.drawDate !== ticket.purchaseDate && <small className="ticket-date">{formatDate(ticket.drawDate).replace(/^\d+년 /, "")} 추첨</small>}
    </span>
  </li>;
});
/** One closed row per purchase day; pressing it unfolds that day's tickets. */
const LottoHistory = memo(function LottoHistory({ tickets, loading, open, onToggle }: {
  tickets: LottoTicket[]; loading: boolean; open: ReadonlySet<string>; onToggle: (date: string, open: boolean) => void;
}) {
  const groups = useMemo(() => purchaseGroups(tickets), [tickets]);
  return <section className="card lotto-tickets shop-ticket-history" aria-label="내 데일리 로또">
    <h2>내 데일리 로또 {tickets.length}장</h2>
    {groups.map(group => <details className="shop-history-group" data-purchase-date={group.date} key={group.date} open={open.has(group.date)}
      onToggle={event => onToggle(group.date, event.currentTarget.open)}>
      <summary><HistoryHeading date={group.date} tickets={group.tickets.length} prize={group.prize} /></summary>
      {open.has(group.date) && <ol className="shop-ticket-list">{group.tickets.map((ticket, index) => <LottoTicketRow key={ticket.id} ticket={ticket} number={index + 1} />)}</ol>}
    </details>)}
    {!tickets.length && !loading && <p className="empty-state">아직 구매한 표가 없어요.</p>}
    <p className="subtle-note shop-history-note">{`날짜를 누르면 그날 산 표가 펼쳐져요 · 최근 ${SHOP_HISTORY_DAYS}일 기록만 보여요`}</p>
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
  const target = round ? Date.parse(`${round.targetDrawDate}T${LOTTO_RULES.drawTime}+09:00`) : null;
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
  function pickBall(button: HTMLElement, number: number, on: boolean) {
    if (frozen) return;
    if (!on && picks.length >= LOTTO_RULES.pickCount) { shake(button); return; }
    if (!on) anim(button, [{ scale: ".6" }, { scale: "1.18", offset: .6 }, { scale: "1" }], { dur: 340, fill: "none" });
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
    const next = completeLine();
    setPicks(next);
    next.slice(picks.length).forEach((number, i) => anim(balls.current?.children[number - 1], [{ scale: ".6" }, { scale: "1.18", offset: .6 }, { scale: "1" }], { dur: 340, delay: reduced() ? 0 : i * 140, fill: "none" }));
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
      cost: payment === "gold" ? `골드 ${LOTTO_RULES.price}G` : `이용권 ${quantity}장`,
      detail: quantity > 1 ? <>첫 장 {numbers.join(" · ")}<br />나머지 {quantity - 1}장은 자동으로 골라요.</>
        : `고른 번호 ${numbers.join(" · ")}`,
    }))) { pendingClick.current = false; return; }
    setBusy(true);
    setError("");
    try {
      const result = await shop.buyLotto(pending ?? { requestId: crypto.randomUUID(), numbers, payment, ...(quantity > 1 && { quantity }) });
      setPicks([]);
      reset();
      if (result.purchase) toggleDate(result.purchase.purchaseDate, true);
      toast(quantity > 1 ? `데일리 로또 ${quantity}장을 샀어요` : "데일리 로또를 샀어요");
    } catch (e) { setError(e instanceof Error ? e.message : "구매를 확인하지 못했어요. 같은 결제 버튼으로 다시 시도해 주세요."); }
    finally { pendingClick.current = false; setBusy(false); }
  }
  return <div className="lotto with-buy-bar">
    <div className="lotto-hero">
      <Toolbar title="데일리 로또" onBack={onBack} gold={shop.gold} />
      <div className="hero-number-row">
        <div className="hero-number"><span>다음 추첨까지</span><strong className="countdown-number" role="timer">{left === null ? "—" : clock(left)}</strong></div>
        <div className="lotto-meta"><span>{formatTime(LOTTO_RULES.drawTime)} 추첨</span><small>장당 {LOTTO_RULES.price}G</small></div>
      </div>
      {round && <p className="lotto-target">지금 사는 표 · {formatDate(round.targetDrawDate)} 추첨</p>}
    </div>
    <div className="screen-body stack">
      {draw && <DrawNumbers date={draw.date} numbers={draw.numbers} onReplay={() => setDrawOpen(true)} />}
      <InventoryCard kind="lotto" />
      <section className="card lotto-picker">
        <div className="card-head"><h2>{selected.length} / {LOTTO_RULES.pickCount}</h2><button className="auto-button" disabled={frozen || full} onClick={autoPick}>자동</button></div>
        <div className="balls" ref={balls}>{Array.from({ length: LOTTO_RULES.maxNumber }, (_, i) => {
          const number = i + 1;
          // A picked ball takes the next winning-ball color, in the order picked.
          const order = selected.indexOf(number);
          const on = order >= 0;
          return <button key={number} aria-label={`번호 ${number}`} aria-pressed={on} disabled={frozen} data-nopress style={on ? ballStyle(order) : undefined}
            onClick={event => pickBall(event.currentTarget, number, on)}>{number}</button>;
        })}</div>
      </section>
      <ShopNotice kind="lotto" error={error} />
      <LottoHistory tickets={round?.tickets ?? []} loading={shop.loading} open={openDates} onToggle={toggleDate} />
      <details className="card shop-rules"><summary>데일리 로또 당첨금</summary><p>{LOTTO_RULES.maxNumber}개 숫자 중 {LOTTO_RULES.pickCount}개를 골라요. 매일 {formatTime(LOTTO_RULES.drawTime)} 판매 마감·추첨 후에는 다음 날 추첨 표를 살 수 있어요.</p>
        <table><thead><tr><th>일치</th><th>당첨금</th></tr></thead><tbody>{Object.entries(LOTTO_RULES.prizes).reverse().map(([matches, prize]) => <tr key={matches}><td>{matches}개</td><td>{prize.toLocaleString("ko-KR")}G</td></tr>)}</tbody></table>
      </details>
    </div>
    <BottomBar label="데일리 로또 구매" above={controls}>
      {quantity > 1 ? <p className="subtle-note">{!selected.length ? "모두 자동으로 골라요" : "고른 번호는 첫 장에, 나머지는 자동으로"}</p> : !full && <p className="subtle-note">{LOTTO_RULES.pickCount - selected.length}개 더 골라주세요</p>}
      {full && shop.canPurchase && !pending && lottoTickets <= 0 && shop.gold < LOTTO_RULES.price && <p className="subtle-note">골드와 이용권이 부족해요.</p>}
      <PayButton quantity={quantity} price={LOTTO_RULES.price} tickets={lottoTickets} available={available} busy={busy} pending={pending?.payment ?? null} gold={shop.gold} onPay={payment => void purchase(payment)} />
    </BottomBar>
    {drawOpen && draw && <DrawDialog date={draw.date} numbers={draw.numbers} tickets={round?.tickets ?? []} onClose={() => setDrawOpen(false)} />}
    {confirmSheet}
  </div>;
}

function SpeettoSymbols({ ticket }: { ticket: SpeettoTicket }) {
  return <div className="speetto-result-symbols">{ticket.cells.map((key, i) =>
    <span key={i} style={{ background: art[key].tint }}><img className="character" src={artSrc(key)} alt={art[key].name} /></span>)}</div>;
}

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
        {entry.won ? <strong>+{entry.prize.toLocaleString("ko-KR")}G</strong> : <span>낙첨</span>}
      </li>)}
    </ol> : <p>{ticket.won ? "같은 캐릭터 3개! 당첨금은 구매할 때 이미 지갑에 들어갔어요." : "같은 캐릭터 3개가 모이지 않았어요. 다음 장을 긁어 봐요."}</p>}
    <button type="button" className="primary-button" autoFocus onClick={onClose}>확인</button>
  </ResultDialog>;
}

export function Speetto({ onBack }: { gold?: number; onBack: () => void }) {
  const shop = useLoadShop("speetto");
  const shownGold = useCountUp(shop.gold);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [result, setResult] = useState<SpeettoTicket[] | null>(null);
  const [revealing, setRevealing] = useState(false);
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
      cost: payment === "gold" ? `골드 ${SPEETTO_RULES.price}G` : `이용권 ${quantity}장`,
      detail: quantity > 1 && <label className="scratch-now">
        <input type="checkbox" defaultChecked onChange={event => { scratchNow = event.currentTarget.checked; }} />
        구매한 {quantity}장 바로 긁기
      </label>,
    }))) { pendingClick.current = false; return; }
    setBusy(true);
    setError("");
    try {
      const next = await shop.buySpeetto(pending ?? { requestId: crypto.randomUUID(), payment, ...(quantity > 1 && { quantity, reveal: scratchNow }) });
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
  return <div className="speetto with-buy-bar">
    <Toolbar title="스피또" onBack={onBack} gold={shownGold} />
    <p className="speetto-rule">같은 캐릭터 3개면 {SPEETTO_RULES.prize.toLocaleString("ko-KR")}G 당첨</p>
    <div className="screen-body stack">
      <InventoryCard kind="speetto" />
      {ticket ? <div ref={scratchCard} className="scratch-ticket-slot" inert={revealing}><ScratchTicket key={ticket.id} ticket={ticket} revealed={ticket.revealed} onReveal={() => reveal(ticket)} /></div> : !shop.loading && <section className="card empty-state"><h2>오늘의 행운을 긁어볼까요?</h2><p>골드나 이용권으로 스피또를 구매해 주세요.</p></section>}
      {(covered.length > 1 || covered.length === 1 && ticket?.revealed) &&
        <button className="secondary-button" disabled={revealing || busy || shop.loading} onClick={() => void revealAll()}>
          {revealing ? "긁는 중…" : `남은 ${covered.length}장 모두 긁기`}
        </button>}
      <p className="subtle-note">당첨 확률 {SPEETTO_RULES.winPercent}% · 당첨금은 구매할 때 바로 받아요. 긁다가 나가도 지급은 유지돼요.</p>
      <ShopNotice kind="speetto" error={error} />
      <section className="card speetto-history shop-ticket-history" aria-label="오늘의 스피또">
        <div className="shop-history-heading"><h2>오늘의 스피또 {tickets.length}장</h2>{prize > 0 && <strong>당첨 +{prize.toLocaleString("ko-KR")}G</strong>}</div>
        <ol className="shop-ticket-list">{tickets.map((entry, index) => {
          const label = entry.revealed ? entry.won ? `+${entry.prize.toLocaleString("ko-KR")}G` : "낙첨" : "긁기 전";
          const number = tickets.length - index;
          return <li key={entry.id}><button className="shop-ticket-row speetto-ticket-row" data-ticket-id={entry.id} aria-pressed={ticket?.id === entry.id}
            aria-label={`${formatTime(entry.createdAt)} 구매한 스피또 ${number}번 · ${label}`} onClick={() => select(entry.id)}>
            <span className="shop-ticket-order" aria-hidden="true">{number}</span><time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time><strong className={entry.revealed && entry.won ? "gain" : "none"}>{label}</strong>
          </button></li>;
        })}</ol>
        {!tickets.length && !shop.loading && <p className="empty-state">오늘 산 표가 아직 없어요.</p>}
        <p className="subtle-note shop-history-note">오늘 산 표만 보여요</p>
      </section>
    </div>
    <BottomBar label="스피또 구매" above={controls}>
      {shop.canPurchase && !pending && speettoTickets <= 0 && shop.gold < SPEETTO_RULES.price && <p className="subtle-note">골드와 이용권이 부족해요.</p>}
      <PayButton quantity={quantity} price={SPEETTO_RULES.price} tickets={speettoTickets} available={available} busy={busy} pending={pending?.payment ?? null} gold={shop.gold} onPay={payment => void purchase(payment)} />
    </BottomBar>
    {result && <SpeettoResultDialog tickets={result} onClose={() => setResult(null)} />}
    {confirmSheet}
  </div>;
}
