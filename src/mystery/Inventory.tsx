import { useState } from "react";
import { ItemIcon } from "./art";
import { itemName, useGuard, type PlayApi } from "./play-model";

/** The bag: look at an item, choose it for use on something in the room, or
 * combine two. Nothing is dragged: an item is chosen, then its target is pressed. */
export function Inventory({ api }: { api: PlayApi }) {
  const items = api.view.run.inventoryIds;
  const [focusId, setFocusId] = useState<string | null>(api.selectedItemId ?? items[0] ?? null);
  const [combineFrom, setCombineFrom] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const guard = useGuard();
  const focused = focusId && items.includes(focusId) ? focusId : null;

  const names = Object.fromEntries(items.map(id => [id, itemName(api.view, id)]));
  const press = (id: string) => guard(async () => {
    if (!combineFrom || combineFrom === id) { setFocusId(id); if (combineFrom === id) { setCombineFrom(null); setFeedback(""); } return; }
    const from = combineFrom;
    const result = await api.act({ type: "combine", itemIds: [from, id] });
    setCombineFrom(null);
    if (!result) return;
    if (result.outcome.ok) {
      const made = result.outcome.gainedItems[0] ?? null;
      if (api.selectedItemId && result.outcome.lostItems.includes(api.selectedItemId)) api.selectItem(null);
      setFocusId(made);
      // The two pieces are gone from the bag by now, so their names come from before the combination.
      const record = result.outcome.gainedEvidence[0];
      setFeedback(made ? `${names[from]} + ${names[id]} → ${itemName(result.view, made)}` : "");
      // What the two pieces made is a record: it opens to be read at once.
      if (record) api.open({ kind: "clue", clueId: record, back: null });
    } else { setFocusId(id); setFeedback("이 둘은 조합할 수 없어요. 아이템은 그대로 있어요."); }
  });

  if (!items.length) return <div className="mystery-bag"><p className="mystery-empty">가방이 비어 있어요.</p>
    <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button></div>;
  return <div className="mystery-bag">
    <ul className="mystery-items" aria-label="소지품">
      {items.map(id => <li key={id}><button type="button" aria-pressed={id === focused} className={`${id === api.selectedItemId ? "is-chosen" : ""}${id === combineFrom ? " is-combining" : ""}`}
        onClick={() => void press(id)}>
        <ItemIcon glyph={api.view.items[id]?.glyph ?? "paper"} /><span>{names[id]}</span>
        {id === api.selectedItemId && <em>선택 중</em>}
      </button></li>)}
    </ul>
    {combineFrom ? <p className="mystery-note" role="status">조합할 다른 아이템을 골라 주세요. (고른 것: {names[combineFrom]})</p>
      : feedback && <p className="mystery-note" role="status">{feedback}</p>}
    {focused && !combineFrom && <section className="mystery-item-detail" aria-label="아이템 설명">
      <strong>{names[focused]}</strong>
      <p>{api.view.items[focused]?.description}</p>
      <div className="mystery-actions">
        {api.selectedItemId === focused
          ? <button type="button" className="secondary-button cancel-button" onClick={() => api.selectItem(null)}>선택 해제</button>
          : <button type="button" className="primary-button" onClick={() => { api.selectItem(focused); api.close(); }}>이 아이템 사용하기</button>}
        <button type="button" className="secondary-button" disabled={items.length < 2} onClick={() => { setCombineFrom(focused); setFeedback(""); }}>조합</button>
      </div>
      <small>사용하기를 누른 뒤, 방 안이나 수첩에서 쓰고 싶은 대상을 눌러요.</small>
    </section>}
    {combineFrom && <button type="button" className="secondary-button cancel-button" onClick={() => setCombineFrom(null)}>조합 취소</button>}
    <button type="button" className="text-button" onClick={api.close}>닫기</button>
  </div>;
}
