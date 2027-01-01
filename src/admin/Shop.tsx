import { DAILY_FREE, KUJI_RULES, LOTTO_RULES, NICKNAME_TAG_RULES, SLOT_RULES, SPEETTO_RULES } from "../../shared/balance";
import type { AdminState } from "../../shared/admin";
import { consoleSubject } from "../../shared/console-fields";
import { kujiCount } from "../../shared/console-shop";
import type { SwitchId } from "../../shared/game-switches";
import type { KujiPrize } from "../../shared/kuji";
import { Icon, Stepper, showTime } from "./controls";
import { won } from "./dates";
import { useDraft } from "./draft";
import { drawTable } from "./Fields";
import { Cards, Head, type DetailProps } from "./Games";
import { PRODUCTS } from "./catalog";
import type { Screen } from "./Console";
import { Picture } from "./Today";

export function productNote(id: SwitchId): string {
  const free = id in DAILY_FREE ? DAILY_FREE[id as keyof typeof DAILY_FREE] : 0, more = free ? `, 하루 무료 ${free}번` : "";
  switch (id) {
    case "speetto": return `${won(SPEETTO_RULES.price)}, 당첨 ${SPEETTO_RULES.winPercent}%${more}`;
    case "lotto": return `${won(LOTTO_RULES.price)}, ${showTime(LOTTO_RULES.drawTime)} 추첨${more}`;
    case "slot": return `${won(SLOT_RULES.price)}, 777 ${SLOT_RULES.jackpotPercent}%${more}`;
    case "tag": return `${won(NICKNAME_TAG_RULES.price)}, 하루 ${NICKNAME_TAG_RULES.dailyLimit}개${more}`;
    default: return `${won(KUJI_RULES.price)}, 한 판 ${kujiCount(KUJI_RULES.grades as readonly KujiPrize[])}장`;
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

const COLUMNS = [["count", "장수", "장", 1, 100], ["score", "점수", "점", .5, 1000], ["gold", "골드", "G", 10, 100_000], ["lottoTickets", "로또", "장", 1, 100], ["speettoTickets", "스피또", "장", 1, 100]] as const;
drawTable("kuji.grades", ({ value, disabled, changed, onChange }) => {
  const grades = value as KujiPrize[], size = kujiCount(grades);
  return <div className={`ops-kuji${changed ? " changed" : ""}`}>
    <ul>{grades.map((prize, index) => <li key={prize.grade}><b className={`grade-${prize.grade}`}>{prize.grade}</b>
      <div>{COLUMNS.map(([key, name, unit, step, max]) => <label key={key}><span>{name}</span>
        <Stepper field={{ label: `${prize.grade}상 ${name}`, unit, min: 0, max, step }} value={prize[key]} disabled={disabled} onChange={next => onChange(grades.map((row, at) => at === index ? { ...row, [key]: next } : row))} /></label>)}</div></li>)}</ul>
    <p className={`ops-total${size < 50 || size > 100 ? " bad" : ""}`} role="status"><strong>한 판 {size}장</strong><span>50장부터 100장까지 만들 수 있어요</span></p>
  </div>;
});
