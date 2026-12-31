import { useEffect, useState } from "react";
import { Segmented, segmentPanel } from "../components/UI";
import { SuspectFace } from "./art";
import { GainList } from "./InspectDialog";
import { gainsOf, itemName, useGuard, type Gains, type Modal, type PlayApi } from "./play-model";

/** Records found and statements heard, to read again. Kept apart from the bag. */
export function EvidenceNotebook({ modal, api }: { modal: Extract<Modal, { kind: "notebook" }>; api: PlayApi }) {
  const { run, clues } = api.view;
  const heard = api.episode.suspects.map((suspect, index) => ({ suspect, index })).filter(entry => run.readStatementIds.includes(entry.suspect.id));
  return <div className="mystery-notebook">
    <Segmented panelId="mystery-records" label="수첩 보기" value={modal.tab} options={[{ value: "clues", label: `기록 ${run.evidenceIds.length}` }, { value: "statements", label: `진술 ${heard.length}` }]}
      onChange={tab => api.open({ kind: "notebook", tab })} />
    <div {...segmentPanel("mystery-records", modal.tab)} tabIndex={modal.tab === "statements" || !run.evidenceIds.length ? 0 : undefined}>
    {modal.tab === "clues" ? run.evidenceIds.length ? <ul className="mystery-records">
      {run.evidenceIds.map(id => <li key={id}><button type="button" onClick={() => api.open({ kind: "clue", clueId: id, back: modal })}>
        <span className="mystery-gain-doc" aria-hidden="true" /><strong>{clues[id]?.name ?? id}</strong>
        {!run.readClueIds.includes(id) && <em>안 읽음</em>}
      </button></li>)}
    </ul> : <p className="mystery-empty">아직 모은 기록이 없어요.</p>
      : heard.length ? <ul className="mystery-suspects">
        {heard.map(({ suspect, index }) => <li key={suspect.id}><SuspectFace id={suspect.id} index={index} />
          <div><strong>{suspect.name}</strong><small>{suspect.role}</small><q>{suspect.statement}</q></div></li>)}
      </ul> : <p className="mystery-empty">아직 들은 진술이 없어요.</p>}
    </div>
    <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button>
  </div>;
}

/** One record, opened to read. Opening it is what marks it read. */
export function ClueDialog({ modal, api }: { modal: Extract<Modal, { kind: "clue" }>; api: PlayApi }) {
  const clue = api.view.clues[modal.clueId];
  const [gains, setGains] = useState<Gains>({ items: [], evidence: [] });
  const [feedback, setFeedback] = useState("");
  const guard = useGuard();
  const { act } = api;
  useEffect(() => { void act({ type: "readClue", clueId: modal.clueId }); }, [act, modal.clueId]);
  const item = api.selectedItemId;
  const use = () => guard(async () => {
    if (!item) return;
    const result = await api.act({ type: "useItem", itemId: item, target: { kind: "clue", id: modal.clueId } });
    if (!result) return;
    if (result.outcome.ok) {
      api.selectItem(null); setGains(gainsOf(result.outcome));
      setFeedback(result.outcome.changed ? result.outcome.solved.map(id => result.view.solvedNotes[id]).filter(Boolean).join(" ") : "더 알아낼 것은 없어 보여요.");
    } else setFeedback(result.outcome.reason === "unmet" ? "아직은 쓸 수 없어요." : "이 기록에는 쓸 수 없어요.");
  });
  if (!clue) return <div className="mystery-inspect"><p className="mystery-empty">이 기록은 아직 없어요.</p>
    <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button></div>;
  return <div className="mystery-inspect">
    <blockquote className="mystery-paper">{clue.lines.map(line => <p key={line}>{line}</p>)}</blockquote>
    {clue.note && <p className="mystery-note">{clue.note}</p>}
    {feedback && <p className="mystery-note" role="status">{feedback}</p>}
    <GainList gains={gains} api={api} back={modal.back} />
    {item && <button type="button" className="primary-button" onClick={() => void use()}>{itemName(api.view, item)} 사용하기</button>}
    {modal.back ? <button type="button" className="secondary-button cancel-button" onClick={() => api.open(modal.back!)}>돌아가기</button>
      : <button type="button" className="secondary-button cancel-button" onClick={api.close}>닫기</button>}
  </div>;
}
