import { DAILY_FREE, KUJI_RULES, LOTTO_RULES, NICKNAME_TAG_RULES, SLOT_RULES, SPEETTO_RULES } from "../../shared/balance";
import { kujiEvent, shopPrice } from "../../shared/shop-rules";
import type { AdminState } from "../../shared/admin";
import { consoleSubject } from "../../shared/console-fields";
import { kujiCount } from "../../shared/console-shop";
import type { SwitchId } from "../../shared/game-switches";
import type { KujiPrize } from "../../shared/kuji";
import { Drop, Icon, Stepper, showTime } from "./controls";
import { won } from "./dates";
import { useDraft } from "./draft";
import { drawTable } from "./Fields";
import { Cards, Head, type DetailProps } from "./Games";
import { PRODUCTS } from "./catalog";
import type { Screen } from "./Console";
import { Picture } from "./Today";

export function productNote(id: SwitchId): string {
  const free = id in DAILY_FREE ? DAILY_FREE[id as keyof typeof DAILY_FREE] : 0, more = free ? `, 무료 ${free}번` : "";
  switch (id) {
    case "speetto": return `${won(shopPrice("speetto"))}, 당첨 ${SPEETTO_RULES.winPercent}%${more}`;
    case "lotto": return `${won(shopPrice("lotto"))}, ${showTime(LOTTO_RULES.drawTime)} 추첨${more}`;
    case "slot": return `${won(shopPrice("slot"))}, 777 ${SLOT_RULES.jackpotPercent}%${more}`;
    case "tag": return `${won(shopPrice("tag"))}, 하루 ${NICKNAME_TAG_RULES.dailyLimit}개${more}`;
    default: if (kujiEvent(Date.now())) return `${kujiEvent(Date.now())!.template.name} 판매 중`;
      return `${won(shopPrice("kuji"))}, 한 판 ${kujiCount(KUJI_RULES.grades as readonly KujiPrize[])}장`;
  }
}
export function ShopList({ state, selected, go }: { state: AdminState; selected?: string; go: (screen: Screen) => void }) {
  const draft = useDraft();
  return <nav className="ops-list" aria-label="상품 목록"><section><h2>뽑기와 추첨</h2>
    {PRODUCTS.map(item => <button type="button" key={item.id} aria-current={item.id === selected ? "page" : undefined} onClick={() => go(`shop/${item.id}`)}>
      <Picture {...item} /><span><strong>{item.name}{draft.subjects.has(item.id) && <i className="ops-dot" aria-label="저장하지 않은 값이 있어요" />}</strong>{state.switches[item.id] ? <small>{productNote(item.id)}</small> : <small className="off">꺼짐</small>}</span><Icon name="right" size={16} width={2.6} /></button>)}
  </section></nav>;
}
export function ProductDetail({ id, state, go, open, ...flip }: { id: SwitchId } & DetailProps) {
  const item = PRODUCTS.find(product => product.id === id)!;
  return <div className="ops-detail">
    <Head item={item} note={productNote(id)} state={state} shop {...flip} />
    <Cards cards={consoleSubject(id)?.cards ?? []} extra={card => card.title === "쉬는 날" ? <button type="button" className="ops-text-button" onClick={() => go("rest")}>달력 열기<Icon name="right" size={14} width={2.6} /></button> : null} />
    <p className="ops-note">꺼 두어도 이미 산 스피또는 긁을 수 있고, 이미 산 로또는 그대로 추첨해요.</p>
    <button type="button" className="ops-text-button start" onClick={() => open(item.path)}>상점에서 열어 보기<Icon name="right" size={14} width={2.6} /></button>
  </div>;
}

const PRIZES = [["score", "점수", "점", .5, 1000], ["gold", "골드", "G", 10, 100_000], ["lottoTickets", "로또 이용권", "장", 1, 100], ["speettoTickets", "스피또 이용권", "장", 1, 100], ["tagTickets", "별명 뽑기권", "장", 1, 100]] as const;
type PrizeKey = typeof PRIZES[number][0];
const FIRST: Record<PrizeKey, number> = { score: 1, gold: 100, lottoTickets: 1, speettoTickets: 1, tagTickets: 1 };
/** A~H상: how many tickets, and what each pays. A prize is picked from the list, and more than one can be given together. */
drawTable(".grades", ({ value, disabled, changed, onChange }) => {
  const grades = value as KujiPrize[], size = kujiCount(grades);
  const mean = (key: "score" | "gold") => size ? Math.round(grades.reduce((sum, prize) => sum + prize.count * prize[key], 0) / size * 10) / 10 : 0;
  const put = (index: number, patch: Partial<KujiPrize>) => onChange(grades.map((row, at) => at === index ? { ...row, ...patch } : row));
  return <div className={`ops-kuji${changed ? " changed" : ""}`}>
    <ul>{grades.map((prize, index) => {
      const given = PRIZES.filter(([key]) => (prize[key] ?? 0) > 0), rest = PRIZES.filter(([key]) => !(prize[key] ?? 0));
      return <li key={prize.grade}><b className={`grade-${prize.grade}`}>{prize.grade}</b>
        <Stepper field={{ label: `${prize.grade}상 장수`, unit: "장", min: 0, max: 100, step: 1 }} value={prize.count} disabled={disabled} onChange={count => put(index, { count })} />
        <ul aria-label={`${prize.grade}상 상품`}>
          {given.map(([key, name, unit, step, max]) => <li key={key}>
            <Drop value={key} options={[[key, name], ...rest.map(([id, text]) => [id, text] as const)]} label={`${prize.grade}상 상품`} disabled={disabled} onChange={(next: PrizeKey) => next !== key && put(index, { [key]: 0, [next]: FIRST[next] })} />
            <Stepper field={{ label: `${prize.grade}상 ${name}`, unit, min: step, max, step }} value={prize[key] ?? 0} disabled={disabled} onChange={next => put(index, { [key]: next })} />
            <button type="button" className="ops-round" aria-label={`${prize.grade}상 ${name} 빼기`} disabled={disabled} onClick={() => put(index, { [key]: 0 })}><Icon name="close" size={16} width={2.4} /></button>
          </li>)}
          {rest.length > 0 && <li><button type="button" className="ops-button soft small" disabled={disabled} onClick={() => put(index, { [rest[0]![0]]: FIRST[rest[0]![0]] })}><Icon name="plus" size={16} width={2.6} />{given.length ? "함께 줄 상품" : "상품 고르기"}</button></li>}
        </ul></li>;
    })}</ul>
    <p className={`ops-total${size < 50 || size > 100 ? " bad" : ""}`} role="status"><strong>한 판 {size}장</strong><span>{size < 50 || size > 100 ? "50장부터 100장까지 만들 수 있어요" : `1장에 평균 ${mean("score")}점과 ${won(mean("gold"))}`}</span></p>
  </div>;
});
