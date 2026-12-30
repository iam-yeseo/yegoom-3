import { useLayoutEffect, useRef, useState } from "react";
import { SNACK_REQUESTS, snackFood } from "../../shared/snack";
import { PageHero } from "../components/Page";
import { SettingSheet } from "../components/SettingSheet";
import { Chevron } from "../components/UI";
import { anim, dur, reduced } from "../motion";
import type { SnackCue, SnackSound } from "./sound";

const numbers = [1, 2, 3, 4, 5];

function fillCards(cards: number[], example = false) {
  const base = cards.every(Boolean) ? cards.map(() => 0) : cards;
  const remaining = numbers.filter(n => !base.includes(n));
  if (!example) {
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
  }
  return base.map(card => card || remaining.shift()!);
}

function assign(cards: number[], index: number, n: number) {
  const next = [...cards], previous = cards.indexOf(n);
  if (previous >= 0) next[previous] = cards[index];
  next[index] = n;
  return next.filter(Boolean).length === numbers.length - 1 ? fillCards(next) : next;
}

type Food = ReturnType<typeof snackFood>;

function Restaurant({ food }: { food: Food }) {
  return <span className="snack-restaurant">
    {food.ticker && <img src={`/stocks/${food.ticker}.webp`} alt="" width="18" height="18" />}
    {food.shop}
  </span>;
}

function CardPicker({ menu, index, cards, onPick, close }: {
  menu: string; index: number; cards: number[]; onPick: (next: number[]) => void; close: () => void;
}) {
  const food = snackFood(menu);
  return <SettingSheet title="카드 선택" onClose={close}>
    <div className="snack-choice">
      <img src={food.art} width="66" height="66" alt="" />
      <div><strong>{food.name} · {numbers.length - index}점</strong><Restaurant food={food} /></div>
    </div>
    <div className="snack-hand">
      {numbers.map(n => {
        const current = cards[index] === n, used = cards.includes(n);
        return <button type="button" key={n} aria-pressed={current}
          onClick={() => { onPick(assign(cards, index, n)); close(); }}>
          <span className={`snack-number ${used && !current ? "lavender" : "peach"}`}>{n}</span>
          {current ? "선택됨" : used ? "사용 중" : "담기"}
        </button>;
      })}
    </div>
    <p className="setting-note">사용 중인 카드를 고르면 두 메뉴의 카드가 바뀌어요. 마지막 한 장은 자동으로 담겨요.</p>
  </SettingSheet>;
}

/** What becomes of the cards on the menu. One change makes one sound, however many cards it moves. */
interface Move { cue: SnackCue; rows: number[] }
function compare(cards: number[], next: number[], first?: number): Move | null {
  const rows = numbers.map((_, i) => i).filter(i => next[i] !== cards[i]);
  if (!rows.length) return null;
  const added = next.filter(Boolean).length - cards.filter(Boolean).length;
  // The card that was chosen leads the one that follows from it.
  return { cue: first === undefined || added > 1 ? "fill" : added ? "card" : "swap", rows: rows.sort((a, b) => Number(b === first) - Number(a === first)) };
}
/** Each card that has changed, one after another. A swap marks both and changes only their numbers. */
function show({ cue, rows }: Move, menu: HTMLElement): (Animation | null)[] {
  const cards = [...menu.querySelectorAll(".snack-number")];
  return rows.flatMap((row, i) => {
    const card = cards[row];
    if (cue === "swap") return [
      card.animate([{ boxShadow: "inset 0 0 0 2px #f47c66" }, { boxShadow: "inset 0 0 0 2px #f47c66", offset: .7 }, { boxShadow: "inset 0 0 0 2px #f47c6600" }], 600),
      reduced() ? null : anim(card.firstElementChild, [{ translate: "0 8px", opacity: 0 }, { translate: "0 0", opacity: 1 }], { fill: "none" }),
    ];
    return anim(card, [{ scale: ".88", opacity: .5 }, { scale: "1", opacity: 1 }], { dur: dur.s, delay: reduced() ? 0 : i * 45, fill: "backwards" });
  });
}

type OrderStep = "menu" | "review" | "received";

export function Order({ step, menus, cards, request, count, onCards, onRequest, demo, orderNo, busy, sound, saved }: {
  step: OrderStep; menus: string[]; cards: number[]; request: number; count: number;
  onCards?: (cards: number[]) => void; onRequest: (index: number) => void; demo: boolean; orderNo?: number; busy: boolean;
  sound: SnackSound;
  /** Whether the order has just been taken, or taken again with changes. */
  saved: "new" | "edited" | null;
}) {
  const [picking, setPicking] = useState<number | null>(null);
  const editable = step === "menu" && !!onCards;
  const received = step === "received";
  const complete = cards.every(Boolean);
  const menu = useRef<HTMLElement>(null), move = useRef<Move | null>(null), moving = useRef<(Animation | null)[]>([]);
  function put(next: number[], first?: number) {
    move.current = compare(cards, next, first);
    if (!move.current) return;
    sound.hush();
    sound.play(move.current.cue);
    onCards!(next);
  }
  useLayoutEffect(() => {
    if (!move.current || !menu.current) return;
    for (const animation of moving.current) animation?.cancel();
    moving.current = show(move.current, menu.current);
    move.current = null;
  }, [cards]);
  return <>
    <div className="snack-banner">
      <PageHero caption="예굼방으로 배달" art={<img src="/snack/rider.webp" alt="" />}>
        <h2>밤 9시 도착 예정</h2>
        <span>{received ? "주문 완료" : "배달비 무료"} · {step === "review" ? "주문 확인" : `${count}명 주문`}</span>
      </PageHero>
    </div>
    <div className="tab-card-head snack-heading">
      <h2>{received ? "주문이 접수됐어요" : step === "review" ? "주문서" : "오늘의 메뉴"}</h2>
      {received && <span className="snack-received">{saved === "edited" && "수정 완료 · "}주문번호 #{orderNo}
        <svg className={saved ? "just" : undefined} aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="9" fill="#256f55" /><path d="m5.2 9.2 2.6 2.6 5-5.2" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg></span>}
      {editable && <button type="button" onClick={() => put(fillCards(cards, demo && !complete))}>{complete ? "다시 섞기" : "한 번에 담기"}</button>}
    </div>
    <section className="card snack-menu" aria-label="메뉴 다섯 가지" ref={menu}>
      {menus.map((item, i) => {
        const food = snackFood(item);
        const body = <>
          <img className="snack-dish" src={food.art} width="54" height="54" alt="" />
          <span className="snack-food"><strong>{food.name}</strong><Restaurant food={food} /></span>
          <span className="snack-value">{menus.length - i}점</span>
          {editable || cards[i] ? <span className={`snack-number ${cards[i] ? "peach" : "lavender"}`}>
            <span>{cards[i] || "＋"}</span>
          </span> : null}
        </>;
        return editable
          ? <button type="button" key={item} className="snack-menu-row" aria-haspopup="dialog"
              aria-label={`${food.name} · ${food.shop} · ${menus.length - i}점 · ${cards[i] ? `카드 ${cards[i]} 바꾸기` : "카드 선택"}`}
              onClick={() => setPicking(i)}>{body}</button>
          : <div key={item} className="snack-menu-row">{body}</div>;
      })}
    </section>
    {picking !== null && editable && <CardPicker menu={menus[picking]} index={picking}
      cards={cards} onPick={next => put(next, picking)} close={() => setPicking(null)} />}
    {step !== "menu" && <section className="card tab-card snack-request">
      <h2>가게 요청사항</h2>
      {received ? <p>{SNACK_REQUESTS[request]}</p>
        : <label className="snack-select">
          <span aria-hidden="true">{SNACK_REQUESTS[request]}</span><Chevron direction="right" size={16} />
          <select aria-label="가게 요청사항" value={request} disabled={busy} onChange={e => onRequest(Number(e.target.value))}>
            {SNACK_REQUESTS.map((line, i) => <option key={line} value={i}>{line}</option>)}
          </select>
        </label>}
      <p className="setting-note">{received ? "밤 9시 전까지 수정할 수 있어요." : "배달을 마치면 친구들도 볼 수 있어요."}</p>
    </section>}
  </>;
}
