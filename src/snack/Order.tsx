import { useState } from "react";
import { SNACK_REQUESTS, snackFood } from "../../shared/snack";
import { PageHero } from "../components/Page";
import { SettingSheet } from "../components/SettingSheet";
import { Chevron } from "../components/UI";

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

type OrderStep = "menu" | "review" | "received";

export function Order({ step, menus, cards, request, count, onCards, onRequest, demo, orderNo, busy }: {
  step: OrderStep; menus: string[]; cards: number[]; request: number; count: number;
  onCards?: (cards: number[]) => void; onRequest: (index: number) => void; demo: boolean; orderNo?: number; busy: boolean;
}) {
  const [picking, setPicking] = useState<number | null>(null);
  const editable = step === "menu" && !!onCards;
  const received = step === "received";
  const complete = cards.every(Boolean);
  return <>
    <div className="snack-banner">
      <PageHero caption="예굼방으로 배달" art={<img src="/snack/rider.webp" alt="" />}>
        <h2>밤 9시 도착 예정</h2>
        <span>{received ? "주문 완료" : "배달비 무료"} · {step === "review" ? "주문 확인" : `${count}명 주문`}</span>
      </PageHero>
    </div>
    <div className="tab-card-head snack-heading">
      <h2>{received ? "주문이 접수됐어요" : step === "review" ? "주문서" : "오늘의 메뉴"}</h2>
      {received && <span>주문번호 #{orderNo}</span>}
      {editable && <button type="button" onClick={() => onCards(fillCards(cards, demo && !complete))}>{complete ? "다시 섞기" : "한 번에 담기"}</button>}
    </div>
    <section className="card snack-menu" aria-label="메뉴 다섯 가지">
      {menus.map((item, i) => {
        const food = snackFood(item);
        const body = <>
          <img className="snack-dish" src={food.art} width="54" height="54" alt="" />
          <span className="snack-food"><strong>{food.name}</strong><Restaurant food={food} /></span>
          <span className="snack-value">{menus.length - i}점</span>
          {editable || cards[i] ? <span className={`snack-number ${cards[i] ? "peach" : "lavender"}`}>
            {cards[i] || "＋"}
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
      cards={cards} onPick={onCards} close={() => setPicking(null)} />}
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
