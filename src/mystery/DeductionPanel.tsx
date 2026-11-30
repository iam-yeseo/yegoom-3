import { useState } from "react";
import { SuspectFace } from "./art";
import { EP01 } from "./episodes/ep01.public";
import { useGuard, type PlayApi } from "./play";

const NEEDED = 2;
/** The final deduction: one person and exactly two records. */
export function DeductionPanel({ api }: { api: PlayApi }) {
  const { view } = api, { run } = view;
  const [suspectId, setSuspectId] = useState<string | null>(null);
  const [clueIds, setClueIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const guard = useGuard();
  const solved = run.solvedPuzzleIds.includes("p4"), missing = view.missing.p4;
  const close = <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button>;
  if (solved) return <div className="mystery-deduction">
    <p className="mystery-solved-mark">사건 해결</p>
    <p className="mystery-note">{view.solvedNotes.p4}</p>{close}
  </div>;
  if (missing.length) return <div className="mystery-deduction">
    <p>{EP01.deduction.question}</p>
    <ul className="mystery-locked-list">
      {missing.includes("evidence") && <li>근거로 삼을 기록이 더 필요해요. 방을 더 조사해 보세요.</li>}
      {missing.includes("readStatements") && <li>세 사람의 진술을 모두 들어야 해요.</li>}
    </ul>
    <p className="mystery-locked" role="status">아직 추리를 시작할 수 없어요.</p>{close}
  </div>;
  const toggle = (id: string) => { setFeedback(""); setClueIds(current => current.includes(id) ? current.filter(other => other !== id) : current.length < NEEDED ? [...current, id] : current); };
  const ready = !!suspectId && clueIds.length === NEEDED;
  const submit = () => guard(async () => {
    if (!suspectId || clueIds.length !== NEEDED) return;
    const result = await api.act({ type: "submitPuzzle", puzzleId: "p4", answer: { suspectId, clueIds } });
    if (!result || result.outcome.ok) return;
    setFeedback(result.outcome.reason === "wrong" ? EP01.deduction.wrong : "아직 추리를 제출할 수 없어요.");
  });
  return <div className="mystery-deduction">
    <p className="mystery-question">{EP01.deduction.question}</p>
    <div className="mystery-choice-group" role="radiogroup" aria-label="옮긴 사람">
      {EP01.suspects.map((suspect, index) => <button key={suspect.id} type="button" role="radio" aria-checked={suspectId === suspect.id}
        onClick={() => { setSuspectId(suspect.id); setFeedback(""); }}><SuspectFace id={suspect.id} index={index} size={40} /><span>{suspect.name}</span></button>)}
    </div>
    <p className="mystery-question">근거가 되는 기록 두 개는? <small>{clueIds.length}/{NEEDED}</small></p>
    <div className="mystery-choice-group is-list" role="group" aria-label="근거 기록">
      {run.evidenceIds.map(id => <button key={id} type="button" role="checkbox" aria-checked={clueIds.includes(id)}
        aria-disabled={!clueIds.includes(id) && clueIds.length >= NEEDED} onClick={() => toggle(id)}>{view.clues[id]?.name ?? id}</button>)}
    </div>
    {feedback && <p className="form-message error" role="alert">{feedback}</p>}
    <button type="button" className="primary-button" disabled={!ready} onClick={() => void submit()}>추리 제출</button>
    {!ready && <p className="mystery-keypad-note">사람 한 명과 기록 두 개를 골라 주세요.</p>}
    {close}
  </div>;
}
