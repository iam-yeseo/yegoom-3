import { useRef, useState } from "react";
import type { Subject } from "../../shared/console";
import { closedProblem, fillLine, GUIDE_LENGTH, GUIDE_LINES, guideProblem, GUIDES, isGuided, originalClosed, type ClosableId, type GuideId } from "../../shared/guides";
import { GuideList } from "../components/Guide";
import { useDesktop } from "../desktop/viewport";
import { Card, Chip, Drop, Icon, Seg, WhenChip } from "./controls";
import { useDraft } from "./draft";

const PARTS = [["guide", "게임 방법"], ["rest", "쉬는 날"], ["off", "꺼졌을 때"]] as const;
type Kind = typeof PARTS[number][0];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** 설명 글 of one game or product: written on the left, as players see it on the right. */
export function TextsPanel({ subject }: { subject: Subject }) {
  const id = subject.id as ClosableId, guided = isGuided(id), wide = useDesktop();
  const [kind, setKind] = useState<Kind>(guided ? "guide" : "rest"), [view, setView] = useState<"write" | "see">("write");
  const draft = useDraft(), key = `text.${kind}.${id}`, saved = draft.read(key), disabled = draft.disabled;
  const original = kind === "guide" ? GUIDES[id as GuideId].lines({}) : originalClosed(id, kind), value = (saved ?? original) as string | string[];
  const put = (next: string | string[]) => draft.set(key, same(next, original) ? null : next);
  const problem = draft.changed(key) ? kind === "guide" ? guideProblem(id as GuideId, saved) : closedProblem(saved) : null;
  const write = <Card title="플레이어가 읽는 글" right={<><Chip tone={saved === null ? "plain" : "board"}>{saved === null ? "원래 글" : "고친 글"}</Chip><WhenChip when="now" /></>}>
    <Seg full value={kind} label="글 종류" options={PARTS.filter(([part]) => part !== "guide" || guided)} onChange={setKind} />
    {kind === "guide" ? <Lines key={key} id={id as GuideId} lines={value as string[]} disabled={disabled} onChange={put} />
      : <Short key={key} value={value as string} disabled={disabled} onChange={put} />}
    {problem && <p className="ops-error" role="alert">{problem}</p>}
    {saved !== null && <button type="button" className="ops-button warn wide" disabled={disabled} onClick={() => draft.set(key, null)}>원래 글로 되돌리기</button>}
  </Card>;
  const see = <Card title="플레이어 화면"><div className="ops-player">
    {kind === "guide" ? <div className="setting-sheet"><h2>게임 방법과 보상</h2><GuideList id={id as GuideId} lines={value as string[]} /></div>
      : <div className="closed"><strong>{(value as string).split("\n")[0]}</strong><p>{(value as string).split("\n").slice(1).join("\n")}</p></div>}
  </div></Card>;
  return wide ? <div className="ops-columns texts">{write}{see}</div> : <>
    <Seg full value={view} label="고치기와 미리 보기" options={[["write", "고치기"], ["see", "미리 보기"]]} onChange={setView} />
    {view === "write" ? write : see}</>;
}

function Short({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (value: string) => void }) {
  const [title = "", ...rest] = value.split("\n"), body = rest.join("\n");
  return <div className="ops-text-edit">
    <input type="text" aria-label="제목" value={title} maxLength={40} disabled={disabled} onChange={event => onChange(`${event.target.value}\n${body}`)} />
    <textarea aria-label="내용" value={body} rows={3} maxLength={200} disabled={disabled} onChange={event => onChange(`${title}\n${event.target.value}`)} />
  </div>;
}

/** One line is open at a time; the others read as they will, with the numbers of today in them. */
function Lines({ id, lines, disabled, onChange }: { id: GuideId; lines: readonly string[]; disabled: boolean; onChange: (lines: string[]) => void }) {
  const [picked, setAt] = useState(0), at = Math.min(picked, lines.length - 1), box = useRef<HTMLTextAreaElement>(null), head = useRef<HTMLInputElement>(null), last = useRef<"head" | "body">("body");
  const { titled, auto, values } = GUIDES[id], now = values({});
  const put = (text: string) => onChange(lines.map((line, index) => index === at ? text : line));
  const move = (side: -1 | 1) => { const next = [...lines]; [next[at], next[at + side]] = [next[at + side]!, next[at]!]; onChange(next); setAt(at + side); };
  /** Where the cursor was last, or after everything that is written. */
  const insert = (name: string) => {
    const [title = "", body = ""] = titled ? lines[at]!.split("\n") : ["", lines[at]!], inHead = titled && last.current === "head", field = inHead ? head.current : box.current, text = inHead ? title : body;
    const from = field?.selectionStart ?? text.length, to = field?.selectionEnd ?? from, next = `${text.slice(0, from)}{${name}}${text.slice(to)}`;
    put(titled ? inHead ? `${next}\n${body}` : `${title}\n${next}` : next);
    requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(from + name.length + 2, from + name.length + 2); });
  };
  return <>
    <ol className="ops-guide">{lines.map((line, index) => index !== at ? <li key={index}><button type="button" aria-label={`${index + 1}번째 줄 고치기`} disabled={disabled} onClick={() => { setAt(index); last.current = "body"; }}>
      <i aria-hidden="true">{index + 1}</i><span>{line.split("\n").map((text, part) => <Filled key={part} text={text} title={!!titled && part === 0} values={now} />)}</span></button></li>
      : <li key={index} className="ops-text-edit">
        {titled && <input ref={head} type="text" aria-label={`${index + 1}번째 줄 제목`} value={line.split("\n")[0]} maxLength={60} disabled={disabled} onFocus={() => { last.current = "head"; }} onChange={event => put(`${event.target.value}\n${line.split("\n")[1] ?? ""}`)} />}
        <textarea ref={box} aria-label={`${index + 1}번째 줄`} rows={4} maxLength={GUIDE_LENGTH - (titled ? line.split("\n")[0]!.length + 1 : 0)} disabled={disabled} value={titled ? line.split("\n")[1] ?? "" : line} onFocus={() => { last.current = "body"; }}
          onChange={event => { const text = event.target.value.replaceAll("\n", " "); put(titled ? `${line.split("\n")[0]}\n${text}` : text); }} />
        {fillsNothing(line, now) && <p className="ops-note">지금은 이 줄에 넣은 값이 없어서 플레이어에게 보이지 않아요.</p>}
        <div><Drop value="" label="숫자 넣기" shown="숫자 넣기" disabled={disabled} options={Object.entries(now).map(([name, text]) => [name, text === null ? `${name} (지금 없음)` : /[.!?]$/.test(text) || !text ? name : `${name} ${text}`] as const)} onChange={insert} />
          <button type="button" className="ops-tool" aria-label="위로 옮기기" disabled={disabled || !index} onClick={() => move(-1)}><Icon name="up" size={17} width={2.4} /></button>
          <button type="button" className="ops-tool" aria-label="아래로 옮기기" disabled={disabled || index === lines.length - 1} onClick={() => move(1)}><Icon name="down" size={17} width={2.4} /></button>
          <button type="button" className="ops-tool" aria-label={`${index + 1}번째 줄 지우기`} disabled={disabled || lines.length < 2} onClick={() => onChange(lines.filter((_, one) => one !== index))}>지우기</button></div>
      </li>)}</ol>
    {auto && <p className="ops-note">{auto}</p>}
    <button type="button" className="ops-button soft wide" disabled={disabled || lines.length >= GUIDE_LINES} onClick={() => { onChange([...lines, titled ? "새 제목\n" : ""]); setAt(lines.length); last.current = "body"; }}><Icon name="plus" size={16} width={2.6} />한 줄 더하기</button>
  </>;
}
const fillsNothing = (line: string, values: Record<string, string | null>) => line.split("\n").some(text => fillLine(text, values) === null);
/** A line with its numbers marked; one that does not exist now keeps its name. */
function Filled({ text, title, values }: { text: string; title: boolean; values: Record<string, string | null> }) {
  const parts = fillLine(text, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value ?? `{${name}}`]))) ?? [];
  const Tag = title ? "b" : "span";
  return <Tag className="ops-line-text">{parts.length ? parts.map((part, at) => part.kind === "plain" ? part.text : part.kind === "bold" ? <b key={at}>{part.text}</b> : <mark key={at} className={part.kind === "unknown" ? "unknown" : undefined}>{part.text}</mark>) : "(빈 줄)"}</Tag>;
}
