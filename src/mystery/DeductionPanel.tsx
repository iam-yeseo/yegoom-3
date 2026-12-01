import { useState } from "react";
import { SuspectFace } from "./art";
import { useGuard, type PlayApi } from "./play-model";

const NEEDED = 2;
/** The final deduction: one person (or, in a case that proves what happened, one conclusion), exactly two records and, where the case asks for it, a reason. */
export function DeductionPanel({ api }: { api: PlayApi }) {
  const { view, episode } = api, { run } = view, { deduction } = episode;
  const [suspectId, setSuspectId] = useState<string | null>(null);
  const [clueIds, setClueIds] = useState<string[]>([]);
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const guard = useGuard();
  const solved = run.solvedPuzzleIds.includes("p4"), missing = view.missing.p4;
  const close = <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button>;
  if (solved) return <div className="mystery-deduction">
    <p className="mystery-solved-mark">사건 해결</p>
    <p className="mystery-note">{view.solvedNotes.p4}</p>{close}
  </div>;
  if (missing.length) return <div className="mystery-deduction">
    <p>{deduction.question}</p>
    <ul className="mystery-locked-list">
      {missing.includes("solved") && <li>먼저 풀어야 할 것이 남았어요.</li>}
      {(missing.includes("evidence") || missing.includes("inspected")) && <li>근거로 삼을 자료가 더 필요해요. 방을 더 조사해 보세요.</li>}
      {missing.includes("readClues") && <li>수첩에 아직 읽지 않은 기록이 있어요.</li>}
      {missing.includes("readStatements") && <li>세 사람의 진술을 모두 들어야 해요.</li>}
    </ul>
    <p className="mystery-locked" role="status">아직 추리를 시작할 수 없어요.</p>{close}
  </div>;
  const toggle = (id: string) => { setFeedback(""); setClueIds(current => current.includes(id) ? current.filter(other => other !== id) : current.length < NEEDED ? [...current, id] : current); };
  const claims = deduction.claims;
  const ready = !!suspectId && clueIds.length === NEEDED && (!deduction.reasons || !!reasonId);
  const submit = () => guard(async () => {
    if (!suspectId || !ready) return;
    const answer = claims ? { claimId: suspectId, clueIds } : { suspectId, clueIds, ...(deduction.reasons && reasonId ? { reasonId } : {}) };
    const result = await api.act({ type: "submitPuzzle", puzzleId: "p4", answer });
    if (!result || result.outcome.ok) return;
    setFeedback(result.outcome.reason === "wrong" ? result.outcome.note ?? deduction.wrong : "아직 추리를 제출할 수 없어요.");
  });
  return <div className="mystery-deduction">
    <p className="mystery-question">{deduction.question}</p>
    {claims ? <div className="mystery-choice-group is-column" role="radiogroup" aria-label="결론">
      {claims.map(claim => <button key={claim.id} type="button" role="radio" aria-checked={suspectId === claim.id}
        onClick={() => { setSuspectId(claim.id); setFeedback(""); }}>{claim.label}</button>)}
    </div> : <div className="mystery-choice-group" role="radiogroup" aria-label="사람">
      {episode.suspects.map((suspect, index) => <button key={suspect.id} type="button" role="radio" aria-checked={suspectId === suspect.id}
        onClick={() => { setSuspectId(suspect.id); setFeedback(""); }}><SuspectFace id={suspect.id} index={index} size={40} /><span>{suspect.name}</span></button>)}
    </div>}
    <p className="mystery-question">근거가 되는 기록 두 개는? <small>{clueIds.length}/{NEEDED}</small></p>
    <div className="mystery-choice-group is-list" role="group" aria-label="근거 기록">
      {run.evidenceIds.map(id => <button key={id} type="button" role="checkbox" aria-checked={clueIds.includes(id)}
        aria-disabled={!clueIds.includes(id) && clueIds.length >= NEEDED} onClick={() => toggle(id)}>{view.clues[id]?.name ?? id}</button>)}
    </div>
    {deduction.reasons && <>
      <p className="mystery-question" id="deduction-reason">{deduction.reasonLabel ?? "이유"}</p>
      <div className="mystery-choice-group is-column" role="radiogroup" aria-labelledby="deduction-reason">
        {deduction.reasons.map(reason => <button key={reason.id} type="button" role="radio" aria-checked={reasonId === reason.id}
          onClick={() => { setReasonId(reason.id); setFeedback(""); }}>{reason.label}</button>)}
      </div>
    </>}
    {feedback && <p className="form-message error" role="alert">{feedback}</p>}
    <button type="button" className="primary-button" disabled={!ready} onClick={() => void submit()}>추리 제출</button>
    {!ready && <p className="mystery-keypad-note">{claims ? "결론 하나와 기록 두 개를" : `사람 한 명과 기록 두 개${deduction.reasons ? ", 그리고 하나를 더" : "를"}`} 골라 주세요.</p>}
    {close}
  </div>;
}
