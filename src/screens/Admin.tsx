import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../api";
import { NOTIFICATION_RULES } from "../../shared/notifications";
import { PREDICTION_IDS } from "../../shared/balance";
import { ADMIN_LIMITS, type AdminBingoConfig, type AdminChange, type AdminClawConfig, type AdminGameSettings, type AdminState, type PredictionRules } from "../../shared/admin";
import { SWITCH_GAMES, SWITCH_SHOP, isSwitchGame, isSwitchId, switchGameName, type GameSwitches, type SwitchId } from "../../shared/game-switches";
import { scoreThresholdLabel, validatePredictionRules } from "../../shared/game-settings";
import type { GameId } from "../../shared/types";
import { SectionTitle, Segmented, art, artSrc, honorific, useDisplayNameLookup } from "../components/UI";
import { SettingRow } from "../components/SettingSheet";
import { formatDateTime, formatTime, formatTimeSeconds } from "../format";
import { chipStyle, gameRows, useSoloRows, type ChipKind, type GameRow } from "./GameLists";
import type { HomeData } from "./Home";
import { DEFAULT_BINGO_ITEM_COUNT, bingoHandLimit } from "../../shared/bingo-plus";
import { isOperationTarget, isSoloTarget } from "../../shared/operation-settings";
import { OperationPanel, operationChanges, operationLabel, operationToggle, type SaveOperation } from "./AdminOperations";
import "../admin.css";

type Go = (path: string) => void;
/** What the operator's tools on each tab save through. Every save answers with the whole operating state. */
export interface AdminActions {
  onSaveGame: (id: GameId, rules: PredictionRules, effectiveFrom: string) => Promise<void>;
  onSaveClaw: (config: AdminClawConfig) => Promise<void>;
  onSaveOperation: SaveOperation;
  onSaveBingo: (config: AdminBingoConfig, previous: AdminBingoConfig) => Promise<void>;
  onSaveSwitch: (id: SwitchId, enabled: boolean) => Promise<void>;
  /** reason null removes the holiday. */
  onSaveHoliday: (date: string, reason: string | null) => Promise<void>;
  onSetStockAi: (setting: { enabled?: boolean; provider?: "anthropic" | "openai" }) => Promise<void>;
  onHideStockNews: (id: string, hidden: boolean) => Promise<void>;
}
type Props = AdminActions;
interface Loaded {
  state: AdminState | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
  preview?: boolean;
}
const names: Record<GameId, string> = { wake: "기상시간", commute: "출근시간", offwork: "퇴근시간", luck: "행운 점수" };
const copyRules = (rules: PredictionRules): PredictionRules => ({ ...rules, scoreTable: rules.scoreTable.map(tier => ({ ...tier })) });
const numericValue = (value: number) => Number.isFinite(value) ? value : "";
const explain = (error: unknown) => error instanceof Error ? error.message : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
const shortDate = (value: string) => `${Number(value.slice(5, 7))}월 ${Number(value.slice(8, 10))}일`;
const units = ["시", "분", "초"] as const;
function timeParts(seconds: number): string[] {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value));
}
function parseDuration(parts: string[]): number {
  if (!parts.every(value => /^\d+$/.test(value))) return NaN;
  const [hours, minutes, seconds] = parts.map(Number);
  if (minutes > 59 || seconds > 59) return NaN;
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isSafeInteger(total) ? total : NaN;
}

/** Duration hours may exceed 23; only wall-clock deadlines use a 24-hour range. */
function DurationInput({ value, onChange, label, disabled }: { value: number; onChange: (value: number) => void; label: string; disabled: boolean }) {
  const [parts, setParts] = useState(() => timeParts(Number.isFinite(value) ? value : 0));
  useEffect(() => {
    if (Number.isFinite(value) && parseDuration(parts) !== value) setParts(timeParts(value));
  }, [value]);
  return <div className="admin-time-input" role="group" aria-label={label}>
    {units.map((unit, index) => <label key={unit}>
      <input type="number" inputMode="numeric" min="0" max={index ? 59 : undefined} step="1" value={parts[index]} disabled={disabled}
        aria-label={`${label} ${unit}`} onFocus={event => event.currentTarget.select()} onChange={event => {
          const next = [...parts]; next[index] = event.target.value; setParts(next); onChange(parseDuration(next));
        }} />
      <span aria-hidden="true">{unit}</span>
    </label>)}
  </div>;
}
function ClockInput({ value, onChange, label, disabled }: { value: string; onChange: (value: string) => void; label: string; disabled: boolean }) {
  const parts = value.split(":");
  return <div className="admin-time-input admin-clock-input" role="group" aria-label={label}>
    {units.map((unit, index) => <label key={unit}>
      <input type="number" inputMode="numeric" min="0" max={index ? 59 : 23} step="1" value={parts[index] ?? ""} disabled={disabled}
        aria-label={`${label} ${unit}`} onFocus={event => event.currentTarget.select()} onChange={event => {
          const next = [...parts]; next[index] = event.target.value; onChange(next.join(":"));
        }} onBlur={event => {
          if (!/^\d{1,2}$/.test(event.target.value)) return;
          const next = [...parts]; next[index] = event.target.value.padStart(2, "0"); onChange(next.join(":"));
        }} />
      <span aria-hidden="true">{unit}</span>
    </label>)}
  </div>;
}

function PredictionForm({ game, today, tomorrow, disabled, onSave }: {
  game: AdminGameSettings; today: string; tomorrow: string; disabled: boolean;
  onSave: Props["onSaveGame"];
}) {
  const [effectiveFrom, setEffectiveFrom] = useState(tomorrow);
  const [rules, setRules] = useState(() => copyRules(game.scheduledRules ?? game.rules));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const dirty = useRef(false);
  const pending = useRef(false);
  const day = useRef(today);
  const formId = useId();
  const source = effectiveFrom === today ? game.rules : game.scheduledRules ?? game.rules;
  const sourceKey = JSON.stringify(source);
  useEffect(() => {
    const changedDay = day.current !== today;
    if (changedDay) { day.current = today; dirty.current = false; setEffectiveFrom(tomorrow); setMessage(""); setError(""); }
    if (!dirty.current) setRules(copyRules(changedDay ? game.scheduledRules ?? game.rules : source));
  }, [sourceKey, today, tomorrow]);
  const blocked = disabled || saving;
  function change(next: PredictionRules) { dirty.current = true; setRules(next); setError(""); setMessage(""); }
  function changeTier(index: number, update: Partial<PredictionRules["scoreTable"][number]>) {
    change({ ...rules, scoreTable: rules.scoreTable.map((tier, at) => at === index ? { ...tier, ...update } : tier) });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const deadline = rules.deadline.split(":").map(part => /^\d{1,2}$/.test(part) ? part.padStart(2, "0") : part).join(":");
    const validated = validatePredictionRules(game.id, { ...rules, deadline });
    if ("error" in validated) { setError(validated.error); setMessage(""); return; }
    if (effectiveFrom === today && !game.canApplyToday) {
      setError(game.activityReason ?? "오늘은 이미 예측이나 정답이 있어요. 내일부터 적용해 주세요."); return;
    }
    pending.current = true; setSaving(true); setError(""); setMessage("");
    try {
      await onSave(game.id, validated.rules, effectiveFrom);
      dirty.current = false; setRules(copyRules(validated.rules));
      setMessage(effectiveFrom === today ? "오늘 판에 적용했어요." : `${shortDate(effectiveFrom)} 00시 00분부터 적용하도록 저장했어요.`);
    } catch (cause) { setError(explain(cause)); }
    finally { pending.current = false; setSaving(false); }
  }
  return <form className="admin-game-form" onSubmit={save} aria-label={`${names[game.id]} 설정`} aria-busy={saving} noValidate>
    <p className="admin-form-note">{game.scheduledRules ? "내일 예약된 설정을 먼저 보여 드려요. 적용 날짜와 값을 확인해 주세요." : "오늘의 설정을 바탕으로 편집해요."}</p>
    <label className="admin-enabled">
      <span><strong>게임 운영</strong><small>{rules.enabled ? "예측과 정답을 받을 수 있어요" : "선택한 날짜부터 이 게임을 쉬어요"}</small></span>
      <input type="checkbox" role="switch" aria-label={`${names[game.id]} 게임 운영`} checked={rules.enabled} disabled={blocked} onChange={event => change({ ...rules, enabled: event.target.checked })} />
    </label>
    <fieldset className="admin-fieldset" disabled={blocked}>
      <legend>배점표</legend>
      <p className="admin-form-note">기준은 작은 순서로, 점수는 같거나 줄어들게 입력해 주세요.</p>
      <div className="admin-score-head" aria-hidden="true"><span>차이 기준</span><span>점수</span><span /></div>
      <div className="admin-score-rows">
        {rules.scoreTable.map((tier, index) => <div className="admin-score-tier" key={index}>
          <div className="admin-score-row">
            {game.id === "luck" ? <label className="admin-luck-threshold"><input type="number" inputMode="numeric" min="0" step="1" value={numericValue(tier.maxDifference)} aria-label={`${names[game.id]} 배점표 ${index + 1}행 차이 기준`} onChange={event => changeTier(index, { maxDifference: event.target.valueAsNumber })} /><span>점 차이</span></label>
              : <DurationInput value={tier.maxDifference} label={`${names[game.id]} 배점표 ${index + 1}행 차이 기준`} disabled={blocked} onChange={maxDifference => changeTier(index, { maxDifference })} />}
            <label className="admin-tier-points"><input type="number" inputMode="numeric" min={ADMIN_LIMITS.points[0]} max={ADMIN_LIMITS.points[1]} step="1" value={numericValue(tier.points)} aria-label={`${names[game.id]} 배점표 ${index + 1}행 점수`} onChange={event => changeTier(index, { points: event.target.valueAsNumber })} /><span className="sr-only">점</span></label>
            <button className="admin-delete-tier" type="button" aria-label={`${names[game.id]} 배점표 ${index + 1}행 삭제`} disabled={rules.scoreTable.length <= ADMIN_LIMITS.scoreRows[0]} onClick={() => change({ ...rules, scoreTable: rules.scoreTable.filter((_, at) => at !== index) })}>×</button>
          </div>
          <p className="admin-tier-preview">{Number.isSafeInteger(tier.maxDifference) && tier.maxDifference >= 0 && Number.isInteger(tier.points) ? `${scoreThresholdLabel(game.id, tier.maxDifference)} → ${tier.points}점` : "기준과 점수를 입력해 주세요"}</p>
        </div>)}
      </div>
      <button className="admin-add-tier" type="button" disabled={rules.scoreTable.length >= ADMIN_LIMITS.scoreRows[1]} onClick={() => {
        const last = rules.scoreTable.at(-1);
        change({ ...rules, scoreTable: [...rules.scoreTable, { maxDifference: last && Number.isFinite(last.maxDifference) ? last.maxDifference + 1 : 0, points: last && Number.isFinite(last.points) ? last.points : 0 }] });
      }}>+ 배점 행 추가 <span>{rules.scoreTable.length}/{ADMIN_LIMITS.scoreRows[1]}</span></button>
      <p className="admin-form-note">표에 없는 더 큰 차이는 0점이에요.</p>
    </fieldset>
    <fieldset className="admin-fieldset" disabled={blocked}>
      <legend>골드 보상</legend>
      <div className="admin-gold-fields">
        <label><span>참여 골드</span><div><input type="number" inputMode="numeric" min={ADMIN_LIMITS.participationGold[0]} max={ADMIN_LIMITS.participationGold[1]} step="1" value={numericValue(rules.participationGold)} aria-label={`${names[game.id]} 참여 골드`} onChange={event => change({ ...rules, participationGold: event.target.valueAsNumber })} /><span>G</span></div><small>0~{ADMIN_LIMITS.participationGold[1].toLocaleString()}G</small></label>
        <label><span>1등 골드</span><div><input type="number" inputMode="numeric" min={ADMIN_LIMITS.firstGold[0]} max={ADMIN_LIMITS.firstGold[1]} step="1" value={numericValue(rules.firstGold)} aria-label={`${names[game.id]} 1등 골드`} onChange={event => change({ ...rules, firstGold: event.target.valueAsNumber })} /><span>G</span></div><small>0~{ADMIN_LIMITS.firstGold[1].toLocaleString()}G</small></label>
      </div>
    </fieldset>
    <fieldset className="admin-fieldset" disabled={blocked}>
      <legend>예측 마감 시각</legend>
      {game.id === "wake" || game.id === "commute" ? <p className="admin-fixed-deadline">{formatTime(rules.deadline)}<span>{names[game.id]} 마감은 고정이에요</span></p>
        : <><ClockInput value={rules.deadline} onChange={deadline => change({ ...rules, deadline })} label={`${names[game.id]} 예측 마감`} disabled={blocked} /><p className="admin-form-note">{rules.revealTime ? `${formatTime(rules.revealTime)} 자동 공개 전이어야 해요.` : "한국 시간 기준으로 적용돼요."}</p></>}
    </fieldset>
    <fieldset className="admin-fieldset admin-effective-date" disabled={blocked}>
      <legend>적용 시점</legend>
      <label><input type="radio" name={formId} value={tomorrow} checked={effectiveFrom === tomorrow} onChange={() => { setEffectiveFrom(tomorrow); setError(""); setMessage(""); }} /><span><strong>내일부터 적용</strong><small>{shortDate(tomorrow)} 00시 00분 · 기본</small></span></label>
      <label className={!game.canApplyToday ? "is-unavailable" : undefined}><input type="radio" name={formId} value={today} checked={effectiveFrom === today} disabled={!game.canApplyToday} aria-describedby={`${formId}-today-reason`} onChange={() => { setEffectiveFrom(today); setError(""); setMessage(""); }} /><span><strong>오늘부터 적용</strong><small>{shortDate(today)}의 아직 시작하지 않은 판</small></span></label>
      <p className="admin-form-note" id={`${formId}-today-reason`}>{game.canApplyToday ? "오늘 예측도 정답도 없을 때만 선택할 수 있어요. 저장할 때 다시 확인해요." : game.activityReason ?? "오늘 이미 예측이나 정답이 있어 오늘 설정은 바꿀 수 없어요."}</p>
    </fieldset>
    {error && <p className="admin-form-error" role="alert">{error}</p>}
    {message && <p className="admin-form-success" role="status">{message}</p>}
    <button className="primary-button admin-save" type="submit" disabled={blocked}>{saving ? "저장 중…" : `${names[game.id]} 설정 저장`}</button>
  </form>;
}

/** On/off switches save the moment they are flipped, one at a time. */
function useSwitches(switches: GameSwitches | undefined, onSave: Props["onSaveSwitch"]) {
  const [saving, setSaving] = useState<SwitchId | null>(null);
  const [failed, setFailed] = useState<{ id: SwitchId; message: string } | null>(null);
  const pending = useRef(false);
  async function flip(id: SwitchId) {
    if (pending.current || !switches) return;
    pending.current = true; setSaving(id); setFailed(null);
    try { await onSave(id, !switches[id]); }
    catch (cause) { setFailed({ id, message: explain(cause) }); }
    finally { pending.current = false; setSaving(null); }
  }
  return { switches, saving, failed, flip };
}
type SwitchControl = ReturnType<typeof useSwitches>;
function SwitchButton({ id, control, disabled, shop = false }: { id: SwitchId; control: SwitchControl; disabled: boolean; shop?: boolean }) {
  if (!control.switches) return null;
  const on = control.switches[id];
  return <button className="admin-switch" type="button" role="switch" aria-checked={on} aria-label={`${switchGameName(id)} ${shop ? "판매" : "운영"}`}
    disabled={disabled || control.saving !== null} onClick={() => void control.flip(id)}>
    <i aria-hidden="true" /><b>{control.saving === id ? "저장 중…" : shop ? on ? "판매 중" : "쉬는 중" : on ? "켜짐" : "꺼짐"}</b>
  </button>;
}

interface RowInfo extends Pick<GameRow, "name" | "icon" | "image" | "sub"> {
  /** Where the game opens; a row without one cannot be opened. */
  path?: string;
  chip?: ChipKind;
  /** A drawing of its own instead of a picture. */
  art?: ReactNode;
}
/** One game on the operator's list: open it, switch it, and (where it has any) change its settings underneath. */
function AdminRow({ row, label = row.name, go, side, extra, error, summary, children }: {
  row: RowInfo; go: Go; side?: ReactNode; extra?: ReactNode; error?: string; summary?: string; children?: ReactNode;
  /** The short name its settings are known by, when the row's title is longer. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const body = <>
    <span className="game-row-icon" style={{ background: row.image?.tint ?? art[row.icon].tint }}>
      {row.art ?? <img className={row.image?.fullBleed ? "character full-bleed" : "character"} src={row.image?.src ?? artSrc(row.icon)} alt=""
        onError={event => { const fallback = artSrc(row.icon); if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback; }} />}
    </span>
    <span className="game-row-text"><strong>{row.name}</strong><small>{row.sub}</small></span>
  </>;
  return <section className="card admin-row" aria-label={`${label} 운영 설정`}>
    <div className="admin-row-main">
      {row.path ? <button className="admin-row-open" type="button" onClick={() => go(row.path!)}>{body}</button> : <div className="admin-row-open">{body}</div>}
      {side && <div className="admin-row-side">{side}</div>}
    </div>
    {error && <p className="admin-form-error admin-row-error" role="alert">{error}</p>}
    {extra}
    {children && <>
      <button className="admin-card-toggle" type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>
        <span>{summary}</span><span className="admin-card-chevron" aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      <div id={panel} hidden={!open}>{children}</div>
    </>}
  </section>;
}
function Chip({ kind }: { kind: ChipKind }) {
  const [label, background, color] = chipStyle(kind);
  return <span className="chip" style={{ background, color }}>{label}</span>;
}

const clawExplanation = "플레이어마다 뽑은 횟수를 세어, 정한 횟수째 판에 강집게(100%)가 나와요. 강집게가 나오거나 캐릭터를 뽑으면 처음부터 다시 세요. 나머지 판은 약집게 힘으로 잡고, 매 판 ±10% 흔들려요. 결과는 이 힘으로 돌린 물리 시뮬레이션이 정해요. 1로 두면 항상 강집게예요. 이 설정은 플레이어에게 보이지 않아요.";
function ClawPanel({ config, disabled, onSave, onPlay }: { config: AdminClawConfig; disabled: boolean; onSave: Props["onSaveClaw"]; onPlay: () => void }) {
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const dirty = useRef(false); const pending = useRef(false);
  useEffect(() => { if (!dirty.current) setDraft(config); }, [config.payoutEvery, config.weakPickup, config.weakCarry]);
  function change(next: AdminClawConfig) { dirty.current = true; setDraft(next); setError(""); setMessage(""); }
  async function save(event: FormEvent) {
    event.preventDefault(); if (pending.current) return;
    pending.current = true; setSaving(true); setError(""); setMessage("");
    try { await onSave(draft); dirty.current = false; setMessage("저장했어요. 다음 플레이부터 적용돼요."); }
    catch (cause) { setError(explain(cause)); }
    finally { pending.current = false; setSaving(false); }
  }
  return <>
    <form className="admin-claw-form" aria-label="캐릭터 뽑기 집게 힘 설정" onSubmit={save} aria-busy={saving}>
      <p className="admin-claw-explanation">{clawExplanation}</p>
      <fieldset className="admin-fieldset" disabled={disabled || saving}>
        <legend className="sr-only">집게 힘</legend>
        <label className="admin-range"><span>강집게 주기 <output>{draft.payoutEvery}판마다</output></span><input type="range" min={ADMIN_LIMITS.payoutEvery[0]} max={ADMIN_LIMITS.payoutEvery[1]} step="1" value={draft.payoutEvery} aria-label="강집게 주기" onChange={event => change({ ...draft, payoutEvery: Number(event.target.value) })} /><small>{ADMIN_LIMITS.payoutEvery[0]}판마다 <span>{ADMIN_LIMITS.payoutEvery[1]}판마다</span></small></label>
        <label className="admin-range"><span>약집게 들어 올리는 힘 <output>{Math.round(draft.weakPickup * 100)}%</output></span><input type="range" min={ADMIN_LIMITS.weakPowerPercent[0]} max={ADMIN_LIMITS.weakPowerPercent[1]} step="1" value={Math.round(draft.weakPickup * 100)} aria-label="약집게 들어 올리는 힘" onChange={event => change({ ...draft, weakPickup: Number(event.target.value) / 100 })} /><small>{ADMIN_LIMITS.weakPowerPercent[0]}% <span>{ADMIN_LIMITS.weakPowerPercent[1]}%</span></small></label>
        <label className="admin-range"><span>약집게 옮기는 힘 <output>{Math.round(draft.weakCarry * 100)}%</output></span><input type="range" min={ADMIN_LIMITS.weakPowerPercent[0]} max={ADMIN_LIMITS.weakPowerPercent[1]} step="1" value={Math.round(draft.weakCarry * 100)} aria-label="약집게 옮기는 힘" onChange={event => change({ ...draft, weakCarry: Number(event.target.value) / 100 })} /><small>{ADMIN_LIMITS.weakPowerPercent[0]}% <span>{ADMIN_LIMITS.weakPowerPercent[1]}%</span></small></label>
      </fieldset>
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      {message && <p className="admin-form-success" role="status">{message}</p>}
      <button className="primary-button admin-save" type="submit" disabled={disabled || saving}>{saving ? "저장 중…" : "집게 힘 저장"}</button>
    </form>
    <div className="admin-claw-play"><p>운영자 기계는 횟수 제한이 없어요.<br />골드와 점수 보상은 없어요.</p><button className="secondary-button" type="button" onClick={onPlay}>운영자 기계 플레이</button></div>
  </>;
}

const bingoExplanation = "리더가 빙고를 열 때 AI가 만들거나 리더가 직접 적는 단어 수예요. 그중 25개를 무작위로 뽑아 판을 채워요. 단어가 많을수록 서로 겹치는 단어가 줄어요.";
function BingoPanel({ config, disabled, onSave }: { config: AdminBingoConfig; disabled: boolean; onSave: Props["onSaveBingo"] }) {
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [previous, setPrevious] = useState<AdminBingoConfig | null>(null); const pending = useRef(false);
  const [minimum, maximum] = ADMIN_LIMITS.bingoWords;
  const itemCount = draft.itemCount ?? DEFAULT_BINGO_ITEM_COUNT;
  const stale = !saving && previous && (previous.wordCount !== config.wordCount || previous.itemCount !== config.itemCount);
  useEffect(() => { if (!previous) setDraft(config); }, [config.wordCount, config.itemCount, previous]);
  function change(next: AdminBingoConfig) { setPrevious(previous ?? config); setDraft(next); setError(""); setMessage(""); }
  async function save(event: FormEvent) {
    event.preventDefault(); if (pending.current || stale || !previous) return;
    pending.current = true; setSaving(true); setError(""); setMessage("");
    try { await onSave(draft, previous); setPrevious(null); setMessage("저장했어요. 다음에 여는 빙고부터 적용돼요."); }
    catch (cause) { setError(explain(cause)); }
    finally { pending.current = false; setSaving(false); }
  }
  return <form className="admin-claw-form" aria-label="빙고 단어와 아이템 설정" onSubmit={save} aria-busy={saving}>
    <fieldset className="admin-fieldset" disabled={disabled || saving || !!stale}>
      <legend className="sr-only">빙고 설정</legend>
      <p className="admin-claw-explanation">다음에 여는 판부터 적용해요. 진행 중인 판은 그대로예요.</p>
      <label className="admin-range"><span>시작 아이템 <output>{itemCount}개</output></span>
        <input type="range" min={ADMIN_LIMITS.bingoItems[0]} max={ADMIN_LIMITS.bingoItems[1]} step="1" value={itemCount} aria-label="빙고 시작 아이템 개수"
          onChange={event => change({ ...draft, itemCount: Number(event.target.value) })} />
        <small>0개 · 아이템 없이 <span>8개 · 모두 지급</span></small>
        <span className="bingo-item-caption" aria-live="polite">{itemCount === 0 ? "아이템과 줄 완성 보상 없이 진행해요."
          : itemCount === 8 ? "8종을 모두 받아요. 따로 고를 필요가 없어요."
          : `각자 8종 중 ${itemCount}개를 골라요. 최대 ${bingoHandLimit(itemCount)}개까지 보유할 수 있어요.`}</span>
      </label>
      <p className="admin-claw-explanation">{bingoExplanation}</p>
      <label className="admin-range"><span>단어 생성 개수 <output>{draft.wordCount}개</output></span><input type="range" min={minimum} max={maximum} step="1" value={draft.wordCount} aria-label="빙고 단어 생성 개수" onChange={event => change({ ...draft, wordCount: Number(event.target.value) })} /><small>{minimum}개 <span>{maximum}개</span></small></label>
    </fieldset>
    {stale ? <>
      <p className="admin-form-error" role="alert">다른 곳에서 빙고 설정을 바꿨어요. 최신 값을 확인한 뒤 다시 수정해 주세요.</p>
      <button type="button" className="text-button" onClick={() => { setPrevious(null); setError(""); }}>최신 설정 불러오기</button>
    </> : error && <p className="admin-form-error" role="alert">{error}</p>}
    {message && <p className="admin-form-success" role="status">{message}</p>}
    <button className="primary-button admin-save" type="submit" disabled={disabled || saving || !!stale || !previous}>{saving ? "저장 중…" : "빙고 설정 저장"}</button>
  </form>;
}

function record(value: unknown): Record<string, unknown> { return value !== null && typeof value === "object" ? value as Record<string, unknown> : {}; }
function gameForTarget(target: string): GameId | null {
  return PREDICTION_IDS.find(id => target === id || target === `game:${id}` || target === `game/${id}`) ?? null;
}
const switchOf = (target: string) => { const id = target.startsWith("switch:") ? target.slice(7) : null; return isSwitchId(id) ? id : null; };
function changeSummary(change: AdminChange): string[] {
  const before = record(change.before); const after = record(change.after); const game = gameForTarget(change.target);
  const rows: string[] = [];
  const add = (key: string, name: string, format: (value: unknown) => string = value => String(value ?? "—")) => {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) rows.push(`${name} ${format(before[key])} → ${format(after[key])}`);
  };
  if (game) {
    add("enabled", "운영", value => value === true ? "켜짐" : value === false ? "쉬어요" : "—");
    add("participationGold", "참여", value => `${value ?? "—"}G`); add("firstGold", "1등", value => `${value ?? "—"}G`); add("deadline", "마감", value => typeof value === "string" ? formatTimeSeconds(value) : "—");
    add("scoreTable", "배점표", value => Array.isArray(value) ? value.map(tier => {
      const row = record(tier); return `${scoreThresholdLabel(game, Number(row.maxDifference))} ${row.points}점`;
    }).join(" · ") : "—");
  } else if (change.target === "claw") {
    add("payoutEvery", "강집게 주기", value => `${value ?? "—"}판`);
    const power = (value: unknown) => typeof value === "number" ? `${Math.round(value * 100)}%` : "—";
    add("weakPickup", "들어 올리는 힘", power); add("weakCarry", "옮기는 힘", power);
  } else if (change.target === "bingo") {
    add("wordCount", "단어 생성 개수", value => `${value ?? "—"}개`);
    add("itemCount", "시작 아이템", value => `${value ?? DEFAULT_BINGO_ITEM_COUNT}개`);
  } else if (change.target.startsWith("operation:")) {
    return operationChanges(change.target.slice(10), change.before, change.after);
  } else if (change.target.startsWith("switch:")) {
    const id = switchOf(change.target);
    add("enabled", id && !isSwitchGame(id) ? "판매" : "운영", value => value === true ? "켜짐" : value === false ? "꺼짐" : "—");
  }
  return rows.length ? rows : ["적용 설정을 저장했어요."];
}
function Changes({ changes }: { changes: AdminChange[] }) {
  return <section className="admin-changes" aria-label="최근 변경 기록"><h2>최근 변경 기록</h2>
    {changes.length ? <ol>{changes.map(change => {
      const game = gameForTarget(change.target); const summary = changeSummary(change); const id = switchOf(change.target);
      const target = change.target.startsWith("operation:") ? change.target.slice(10) : "";
      return <li className="card" key={change.id}>
        <div className="admin-change-heading"><strong>{game ? names[game] : change.target === "claw" ? "캐릭터 뽑기" : change.target === "bingo" ? "빙고 플러스" : id ? switchGameName(id) : target ? operationLabel(target) : change.target}</strong><time dateTime={change.createdAt}>{formatDateTime(change.createdAt)}</time></div>
        <p className="admin-change-by">{honorific(change.adminName)} · {change.effectiveFrom.length === 10 ? `${shortDate(change.effectiveFrom)}부터 적용` : change.target.startsWith("switch:") ? "바로 적용" : target === "kuji" || change.target === "bingo" ? "다음 판부터 적용" : "다음 플레이부터 적용"}</p>
        <ul>{summary.map((line, index) => <li key={index}>{line}</li>)}</ul>
      </li>;
    })}</ol> : <div className="card admin-empty">아직 변경 기록이 없어요.</div>}
  </section>;
}

/** Temporary market holidays (elections, temporary public holidays). Upcoming
 * news and price events are never shown here (docs/plan-stock.md §1-2). */
function MarketHolidayPanel({ state, disabled, onSave }: { state: AdminState; disabled: boolean; onSave: Props["onSaveHoliday"] }) {
  const [date, setDate] = useState(state.tomorrow);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function run(action: () => Promise<void>, done: string) {
    if (saving) return;
    setSaving(true); setError(""); setMessage("");
    try { await action(); setMessage(done); } catch (cause) { setError(explain(cause)); } finally { setSaving(false); }
  }
  return <div className="admin-panel" role="group" aria-label="주식 시장 임시 휴장일">
    <h3>임시 휴장일 <small>주말·공휴일 말고 쉬는 날</small></h3>
    {state.marketHolidays.length > 0 && <ul className="admin-holiday-list">
      {state.marketHolidays.map(holiday => <li key={holiday.date}><span>{shortDate(holiday.date)} · {holiday.reason}</span>
        <button className="text-button" type="button" disabled={disabled || saving} onClick={() => void run(() => onSave(holiday.date, null), "휴장일을 지웠어요.")}>지우기</button></li>)}
    </ul>}
    <form className="admin-holiday-form" aria-label="휴장일 추가" onSubmit={(event: FormEvent) => { event.preventDefault(); void run(async () => { await onSave(date, reason.trim()); setReason(""); }, "휴장일을 추가했어요."); }}>
      <fieldset className="admin-fieldset" disabled={disabled || saving}>
        <label className="admin-field"><span>날짜</span><input type="date" required min={state.today} value={date} onChange={event => setDate(event.target.value)} /></label>
        <label className="admin-field"><span>이유</span><input type="text" required maxLength={20} placeholder="예: 선거일" value={reason} onChange={event => setReason(event.target.value)} /></label>
      </fieldset>
      <p className="admin-claw-explanation">이미 장이 열린 날(오늘 9시 이후)은 바꿀 수 없어요.</p>
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      {message && <p className="admin-form-success" role="status">{message}</p>}
      <button className="primary-button admin-save" type="submit" disabled={disabled || saving || !reason.trim()}>{saving ? "저장 중…" : "휴장일 추가"}</button>
    </form>
  </div>;
}

const engineName = { openai: "OpenAI", anthropic: "Claude" } as const;
const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
const aiStatus = (ai: AdminState["stock"]["ai"]) => !ai.enabled ? "AI 뉴스 꺼짐" : !ai.keyConfigured ? `${engineName[ai.provider]} 키 없음 · 템플릿` : `${engineName[ai.provider]} 사용 중`;
/** AI news switch, spend, and hiding already-published articles (§8-6). */
function StockNewsPanel({ state, disabled, onSetAi, onHide }: { state: AdminState; disabled: boolean; onSetAi: Props["onSetStockAi"]; onHide: Props["onHideStockNews"] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { ai, news } = state.stock;
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (cause) { setError(explain(cause)); } finally { setBusy(false); }
  }
  return <div className="admin-panel" role="group" aria-label="주식 뉴스 운영">
    <h3>주식 뉴스 <small>{aiStatus(ai)}</small></h3>
    <dl className="admin-ai-usage">
      <div><dt>오늘</dt><dd>{ai.today.calls}회 · {dollars(ai.today.costMicroUsd)}</dd></div>
      <div><dt>이번 달</dt><dd>{ai.month.calls}회 · {dollars(ai.month.costMicroUsd)}</dd></div>
    </dl>
    <p className="admin-claw-explanation">빙고와 주식 뉴스의 합계예요. 사용량을 받지 못한 호출은 예상 최대 비용으로 계산해요.</p>
    <div className="admin-ai-engine">
      <Segmented mode="buttons" disabled={disabled || busy} label="AI 엔진" options={[{ value: "openai", label: "OpenAI" }, { value: "anthropic", label: "Claude" }]} value={ai.provider}
        onChange={provider => { if (!disabled && !busy && provider !== ai.provider) void run(() => onSetAi({ provider })); }} />
      <p>{(["openai", "anthropic"] as const).map(engine => `${engineName[engine]} 키 ${ai.keys[engine] ? "있음" : "없음"}`).join(" · ")}</p>
    </div>
    <p className="admin-claw-explanation">하루 $0.80에 닿으면 그날은 템플릿 뉴스만 써요. 고른 엔진의 키가 없으면 다른 엔진으로 넘어가지 않고 템플릿을 써요. 앞으로 나올 뉴스와 가격 사건은 운영자도 볼 수 없어요.</p>
    <button className="secondary-button" type="button" disabled={disabled || busy} onClick={() => void run(() => onSetAi({ enabled: !ai.enabled }))}>
      {ai.enabled ? "AI 뉴스 끄기" : "AI 뉴스 켜기"}
    </button>
    <ul className="admin-holiday-list admin-news-list" aria-label="공개된 뉴스">
      {news.map(item => <li key={item.id} className={item.hidden ? "hidden-news" : ""}>
        <span><small>{formatDateTime(item.publishAt).slice(6)} · {item.source === "ai" ? "AI" : "템플릿"}</small>{item.headline}</span>
        <button className="text-button" type="button" disabled={disabled || busy} onClick={() => void run(() => onHide(item.id, !item.hidden))}>{item.hidden ? "다시 보이기" : "숨기기"}</button>
      </li>)}
      {!news.length && <li><span>아직 공개된 뉴스가 없어요.</span></li>}
    </ul>
    {error && <p className="admin-form-error" role="alert">{error}</p>}
  </div>;
}

function LoadState({ state, error, onReload, preview }: Loaded) {
  return <>
    {preview && <p className="admin-preview-note">여기에서 바꾼 설정은 실제 게임에 반영되지 않아요.</p>}
    {error && <div className="card admin-load-error"><p role="alert">{error}</p><button className="secondary-button" type="button" onClick={onReload}>다시 불러오기</button></div>}
    {!state && !error && <p className="card admin-empty" role="status">운영 설정을 불러오는 중…</p>}
  </>;
}

/**
 * The operator's 게임 tab: the same games a player sees, one per line, each with
 * what the operator can do to it. Opening a row plays it the way the old list did.
 */
export function AdminGames({ view, go, mystery, state, loading, error, onReload, preview = false, ...actions }: Loaded & AdminActions & {
  view: HomeData; go: Go;
  /** Whether 예굼탐정단 is on the list (FEATURES.mystery). */
  mystery: boolean;
}) {
  const displayNameOf = useDisplayNameLookup();
  const today = gameRows(view, displayNameOf);
  const solo = useSoloRows({ claw: view.claw, freethrow: view.freethrow, santa: view.santa, subway: view.subway, arcade: view.arcade, mystery, gamesOff: view.gamesOff });
  const control = useSwitches(state?.switches, actions.onSaveSwitch);
  const idOf = (path: string | undefined) => path?.replace(/^\/(?:play|game)\//, "") ?? "";
  const listed = [...today.map(row => idOf(row.path)), ...solo.map(row => row.id)];
  const switchable = SWITCH_GAMES.filter(game => listed.includes(game.id));
  const off = state ? switchable.filter(game => !state.switches[game.id]).length + state.games.filter(game => !game.rules.enabled).length : 0;
  const scheduled = state ? state.games.filter(game => game.scheduledRules).length
    + Object.values(state.operations).filter(entry => entry.scheduled).length : 0;
  const stock = view.stock;
  const marketOpen = !!stock?.open;
  /** A switch for a game that has one, with the failure of its last flip under the row. */
  const switched = (id: string) => isSwitchGame(id) && state
    ? { side: <SwitchButton id={id} control={control} disabled={loading} />, error: control.failed?.id === id ? control.failed.message : undefined } : {};
  return <div className="screen-body stack admin-page">
    <div className="admin-summary" aria-label="운영 현황">
      <span className="pill lavender">{preview ? "운영 화면 미리보기" : "운영자 전용"}</span>
      {state && <>
        <span className="pill mint">운영 중 {switchable.length + state.games.length - off}</span>
        {off > 0 && <span className="pill muted">쉬는 중 {off}</span>}
        {scheduled > 0 && <span className="pill peach">내일 변경 {scheduled}</span>}
      </>}
    </div>
    <LoadState state={state} loading={loading} error={error} onReload={onReload} preview={preview} />
    <section className="admin-list" aria-label="오늘의 게임 운영">
      <SectionTitle title="오늘의 게임" right={state ? `${shortDate(state.today)} 기준` : undefined} />
      {today.map(row => {
        const id = idOf(row.path);
        const game = state?.games.find(item => item.id === id);
        if (game && state) return <AdminRow key={row.path} row={row} label={names[game.id]} go={go}
          side={<><Chip kind={row.chip} />{game.scheduledRules && <span className="pill lavender">내일 변경 예정</span>}</>}
          extra={game.id === "commute" && <SettingRow label="회사 위치 설정" onClick={() => go("/admin/commute-location")} />}
          summary={`규칙 · ${formatTime(game.rules.deadline)} 마감 · 참여 ${game.rules.participationGold}G`}>
          <PredictionForm game={game} today={state.today} tomorrow={state.tomorrow} disabled={loading} onSave={actions.onSaveGame} />
        </AdminRow>;
        return <AdminRow key={row.path} row={row} go={go} {...switched(id)} summary={id === "bingo" && state ? `시작 아이템 ${state.bingo.itemCount ?? DEFAULT_BINGO_ITEM_COUNT}개 · 단어 ${state.bingo.wordCount}개`
            : state && isOperationTarget(id) ? operationToggle(state, id) : undefined}>
          {id === "bingo" && state ? <BingoPanel config={state.bingo} disabled={loading} onSave={actions.onSaveBingo} />
            : id === "vault" && state ? <OperationPanel state={state} target={id} disabled={loading} onSave={actions.onSaveOperation} /> : undefined}
        </AdminRow>;
      })}
    </section>
    <section className="admin-list" aria-label="혼자 하기 운영">
      <SectionTitle title="혼자 하기" />
      {solo.map(row => <AdminRow key={row.id} row={row} go={go} {...switched(row.id)}
        summary={!state ? undefined : isSoloTarget(row.id) ? operationToggle(state, row.id) : row.id === "claw" ? `집게 힘 · 강집게 ${state.claw.payoutEvery}판마다` : undefined}>
        {!state ? undefined : isSoloTarget(row.id) ? <OperationPanel state={state} target={row.id} disabled={loading} onSave={actions.onSaveOperation} />
          : row.id === "claw" ? <ClawPanel config={state.claw} disabled={loading} onSave={actions.onSaveClaw} onPlay={() => go("/play/claw")} /> : undefined}
      </AdminRow>)}
      <AdminRow go={go} row={{ name: "주식 시장", icon: "monkey", path: stock ? "/stock" : undefined, image: { src: "", tint: marketOpen ? "#E3F6EE" : "#F3EEE8" },
        sub: !stock ? "곧 문을 열어요" : marketOpen ? "장 열림" : stock.holiday ? `휴장(${stock.holiday})` : "장 마감",
        art: <svg width="30" height="23" viewBox="0 0 34 26" fill="none" stroke={marketOpen ? "#4FB892" : "#C9C0C8"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 20l7-7 6 5 8-10 9 6" /></svg> }}
        summary={state ? `휴장일 ${state.marketHolidays.length ? `예정 ${state.marketHolidays.length}일` : "예정 없음"} · ${aiStatus(state.stock.ai)}` : undefined}>
        {state ? <>
          <MarketHolidayPanel state={state} disabled={loading} onSave={actions.onSaveHoliday} />
          <StockNewsPanel state={state} disabled={loading} onSetAi={actions.onSetStockAi} onHide={actions.onHideStockNews} />
        </> : undefined}
      </AdminRow>
    </section>
    {state && <>
      <p className="admin-form-note admin-list-note">스위치를 끄면 바로 홈에 "쉬는 중"으로 보이고 새로 시작할 수 없어요. 혼자 하는 게임은 하던 세트까지 마칠 수 있고, 함께 하는 게임(캐치마인드·빙고 플러스·야추다이스·변기 폭파)은 다시 켤 때까지 그 자리에서 멈추고, 다시 켜면 차례 넘기기 10분을 그때부터 다시 세요. 금고 털기는 꺼 둔 동안 열릴 차례였던 금고를 건너뛰어요. 예측 게임은 규칙에서 날짜별로 켜고 꺼요.</p>
      <Changes changes={state.changes} />
    </>}
  </div>;
}

/** The operator's part of the 상점 tab: what is on sale. */
export function AdminShop({ state, loading, error, onReload, preview = false, onSaveSwitch, onSaveOperation }: Loaded & Pick<AdminActions, "onSaveSwitch" | "onSaveOperation">) {
  const control = useSwitches(state?.switches, onSaveSwitch);
  const [kujiOpen, setKujiOpen] = useState(false);
  const kujiPanel = useId();
  return <section className="card admin-shop" aria-label="상점 판매 관리">
    <div className="admin-shop-head"><strong>판매 관리</strong><span className="pill lavender">{preview ? "운영 화면 미리보기" : "운영자 전용"}</span></div>
    <LoadState state={state} loading={loading} error={error} onReload={onReload} preview={preview} />
    {state && <>
      <ul className="admin-holiday-list admin-switch-list" aria-label="상품별 판매 상태">
        {SWITCH_SHOP.map(item => <li key={item.id}><span>{item.name}</span><SwitchButton id={item.id} control={control} disabled={loading} shop /></li>)}
      </ul>
      {control.failed && <p className="admin-form-error" role="alert">{control.failed.message}</p>}
      <p className="admin-claw-explanation">끄면 바로 상점에 "쉬는 중"으로 보이고 새로 살 수 없어요. 이미 산 스피또는 긁을 수 있고, 이미 산 로또는 그대로 추첨해요. 꺼 둔 날의 무료 이용권은 쓰지 못한 채 자정에 사라져요. 바꾼 기록은 게임 탭 아래에 남아요.</p>
      <OperationPanel state={state} target="dailyFree" disabled={loading} onSave={onSaveOperation} />
      <section aria-label="예굼쿠지 운영 설정">
        <button className="admin-card-toggle" type="button" aria-expanded={kujiOpen} aria-controls={kujiPanel} onClick={() => setKujiOpen(open => !open)}>
          <span>예굼쿠지 · {operationToggle(state, "kuji")}</span><span className="admin-card-chevron" aria-hidden="true">{kujiOpen ? "−" : "+"}</span>
        </button>
        <div id={kujiPanel} hidden={!kujiOpen}><OperationPanel state={state} target="kuji" disabled={loading} onSave={onSaveOperation} /></div>
      </section>
    </>}
  </section>;
}

/** One notice to every player; it lands in their notification centre. */
/** The way to the photos in 마이룸 that players have told the operators about. */
export function AdminPhotos({ userId, onOpen }: { userId: string; onOpen: () => void }) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    api.reportedPhotos(userId).then(({ photos }) => { if (active) setCount(photos.length); }, () => { /* The screen itself says what went wrong. */ });
    return () => { active = false; };
  }, [userId]);
  return <section className="card admin-notice-card" aria-label="알린 사진">
    <button className="admin-card-toggle" type="button" onClick={onOpen}>
      <span><strong>마이룸에서 알린 사진</strong> · 운영자 전용</span><span>{count === null ? "" : count ? `${count}장` : "없음"}</span>
    </button>
  </section>;
}

export function AdminNotice({ onSend }: { onSend: (notice: { title: string; body: string }) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const panel = useId();
  async function send() {
    setSending(true); setError(""); setSent(false);
    try {
      await onSend({ title: title.trim(), body: body.trim() });
      setTitle(""); setBody(""); setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "공지를 보내지 못했어요.");
    } finally { setSending(false); }
  }
  return <section className="card admin-notice-card" aria-label="전체 공지 보내기">
    <button className="admin-card-toggle" type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>
      <span><strong>전체 공지 보내기</strong> · 운영자 전용</span><span className="admin-card-chevron" aria-hidden="true">{open ? "−" : "+"}</span>
    </button>
    <div id={panel} className="admin-panel" hidden={!open}>
      <label className="admin-field"><span>제목</span>
        <input type="text" value={title} maxLength={NOTIFICATION_RULES.titleMax} disabled={sending}
          placeholder="예: 토요일은 쉬어요" onChange={event => setTitle(event.target.value)} />
      </label>
      <label className="admin-field"><span>내용 (선택)</span>
        <textarea value={body} rows={3} maxLength={NOTIFICATION_RULES.bodyMax} disabled={sending}
          placeholder="자세한 내용을 적어요." onChange={event => setBody(event.target.value)} />
      </label>
      <p className="admin-claw-explanation">모든 플레이어의 알림으로 가요. 보낸 공지는 되돌릴 수 없어요. 접속 중인 사람에게는 바로 뜨고, 나머지는 알림에서 봐요.</p>
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      {sent && <p className="admin-form-success" role="status">공지를 보냈어요.</p>}
      <button className="primary-button admin-save" type="button" disabled={sending || !title.trim()} onClick={() => void send()}>
        {sending ? "보내는 중…" : "전체에게 보내기"}
      </button>
    </div>
  </section>;
}
