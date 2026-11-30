import { useState } from "react";
import type { Outcome, PuzzleId } from "../../shared/mystery/types";
import { ClockFace, ItemIcon, SuspectFace, SymbolIcon } from "./art";
import { Keypad } from "./Dialog";
import { EP01, hotspotById } from "./episodes/ep01.public";
import { gainsOf, useGuard, type Gains, type Modal, type PlayApi } from "./play";

/** What was just picked up. A record can be read straight away. */
export function GainList({ gains, api, back }: { gains: Gains; api: PlayApi; back: Modal | null }) {
  if (!gains.items.length && !gains.evidence.length) return null;
  return <ul className="mystery-gains" aria-label="새로 얻은 것">
    {gains.items.map(id => <li key={id}><ItemIcon glyph={EP01.items[id]!.glyph} size={36} /><span><small>가방에 넣었어요</small><strong>{EP01.items[id]!.name}</strong></span></li>)}
    {gains.evidence.map(id => <li key={id}><span className="mystery-gain-doc" aria-hidden="true" /><span><small>수첩에 기록했어요</small><strong>{api.view.clues[id]?.name ?? "새 기록"}</strong></span>
      <button type="button" className="mystery-chip-button" onClick={() => api.open({ kind: "clue", clueId: id, back })}>읽기</button></li>)}
  </ul>;
}

const CODE_PUZZLE: Record<string, "p1" | "p2" | "p5"> = { drawer: "p1", safe: "p2", door: "p5" };

/** Why an answer could not be judged yet, without saying what is missing in detail. */
function unmetText(puzzleId: PuzzleId, outcome: Outcome & { ok: false }): string {
  if (puzzleId === "p5" && outcome.missing?.includes("solved")) return EP01.door.locked;
  if (outcome.missing?.includes("readClues")) return "이 번호의 근거가 될 기록을 아직 읽지 않았어요. 수첩을 확인해 보세요.";
  return "아직 이 번호를 알아낼 단서가 부족해요. 주변을 더 조사해 보세요.";
}

export function InspectDialog({ modal, api }: { modal: Extract<Modal, { kind: "inspect" }>; api: PlayApi }) {
  const hotspot = hotspotById(modal.hotspotId)!, text = EP01.hotspotText[modal.hotspotId]!;
  const { view } = api, { run } = view;
  const kind = hotspot.actionId, puzzleId = CODE_PUZZLE[kind];
  const solved = !!puzzleId && run.solvedPuzzleIds.includes(puzzleId);
  const [code, setCode] = useState("");
  const [feedback, setFeedback] = useState("");
  const [gains, setGains] = useState<Gains>(modal.gains);
  const [justSolved, setJustSolved] = useState(false);
  const guard = useGuard();
  const panelOpen = kind === "door" && !view.missing.p5.includes("usedKeys");
  const keypadShown = !!puzzleId && !solved && (kind !== "door" || panelOpen);
  const lines = kind === "door" ? solved ? EP01.door.unlocked : panelOpen ? EP01.door.panel : text.lines
    : text.after && (puzzleId ? solved && !justSolved : modal.revisit && !gains.items.length && !gains.evidence.length) ? text.after : text.lines;

  const submit = () => guard(async () => {
    if (!puzzleId) return;
    const result = await api.act({ type: "submitPuzzle", puzzleId, answer: { code } });
    if (!result) return;
    const { outcome } = result;
    if (outcome.ok) {
      setFeedback(""); setCode(""); setGains(gainsOf(outcome)); setJustSolved(true);
      // The door is the way out: once its code is accepted, leaving starts at once.
      if (kind === "door" && outcome.solved.includes("p5")) api.leave();
    } else if (outcome.reason === "wrong") { setFeedback("번호가 맞지 않아요. 다시 시도해 보세요."); setCode(""); }
    else if (outcome.reason === "unmet") setFeedback(unmetText(puzzleId, outcome));
    else setFeedback("입력을 확인해 주세요.");
  });
  const hear = (suspectId: string) => guard(async () => { await api.act({ type: "readStatement", suspectId }); });

  return <div className="mystery-inspect">
    {kind === "clock" && <figure className="mystery-clock">
      <svg viewBox="0 0 100 100" role="img" aria-label={`멈춘 시계. ${EP01.clock.hour}시 ${EP01.clock.minute}분을 가리킨다.`}><ClockFace hour={EP01.clock.hour} minute={EP01.clock.minute} /></svg>
      <figcaption>멈춘 시각 <strong>{EP01.clock.label}</strong></figcaption>
    </figure>}
    {lines.map(line => <p key={line}>{line}</p>)}
    {modal.note && !justSolved && <p className="mystery-note">{modal.note}</p>}
    {justSolved && puzzleId && view.solvedNotes[puzzleId] && <p className="mystery-note" role="status">{view.solvedNotes[puzzleId]}</p>}
    {text.quote && !(kind === "door" && (panelOpen || solved)) && <blockquote className="mystery-paper">{text.quote}</blockquote>}
    {kind === "books" && <table className="mystery-symbols">
      <caption>책등에 적힌 기호와 숫자</caption>
      <tbody>{EP01.symbols.map(symbol => <tr key={symbol.glyph}><td><SymbolIcon glyph={symbol.glyph} /></td><th scope="row">{symbol.name}</th><td><strong>{symbol.value}</strong></td></tr>)}</tbody>
    </table>}
    {kind === "suspects" && <ul className="mystery-suspects">
      {EP01.suspects.map((suspect, index) => {
        const heard = run.readStatementIds.includes(suspect.id);
        return <li key={suspect.id}>
          <SuspectFace id={suspect.id} index={index} />
          <div><strong>{suspect.name}</strong><small>{suspect.role}</small>
            {heard ? <q>{suspect.statement}</q> : <button type="button" className="mystery-chip-button" onClick={() => void hear(suspect.id)}>진술 듣기</button>}</div>
        </li>;
      })}
    </ul>}
    <GainList gains={gains} api={api} back={{ ...modal, revisit: true, gains: { items: [], evidence: [] }, note: undefined }} />
    {keypadShown && <Keypad length={EP01.codeLength[puzzleId]!} value={code} onChange={next => { setCode(next); setFeedback(""); }} onSubmit={() => void submit()}
      lockedReason={kind === "door" && view.missing.p5.includes("solved") ? EP01.door.locked : undefined} />}
    {feedback && <p className="form-message error" role="alert">{feedback}</p>}
    {kind === "door" && solved && <button type="button" className="primary-button" onClick={api.leave}>나가기</button>}
    <button type="button" className={kind === "door" && solved ? "text-button" : "secondary-button cancel-button"} onClick={api.close}>{kind === "door" && solved ? "계속 조사하기" : "닫기"}</button>
  </div>;
}
