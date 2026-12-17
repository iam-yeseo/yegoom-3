import { useState } from "react";
import { stepMark } from "../../shared/mystery/engine";
import type { Outcome, PuzzleAnswer, RequirementKind } from "../../shared/mystery/types";
import { ClockFace, ItemIcon, SuspectFace, SymbolIcon } from "./art";
import { Keypad } from "./Dialog";
import { audition } from "./listening";
import { Listen, SoundSample } from "./SoundSample";
import type { EpisodePublic, Widget } from "./episodes/types";
import { gainsOf, itemName, useGuard, type Gains, type Modal, type PlayApi } from "./play-model";

/** What was just picked up. A record can be read straight away. */
export function GainList({ gains, api, back }: { gains: Gains; api: PlayApi; back: Modal | null }) {
  if (!gains.items.length && !gains.evidence.length) return null;
  return <ul className="mystery-gains" aria-label="새로 얻은 것">
    {gains.items.map(id => <li key={id}><ItemIcon glyph={api.view.items[id]?.glyph ?? "paper"} size={36} /><span><small>가방에 넣었어요</small><strong>{itemName(api.view, id)}</strong></span></li>)}
    {gains.evidence.map(id => <li key={id}><span className="mystery-gain-doc" aria-hidden="true" /><span><small>수첩에 기록했어요</small><strong>{api.view.clues[id]?.name ?? "새 기록"}</strong></span>
      <button type="button" className="mystery-chip-button" onClick={() => api.open({ kind: "clue", clueId: id, back })}>읽기</button></li>)}
  </ul>;
}

/** Why an answer could not be judged yet, without saying what exactly is missing. */
export function unmetText(episode: EpisodePublic, missing: RequirementKind[] | undefined, exit: boolean): string {
  if (exit && missing?.includes("solved")) return episode.exitLocked;
  if (missing?.includes("solved")) return "먼저 풀어야 할 것이 남았어요.";
  if (missing?.includes("items")) return "필요한 것을 아직 다 모으지 못했어요. 주변을 더 조사해 보세요.";
  if (missing?.includes("usedKeys")) return "먼저 여기에 써야 할 것이 있어요.";
  if (missing?.includes("readClues")) return "근거가 될 기록을 아직 읽지 않았어요. 수첩을 확인해 보세요.";
  return "아직 단서가 부족해요. 주변을 더 조사해 보세요.";
}
const puzzleOf = (widget: Widget | undefined) => (widget && "puzzleId" in widget ? widget.puzzleId : undefined);

export function InspectDialog({ modal, api }: { modal: Extract<Modal, { kind: "inspect" }>; api: PlayApi }) {
  const { episode, view } = api, { run } = view;
  const text = episode.views[modal.hotspotId]!, widget = text.widget, exit = text.exit;
  const puzzleId = puzzleOf(widget);
  const solved = !!puzzleId && run.solvedPuzzleIds.includes(puzzleId);
  const [code, setCode] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<string[]>(widget?.kind === "order" ? widget.cards.map(card => card.id) : []);
  const [picks, setPicks] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const [gains, setGains] = useState<Gains>(modal.gains);
  const [justSolved, setJustSolved] = useState(false);
  const guard = useGuard();
  const missing = puzzleId ? view.missing[puzzleId] : [];
  /** An exit that takes an item first shows its panel only once that item has been used on it. */
  const panelOpen = !exit?.needsUse || solved || !missing.includes("usedKeys");
  const locked = exit && missing.includes("solved") ? episode.exitLocked : undefined;
  const noGains = !gains.items.length && !gains.evidence.length;
  const afterNow = !!text.after && (text.afterWhen
    ? !!text.afterWhen.solved && run.solvedPuzzleIds.includes(text.afterWhen.solved) || !!text.afterWhen.evidence && run.evidenceIds.includes(text.afterWhen.evidence)
    : puzzleId ? solved && !justSolved : modal.revisit && noGains);
  const lines = exit ? solved ? exit.unlocked : exit.needsUse && panelOpen ? exit.panel ?? text.lines : text.lines : afterNow ? text.after! : text.lines;

  const submit = (answer: PuzzleAnswer) => guard(async () => {
    if (!puzzleId) return;
    const result = await api.act({ type: "submitPuzzle", puzzleId, answer });
    if (!result) return;
    const outcome: Outcome = result.outcome;
    if (outcome.ok) {
      setFeedback(""); setCode("");
      if (outcome.gainedItems.length || outcome.gainedEvidence.length) setGains(gainsOf(outcome));
      if (outcome.solved.includes(puzzleId)) {
        setJustSolved(true);
        // The exit is the way out: once it accepts the answer, leaving starts at once (unless the player is asked to confirm first).
        if (exit && !exit.confirm) api.leave();
      }
    } else if (outcome.reason === "wrong") {
      setFeedback(outcome.note ?? (widget && "wrong" in widget && widget.wrong || (widget?.kind === "code" ? "번호가 맞지 않아요. 다시 시도해 보세요." : "맞지 않아요. 다시 살펴보세요.")));
      setCode("");
    } else if (outcome.reason === "unmet") setFeedback(unmetText(episode, outcome.missing, !!exit));
    else setFeedback("입력을 확인해 주세요.");
  });
  const hear = (suspectId: string) => guard(async () => { await api.act({ type: "readStatement", suspectId }); });
  const move = (index: number, delta: number) => { setFeedback(""); setOrder(current => {
    const next = [...current], to = index + delta;
    if (to < 0 || to >= next.length) return current;
    [next[index], next[to]] = [next[to]!, next[index]!];
    return next;
  }); };
  const togglePick = (id: string, count: number) => { setFeedback(""); setPicks(current => current.includes(id) ? current.filter(other => other !== id) : current.length < count ? [...current, id] : current); };
  const open = !solved && panelOpen;
  const preview = widget?.kind === "choice" && widget.preview && widget.preview.fields.every(field => choices[field])
    ? { label: widget.preview.label, text: widget.preview.frames[widget.preview.fields.map(field => choices[field]).join("|")] } : null;
  // The deck plays the bare tape. The player first needs to separate it from room noise.
  const canListen = modal.hotspotId !== "ep13_north_deck" || run.solvedPuzzleIds.includes("p2");
  const trial = open && canListen && widget?.kind === "choice" ? audition(modal.hotspotId, choices) : null;
  const showQuotes = !(exit && (solved || exit.needsUse && panelOpen));

  return <div className="mystery-inspect">
    {widget?.kind === "clock" && <figure className="mystery-clock">
      <svg viewBox="0 0 100 100" role="img" aria-label={`멈춘 시계. ${widget.hour}시 ${widget.minute}분을 가리킨다.`}><ClockFace hour={widget.hour} minute={widget.minute} /></svg>
      <figcaption>멈춘 시각 <strong>{widget.label}</strong></figcaption>
    </figure>}
    {lines.map(line => <p key={line}>{line}</p>)}
    {exit?.sound && solved ? <SoundSample cues={exit.sound} /> : text.sound && <SoundSample cues={text.sound} />}
    {modal.note && !justSolved && <p className="mystery-note">{modal.note}</p>}
    {justSolved && puzzleId && view.solvedNotes[puzzleId] && <p className="mystery-note" role="status">{view.solvedNotes[puzzleId]}</p>}
    {showQuotes && text.quotes?.map(quote => <blockquote key={quote} className="mystery-paper">{quote}</blockquote>)}
    {text.table && <table className="mystery-table">
      <caption>{text.table.caption}</caption>
      {text.table.head && <thead><tr>{text.table.head.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>}
      <tbody>{text.table.rows.map(row => <tr key={row.join("|")}>{row.map((cell, index) => (index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>))}</tr>)}</tbody>
    </table>}
    {widget?.kind === "symbols" && <table className="mystery-symbols">
      <caption>책등에 적힌 기호와 숫자</caption>
      <tbody>{widget.rows.map(symbol => <tr key={symbol.glyph}><td><SymbolIcon glyph={symbol.glyph} /></td><th scope="row">{symbol.name}</th><td><strong>{symbol.value}</strong></td></tr>)}</tbody>
    </table>}
    {widget?.kind === "statements" && <ul className="mystery-suspects">
      {episode.suspects.map((suspect, index) => {
        const heard = run.readStatementIds.includes(suspect.id);
        return <li key={suspect.id}>
          <SuspectFace id={suspect.id} index={index} />
          <div><strong>{suspect.name}</strong><small>{suspect.role}</small>
            {heard ? <q>{suspect.statement}</q> : <button type="button" className="mystery-chip-button" onClick={() => void hear(suspect.id)}>진술 듣기</button>}</div>
        </li>;
      })}
    </ul>}
    <GainList gains={gains} api={api} back={{ ...modal, revisit: true, gains: { items: [], evidence: [] }, note: undefined }} />
    {widget?.kind === "code" && open && <Keypad length={widget.length} value={code} onChange={next => { setCode(next); setFeedback(""); }} onSubmit={() => void submit({ code })} lockedReason={locked} />}
    {widget?.kind === "choice" && open && <div className="mystery-choice">
      {widget.pieces && <ul className="mystery-pieces" aria-label="올려 둔 조각">
        {widget.pieces.map((id, index) => (view.items[id]
          ? <li key={id}><strong>{view.items[id]!.name}</strong><span>{view.items[id]!.description}</span></li>
          : <li key={id} className="is-empty"><strong>빈 자리 {index + 1}</strong><span>아직 찾지 못한 조각</span></li>))}
      </ul>}
      {widget.fields.map(field => {
        const chosen = field.options.find(option => option.id === choices[field.id]);
        return <div key={field.id} className="mystery-field">
          <p className="mystery-question" id={`field-${field.id}`}>{field.label}</p>
          <div className="mystery-choice-group" role="radiogroup" aria-labelledby={`field-${field.id}`}>
            {field.options.map(option => <button key={option.id} type="button" role="radio" aria-checked={choices[field.id] === option.id}
              onClick={() => { setChoices(current => ({ ...current, [field.id]: option.id })); setFeedback(""); }}>{option.label}</button>)}
          </div>
          {chosen?.note && <p className="mystery-keypad-note" role="status">{chosen.note}</p>}
        </div>;
      })}
      {widget.preview && <p className="mystery-preview" role="status"><strong>{widget.preview.label}</strong>
        {preview?.text ?? "위의 선택을 모두 고르면 어떻게 보이는지 미리 볼 수 있어요."}</p>}
      {trial && <Listen key={JSON.stringify(choices)} excerpt={trial} preview />}
      <button type="button" className="primary-button" disabled={widget.fields.some(field => !choices[field.id])} onClick={() => void submit({ choices })}>{widget.submit}</button>
    </div>}
    {widget?.kind === "order" && open && <div className="mystery-choice">
      <ol className="mystery-order" aria-label="순서대로 놓을 카드">
        {order.map((id, index) => {
          const label = widget.cards.find(card => card.id === id)!.label;
          return <li key={id}><span className={`mystery-order-rank${widget.slots ? " is-slot" : ""}`}>{widget.slots?.[index] ?? index + 1}</span><strong>{label}</strong>
            <button type="button" aria-label={`${label} 위로`} disabled={index === 0} onClick={() => move(index, -1)}>▲</button>
            <button type="button" aria-label={`${label} 아래로`} disabled={index === order.length - 1} onClick={() => move(index, 1)}>▼</button></li>;
        })}
      </ol>
      <button type="button" className="primary-button" onClick={() => void submit({ order })}>{widget.submit ?? "순서 확인"}</button>
    </div>}
    {widget?.kind === "pick" && open && <div className="mystery-choice">
      <p className="mystery-question">{widget.count}개를 골라 주세요 <small>{picks.length}/{widget.count}</small></p>
      <div className="mystery-choice-group is-list" role="group" aria-label="고를 것">
        {widget.options.map(option => <button key={option.id} type="button" role="checkbox" aria-checked={picks.includes(option.id)}
          aria-disabled={!picks.includes(option.id) && picks.length >= widget.count} onClick={() => togglePick(option.id, widget.count)}>{option.label}</button>)}
      </div>
      {widget.options.filter(option => option.note && picks.includes(option.id)).map(option => <p key={option.id} className="mystery-keypad-note" role="status">{option.note}</p>)}
      <button type="button" className="primary-button" disabled={picks.length !== widget.count} onClick={() => void submit({ picks })}>{widget.submit}</button>
    </div>}
    {widget?.kind === "steps" && <ol className="mystery-steps">
      {widget.steps.map((step, index) => {
        const done = run.marks.includes(stepMark(widget.puzzleId, step.id));
        const next = !done && widget.steps.slice(0, index).every(before => run.marks.includes(stepMark(widget.puzzleId, before.id)));
        return <li key={step.id} className={done ? "is-done" : ""}>
          <strong>{step.label}</strong>
          {done ? <span role="status">{step.done}</span>
            : <button type="button" className="mystery-chip-button" disabled={!next || !!locked} onClick={() => void submit({ step: step.id })}>진행</button>}
        </li>;
      })}
    </ol>}
    {widget?.kind === "steps" && !solved && locked && <p className="mystery-locked" role="status">{locked}</p>}
    {feedback && <p className="form-message error" role="alert">{feedback}</p>}
    {exit && solved && <button type="button" className="primary-button" onClick={api.leave}>{exit.confirm ?? "나가기"}</button>}
    <button type="button" className={exit && solved ? "text-button" : "secondary-button cancel-button"} onClick={api.close}>{exit && solved ? "계속 조사하기" : "닫기"}</button>
  </div>;
}
