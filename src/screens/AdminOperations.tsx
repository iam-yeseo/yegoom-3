import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { CLAW_RULES, KUJI_RULES } from "../../shared/balance";
import type { AdminState } from "../../shared/admin";
import {
  defaultOperation, FREE_KEYS, FREE_MAX, isOperationTarget, isSoloTarget, KUJI_MAX, REWARD_KEYS, validateOperation,
  type DailyFreeOperation, type KujiOperation, type OperationSettings, type OperationTarget, type OperationUpdate,
  type SoloHours, type VaultOperation,
} from "../../shared/operation-settings";
import { soloHourList } from "../../shared/solo-hours";
import { switchGameName } from "../../shared/game-switches";

export type SaveOperation = (update: OperationUpdate) => Promise<void>;
interface Props {
  state: AdminState;
  target: OperationTarget;
  disabled: boolean;
  onSave: SaveOperation;
}

const products = { lotto: "데일리 로또", speetto: "스피또", slot: "슬롯머신", tag: "별명 태그" };
const rewards = { score: "점수", gold: "골드", lottoTickets: "로또", speettoTickets: "스피또" };
const hour = (value: number) => String(value).padStart(2, "0") + "시";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const vaultSummary = (input: VaultOperation) =>
  `${hour(input.firstHour)}~${hour(input.lastHour)} 시작 · 하루 ${input.rounds}회 · ${input.durationMinutes}분씩`;
const soloSummary = (input: SoloHours) => `${hour(input.startHour)}부터 ${input.intervalHours}시간마다`;
const freeSummary = (input: DailyFreeOperation) => FREE_KEYS.map(k => `${products[k]} ${input[k]}`).join(" · ");
const prizeSummary = (tier: KujiOperation["grades"][number]) =>
  REWARD_KEYS.filter(k => tier[k] > 0).map(k => `${rewards[k]} ${tier[k].toLocaleString("ko-KR")}`).join(" · ") || "보상 없음";

export function operationLabel(target: OperationTarget) {
  return target === "dailyFree" ? "상점 무료 지급" : switchGameName(target);
}
export function operationToggle(state: AdminState, target: OperationTarget) {
  const prefix = state.operations[target].scheduled ? "내일 변경 · " : "";
  if (target === "kuji") return "등급별 보상 · 마지막 한 장";
  if (target === "vault") return prefix + vaultSummary(state.operations.vault.scheduled ?? state.operations.vault.current);
  if (isSoloTarget(target)) return prefix + (target === "claw" ? "집게 힘 · 코인 충전" : "도전 시간") + " · " + soloSummary(state.operations[target].scheduled ?? state.operations[target].current);
}

export function operationChanges(target: string, before: unknown, after: unknown): string[] {
  if (!isOperationTarget(target)) return [];
  if (target === "kuji") {
    const a = validateOperation("kuji", before), b = validateOperation("kuji", after);
    if ("error" in a || "error" in b) return [];
    const lines = a.settings.grades.flatMap((row, index) => {
      const next = b.settings.grades[index]!;
      return same(row, next) ? [] : [`${row.grade}등급 · ${prizeSummary(row)} → ${prizeSummary(next)}`];
    });
    if (a.settings.lastOneGold !== b.settings.lastOneGold) lines.push(`마지막 한 장 ${a.settings.lastOneGold}G → ${b.settings.lastOneGold}G`);
    return lines;
  }
  if (target === "dailyFree") {
    const a = before as DailyFreeOperation, b = after as DailyFreeOperation;
    return FREE_KEYS.flatMap(k => a[k] === b[k] ? [] : [`${products[k]} ${a[k]}회 → ${b[k]}회`]);
  }
  const format = (value: unknown) => {
    if (target !== "vault") return soloSummary(value as SoloHours);
    const vault = value as VaultOperation;
    return vaultSummary(vault) + ` · 최소 ${vault.gapHours}시간 간격`;
  };
  return [`${format(before)} → ${format(after)}`];
}

/** Keep an unsaved draft tied to the exact rules the operator saw, even if
 * a refresh or another form's save replaces the admin response. */
function Editor<K extends OperationTarget>({ state, target, onSave, disabled, title, description, currentText, children }: Props & {
  target: K; title: string; description: string; currentText?: string;
  children: (value: OperationSettings[K], change: (patch: Partial<OperationSettings[K]>) => void) => ReactNode;
}) {
  type Value = OperationSettings[K];
  const { current, scheduled } = state.operations[target] as { current: Value; scheduled: Value | null };
  const baseline = scheduled ?? current;
  const [edit, setEdit] = useState<{ value: Value; previous: Value; today: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const value = edit?.value ?? baseline;
  const changed = !same(value, baseline);
  const stale = edit && (!same(edit.previous, baseline) || edit.today !== state.today);
  const checked = validateOperation(target, value);
  const problem = stale ? "저장된 설정이 바뀌었어요. 최신 설정을 불러와 다시 수정해 주세요."
    : "error" in checked ? checked.error : error;
  const nextBoard = target === "kuji";
  const cancel = !nextBoard && scheduled && same(value, current);

  function change(patch: Partial<Value>) {
    setEdit({ value: { ...value, ...patch }, previous: edit?.previous ?? baseline, today: edit?.today ?? state.today });
    setError(""); setNotice("");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !changed || stale || "error" in checked) return;
    pending.current = true;
    setSaving(true); setError(""); setNotice("");
    try {
      await onSave({ target, settings: checked.settings, previous: baseline, today: state.today });
      setEdit(null);
      setNotice(nextBoard ? "저장했어요. 다음에 열리는 판부터 적용돼요."
        : cancel ? "예약을 취소했어요. 오늘 설정을 유지해요." : `저장했어요. ${state.tomorrow} 0시부터 적용돼요.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setSaving(false); pending.current = false; }
  }
  return <form className="operation-editor" aria-label={target === "dailyFree" ? "상점 무료 지급량" : `${operationLabel(target)} ${title}`} onSubmit={submit} aria-busy={saving} noValidate>
    <div className="operation-title"><strong>{title}</strong><span className={`pill ${scheduled ? "peach" : "lavender"}`}>
      {nextBoard ? "다음 판부터" : scheduled ? "내일 변경 예정" : "내일 0시부터"}</span></div>
    <p>{description}</p>
    {currentText && <p className="operation-current">오늘 · {currentText}</p>}
    <fieldset className="admin-fieldset" disabled={disabled || saving || !!stale}>
      {children(value, change)}
      <div className="operation-tools">
        <button type="button" onClick={() => change(defaultOperation(target))}>기본값 불러오기</button>
        {scheduled && <button type="button" onClick={() => change(current)}>오늘 설정으로 되돌리기</button>}
      </div>
    </fieldset>
    {stale && <button type="button" className="text-button" onClick={() => { setEdit(null); setError(""); }}>최신 설정 불러오기</button>}
    {problem && <p className="admin-form-error" role="alert">{problem}</p>}
    {notice && <p className="admin-form-success" role="status">{notice}</p>}
    <button type="submit" className="admin-save primary-button" disabled={saving || disabled || !changed || !!stale || "error" in checked}>
      {saving ? "저장 중…" : cancel ? "내일 변경 취소" : `${title} 저장`}
    </button>
  </form>;
}

function Amount({ label, value, max, unit, onChange, min = 0 }: {
  label: string; value: number; max: number; unit: string; onChange: (next: number) => void; min?: number;
}) {
  return <label className="operation-amount"><span>{label}</span><span>
    <input type="number" aria-label={label} inputMode="numeric" min={min} max={max} step={1} required
      value={Number.isFinite(value) ? value : ""} onFocus={event => event.currentTarget.select()}
      onChange={event => onChange(event.currentTarget.valueAsNumber)} />
    <small>{unit}</small>
  </span></label>;
}
function Pick({ label, value, min, max, unit, step = 1, onChange }: {
  label: string; value: number; min: number; max: number; unit: string; step?: number; onChange: (next: number) => void;
}) {
  return <label className="operation-select"><span>{label}</span>
    <select aria-label={label} value={value} onChange={event => onChange(Number(event.currentTarget.value))}>
      {Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => i * step + min).map(n =>
        <option key={n} value={n}>{unit === "시" ? hour(n) : n + unit}</option>)}
    </select>
  </label>;
}

function PrizeRows({ value, change }: { value: KujiOperation; change: (patch: Partial<KujiOperation>) => void }) {
  const [expanded, setExpanded] = useState("A");
  return <>
    <div className="operation-prizes">
      {value.grades.map(tier => {
        const open = tier.grade === expanded;
        const count = KUJI_RULES.grades.find(row => row.grade === tier.grade)!.count;
        return <div key={tier.grade} className={open ? "is-active" : ""}>
          <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? "" : tier.grade)}>
            <b>{tier.grade}</b><span>{count}장</span><strong>{prizeSummary(tier)}</strong><span aria-hidden="true">{open ? "−" : "+"}</span>
          </button>
          {open && <div className="operation-fields">{REWARD_KEYS.map(key =>
            <Amount key={key} label={`${tier.grade}등급 ${rewards[key]}`} value={tier[key]} max={KUJI_MAX[key]}
              unit={key === "score" ? "점" : key === "gold" ? "G" : "장"} onChange={next =>
                change({ grades: value.grades.map(row => row === tier ? { ...tier, [key]: next } : row) })} />
          )}</div>}
        </div>;
      })}
    </div>
    <Amount label="마지막 한 장 추가 골드" value={value.lastOneGold} max={KUJI_MAX.gold} unit="G"
      onChange={lastOneGold => change({ lastOneGold })} />
  </>;
}

export function OperationPanel(props: Props) {
  const { target, state: { operations } } = props;
  if (target === "kuji") return <Editor {...props} target={target} title="쿠지 보상"
    description="등급을 눌러 한 장당 보상을 바꿔요. 0은 지급하지 않아요. 판매 중인 판은 끝까지 기존 보상을 유지해요.">
    {(value, change) => <PrizeRows value={value} change={change} />}
  </Editor>;
  if (target === "dailyFree") return <Editor {...props} target={target} title="무료 지급량"
    currentText={freeSummary(operations.dailyFree.current)} description="매일 자정에 한 사람에게 주는 무료 횟수예요. 0으로 설정하면 무료 지급을 쉬어요. 별명 태그는 하루 최대 5번이에요.">
    {(value, change) => <div className="operation-fields">{FREE_KEYS.map(key =>
      <Amount key={key} label={products[key]} value={value[key]} unit="회" max={FREE_MAX[key]} onChange={n => change({ [key]: n })} />
    )}</div>}
  </Editor>;
  if (target === "vault") return <Editor {...props} target={target} title="금고 운영 시간"
    currentText={vaultSummary(operations.vault.current)}
    description="한국 시간으로 첫 시각부터 마지막 시각 사이의 정각에 무작위로 열려요. 마지막 금고는 밤 11시 50분까지 닫혀야 해요.">
    {(value, change) => <div className="operation-fields">
      <Pick label="첫 시작 가능 시각" unit="시" min={0} max={23} value={value.firstHour} onChange={firstHour => change({ firstHour })} />
      <Pick label="마지막 시작 가능 시각" unit="시" min={0} max={23} value={value.lastHour} onChange={lastHour => change({ lastHour })} />
      <Pick label="하루 개방 횟수" unit="회" min={1} max={24} value={value.rounds} onChange={rounds => change({ rounds })} />
      <Pick label="한 번에 여는 시간" unit="분" min={10} max={180} step={10} value={value.durationMinutes} onChange={durationMinutes => change({ durationMinutes })} />
      <Pick label="시작 사이 최소 간격" unit="시간" min={1} max={24} value={value.gapHours} onChange={gapHours => change({ gapHours })} />
    </div>}
  </Editor>;
  const coin = target === "claw";
  return <Editor {...props} target={target} title={coin ? "코인 충전 시간" : "도전 시간"}
    currentText={soloSummary(operations[target].current)}
    description={`한국 시간 기준 매일 첫 시각부터 밤 12시 전까지 반복해요. ${coin ? `무료 코인을 ${CLAW_RULES.freeCoins}개로 채워요.` : "시각마다 새 기회가 한 번 생겨요."}`}>
    {(value, change) => <><div className="operation-fields">
      <Pick label={coin ? "첫 코인 충전" : "첫 도전 시각"} unit="시" min={0} max={23} value={value.startHour} onChange={startHour => change({ startHour })} />
      <Pick label={coin ? "충전 간격" : "도전 간격"} unit="시간" min={1} max={24} value={value.intervalHours} onChange={intervalHours => change({ intervalHours })} />
    </div><div className="operation-hours" aria-live="polite"><strong>하루 {soloHourList(value).length}회</strong>
      {soloHourList(value).map(h => <span key={h}>{hour(h)}</span>)}</div></>}
  </Editor>;
}
