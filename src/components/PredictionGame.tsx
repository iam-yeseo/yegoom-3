import { useServerOffset } from "../clock";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { GameHistoryRound, GameId, GameResult, GameState, PhotoMetadata, User } from "../../shared/types";
import type { PredictionRules } from "../../shared/admin";
import { predictionPointsForRules, scoreThresholdLabel, durationLabel } from "../../shared/game-settings";
import { api } from "../api";
import { formatTime, formatTimeSeconds } from "../format";
import { previewHistory, rankOf } from "../sample";
import { ExpandButton, useExpanded } from "../screens/GameTiles";
import { BottomBar } from "./BottomBar";
import { LuckPhotoCard, LuckPhotoPicker } from "./LuckEvidence";
import { InfoRow, PageHero, PersonRow } from "./Page";
import {
  anim,
  confetti,
  flipY,
  openSheet,
  pop,
  reduced,
  rise,
  toast,
  tween,
  useOnChange,
} from "../motion";
import {
  Avatar,
  CharacterSprite,
  Toolbar,
  honorific,
  PersonName,
  preloadSprites,
  useCharacter,
  useDisplayNameLookup,
  type CharState,
} from "./UI";
import "../prediction.css";

type Props = {
  game: GameState;
  user: User;
  serverTime: string;
  demo?: boolean;
  onBack: () => void;
  onSave: (value: string, hint: string, author: boolean) => Promise<void>;
  onReveal: () => Promise<void>;
  onWake: () => Promise<void>;
  onPhotoUpload?: (image: string) => Promise<PhotoMetadata>;
};
const TONE: Record<GameId, string> = { wake: "mint", offwork: "lavender", luck: "yellow" };
const question = (id: GameId, name: string) => id === "wake" ? `${honorific(name)}은 몇 시에 일어날까?`
  : id === "offwork" ? `${honorific(name)}은 몇 시에 퇴근할까?` : `${honorific(name)}의 오늘 행운 점수는?`;
function predictionLabel(id: GameId, value: string | null) {
  if (value === null) return "—";
  return id === "luck" ? `${value}점` : formatTimeSeconds(value);
}
/** "08:31:00" as it is, for the places where the time stands in a column. */
const shortLabel = (id: GameId, value: string | null) => value === null ? "—" : id === "luck" ? `${value}점` : value;
/** "17시 마감", and the minutes only when there are any. */
const shortTime = (value: string) => formatTime(value).replace(/ 00분$/, "");
const monthDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
function clock(seconds: number) {
  const n = Math.max(0, seconds);
  return [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
const ROW = 40;
/**
 * One column of the time wheel. Drag or flick it: it follows the finger, keeps
 * going with momentum (×0.9 per frame) and snaps to the nearest value. Rows
 * tilt, shrink and fade with distance. The centre stays a number input for
 * keyboard and screen-reader use.
 */
function WheelColumn({
  value,
  low,
  high,
  label,
  disabled,
  onChange,
}: {
  value: number;
  low: number;
  high: number;
  label: string;
  disabled: boolean;
  onChange: (n: number) => void;
}) {
  const span = high - low + 1;
  const wrap = (n: number) => ((((n - low) % span) + span) % span) + low;
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const live = useRef({ offset: 0, value });
  live.current.value = value;
  const gesture = useRef<{ y: number; start: number; lastY: number; lastT: number; v: number; moved: boolean } | null>(null);
  const frame = useRef(0);
  const stopTween = useRef<() => void>(() => {});
  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    stopTween.current();
  }, []);
  const move = (next: number) => {
    live.current.offset = next;
    setOffset(next);
  };
  function settle(velocity: number) {
    let v = reduced() ? 0 : velocity;
    const step = () => {
      if (Math.abs(v) > 0.6) {
        move(live.current.offset + v);
        v *= 0.9;
        frame.current = requestAnimationFrame(step);
        return;
      }
      const steps = Math.round(live.current.offset / ROW);
      if (steps) onChange(wrap(live.current.value - steps));
      const rest = live.current.offset - steps * ROW;
      move(rest);
      stopTween.current = tween(rest, 0, 320, move, () => setDragging(false));
    };
    step();
  }
  const rows = Math.ceil(Math.abs(offset) / ROW) + 3;
  const items = [];
  for (let i = -rows; i <= rows; i++) {
    const y = i * ROW + offset;
    const distance = Math.abs(y) / ROW;
    if (distance > 2.6 || (i === 0 && !dragging)) continue;
    items.push(
      <span
        key={i}
        className={`wheel-item ${distance < 0.5 ? "near" : ""}`}
        style={{
          transform: `translateY(${y}px) rotateX(${(-y / ROW) * 12}deg) scale(${1 - Math.min(distance, 2) * 0.08})`,
          opacity: 1 - Math.min(distance, 2.6) * 0.18,
        }}
        aria-hidden="true"
      >
        {String(wrap(value + i)).padStart(2, "0")}
      </span>,
    );
  }
  return (
    <div
      className={`time-column ${dragging ? "dragging" : ""} ${disabled ? "disabled" : ""}`}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        cancelAnimationFrame(frame.current);
        stopTween.current();
        gesture.current = { y: e.clientY, start: live.current.offset, lastY: e.clientY, lastT: e.timeStamp, v: 0, moved: false };
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        if (!g) return;
        if (!g.moved && Math.abs(e.clientY - g.y) > 4) {
          g.moved = true;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        if (!g.moved) return;
        const dt = Math.max(1, e.timeStamp - g.lastT);
        g.v = ((e.clientY - g.lastY) / dt) * 16;
        g.lastY = e.clientY;
        g.lastT = e.timeStamp;
        move(g.start + e.clientY - g.y);
      }}
      onPointerUp={(e) => {
        const g = gesture.current;
        gesture.current = null;
        if (!g) return;
        if (g.moved) {
          settle(g.v);
          return;
        }
        // A tap on a neighbouring row selects it.
        const rect = e.currentTarget.getBoundingClientRect();
        const steps = Math.round((e.clientY - (rect.top + rect.height / 2)) / ROW);
        if (steps && (e.target as Element).tagName !== "INPUT") onChange(wrap(value + steps));
      }}
      onPointerCancel={() => {
        if (gesture.current?.moved) settle(0);
        gesture.current = null;
      }}
    >
      {items}
      <label className="wheel-active" style={{ opacity: dragging ? 0 : 1 }}>
        <span className="sr-only">{label}</span>
        <input
          type="number"
          inputMode="numeric"
          step="1"
          min={low}
          max={high}
          value={String(value).padStart(2, "0")}
          onChange={(event) => {
            const n = Number(event.target.value);
            if (Number.isInteger(n) && n >= low && n <= high) onChange(n);
          }}
          disabled={disabled}
        />
      </label>
    </div>
  );
}
function TimeWheel({
  value,
  onChange,
  disabled,
  hours = [0, 23],
}: {
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  /** Inclusive hour range the wheel cycles through. */
  hours?: [number, number];
}) {
  const [hour, minute, second] = value.split(":").map(Number);
  const set = (part: number) => (n: number) => {
    const next = [hour, minute, second];
    next[part] = n;
    onChange(next.map((v) => String(v).padStart(2, "0")).join(":"));
  };
  return (
    <div className="time-wheel" role="group" aria-label="시각 선택">
      <div className="wheel-selection" />
      <WheelColumn value={hour} low={hours[0]} high={hours[1]} label="시" disabled={disabled} onChange={set(0)} />
      <WheelColumn value={minute} low={0} high={59} label="분" disabled={disabled} onChange={set(1)} />
      <WheelColumn value={second} low={0} high={59} label="초" disabled={disabled} onChange={set(2)} />
      <span className="wheel-unit" aria-hidden="true">시</span>
      <span className="wheel-unit" aria-hidden="true">분</span>
      <span className="wheel-unit" aria-hidden="true">초</span>
    </div>
  );
}
/** Someone else's line: whether today's prediction is in. The chip pops when it lands. */
function SubmissionRow({ player, me }: { player: GameState["participants"][number]; me: boolean }) {
  const chip = useRef<HTMLSpanElement>(null);
  useOnChange(player.submitted, () => player.submitted && pop(chip.current, 1.2));
  return <PersonRow as="li" className="submission-card" username={player.username} userId={player.playerId}
    name={<><PersonName username={player.username} fallback={player.displayName} />{me ? " (나)" : ""}</>}
    side={<span ref={chip} className={`tab-chip ${player.submitted ? "mint" : "grey"}`}>{player.submitted ? "냈어요" : "아직이에요"}</span>} />;
}
function differenceText(id: GameId, difference: number) {
  if (difference === 0) return "정확히 맞힘";
  return `${id === "luck" ? `${difference}점` : durationLabel(difference)} 차이`;
}
const plus = (score: number) => `${score > 0 ? "+" : ""}${score}점`;
/** One round, a line per player: place, who, how far off, their answer and the points. */
function ResultRows({ id, results, username, today = false }: { id: GameId; results: GameResult[]; username: string; today?: boolean }) {
  if (!results.length) return <p className="list-empty">{today ? "오늘은 아무도 예측하지 않았어요." : "이날은 아무도 예측하지 않았어요."}</p>;
  return <ul className="person-list">{results.map(result => <PersonRow key={result.playerId} className="prediction-row" place={rankOf(results, result)} size={32}
    username={result.username} userId={result.playerId} me={result.username === username}
    name={<PersonName username={result.username} fallback={result.displayName} honorific={false} />} detail={differenceText(id, result.difference)}
    side={<><span className="prediction-value">{shortLabel(id, result.value)}</span><b className="plus">{plus(result.score)}</b></>} />)}</ul>;
}
/** How I did today, larger than the list of everyone under it. */
function MyResult({ id, results, result }: { id: GameId; results: GameResult[]; result: GameResult }) {
  return <section className="card tab-card my-result" aria-label="내 결과">
    <div className="my-result-line">
      <Avatar username={result.username} userId={result.playerId} photoVersion={result.photoVersion} size={46} />
      <div><h2>{rankOf(results, result)}등이에요!</h2>
        <p>{id === "luck" ? `${result.value}점으로` : `${result.value}로`} 냈어요. {result.difference === 0 ? "정확히 맞혔어요!" : `${differenceText(id, result.difference)}예요.`}</p></div>
    </div>
    <div className="my-result-rewards">
      <span className="tab-chip peach">{plus(result.score)}</span>
      {result.participationGold > 0 && <span className="tab-chip yellow">참여 +{result.participationGold}G</span>}
      {result.isFirst && result.firstGold > 0 && <span className="tab-chip yellow">1등 +{result.firstGold}G</span>}
    </div>
  </section>;
}
const answerLine = (id: GameId, round: GameHistoryRound) => `${monthDay(round.roundDate)} · 정답 ${shortLabel(id, round.answer)}`;
/** The latest finished round; the ones before it are folded under a button. */
function GameHistory({ game, username, demo }: { game: GameState; username: string; demo?: boolean }) {
  const [history, setHistory] = useState<GameHistoryRound[]>(() => demo ? previewHistory(game.id) : []);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!demo);
  const [retry, setRetry] = useState(0);
  const [open, toggle] = useExpanded(`history-${game.id}`);
  const older = useId();
  useEffect(() => {
    if (demo) { setHistory(previewHistory(game.id)); setLoading(false); return; }
    let active = true;
    setLoading(true);
    setError("");
    void api.history(game.id).then(({ history: next }) => {
      if (active) setHistory(next);
    }).catch((e: unknown) => {
      if (active) setError(e instanceof Error ? e.message : "기록을 불러오지 못했어요.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [game.id, game.roundDate, demo, retry]);
  const [latest, ...rest] = history;
  const ready = !loading && !error && latest;
  return <section className="card tab-card prediction-history" aria-label="지난 결과">
    <div className="tab-card-head"><h2>지난 결과</h2>{ready && <span>{answerLine(game.id, latest)}</span>}</div>
    {loading ? <p className="list-empty" role="status">기록을 불러오는 중…</p> : error ?
      <div className="history-error"><p className="form-message error" role="alert">{error}</p><button className="small-button" onClick={() => setRetry(n => n + 1)}>다시 시도</button></div> :
      !latest ? <p className="list-empty">아직 지난 결과가 없어요.</p> : <>
        <div className="history-round"><ResultRows id={game.id} results={latest.results} username={username} /></div>
        {open && <div id={older}>{rest.map(round => <div className="history-round" key={round.roundDate}>
          <h3>{answerLine(game.id, round)}</h3>
          <ResultRows id={game.id} results={round.results} username={username} />
        </div>)}</div>}
        {rest.length > 0 && <ExpandButton label="지난 결과 더 펼치기" open={open} controls={older} onClick={toggle} />}
      </>}
  </section>;
}
function GameHelp({ id, authorName, rules }: { id: GameId; authorName: string; rules: PredictionRules }) {
  return <section className="card setting-list"><InfoRow label="게임 방법과 보상">
    <ul className="rule-list">
      <li>매일 {formatTime(rules.deadline)}까지 예측할 수 있어요. 정답이 먼저 나오면 예측도 바로 마감돼요.</li>
      <li>{id === "wake" ? `${honorific(authorName)}이 ‘기상했어요’를 누른 시각이 정답이 되고, 바로 공개돼요.` : id === "offwork" ? `${honorific(authorName)}이 정한 퇴근 시각에 자동으로 공개돼요. 미리 공개할 수도 있어요.` : `${honorific(authorName)}의 점수를 힌트를 보고 맞혀요. ${formatTime(rules.revealTime ?? "")}에 자동으로 공개되고, 미리 공개할 수도 있어요.`}</li>
      <li>{rules.participationGold > 0 ? <>처음 예측을 내면 바로 <strong>참여 보상 {rules.participationGold}G</strong>를 받아요. 고쳐 내도 다시 주지는 않아요.</> : "이번 판은 참여 골드 보상이 없어요."}</li>
      <li>{rules.firstGold > 0 ? <>정답과 가장 가까운 <strong>1등은 {rules.firstGold}G</strong>를 받고, 동점이면 모두 받아요.</> : "이번 판은 1등 골드 보상이 없어요."}</li>
      <li>출제자는 자기 게임을 예측할 수 없어요. 정답이 없는 날은 결과를 기다리는 채로 남고, 참여 보상은 그대로예요.</li>
    </ul>
    <h3>정답과의 차이에 따른 점수</h3>
    <dl className="rule-table">
      {rules.scoreTable.map(tier => <div key={tier.maxDifference}><dt>{scoreThresholdLabel(id, tier.maxDifference)}</dt><dd>{tier.points}점</dd></div>)}
      <div><dt>그 밖</dt><dd>{predictionPointsForRules(rules, Infinity)}점</dd></div>
    </dl>
  </InfoRow></section>;
}
/** A rest day (weekend): no round today, only the time left until the next one. */
function DayOffGame({ game, user, serverTime, onBack }: Props) {
  const offset = useServerOffset(serverTime);
  const opensAt = Date.parse(game.dayOff!.nextOpenAt);
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(timer);
  }, [offset]);
  const left = Math.max(0, Math.ceil((opensAt - now) / 1000));
  const days = Math.floor(left / 86_400);
  return <div className="page prediction-page" data-tone={TONE[game.id]}>
    <Toolbar title={game.title} onBack={onBack} gold={user.gold} />
    <div className="page-body">
      <PageHero caption="다음 게임까지" art={<CharacterSprite username={game.authorUsername} state="idle" />}>
        <strong role="timer" aria-live="off">{days > 0 && <span className="hero-days">{days}일 </span>}{clock(left % 86_400)}</strong>
        <span className="tab-chip white">{monthDay(new Date(opensAt + 9 * 3_600_000).toISOString().slice(0, 10))}에 다시 열려요</span>
      </PageHero>
      <section className="card tab-card rest-card" aria-label="휴무">
        <h2>주말에는 이 게임을 쉬어요</h2>
        <p>맞히는 사람도, 문제 내는 사람도 쉬는 날이에요.</p>
      </section>
    </div>
  </div>;
}
export function PredictionGame(props: Props) {
  if (props.game.dayOff) return <DayOffGame {...props} />;
  if (!props.game.rules.enabled) return <div className="page prediction-page" data-tone={TONE[props.game.id]}>
    <Toolbar title={props.game.title} onBack={props.onBack} gold={props.user.gold} />
    <div className="page-body"><section className="card tab-card rest-card" aria-label="오늘은 쉬어요">
      <h2>오늘은 이 게임을 쉬어요</h2>
      <p>다시 열리면 홈에서 바로 알 수 있어요.</p>
    </section></div>
  </div>;
  return <ActivePredictionGame {...props} />;
}
const LUCK_STEPS = ["사진", "점수", "힌트"] as const;
/** What is left before today's question can go out. */
function AuthorSteps({ done }: { done: readonly boolean[] }) {
  const current = done.indexOf(false);
  return <ol className="card author-steps" aria-label="문제 내는 순서">{LUCK_STEPS.map((label, i) =>
    <li key={label} className={done[i] ? "done" : i === current ? "current" : ""} aria-current={i === current ? "step" : undefined}>
      <i aria-hidden="true">{done[i] ? <Check size={16} width={4} /> : i + 1}</i><span>{label}{done[i] && <span className="sr-only"> 완료</span>}</span>
    </li>)}</ol>;
}
const Check = ({ size = 18, width = 3.2, className }: { size?: number; width?: number; className?: string }) =>
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>;
function ActivePredictionGame({ game, user, serverTime, demo, onBack, onSave, onReveal, onWake, onPhotoUpload }: Props) {
  const rules = game.rules;
  const author = user.role === "player" && user.username === game.authorUsername;
  const displayName = useDisplayNameLookup();
  const authorName = displayName(game.authorUsername, game.authorDisplayName);
  const initial = author ? game.answer : game.prediction;
  const defaultValue = game.id === "luck" ? "65" : game.id === "wake" ? "08:40:00" : "18:00:00";
  const [value, setValue] = useState(initial ?? defaultValue);
  const [hint, setHint] = useState(game.hint);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [uploadedPhoto, setUploadedPhoto] = useState<{ date: string; photo: PhotoMetadata } | null>(null);
  const photo = author && uploadedPhoto?.date === game.roundDate && uploadedPhoto.photo.version >= (game.photo?.version ?? 0)
    ? uploadedPhoto.photo : game.photo;
  const needsPhoto = author && game.id === "luck" && !photo;
  const mounted = useRef(true);
  const activeRound = useRef(game.roundDate);
  activeRound.current = game.roundDate;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [error, setError] = useState("");
  const [previewPublished, setPreviewPublished] = useState(false);
  const [now, setNow] = useState(Date.parse(serverTime));
  const confirmation = useRef<HTMLDialogElement>(null);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  useEffect(() => {
    if (confirmationOpen && confirmation.current) return openSheet(confirmation.current);
  }, [confirmationOpen]);
  const offset = useServerOffset(serverTime);
  useEffect(() => {
    setNow(Date.now() + offset);
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(timer);
  }, [offset]);
  useEffect(() => { setValue(initial ?? defaultValue); }, [game.id, initial, defaultValue]);
  useEffect(() => { setHint(game.hint); }, [game.hint]);
  const deadline = `${game.roundDate}T${rules.deadline}+09:00`;
  const left = Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000));
  const editable = demo || (author ? game.canEditAnswer : game.canPredict && left > 0);
  const revealed = game.phase === "revealed" || Boolean(demo && author && previewPublished);
  const [savedValue, setSavedValue] = useState<string | null>(null);
  const answer = demo && author && previewPublished ? savedValue : game.answer;
  const [savedHint, setSavedHint] = useState<string | null>(null);
  const submitted = (savedValue ?? initial) !== null;
  const saved = submitted && (savedValue ?? initial) === value && (!author || game.id !== "luck" || hint === (savedHint ?? game.hint));
  /** The luck author has looked at the score, so the steps move on to the hint. */
  const [scored, setScored] = useState(false);
  const urgent = !revealed && left > 0 && left < 600;
  const countdownRef = useRef<HTMLElement>(null);
  const luckNumber = useRef<HTMLLabelElement>(null);
  const formId = useId();
  const hintId = useId();
  const heroKey = useCharacter(game.authorUsername);
  const [oneShot, setOneShot] = useState<CharState | null>(null);
  const playJump = useCallback(() => { setOneShot(state => state === "jump" ? state : "jump"); }, []);
  const finish = useCallback(() => setOneShot(null), []);
  const results = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLElement>(null);
  useOnChange(left, () => {
    if (urgent) anim(countdownRef.current, [{ scale: "1" }, { scale: "1.035" }, { scale: "1" }], { dur: 600, ease: "inOut", fill: "none" });
  });
  useOnChange(value, () => {
    if (game.id === "luck") anim(luckNumber.current, [{ translate: "0 0" }, { translate: "0 -3px" }, { translate: "0 0" }], { dur: 140, fill: "none" });
  });
  useEffect(() => {
    void preloadSprites(heroKey, revealed ? ["jump"] : ["greet", "jump"]);
    setOneShot(null);
    if (revealed) return;
    const timer = window.setTimeout(() => setOneShot(state => state ?? "greet"), 320);
    return () => window.clearTimeout(timer);
    // Only read the reveal state on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, heroKey]);
  useEffect(() => {
    if (!revealed) return;
    flipY(answerRef.current);
    const lines = [...(results.current?.querySelectorAll(".my-result, .result-list .person-row") ?? [])];
    lines.forEach((line, i) => rise(line, { delay: 520 + i * 140 }));
    const chips = [...(results.current?.querySelectorAll(".my-result-rewards .tab-chip") ?? [])];
    chips.forEach((chip, i) => anim(chip, [{ scale: ".6", opacity: 0 }, { scale: "1", opacity: 1 }], { dur: 420, ease: "spring", delay: 520 + lines.length * 140 + i * 110 }));
    const done = 520 + lines.length * 140 + chips.length * 110 + 200;
    const t = setTimeout(() => {
      if (lines.length) confetti(results.current?.querySelector(".person-place.first"));
      playJump();
    }, reduced() ? 0 : done);
    return () => clearTimeout(t);
  }, [revealed, playJump]);
  const update = (next: string) => { setValue(next); setScored(true); setError(""); };
  async function uploadPhoto(image: string): Promise<PhotoMetadata> {
    if (!author || game.id !== "luck" || !editable || revealed) throw new Error("공개 전 출제자 화면에서 사진을 바꿀 수 있어요.");
    const date = game.roundDate;
    if (!demo && !onPhotoUpload) throw new Error("사진을 저장하지 못했어요. 화면을 다시 열어 주세요.");
    const next = demo ? { url: image, version: (photo?.version ?? 0) + 1 } : await onPhotoUpload!(image);
    if (mounted.current && activeRound.current === date) setUploadedPhoto({ date, photo: next });
    return next;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!editable || busy || photoBusy) return;
    if (needsPhoto) { setError("정답을 저장하려면 증거 사진을 먼저 선택해 주세요."); return; }
    if (game.id === "luck" ? !/^(?:0|[1-9][0-9]?|100)$/.test(value) : !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)) {
      setError(game.id === "luck" ? "0~100 사이의 정수를 입력해 주세요." : "올바른 시·분·초를 입력해 주세요.");
      return;
    }
    setBusy(true);
    try {
      await onSave(value, hint, author);
      setSavedValue(value);
      setSavedHint(hint);
      toast(author ? "오늘의 문제를 냈어요" : "예측을 저장했어요");
    } catch (e) { setError(e instanceof Error ? e.message : "저장하지 못했어요. 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  async function reveal(wake = false) {
    if (busy || photoBusy) return;
    setBusy(true);
    setError("");
    try {
      if (demo && author && game.id === "luck") setPreviewPublished(true);
      else await (wake ? onWake() : onReveal());
      confirmation.current?.close();
      toast(wake ? "기상 시각을 공개했어요" : "정답을 공개했어요");
    } catch (e) { setError(e instanceof Error ? e.message : "공개하지 못했어요."); confirmation.current?.close(); }
    finally { setBusy(false); }
  }
  const mine = game.results.find(result => result.username === user.username);
  const canReveal = author && (game.canReveal || demo && game.id === "luck" && savedValue !== null);
  const ownValue = savedValue ?? initial;
  const caption = !revealed ? author ? "오늘은 내가 문제를 내요" : left > 0 ? "마감까지" : "예측이 마감됐어요"
    : game.id === "wake" ? `${honorific(authorName)}이 일어났어요` : game.id === "offwork" ? `${honorific(authorName)}이 퇴근했어요` : `${honorific(authorName)}의 오늘 행운 점수`;
  const closing = `${shortTime(rules.deadline)} 마감${game.id === "luck" ? ` · ${shortTime(rules.revealTime ?? "")} 공개` : ""}`;
  const title = author ? game.id === "luck" ? "오늘의 행운 점수" : "오늘의 퇴근 시각" : question(game.id, authorName);
  const save = busy ? "저장 중…" : author ? saved ? "문제를 냈어요" : submitted ? "바꾼 문제 저장하기" : "오늘의 문제 내기"
    : saved ? "예측을 냈어요" : `${predictionLabel(game.id, value)}${game.id === "luck" ? "으로" : "로"} 예측`;
  let input: ReactNode;
  if (!editable) input = <section className="card tab-card prediction-input is-closed">
    <h2>{title}</h2>
    {ownValue !== null && <p className="closed-value"><small>{author ? "내가 정한 답" : "내 예측"}</small><strong>{predictionLabel(game.id, ownValue)}</strong></p>}
    <p role="status">{user.role === "admin" ? "운영자 계정은 게임에 참여하지 않아요." : author ? "정답 입력이 마감됐어요." : ownValue === null ? "예측이 마감됐어요. 다음 판에서 만나요." : "예측이 마감됐어요. 결과를 기다려 주세요."}</p>
  </section>;
  else if (game.id === "luck") input = <section className="card tab-card prediction-input">
    <h2>{title}</h2>
    <label className="luck-number" ref={luckNumber}><span className="sr-only">{author ? "정답 점수" : "예측 점수"}</span>
      <input type="number" inputMode="numeric" min="0" max="100" step="1" value={value} disabled={busy} onChange={e => update(e.target.value)} /><span>점</span>
    </label>
    <input aria-label="행운 점수 슬라이더" className="luck-slider" type="range" min="0" max="100" value={Number(value) || 0} disabled={busy} onChange={e => update(e.target.value)} style={{ "--progress": `${Number(value) || 0}%` } as React.CSSProperties} />
    <div className="range-labels" aria-hidden="true"><span>0</span><span>50</span><span>100</span></div>
  </section>;
  else input = <section className="card tab-card prediction-input">
    <h2>{title}</h2>
    <TimeWheel value={value} onChange={update} disabled={busy} />
    {author && <p className="page-note">{game.answer ? `${formatTimeSeconds(game.answer)}에 자동 공개돼요.` : "저장하면 그 시각에 자동 공개돼요."}</p>}
  </section>;
  return <div className={`page prediction-page ${game.id}${revealed ? " revealed" : ""}`} data-tone={TONE[game.id]}>
    <Toolbar title={game.title} onBack={onBack} gold={user.gold}
      desktopInfo={revealed ? ["오늘의 결과", "정답 공개"] : author ? ["오늘은 내가 문제를 내요", "출제"] : undefined} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <PageHero caption={caption} art={<button type="button" className="hero-character-button" aria-label={`${honorific(authorName)}의 캐릭터`} data-nopress onClick={playJump}>
          <CharacterSprite username={game.authorUsername} state={oneShot ?? "idle"} className="hero-character" onDone={finish} />
        </button>}>
          <strong ref={revealed ? answerRef : countdownRef} className={revealed ? "answer-number" : urgent ? "urgent" : ""}>{!revealed ? clock(left)
            : game.id === "luck" && answer !== null ? <>{answer}<small>점</small></> : shortLabel(game.id, answer)}</strong>
          <span className={`tab-chip ${revealed ? "yellow" : TONE[game.id]}`}>{revealed ? "결과 공개" : closing}</span>
        </PageHero>
        {revealed ? <div className="prediction-results" ref={results}>
          {mine && <MyResult id={game.id} results={game.results} result={mine} />}
          {game.id === "luck" && photo && <LuckPhotoCard photo={photo} label="오늘의 증거" />}
          <section className="card tab-card result-list" aria-label="오늘 순위">
            <div className="tab-card-head"><h2>오늘 순위</h2></div>
            <ResultRows id={game.id} results={game.results} username={user.username} today />
          </section>
        </div> : <form id={formId} className="prediction-form" onSubmit={submit}>
          {author && game.id === "luck" && editable && <>
            <AuthorSteps done={[Boolean(photo), scored || submitted, submitted || Boolean(photo) && scored && Boolean(hint.trim())]} />
            <LuckPhotoPicker photo={photo} disabled={busy} onUpload={uploadPhoto} onBusyChange={setPhotoBusy} />
          </>}
          {game.id === "luck" && !author && <section className="card tab-card hint-card"><h2>{honorific(authorName)}의 힌트</h2><p>{game.hint || `${honorific(authorName)}이 오늘의 힌트를 준비하고 있어요.`}</p></section>}
          {author && game.id === "wake" ? <section className="card tab-card wake-author">
            <h2>오늘도 잘 잤나요?</h2>
            <p>지금 시각</p>
            <strong className="wake-clock">{formatTimeSeconds(new Date(now).toISOString())}</strong>
            <p>{editable ? "버튼을 누르는 순간의 시각이 정답으로 바로 공개돼요." : "정답 입력이 마감됐어요."}</p>
          </section> : input}
          {author && game.id === "luck" && editable && <section className="card tab-card hint-input">
            <div className="tab-card-head"><h2 id={hintId}>함께 볼 힌트</h2><span>{hint.length} / 200</span></div>
            <textarea aria-labelledby={hintId} value={hint} onChange={e => setHint(e.target.value)} placeholder="오늘의 기분은 어때요?" maxLength={200} disabled={busy} />
          </section>}
        </form>}
        {!revealed && editable && <BottomBar desktopInline label={author ? "문제 내기" : "예측 내기"} note={error ? <span className="bottom-bar-error" role="alert">{error}</span>
          : needsPhoto ? "증거 사진을 올리면 문제를 낼 수 있어요." : canReveal ? "공개하면 그때부터는 예측을 받을 수 없어요." : saved ? author ? undefined : "마감 전까지 바꿀 수 있어요." : undefined}>
          {canReveal && <button className="secondary-button" type="button" onClick={() => void reveal()} disabled={busy || photoBusy}>지금 공개</button>}
          {author && game.id === "wake" ? <button className="primary-button" type="button" disabled={busy} onClick={() => setConfirmationOpen(true)}>기상했어요</button>
            : <button className={`primary-button${saved ? " saved" : ""}`} form={formId} disabled={busy || photoBusy || needsPhoto} type="submit">
              {saved && !busy && <Check className="saved-check" />}
              <span key={busy ? "busy" : saved ? "saved" : "idle"} className="button-label">{save}</span>
            </button>}
        </BottomBar>}
      </div>
      <div className="game-panel">
        {!revealed && game.participants.length > 0 && <section className="card tab-card submission-list" aria-label="누가 냈나요"><ul className="person-list">{[...game.participants]
          .sort((a, b) => Number(a.username === user.username) - Number(b.username === user.username))
          .map(player => <SubmissionRow key={player.playerId} player={demo && player.username === user.username && savedValue !== null ? { ...player, submitted: true } : player} me={player.username === user.username} />)}</ul></section>}
        <GameHistory game={game} username={user.username} demo={demo} />
        <GameHelp id={game.id} authorName={authorName} rules={rules} />
      </div>
    </div>
    <dialog className="wake-confirmation" ref={confirmation} onClose={event => { if (!event.currentTarget.open) setConfirmationOpen(false); }} aria-labelledby="wake-confirm-title" aria-describedby="wake-confirm-description" onClick={e => { if (e.target === e.currentTarget && !busy) e.currentTarget.close(); }} onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2 id="wake-confirm-title">기상 시각을 공개할까요?</h2>
      <p id="wake-confirm-description">확인을 누른 순간의 서버 시각이 정답이 돼요. 공개 후에는 되돌릴 수 없고 예측도 마감돼요.</p>
      <button className="primary-button" type="button" disabled={busy} onClick={() => void reveal(true)}>{busy ? "공개 중…" : "기상 시각 확정"}</button>
      <button className="text-button" type="button" disabled={busy} onClick={() => confirmation.current?.close()}>취소</button>
    </dialog>
  </div>;
}
