import type { ReactNode } from "react";
import { fieldsOf, isNote, isPair, type Card as CardData, type Field, type Line, type TextField } from "../../shared/console";
import { durationLabel } from "../../shared/game-settings";
import { Card, ClockPick, DatePick, Drop, Icon, Row, Seg, Stepper, Switch, WhenChip } from "./controls";
import { useDraft } from "./draft";
import { stockOptions } from "./stocks";

/** Tables that need more than one control: the screens register how each is drawn. */
export type TableEditor = (props: { field: Field; value: unknown; disabled: boolean; changed: boolean; onChange: (value: unknown) => void }) => ReactNode;
const editors = new Map<string, TableEditor>();
export const drawTable = (suffix: string, editor: TableEditor) => { editors.set(suffix, editor); };

export function FieldControl({ field }: { field: Field }) {
  const draft = useDraft(), value = draft.read(field.key), changed = draft.changed(field.key), disabled = draft.disabled;
  const put = (next: unknown) => draft.set(field.key, next);
  switch (field.type) {
    case "number": return <Stepper field={field} value={value} disabled={disabled} changed={changed} onChange={put} />;
    case "switch": return <Switch on={!!value} label={field.label} disabled={disabled} onChange={put} />;
    case "choice": return field.options.length > 3 ? <Drop value={String(value)} options={field.options} label={field.label} disabled={disabled} changed={changed} onChange={put} />
      : <Seg value={String(value)} options={field.options} label={field.label} disabled={disabled} changed={changed} onChange={put} />;
    case "time": return <ClockPick value={String(value)} min={field.min} max={field.max} label={field.label} disabled={disabled} changed={changed} onChange={put} />;
    case "hour": return <Drop value={Number(value)} options={Array.from({ length: field.max - field.min + 1 }, (_, i) => [field.min + i, `${field.min + i}시`] as const)} label={field.label} disabled={disabled} changed={changed} onChange={put} />;
    case "date": return <DatePick value={String(value)} label={field.label} disabled={disabled} changed={changed} onChange={put} />;
    case "text": return <TextInput value={String(value)} field={field} disabled={disabled} changed={changed} onChange={put} />;
    case "stock": return <Drop value={String(value)} options={stockOptions} label={field.label} disabled={disabled} changed={changed} onChange={put} />;
    case "table": {
      const draw = [...editors].find(([suffix]) => field.key.endsWith(suffix))?.[1];
      return draw ? <>{draw({ field, value, disabled, changed, onChange: put })}</> : null;
    }
  }
}

/** Players see exactly what is typed, so nothing is trimmed until it is saved. */
export function TextInput({ field, value, disabled, changed, onChange }: { field: Pick<TextField, "label" | "max" | "rows">; value: string; disabled?: boolean; changed?: boolean; onChange: (value: string) => void }) {
  const shared = { value, disabled, maxLength: field.max, "aria-label": field.label, className: `ops-text${changed ? " changed" : ""}` };
  return field.rows ? <textarea {...shared} rows={field.rows} onChange={event => onChange(event.target.value)} /> : <input type="text" {...shared} onChange={event => onChange(event.target.value)} />;
}
function LineView({ line }: { line: Line }) {
  const draft = useDraft();
  if (isNote(line)) return <Row label={line.note} desc={line.desc}><span className="ops-said">{line.value}</span></Row>;
  if (line.only && draft.read(line.only[0]) !== line.only[1]) return null;
  if (isPair(line)) {
    const span = line.pair[0].type === "time" || line.pair[0].type === "date";
    return <Row label={line.label} desc={line.desc} stack={span}><span className={`ops-two${span ? " span" : ""}`}>{line.pair.map((field, at) => span
      ? <span key={field.key}><FieldControl field={field} /><small>{at ? "까지" : "부터"}</small></span> : <FieldControl key={field.key} field={field} />)}</span></Row>;
  }
  if (line.type === "text" && line.rows) return <Row stack label={line.label} desc={line.desc}><FieldControl field={line} /></Row>;
  if (line.type === "table") return <FieldControl field={line} />;
  return <Row label={line.label} desc={line.desc}><FieldControl field={line} /></Row>;
}

/** A card of settings straight from its definition (shared/console-*.ts). `children` comes under the lines. */
export function CardView({ card, children }: { card: CardData; children?: ReactNode }) {
  const draft = useDraft(), on = !card.gate || !!draft.read(card.gate);
  const problem = card.check && fieldsOf(card).some(field => draft.changed(field.key)) ? card.check(draft.read) : null;
  const told = on && card.tell?.(draft.read);
  return <Card title={card.title} desc={card.desc} right={<><WhenChip when={card.when} />{card.gate && <Switch on={on} label={`${card.title} 켜기`} disabled={draft.disabled} onChange={value => draft.set(card.gate!, value)} />}</>}>
    {on ? children && card.wide ? <div className="ops-beside"><div>{card.lines.map((line, index) => <LineView key={index} line={line} />)}</div>{children}</div> : <>{card.lines.map((line, index) => <LineView key={index} line={line} />)}{children}</> : card.off && <p className="ops-note">{card.off}</p>}
    {told && !problem && <p className="ops-told" role="status">{told}</p>}
    {problem && <p className="ops-error" role="alert">{problem}</p>}
  </Card>;
}

// ---- 차이별 점수 ------------------------------------------------------------
type ScoreRow = { maxDifference: number; points: number };
const GAPS = [0, 5, 10, 15, 30, 45, 60, 120, 180, 300, 420, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10_800, 14_400, 21_600];
drawTable(".scoreTable", ({ field, value, disabled, changed, onChange }) => {
  const rows = value as ScoreRow[], luck = field.key.startsWith("luck.");
  const put = (index: number, patch: Partial<ScoreRow>) => onChange(rows.map((row, at) => at === index ? { ...row, ...patch } : row));
  const text = (gap: number) => gap === 0 ? "정확히 맞힘" : luck ? `${gap}점 이내` : `${durationLabel(gap)} 이내`;
  return <div className={`ops-score${changed ? " changed" : ""}`}>
    <div className="ops-score-head" aria-hidden="true"><span>정답과의 차이</span><span>점수</span></div>
    {rows.map((row, index) => {
      const low = index ? rows[index - 1]!.maxDifference + 1 : 0, high = index < rows.length - 1 ? rows[index + 1]!.maxDifference - 1 : Infinity;
      const gaps = [...new Set([...(luck ? Array.from({ length: 101 }, (_, i) => i) : GAPS).filter(gap => gap >= low && gap <= high), row.maxDifference])].sort((a, b) => a - b);
      return <div className="ops-score-row" key={index}>
        <Drop value={row.maxDifference} options={gaps.map(gap => [gap, text(gap)])} label={`${index + 1}번째 줄 차이`} disabled={disabled} onChange={maxDifference => put(index, { maxDifference })} />
        <Stepper field={{ label: `${text(row.maxDifference)} 점수`, unit: "점", min: 0, max: 100, step: .5 }} value={row.points} disabled={disabled} onChange={points => put(index, { points })} />
        <button type="button" className="ops-round" aria-label={`${text(row.maxDifference)} 줄 지우기`} disabled={disabled || rows.length < 2} onClick={() => onChange(rows.filter((_, at) => at !== index))}><Icon name="close" size={16} width={2.4} /></button>
      </div>;
    })}
    <button type="button" className="ops-button soft small" disabled={disabled || rows.length >= 10} onClick={() => {
      const last = rows.at(-1)!, next = luck ? last.maxDifference + 1 : GAPS.find(gap => gap > last.maxDifference) ?? last.maxDifference + 3600;
      onChange([...rows, { maxDifference: next, points: Math.max(0, Math.round((last.points - .5) * 2) / 2) }]);
    }}><Icon name="plus" size={16} width={2.6} />줄 더하기</button>
    <p className="ops-note">표보다 더 많이 틀리면 0점이에요.</p>
  </div>;
});
