import { useEffect, useRef, useState, type ReactNode } from "react";
import { BINGO_RULES } from "../../shared/balance";
import { BINGO_CHOICES, BINGO_ITEMS, bingoHandLimit } from "../../shared/bingo-plus";
import type { BingoGameView, BingoInventory, BingoItem, BingoItemInput } from "../../shared/types";
import { honorific, useDisplayNameLookup } from "../components/UI";
import { reduced } from "../motion";
import { ExpandButton } from "./GameTiles";

const summaries: Record<BingoItem, string> = {
  swap: "내 판 두 칸 교환", stamp: "나만 한 칸 더 지우기", peek: "상대 가로 한 줄 보기", box: "다른 아이템 뽑기",
  freeze: "상대 한 칸 얼리기", shuffle: "상대 두 칸 섞기", lock: "한 차례 아이템 봉인", shield: "공격 한 번 자동 방어",
};

function ItemArt({ item }: { item: BingoItem }) {
  return <img className="bingo-item-art" src={`/bingo/items/${item}.webp`} width="64" height="64" alt="" draggable={false} />;
}

export function StartingItems({ count, items, disabled, onChange }: { count: number; items: BingoItem[]; disabled: boolean; onChange: (items: BingoItem[]) => void }) {
  const all = count === BINGO_CHOICES.length;
  return <section className="card tab-card bingo-starters" aria-label="시작 아이템">
    <div className="tab-card-head"><h2>시작 아이템 {count}개 고르기</h2><strong className="bingo-count" role="status">{items.length} / {count}</strong></div>
    <div className="bingo-choices">{BINGO_CHOICES.map(item => {
      const selected = items.includes(item);
      return <button key={item} type="button" className="bingo-item" aria-pressed={selected}
        disabled={disabled || all || (!selected && items.length >= count)}
        onClick={() => onChange(selected ? items.filter(it => it !== item) : [...items, item])}>
        <ItemArt item={item} /><b>{BINGO_ITEMS[item].name}</b>
      </button>;
    })}</div>
    {all ? <p className="bingo-hint">이번 판은 모든 아이템을 가지고 시작해요.</p>
      : items.length ? <ul className="bingo-hint">{items.map(item => <li key={item}><b>{BINGO_ITEMS[item].name}</b> {summaries[item]}</li>)}</ul>
        : <p className="bingo-hint">아이템을 누르면 무엇을 하는지 알려 드려요. 최대 {bingoHandLimit(count)}개까지 모을 수 있어요.</p>}
  </section>;
}

export function ItemGuide() {
  return <dl className="bingo-item-guide">{BINGO_CHOICES.map(item => <div key={item}>
    <ItemArt item={item} /><dt>{BINGO_ITEMS[item].name}</dt><dd>{BINGO_ITEMS[item].description}</dd>
  </div>)}</dl>;
}

/** What to do next with an item that has been taken up. */
export const itemPrompt = (item: BingoItem) => item === "swap" ? "완성한 줄을 피해 바꿀 두 칸을 골라 주세요."
  : item === "stamp" ? "내 판에만 도장을 찍을 한 칸을 골라 주세요."
  : item === "box" ? BINGO_ITEMS.box.description : item === "peek" ? "엿볼 상대와 가로줄을 골라 주세요." : "누구에게 쓸지 골라 주세요.";

function usePlayerName(game: BingoGameView) {
  const name = useDisplayNameLookup();
  return (id: string) => {
    const player = game.seats.find(seat => seat.player.id === id)?.player;
    return player ? honorific(name(player.username, player.displayName)) : "참가자";
  };
}

export function ItemHand({ inventory, game, myTurn, disabled, slot, onChange, children }: {
  inventory: BingoInventory; game: BingoGameView; myTurn: boolean; disabled: boolean;
  slot: number | null; onChange: (index: number | null) => void; /** Who the chosen item is for. */ children?: ReactNode;
}) {
  const name = usePlayerName(game);
  const { hand, peek, frozen, locked, used } = inventory;
  const item = slot === null ? null : hand[slot];
  const last = used && game.plus?.events.at(-1);
  const reward = last && last.item === "box" && hand.at(-1);
  return <section className="card tab-card bingo-hand" aria-label="내 아이템">
    <div className="tab-card-head"><h2>내 아이템</h2>
      <span>{locked ? "저격당했어요" : used ? "이번 차례에 썼어요" : `${hand.length} / ${bingoHandLimit(game.itemCount)}`}</span></div>
    {hand.length > 0 ? <div className="bingo-slots">{hand.map((held, index) =>
      <button key={index} type="button" className="bingo-item" aria-pressed={slot === index}
        disabled={disabled || !myTurn || used || locked || held === "shield"} onClick={() => onChange(slot === index ? null : index)}>
        <ItemArt item={held} />
        <b>{BINGO_ITEMS[held].name}{held === "shield" && <small>자동으로 막아요</small>}</b>
      </button>)}</div> : <p className="bingo-hint">한 줄을 더 완성하면 아이템을 받아요.</p>}
    {item && <p className="bingo-hint">{BINGO_ITEMS[item].description}</p>}
    {children}
    {inventory.protected && <p className="bingo-effect">
      {locked && "아이템은 잠시 봉인됐어요. 단어는 부를 수 있어요. "}
      {frozen && <>얼음 땡! <b>‘{frozen}’</b>은 고를 수 없어요. </>}
      내 {myTurn ? "이번" : "다음"} 차례가 끝날 때까지 추가 공격을 막아 줘요.</p>}
    {last && <p className="bingo-used" role="status">{reward ? `상자에서 ‘${BINGO_ITEMS[reward].name}’ 획득!`
      : last.blocked ? "상대의 방어막이 공격을 막았어요." : `${BINGO_ITEMS[last.item].name} 사용 완료!`} 이제 단어를 불러 주세요.</p>}
    {peek && <div className="bingo-peek">
      <b>{name(peek.targetId)}의 {peek.row + 1}번째 가로줄 · 나만 보기</b>
      <div className="bingo-board">{peek.cells.map(cell =>
        <span key={cell} className={`bingo-cell ${game.calls.some(call => call.word === cell) ? "is-called" : ""}`}>{cell}</span>)}</div>
    </div>}
  </section>;
}

export type ItemTarget = Pick<BingoItemInput, "targetId" | "row">;
export function TargetPicker({ game, me, item, disabled, target, onChange }: {
  game: BingoGameView; me: string; item: BingoItem; disabled: boolean; target: ItemTarget; onChange: (target: ItemTarget) => void;
}) {
  const name = usePlayerName(game);
  const peek = item === "peek";
  // The list opens under the board, often behind the pinned button.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { void list.current!.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" }); }, [item]);
  const targets = game.seats.filter(seat => !seat.rank && seat.active !== false && seat.player.id !== me);
  return <div className="bingo-picker" ref={list}>
    <div role="group" aria-label="상대 고르기" className="bingo-targets">
      {targets.map(seat => <button key={seat.player.id} type="button" disabled={disabled || (!peek && seat.protected)}
        aria-pressed={seat.player.id === target.targetId} onClick={() => onChange({ ...target, targetId: seat.player.id })}>
        {name(seat.player.id)} · {!peek && seat.protected ? "보호 중" : `${seat.lines}줄`}
      </button>)}
      {!targets.some(seat => peek || !seat.protected) && <p className="bingo-hint">지금은 선택할 수 있는 상대가 없어요.</p>}
    </div>
    {peek && <div role="group" aria-label="엿볼 가로줄" className="bingo-rows">
      {Array.from({ length: BINGO_RULES.size }, (_, i) => <button key={i} type="button" disabled={disabled}
        aria-pressed={target.row === i} onClick={() => onChange({ ...target, row: i })}>{i + 1}행</button>)}
    </div>}
  </div>;
}

export function ItemEvents({ game }: { game: BingoGameView }) {
  const name = usePlayerName(game);
  const [open, setOpen] = useState(false);
  if (!game.plus?.events.length) return null;
  const recent = [...game.plus.events].reverse();
  return <section className="card tab-card bingo-events" role="group" aria-label="아이템 사용 기록">
    <div className="tab-card-head"><h2>아이템 사용 기록</h2><span>{recent.length}번</span></div>
    <ol id="bingo-events">{recent.slice(0, open ? undefined : 3).map((event, i) => <li key={recent.length - i}>
      <ItemArt item={event.item} />
      <span className="person-text"><strong>{BINGO_ITEMS[event.item].name}</strong>
        <small>{name(event.by)}{event.targetId && ` → ${name(event.targetId)}`}{event.blocked && " · 방어막으로 막음"}</small></span>
    </li>)}</ol>
    {recent.length > 3 && <ExpandButton label="사용 기록 더 펼치기" open={open} controls="bingo-events" onClick={() => setOpen(!open)} />}
  </section>;
}
