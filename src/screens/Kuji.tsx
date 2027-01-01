import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePlayClosed } from "../play-window";
import { limitText, priceBefore } from "../../shared/shop-rules";
import { KUJI_GRADES } from "../../shared/kuji";
import { KUJI_RULES } from "../../shared/balance";
import type { KujiDraw, KujiGrade, KujiPurchase, KujiResponse } from "../../shared/types";
import { refusedByServer } from "../api";
import { BottomBar } from "../components/BottomBar";
import { FactRow, InfoRow, PageHero } from "../components/Page";
import { Price } from "../components/Price";
import { SettingSheet } from "../components/SettingSheet";
import { Avatar, PersonName, Toolbar, artSrc, honorific, useDisplayNameByIdLookup, useUsernameByIdLookup } from "../components/UI";
import { formatRecent } from "../format";
import { confetti, flipY, hop, openSheet, pop, reduced, sparkle } from "../motion";
import { useShop } from "../shop";
import { ExpandButton } from "./GameTiles";
import "../kuji.css";

const gradeColors = ["#FFD866", "#FF8E7A", "#B9A3F0", "#8CC8F2", "#8FD9C0", "#FFE6DF", "#EEE8FC", "#E3F1FC"];
const gradeText = ["#5C4300", "var(--on-coral)", "var(--text)", "var(--text)", "var(--text)", "#B5432F", "#7556C4", "#2f6a99"];
/** The same eight colours in small print: a chip or a name on cream. */
const gradeTones = ["yellow", "peach", "lavender", "sky", "mint", "peach", "lavender", "sky"] as const;
const gradeIndex = (grade: KujiGrade) => KUJI_GRADES.indexOf(grade);

function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = dialog.current!;
    return openSheet(node);
  }, []);
  return <dialog className="kuji-modal" ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kuji-sheet">
      <h2 id={titleId}>{title}</h2>
      {children}
      <button className="primary-button" type="button" onClick={onClose}>닫기</button>
    </div>
  </dialog>;
}

const won = (value: number) => `${value.toLocaleString("ko-KR")}G`;
type Reward = KujiPurchase["reward"];
function rewardText({ score, gold, lottoTickets, speettoTickets, tagTickets = 0 }: Reward) {
  return [score > 0 && `+${score}점`, gold > 0 && `+${won(gold)}`, lottoTickets > 0 && `데일리 로또 ${lottoTickets}장`, speettoTickets > 0 && `스피또 ${speettoTickets}장`, tagTickets > 0 && `별명 뽑기권 ${tagTickets}장`]
    .filter(Boolean).join(" · ") || "보상 없음";
}
const lastOneText = ({ lastOneGold, lastOneScore }: { lastOneGold: number; lastOneScore: number }) =>
  [lastOneScore > 0 && `${lastOneScore}점`, lastOneGold > 0 && won(lastOneGold)].filter(Boolean).join(" · ");
function Rewards({ reward }: { reward: KujiPurchase["reward"] }) {
  return <div className="kuji-reward-summary">
    {!reward.score && !reward.gold && !reward.lottoTickets && !reward.speettoTickets && !reward.tagTickets && <span>보상 없음</span>}
    {reward.score > 0 && <span>+{reward.score}점</span>}
    {reward.gold > 0 && <span>+{reward.gold.toLocaleString("ko-KR")}G</span>}
    {reward.lottoTickets > 0 && <span>데일리 로또 이용권 {reward.lottoTickets}장</span>}
    {reward.speettoTickets > 0 && <span>스피또 이용권 {reward.speettoTickets}장</span>}
    {(reward.tagTickets ?? 0) > 0 && <span>별명 뽑기권 {reward.tagTickets}장</span>}
  </div>;
}

function PurchaseSheet({ purchase, onClose }: { purchase: KujiPurchase; onClose: () => void }) {
  const [shown, setShown] = useState(reduced() ? purchase.cells.length : 0);
  const tickets = useRef<HTMLDivElement>(null);
  const done = shown === purchase.cells.length;
  useEffect(() => {
    if (reduced()) return;
    // Even a large selection completes its reveal within the existing motion budget.
    const timers = purchase.cells.map((_, index) => window.setTimeout(() => {
      setShown(index + 1);
      flipY(tickets.current?.children[index]);
    }, 320 + Math.min(index * 100, 420)));
    return () => timers.forEach(window.clearTimeout);
  }, [purchase]);
  useEffect(() => {
    if (!done || reduced()) return;
    const best = purchase.cells.reduce((left, cell) => gradeIndex(cell.grade) < gradeIndex(left.grade) ? cell : left);
    const ticket = tickets.current?.querySelector(`[data-position="${best.position}"]`);
    if (best.grade === "A") {
      pop(ticket, 1.12);
      confetti(ticket, { n: 44, spread: 190 });
      sparkle(ticket, { n: 10, r: 46 });
      hop(document.querySelector(".kuji-page .page-hero-art img"));
    } else if (gradeIndex(best.grade) <= 2) sparkle(ticket);
  }, [done, purchase]);
  return <Sheet title="뽑은 쿠지" onClose={onClose}>
    <p className="kuji-sheet-note">제{purchase.boardId}판 · {purchase.cells.length}장 · {purchase.cost.toLocaleString("ko-KR")}G 사용</p>
    <div className="kuji-tickets" ref={tickets}>
      {purchase.cells.map((cell, index) => <span key={cell.position} data-position={cell.position}
        aria-label={index < shown ? `${cell.position + 1}번 쿠지 ${cell.grade}상` : "쿠지 공개 중"}
        className={`kuji-ticket ${index < shown ? "open" : ""} ${index < shown && cell.grade === "A" ? "grand" : ""}`}
        style={index < shown ? { background: gradeColors[gradeIndex(cell.grade)], color: gradeText[gradeIndex(cell.grade)] } : undefined}>
        {index < shown ? `${cell.grade}상` : "?"}
      </span>)}
    </div>
    <div className="kuji-earned" aria-live="polite">
      {done && <><strong>받은 보상</strong><Rewards reward={purchase.reward} />
        {purchase.lastOne && lastOneText(purchase) && <p>라스트원 보너스 {lastOneText(purchase)} 포함</p>}</>}
    </div>
  </Sheet>;
}

/** Who drew what on this board: the grades of one purchase as small chips. */
function KujiRecent({ draws, busy, onRefresh }: { draws: KujiDraw[]; busy: boolean; onRefresh: () => void }) {
  const nameOf = useDisplayNameByIdLookup();
  const usernameOf = useUsernameByIdLookup();
  const [open, setOpen] = useState(false);
  const shown = open ? draws : draws.slice(0, 3);
  return <section className="card tab-card kuji-recent" aria-label="이 판의 최근 뽑기">
    <div className="tab-card-head"><h2>최근 뽑기</h2><button type="button" aria-label="쿠지판 새로고침" disabled={busy} onClick={onRefresh}>새로고침</button></div>
    {draws.length ? <>
      <ol className="person-list" id="kuji-recent">{shown.map(draw => {
        const counts = new Map<KujiGrade, number>();
        for (const cell of draw.cells) counts.set(cell.grade, (counts.get(cell.grade) ?? 0) + 1);
        const grades = [...counts.entries()].sort((a, b) => gradeIndex(a[0]) - gradeIndex(b[0]));
        const username = usernameOf(draw.userId);
        // The tag shows as its chip (as everywhere else) and the whole name
        // stays visible; the drawn grades sit on the line below it.
        return <li className="kuji-recent-row" key={draw.id}>
          <Avatar userId={draw.userId} username={username ?? nameOf(draw.userId, "")} size={32} nameFormat="plain" />
          <span className="kuji-recent-who">
            <span className="kuji-recent-name">{username ? <PersonName username={username} /> : honorific(nameOf(draw.userId, "")) || "누군가"}</span>
            <span className="kuji-recent-grades" role="img" aria-label={[...grades.map(([grade, n]) => `${grade}상 ${n}장`), ...(draw.lastOne ? ["라스트원"] : [])].join(", ")}>
              {grades.map(([grade, n]) => <span key={grade} className={`tab-chip ${gradeTones[gradeIndex(grade)]}`}>{grade}{n > 1 ? ` ${n}장` : ""}</span>)}
              {draw.lastOne && <span className="tab-chip yellow">라스트원</span>}
            </span>
          </span>
          <small>{formatRecent(draw.createdAt).replace(/^오늘 /, "")}</small>
        </li>;
      })}</ol>
      {draws.length > 3 && <ExpandButton label={`기록 ${draws.length - 3}건 더 펼치기`} open={open} controls="kuji-recent" onClick={() => setOpen(value => !value)} />}
    </> : <p className="list-empty">아직 아무도 뽑지 않았어요. 첫 쿠지의 주인공이 되어 보세요.</p>}
  </section>;
}

function Guide({ rewards, size, price }: { rewards: KujiResponse["kuji"]["rewards"]; size: number; price: number }) {
  return <>
    <ol className="rule-list">
      <li>한 판에 쿠지가 {size}장 있어요. 노란 칸을 골라 뽑고, 여러 장을 한 번에 뽑을 수도 있어요.</li>
      <li>한 장에 {won(price)}예요. 고른 번호를 다시 누르면 선택이 풀려요.</li>
      {lastOneText(rewards) && <li>판의 마지막 쿠지를 뽑으면 라스트원 보너스를 더 받아요: {lastOneText(rewards)}</li>}
      {limitText("kuji") && <li>{limitText("kuji")}</li>}
      <li>모두 뽑히면 새 판이 열려요.</li>
    </ol>
    <h3>등급별 보상</h3>
    <dl className="rule-table">{rewards.grades.filter(rule => rule.count > 0).map(rule => <div key={rule.grade}><dt>{rule.grade}상</dt><dd>{rewardText(rule)}</dd></div>)}</dl>
  </>;
}

export function Kuji({ onBack }: { onBack: () => void }) {
  const shop = useShop();
  const { kuji, pending } = shop;
  const closed = usePlayClosed();
  // A lost receipt can still be recovered after 23:50 without buying again.
  const pause = shop.off.includes("kuji") ? shop.closedText("kuji")
    : closed && pending?.kind !== "kuji" ? "자정에 다시 뽑을 수 있어요." : "";
  const canBuy = shop.canPurchase && !pause;
  const [compact, setCompact] = useState(true);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const active = useRef(false);
  const [error, setError] = useState("");
  const [purchase, setPurchase] = useState<KujiPurchase | null>(null);
  const [detail, setDetail] = useState<KujiGrade | "last" | null>(null);
  const pendingPurchase = pending?.kind === "kuji" ? pending.input : null;
  useEffect(() => {
    active.current = true;
    void shop.refresh("kuji").catch(() => {});
    return () => { active.current = false; };
  }, [shop.refresh]);
  useEffect(() => { setSelected([]); }, [kuji?.boardId]);
  useEffect(() => {
    if (!kuji) return;
    setSelected(previous => previous.filter(position => kuji.cells.some(cell => cell.position === position && cell.grade === null)));
  }, [kuji?.cells]);
  const activeSelection = pendingPurchase && pendingPurchase.boardId === kuji?.boardId ? pendingPurchase.positions : selected;
  const size = kuji?.cells.length ?? 0, price = kuji?.nextPrice ?? 0, cost = selected.length * price;
  const boardName = kuji?.rewards.name ?? `제${kuji?.boardId}판`, lastOne = kuji ? lastOneText(kuji.rewards) : "";
  const shortfall = cost - shop.gold;
  const picked = selected.slice(-3).map(position => position + 1).join("·") + "번";
  const anotherPending = pending !== null && pending.kind !== "kuji";
  const most = KUJI_RULES.orderMax || Infinity, tooMany = selected.length > most;
  const canSubmit = canBuy && !anotherPending && (pendingPurchase !== null || (selected.length > 0 && !tooMany && shortfall <= 0));
  async function buy() {
    if (!kuji || inFlight.current || !canSubmit) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const input = pendingPurchase ?? { requestId: crypto.randomUUID(), boardId: kuji.boardId, positions: [...selected], expectedCost: cost };
    try {
      const response = await shop.buyKuji(input);
      setDetail(null);
      if (response.purchase) setPurchase(response.purchase);
      setSelected([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "쿠지를 뽑지 못했어요. 다시 시도해 주세요.");
      if (active.current && refusedByServer(caught, pendingPurchase !== null)) await shop.refresh("kuji");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const retry = () => { setError(""); void shop.refresh("kuji").catch(() => {}); };
  const detailRule = detail && detail !== "last" ? kuji?.rewards.grades.find(rule => rule.grade === detail) : null;
  const note = pause ? pause
    : (error || shop.error) ? <span className="kuji-error" role="alert">{error || shop.error}</span>
    : anotherPending ? "진행 중인 다른 구매 결과를 먼저 확인해 주세요."
    : !kuji || pendingPurchase || !shop.canPurchase ? ""
    : selected.length ? <><span role="status">{tooMany ? <span className="kuji-error">한 번에 {most}장까지예요</span> : shortfall > 0 ? <span className="kuji-error">{won(shortfall)} 부족해요</span>
      : <>{selected.length > 3 ? "최근 " : ""}<b>{picked}</b> 선택</>}</span>
      <span className="kuji-edit">
        <button type="button" disabled={busy} aria-label="마지막 선택 취소" onClick={() => setSelected(previous => previous.slice(0, -1))}>
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M7 3 2.5 7.5 7 12M3 7.5h9a4.5 4.5 0 0 1 0 9H9" /></svg>
          취소
        </button>
        <button type="button" disabled={busy} onClick={() => setSelected([])}>전체 해제</button>
      </span></>
    : `오늘 ${kuji.purchasedToday}장 뽑았어요 · 한 장 ${won(price)}`;
  return <section className="page kuji-page" data-tone="peach">
    <Toolbar title="예굼쿠지" onBack={onBack} gold={shop.gold} />
    {!kuji ? <div className="page-body">
      {shop.loading || !shop.error ? <p className="card kuji-loading" role="status">쿠지판을 불러오는 중…</p>
        : <div className="card kuji-loading"><p className="kuji-error" role="alert">{shop.error}</p><button type="button" className="small-button" onClick={retry}>다시 시도</button></div>}
    </div> : <>
      <div className="page-body game-columns">
        <div className="game-panel">
          <PageHero caption={`${boardName} · 남은 쿠지`} art={<img src={artSrc("drop")} alt="" />}><strong>{kuji.remaining}<small>/ {size}</small></strong></PageHero>
          <div className="card">
            <div className="kuji-view">
              <div className="kuji-view-label">
                <b>{boardName} · {kuji.remaining}/{size}장 남음</b>
                <strong>한 장 <Price kind="kuji" price={price} before={kuji.rewards.event ? null : priceBefore("kuji")} /></strong>
              </div>
              <button type="button" aria-controls="kuji-board" onClick={() => setCompact(value => !value)}>
                <svg aria-hidden="true" viewBox="0 0 16 16">{compact
                  ? <path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z" />
                  : <path d="M1 1h4v4H1zM6 1h4v4H6zM11 1h4v4h-4zM1 6h4v4H1zM6 6h4v4H6zM11 6h4v4h-4zM1 11h4v4H1zM6 11h4v4H6zM11 11h4v4h-4z" />}</svg>
                {compact ? "크게 보기" : "한눈에 보기"}
              </button>
            </div>
            <div id="kuji-board" className={`kuji-board${compact ? " compact" : ""}`} role="group" aria-label={`쿠지판 ${size}장`}>
              {kuji.cells.map(cell => {
                const chosen = activeSelection.includes(cell.position);
                return <button key={cell.position} type="button" data-nopress
                  aria-label={`${cell.position + 1}번 쿠지${cell.grade ? `, 이미 뽑힌 ${cell.grade}상` : chosen ? ", 선택됨" : ""}`}
                  aria-pressed={chosen} disabled={cell.grade !== null || busy || pending !== null || !canBuy}
                  className={cell.grade ? "drawn" : chosen ? "selected" : ""}
                  onClick={() => {
                    setError("");
                    setSelected(previous => previous.includes(cell.position)
                      ? previous.filter(position => position !== cell.position) : [...previous, cell.position]);
                  }}>
                  <span>{cell.grade ?? cell.position + 1}</span>
                  {chosen && <svg aria-hidden="true" viewBox="0 0 12 10"><path d="m1.6 5.2 3 3 5.8-6.4" /></svg>}
                </button>;
              })}
            </div>
          </div>
          {!shop.canPurchase && <p className="card kuji-loading">운영자 계정은 쿠지를 구매할 수 없어요.</p>}
        </div>
        <div className="game-panel">
          <BottomBar desktopInline className="kuji-actions" label="쿠지 뽑기" split={!error && !shop.error && !anotherPending && selected.length > 0 && !pendingPurchase} note={note}>
            <button type="button" className="primary-button" disabled={busy || !canSubmit} onClick={() => void buy()}>
              {busy ? "쿠지를 확인하는 중…" : pendingPurchase ? "구매 결과 다시 확인" : selected.length ? `${selected.length}장 뽑기 · ${won(cost)}` : "쿠지를 골라 주세요"}
            </button>
          </BottomBar>
          <section className="card tab-card kuji-left" aria-label="등급별 남은 쿠지와 보상">
            <div className="tab-card-head"><h2>남은 상</h2>
              <button type="button" aria-label="라스트원 보상 보기" onClick={() => setDetail("last")}>라스트원 {lastOne || "보너스 없음"}</button></div>
            <div className="kuji-grades">
              {kuji.rewards.grades.filter(rule => rule.count > 0).map(rule => <button type="button" key={rule.grade} data-tone={gradeTones[gradeIndex(rule.grade)]} className={kuji.remainingByGrade[rule.grade] ? "" : "gone"}
                aria-label={`${rule.grade}상 보상 보기, ${kuji.remainingByGrade[rule.grade]}장 남음`} onClick={() => setDetail(rule.grade)}>
                <strong>{rule.grade}상</strong><span>{kuji.remainingByGrade[rule.grade]} / {rule.count}</span>
              </button>)}
            </div>
          </section>
          <KujiRecent draws={kuji.recent} busy={busy} onRefresh={retry} />
          <section className="card setting-list"><InfoRow label="게임 방법과 보상"><Guide rewards={kuji.rewards} size={size} price={price} /></InfoRow></section>
        </div>
      </div>
      {detail && <SettingSheet title={detail === "last" ? "라스트원 보상" : `${detail}상 보상`} onClose={() => setDetail(null)}>
        {detailRule ? <>
          <FactRow facts={[["남은 쿠지", `${kuji.remainingByGrade[detailRule.grade]} / ${detailRule.count}장`], ["한 장 보상", rewardText(detailRule)]]} />
        </> : lastOne ? <>
          <FactRow facts={[["남은 보상", `${kuji.remaining > 0 ? 1 : 0}개`], ["보너스", `+${lastOne}`]]} />
          <p className="setting-note">판의 마지막 쿠지를 뽑으면 그 쿠지의 보상과 함께 받아요.</p>
        </> : <p className="setting-note">이 판의 마지막 쿠지는 등급별 보상만 받아요.</p>}
      </SettingSheet>}
    </>}
    {purchase && <PurchaseSheet purchase={purchase} onClose={() => {
      setPurchase(null);
      if (kuji?.remaining === 0) void shop.refresh("kuji");
    }} />}
  </section>;
}
