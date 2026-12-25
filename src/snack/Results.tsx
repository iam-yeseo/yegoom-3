import { useState } from "react";
import { resolveSnack, SNACK_REQUESTS, snackFood, type SnackResult } from "../../shared/snack";
import { InfoRow } from "../components/Page";
import { SettingRow, SettingSheet } from "../components/SettingSheet";
import { useDisplayNameByIdLookup } from "../components/UI";
import { kstDateOf } from "../../shared/market-calendar";

export function monthDay(iso: string) {
  const date = iso.length === 10 ? iso : kstDateOf(Date.parse(iso));
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}
const rate = (bp: number) => `${bp > 0 ? "+" : ""}${bp / 100}%`;
const average = (cards: number[]) => Number((cards.reduce((sum, n) => sum + n, 0) / cards.length).toFixed(2));

export function History({ rounds, onPick, close }: {
  rounds: SnackResult[]; onPick: (date: string) => void; close: () => void;
}) {
  return <SettingSheet title="지난 주문서" onClose={close}>
    {rounds.length ? <div className="card setting-list">
      {rounds.map(round => <SettingRow key={round.roundDate}
        label={`${monthDay(round.roundDate)} 주문서`} value={`${round.orders.length}명 주문`}
        onClick={() => onPick(round.roundDate)} />)}
    </div> : <p className="rule-text">아직 배달이 끝난 주문이 없어요.</p>}
    <p className="setting-note">최근 세 판의 카드와 점수, 야식 증시를 다시 볼 수 있어요.</p>
  </SettingSheet>;
}

export function Results({ round, userId, shown, past }: {
  round: SnackResult; userId: string; shown: number; past: boolean;
}) {
  const { orders, menus } = round;
  const displayName = useDisplayNameByIdLookup();
  const me = orders.findIndex(order => order.userId === userId);
  const name = (i: number) => i === me ? "나" : orders[i].displayName;
  const { rows, scores } = resolveSnack(menus, orders);
  const done = shown === rows.length;
  const mine = rows.flatMap((row, i) => me >= 0 && row.winner === me ? [menus[i]] : []);
  const leader = Math.max(...scores);
  const shared = scores.filter(score => score === leader).length > 1;
  const place = scores.filter(score => score > scores[me]).length + 1;
  const current = rows.length - shown;
  const latest = rows[current];
  const score = (i: number) => rows.reduce((sum, row) => sum + (row.points <= shown && row.winner === i ? row.points : 0), 0);
  const title = !leader ? "오늘은 모두 0점이에요"
    : me < 0 ? "배달이 끝났어요"
    : `내가 ${scores[me]}점으로 ${scores.filter(s => s === scores[me]).length > 1 ? "공동 " : ""}${place}위!`;
  const latestShop = latest && snackFood(menus[current]).shop;
  return <>
    <div className="snack-title">
      <h2>{past ? `${monthDay(round.roundDate)} 주문서` : done ? title : "문 앞에 야식이 도착했어요"}</h2>
      {past && <p>{title}</p>}
    </div>
    <section className="card snack-board">
      <div className="snack-table-wrap">
        <table className="snack-table" aria-label="배달 내역" style={{ minWidth: 88 + orders.length * 44 }}>
          <thead><tr><th scope="col">배달 내역</th>
            {orders.map((order, p) => <th key={order.userId} scope="col" className={me === p ? "is-me" : ""}>
              <span title={order.displayName}>{name(p)}</span><small>{score(p)}점</small>
            </th>)}
          </tr></thead>
          <tbody>{rows.map((row, i) => {
            const open = row.points <= shown;
            return <tr key={menus[i]}>
              <th scope="row">{menus[i]}
                {!open ? <small>{row.points}점</small>
                  : row.winner < 0 ? <small>배달 취소</small>
                  : <small className="delivered">{name(row.winner)} +{row.points}점</small>}
              </th>
              {row.bids.map((card, p) => {
                const hidden = !open && p !== me;
                const style = hidden ? "sealed" : open && row.out[p] ? "out" : open && row.winner === p ? "mint" : p === me ? "peach" : "lavender";
                return <td key={orders[p].userId}>
                  <span className={`snack-number ${style}${open ? " opened" : ""}`}>
                    {hidden ? <><span aria-hidden="true">✦</span><span className="sr-only">비공개</span></> : card}
                    {open && <span className="sr-only">{row.out[p] ? " 중복 탈락" : row.winner === p ? " 배달 성공" : ""}</span>}
                  </span>
                </td>;
              })}
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
    {!past && <p className="snack-callout yellow" role="status">
      {!latest ? "1점 메뉴부터 배달 봉투를 열어 보세요." : <>
        {menus[current]} · {latest.winner < 0 ? "모두 겹쳐서 배달 취소" : `${name(latest.winner)} +${latest.points}점`}
        {latest.ticker && ` · ${latestShop} ${rate(latest.effectBp)}`}
      </>}
    </p>}
    {done && <section className="card tab-card snack-recap">
      <h2 className="snack-delivery-title">{me >= 0 ? `내 야식 · ${scores[me]}점` : "오늘의 배달"}</h2>
      <p>{me >= 0 ? mine.join(" · ") || "오늘은 아쉽게도 빈손이에요."
        : !leader ? "모든 메뉴가 취소됐어요." : `${scores.flatMap((v, i) => v === leader ? [name(i)] : []).join(" · ")} ${shared ? "공동 " : ""}1위`}</p>
      <InfoRow label="친구들의 요청사항">
        <dl className="snack-requests">
          {orders.map((order, i) => <div key={order.userId}>
            <dt>{me === i ? "나" : displayName(order.userId, order.displayName)}</dt>
            <dd>{SNACK_REQUESTS[order.request]}</dd>
          </div>)}
        </dl>
      </InfoRow>
    </section>}
  </>;
}

export function Market({ round }: { round: SnackResult }) {
  const [index, setIndex] = useState(0);
  const { rows } = resolveSnack(round.menus, round.orders);
  const items = round.market.flatMap(stock => {
    const i = rows.findIndex(row => row.ticker === stock.ticker);
    return i < 0 ? [] : [{ stock, food: snackFood(round.menus[i]), row: rows[i] }];
  });
  const active = items[index] ?? items[0];
  if (!active) return <p className="card tab-card page-note">이 주문의 야식 증시 기록이 없어요.</p>;
  const { stock, food, row } = active;
  const delisted = stock.basePrice === null && stock.openPrice === null;
  return <>
    <div className="snack-title">
      <h2>야식 증시</h2>
      <p>{delisted ? `${food.shop} · 상장폐지로 시가가 없어요.`
        : `${monthDay(stock.applyDate)} 오전 9시 ${stock.applied ? "반영 완료" : "반영 예정"}`}</p>
    </div>
    <section className="card snack-menu" aria-label="종목별 야식 효과">
      {items.map(({ stock, food, row }, i) => <button type="button" className="snack-market-row"
        key={stock.ticker} aria-pressed={active.stock.ticker === stock.ticker} onClick={() => setIndex(i)}>
        <img className="snack-dish" src={food.art} alt="" width="58" height="58" />
        <span className="snack-food">
          <strong>{food.shop}</strong>
          <small>{food.name} · {row.winner < 0 ? "배달 취소" : `평균 ${average(row.bids)}`}</small>
        </span>
        <b className={stock.effectBp > 0 ? "up" : stock.effectBp < 0 ? "down" : ""}>{rate(stock.effectBp)}</b>
      </button>)}
    </section>
    <section className="card tab-card snack-calc" aria-live="polite">
      <strong>{food.shop} · {food.name}</strong>
      <p className="snack-equation">{row.bids.join(" · ")}　평균 {average(row.bids)}　{row.winner < 0 ? "배달 취소" : `− 3 → ${rate(stock.effectBp)}`}</p>
      {stock.headline && <p>{stock.headline}</p>}
      <p>배달 취소는 0%예요. 실제 시가에는 다른 뉴스도 반영돼요.</p>
      {!delisted && stock.totalBp !== stock.effectBp && <p>같은 개장에 반영되는 야식 효과 합계 {rate(stock.totalBp)}</p>}
      {stock.basePrice !== null && stock.openPrice !== null && <p className="snack-equation">
        직전 종가 {stock.basePrice.toLocaleString("ko-KR")}G → {stock.applied ? "시가" : "야식만 반영"} {stock.openPrice.toLocaleString("ko-KR")}G
      </p>}
    </section>
  </>;
}
