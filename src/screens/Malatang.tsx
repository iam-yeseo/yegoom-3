import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MALATANG_RULES } from "../../shared/balance";
import {
  MALATANG_CATEGORIES, MALATANG_EVENT_TEXT, MALATANG_HINTS, MALATANG_INGREDIENTS, bowlVolume, ingredientOf, layersOf, tapsOf,
  type MalatangCategory, type MalatangHint, type MalatangLayer, type MalatangMode, type MalatangPhase,
} from "../../shared/malatang";
import type {
  CatchmindPlayer, LedgerEntry, MalatangBowlView, MalatangCodexResponse, MalatangResponse, MalatangRoundView, MalatangState, MalatangSummary, User,
} from "../../shared/types";
import { api, ApiFailure } from "../api";
import { Avatar, Toolbar, honorific, useDisplayNameLookup } from "../components/UI";
import { useCountUp } from "../motion";
import { previewMalatang } from "../malatang-preview";
import "../malatang.css";

/** What the home row needs, taken from the round the screen already holds. */
function summaryOf(state: MalatangState, me: string): MalatangSummary {
  const round = state.today, mine = round.bowls.find(bowl => bowl.owner.id === me);
  return {
    date: round.date, mode: round.mode, phase: round.phase, status: round.status, target: round.target,
    bowls: round.bowls.length, filled: !!mine,
    guessesLeft: state.canGuess ? round.bowls.filter(bowl => bowl.owner.id !== me && bowl.myGuess === null).length : 0,
    points: round.phase === "weighed" ? round.results.find(entry => entry.player.id === me)?.points ?? 0 : null,
  };
}
const clock = (iso: string) => { const date = new Date(Date.parse(iso) + 9 * 3_600_000); return `${date.getUTCHours()}시${date.getUTCMinutes() ? ` ${date.getUTCMinutes()}분` : ""}`; };
const left = (until: string, now: number) => {
  const minutes = Math.max(1, Math.ceil((Date.parse(until) - now) / 60_000)), hours = Math.floor(minutes / 60);
  return hours ? `${hours}시간${minutes % 60 ? ` ${minutes % 60}분` : ""}` : `${minutes}분`;
};
const grams = (value: number) => `${value.toLocaleString("ko-KR")}g`;
const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);
const errorText = (bp: number) => `${bp % 100 === 0 ? bp / 100 : (bp / 100).toFixed(1)}%`;
const dateLabel = (date: string) => { const day = new Date(`${date}T00:00:00Z`); return `${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일 (${"일월화수목금토"[day.getUTCDay()]})`; };
const LOAD_ERROR = "마라탕집 상황을 불러오지 못했어요.";
const ART = "/malatang";

/** A picture that may not be there yet: until it loads, the emoji stands in. */
function Pic({ src, fallback, className = "" }: { src: string; fallback: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return failed ? <span className={`${className} malatang-pic-emoji`} aria-hidden="true">{fallback}</span>
    : <img className={className} src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
}
/** One ingredient's picture. */
function Food({ id, className = "" }: { id: string; className?: string }) {
  return <Pic className={`malatang-food ${className}`} src={`${ART}/ingredients/${id}.webp`} fallback={ingredientOf(id)?.emoji ?? "🍲"} />;
}
/** The bowl with the shown layers piled on the broth, bottom first. */
function BowlScene({ layers }: { layers: MalatangLayer[] }) {
  const rows = layers.length, size = rows <= 5 ? 46 : rows <= 9 ? 38 : 30;
  const pile = rows ? size + (rows - 1) * size * 0.5 : 0;
  return <div className="malatang-scene" style={{ paddingTop: Math.max(0, pile - 104) }} aria-hidden="true">
    <Pic className="malatang-scene-bowl" src={`${ART}/bowl.webp`} fallback="🥣" />
    {rows > 0 && <div className="malatang-pile" style={{ ["--food" as string]: `${size}px` }}>
      {layers.map((layer, index) => <div key={index} className="malatang-pile-row" style={{ translate: `${((index * 37) % 5 - 2) * 7}px 0` }}>
        {Array.from({ length: Math.min(layer.count, 4) }, (_, tap) => <Food key={tap} id={layer.id} />)}
      </div>)}
    </div>}
  </div>;
}

export function Malatang({ user, onBack, demo = false, onSummary, onPreviewChange, onScored }: {
  user: User; onBack: () => void; demo?: boolean;
  onSummary?: (summary: MalatangSummary) => void;
  onPreviewChange?: (summary: MalatangSummary, score: number, gold: number, ledger: LedgerEntry[]) => void;
  /** Gold or score changed (a hint was bought, the day was weighed): refresh the reader (signed in only). */
  onScored?: () => void;
}) {
  const admin = user.role === "admin";
  const viewer = useMemo<CatchmindPlayer>(() => ({ id: user.id, username: user.username, displayName: user.displayName, photoVersion: user.photoVersion ?? null, character: user.character ?? "axolotl" }),
    [user.id, user.username, user.displayName, user.photoVersion, user.character]);
  const engine = useMemo(() => (demo ? previewMalatang(viewer, admin) : null), [demo, viewer, admin]);
  const [state, setState] = useState<MalatangState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [previewPhase, setPreviewPhase] = useState<MalatangPhase | null>(engine?.phase ?? null);
  const offset = useRef(0);
  const writing = useRef(false);
  const callbacks = useRef({ onSummary, onPreviewChange, onScored });
  callbacks.current = { onSummary, onPreviewChange, onScored };
  const weighed = useRef<string | null>(null);

  const apply = useCallback((next: MalatangResponse) => {
    offset.current = Date.parse(next.serverTime) - Date.now();
    setNow(Date.now() + offset.current);
    setState(next.malatang);
    const summary = summaryOf(next.malatang, user.id);
    if (engine) callbacks.current.onPreviewChange?.(summary, engine.score, engine.gold, [...engine.ledger]);
    else {
      callbacks.current.onSummary?.(summary);
      // The day was weighed while this screen watched: gold and the weekly score changed.
      const round = next.malatang.today, done = round.phase === "weighed" ? round.date : "";
      if (weighed.current !== null && weighed.current !== done && done) callbacks.current.onScored?.();
      weighed.current = done;
    }
  }, [engine, user.id]);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    try { apply(engine ? engine.read() : await api.malatang()); setError(current => (current === LOAD_ERROR ? "" : current)); }
    catch (failure) { setError(current => current || (failure instanceof Error ? failure.message : LOAD_ERROR)); }
  }, [apply, engine]);
  useEffect(() => {
    void refresh();
    const tick = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(tick, engine ? 3000 : MALATANG_RULES.pollIntervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [refresh, engine]);

  const act = useCallback(async (key: string, run: () => Promise<MalatangResponse>, paid = false) => {
    if (writing.current) return false;
    writing.current = true; setBusy(key); setError("");
    try {
      apply(await run());
      if (paid && !engine) callbacks.current.onScored?.();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "요청을 처리하지 못했어요.");
      if (failure instanceof ApiFailure && failure.status === 409) { writing.current = false; void refresh(); }
      return false;
    } finally { writing.current = false; setBusy(null); }
  }, [apply, engine, refresh]);
  const date = state?.today.date ?? "";
  const saveBowl = (layers: MalatangLayer[]) => act("bowl", () => engine ? engine.mutate("bowl", { date, layers }) : api.malatangAction("bowl", { date, layers }));
  const saveGuess = (owner: string, value: number) => act(`guess:${owner}`, () => engine ? engine.mutate("guess", { date, owner, grams: value }) : api.malatangAction("guess", { date, owner, grams: value }));
  const buyHint = (owner: string, hint: MalatangHint) => act(`hint:${owner}:${hint}`, () => engine ? engine.mutate("hint", { date, owner, hint }) : api.malatangAction("hint", { date, owner, hint }), true);
  const switchPhase = (phase: MalatangPhase | null) => { engine?.setPhase(phase); setPreviewPhase(phase); void refresh(); };
  const switchMode = (mode: MalatangMode) => { engine?.setMode(mode); void refresh(); };

  const round = state?.today ?? null;
  const mine = round?.bowls.find(bowl => bowl.owner.id === user.id) ?? null;
  const others = round?.bowls.filter(bowl => bowl.owner.id !== user.id) ?? [];
  return <section className="malatang-page">
    <Toolbar title="마라탕의 무게는?" onBack={onBack} gold={user.gold} />
    {!state || !round ? <p className="malatang-note card">{error || "마라탕집 문을 여는 중…"}</p> : <>
      <Day round={round} now={now} />
      {engine && <div className="malatang-preview-switch card" role="group" aria-label="미리보기 시간">
        <span>미리보기</span>
        {([[null, "시계대로"], ["fill", "담기"], ["guess", "맞히기"], ["weighed", "계량"]] as const).map(([phase, label]) =>
          <button key={label} type="button" className={previewPhase === phase ? "is-on" : ""} onClick={() => switchPhase(phase)}>{label}</button>)}
        {!admin && <button type="button" className="is-mode" onClick={() => switchMode(round.mode === "target" ? "guess" : "target")}>{round.mode === "target" ? "보통날로" : "금요일로"}</button>}
      </div>}
      {error && <p className="malatang-error card" role="alert">{error}</p>}
      {round.phase === "fill" && state.canFill && <Builder key={`${round.date}:${round.mode}`} round={round} mine={mine} busy={busy === "bowl"} save={saveBowl} />}
      {round.phase === "fill" && admin && <p className="malatang-note card">운영자는 마라탕을 담지 않아요. 구경만 할 수 있어요.</p>}
      {round.phase === "guess" && mine && <MyBowl bowl={mine} round={round} />}
      {round.phase === "guess" && !mine && !admin && <p className="malatang-note card">{round.mode === "target" ? "오늘 그릇을 담지 않았어요." : "오늘 그릇을 담지 않았지만 다른 그릇은 맞힐 수 있어요. 13시 전에 담아야 내 그릇도 저울에 올라가요."}</p>}
      {round.phase === "fill" && <Waiting round={round} me={user.id} />}
      {round.phase === "guess" && round.mode === "guess" && (others.length
        ? others.map(bowl => <GuessCard key={bowl.owner.id} bowl={bowl} canGuess={state.canGuess} gold={user.gold} busy={busy} guess={saveGuess} hint={buyHint} />)
        : <p className="malatang-note card">오늘은 맞힐 다른 그릇이 없어요.</p>)}
      {round.phase === "weighed" && <WeighIn round={round} me={user.id} character={viewer.character} />}
      <History engine={engine} me={user.id} />
      <Codex engine={engine} />
      <Rules />
    </>}
  </section>;
}

/** Today's mode, the shop's event, sold-out items and the timeline. */
function Day({ round, now }: { round: MalatangRoundView; now: number }) {
  const event = MALATANG_EVENT_TEXT[round.event];
  const steps = round.mode === "target"
    ? [{ phase: "fill", label: "그릇 담기", until: round.fillEndsAt }, { phase: "weighed", label: "계량", until: null }]
    : [{ phase: "fill", label: "그릇 담기", until: round.fillEndsAt }, { phase: "guess", label: "무게 맞히기", until: round.revealAt }, { phase: "weighed", label: "계량", until: null }];
  const current = steps.find(step => step.phase === round.phase);
  return <section className="malatang-card card malatang-day" aria-label="오늘의 마라탕">
    <div className="malatang-head">
      <strong>{round.mode === "target" ? `금요일 챌린지 · 딱 ${round.target}g` : "오늘의 마라탕"}</strong>
      <span className="malatang-chip">{current?.until ? `${clock(current.until)}까지 · ${left(current.until, now)} 남음` : round.status === "void" ? "무효" : "계량 끝"}</span>
    </div>
    {round.mode === "target"
      ? <p className="malatang-hint">오늘은 남의 그릇을 맞히지 않아요. 저울에 올렸을 때 <b>딱 {round.target}g</b>에 가장 가깝게 담은 사람이 이겨요.</p>
      : <p className="malatang-event"><Pic className="malatang-event-art" src={`${ART}/events/${round.event}.webp`} fallback={event.emoji} /><span><b>{event.title}</b><small>{event.body}</small></span></p>}
    <ol className="malatang-steps">{steps.map(step => <li key={step.phase} className={step.phase === round.phase ? "is-now" : steps.indexOf(step) < steps.findIndex(entry => entry.phase === round.phase) ? "is-done" : ""}>
      <b>{step.label}</b><small>{step.until ? `~${clock(step.until)}` : clock(round.revealAt)}</small></li>)}</ol>
    {round.soldOut.length > 0 && <p className="malatang-soldout"><b>오늘 품절</b>{round.soldOut.map(id => <span key={id}><Food id={id} /> {ingredientOf(id)?.name ?? id}</span>)}</p>}
  </section>;
}

/** A heap of layers, top on top. Buried layers are fog; a bought bottom sits under it. */
function Heap({ layers, buried = 0, unknownBelow = false, bottom = null, weights }: {
  layers: MalatangLayer[]; buried?: number | null; unknownBelow?: boolean; bottom?: MalatangLayer | null; weights?: number[];
}) {
  const fog = unknownBelow || (buried ?? 0) > 0;
  return <ol className="malatang-heap" aria-label="그릇 속 재료, 위에서부터">
    {[...layers].map((layer, index) => ({ layer, index })).reverse().map(({ layer, index }) => {
      const item = ingredientOf(layer.id);
      return <li key={index}>
        <span className="malatang-heap-emoji" aria-hidden="true">{Array.from({ length: Math.min(layer.count, 4) }, (_, tap) => <Food key={tap} id={layer.id} />)}</span>
        <span className="malatang-heap-name">{item?.name ?? layer.id} <small>{layer.count}{item?.unit ?? "번"}</small></span>
        {weights && <b>{grams(weights[index] ?? 0)}</b>}
      </li>;
    })}
    {fog && <li className="is-fog"><span className="malatang-heap-emoji" aria-hidden="true">🌫️</span>
      <span className="malatang-heap-name">{unknownBelow ? "아래는 국물에 잠겨 안 보여요" : `아래에 ${buried}층이 더 잠겨 있어요`}</span></li>}
    {bottom && <li className="is-bottom"><span className="malatang-heap-emoji" aria-hidden="true"><Food id={bottom.id} /></span>
      <span className="malatang-heap-name">맨 바닥: {ingredientOf(bottom.id)?.name} <small>{bottom.count}{ingredientOf(bottom.id)?.unit}</small></span></li>}
  </ol>;
}
function Fullness({ volume }: { volume: number }) {
  const share = Math.min(1.25, volume / MALATANG_RULES.bowlVolume);
  return <div className="malatang-fullness">
    <span>그릇 높이</span>
    <div role="progressbar" aria-label="그릇이 찬 정도" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}><i style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
    <b>{share >= 1 ? "수북!" : `${Math.round(share * 100)}%`}</b>
  </div>;
}

/** Filling the bowl: taps go in bottom first, and the heap shows as it grows. */
function Builder({ round, mine, busy, save }: { round: MalatangRoundView; mine: MalatangBowlView | null; busy: boolean; save: (layers: MalatangLayer[]) => Promise<boolean> }) {
  const [taps, setTaps] = useState<string[]>(() => (mine ? tapsOf(mine.layers) : []));
  const [category, setCategory] = useState<MalatangCategory>("veg");
  const savedKey = mine ? JSON.stringify(mine.layers) : "[]";
  const layers = layersOf(taps), dirty = JSON.stringify(layers) !== savedKey;
  const full = taps.length >= MALATANG_RULES.maxTaps;
  return <section className="malatang-card card" aria-label="그릇 담기">
    <div className="malatang-head"><h2>{mine ? "내 그릇 다시 담기" : "그릇 담기"}</h2><span className="malatang-chip">{taps.length}/{MALATANG_RULES.maxTaps}번</span></div>
    <p className="malatang-hint">{round.mode === "target"
      ? `누를 때마다 한 집게씩 담겨요. 같은 재료도 그날그날 무게가 조금씩 달라요. 딱 ${round.target}g을 노려 보세요.`
      : `누를 때마다 한 집게씩 그릇 바닥부터 쌓여요. 다른 사람에게는 위쪽 ${MALATANG_RULES.visibleLayers}층만 보여요. 가볍고 부피 큰 재료로 눈속임하거나, 무거운 걸 바닥에 숨겨 보세요.`}</p>
    <div className="malatang-tabs" role="tablist" aria-label="재료 종류">{MALATANG_CATEGORIES.map(entry =>
      <button key={entry.id} type="button" role="tab" aria-selected={category === entry.id} className={category === entry.id ? "is-on" : ""} onClick={() => setCategory(entry.id)}>{entry.label}</button>)}</div>
    <div className="malatang-grid">{MALATANG_INGREDIENTS.filter(item => item.category === category).map(item => {
      const soldOut = round.soldOut.includes(item.id), count = taps.filter(id => id === item.id).length;
      return <button key={item.id} type="button" className={`malatang-item ${soldOut ? "is-soldout" : ""}`} disabled={soldOut || full || busy}
        aria-label={`${item.name}${soldOut ? " 품절" : ""}`} onClick={() => setTaps(current => [...current, item.id])}>
        <Food id={item.id} /><b>{item.name}</b><small>{soldOut ? "품절" : `1${item.unit}`}</small>
        {count > 0 && <i>{count}</i>}
      </button>;
    })}</div>
    <div className="malatang-bowl">
      <BowlScene layers={layers} />
      {layers.length ? <Heap layers={layers} /> : <p className="malatang-hint malatang-center">빈 그릇이에요. 재료를 눌러 담아 보세요.</p>}
      <Fullness volume={bowlVolume(layers)} />
    </div>
    <div className="malatang-actions">
      <button type="button" className="secondary-button" disabled={!taps.length || busy} onClick={() => setTaps(current => current.slice(0, -1))}>한 집게 빼기</button>
      <button type="button" className="secondary-button" disabled={!taps.length || busy} onClick={() => setTaps([])}>다 비우기</button>
    </div>
    <button type="button" className="primary-button" disabled={!taps.length || busy || !dirty} onClick={() => void save(layers)}>
      {busy ? "담는 중…" : !dirty && mine ? "이대로 담아 뒀어요" : mine ? "이걸로 바꿔 담기" : "이대로 담기"}</button>
    {mine && dirty && <small className="malatang-hint malatang-center">아직 바꾼 그릇을 담지 않았어요. 다시 담으면 무게도 새로 정해져요.</small>}
  </section>;
}

/** The reader's own bowl while others guess it. */
function MyBowl({ bowl, round }: { bowl: MalatangBowlView; round: MalatangRoundView }) {
  return <section className="malatang-card card" aria-label="내 그릇">
    <div className="malatang-head"><h2>내 그릇</h2><span className="malatang-chip">{bowl.taps}번 담음</span></div>
    <BowlScene layers={bowl.layers} />
    <Heap layers={bowl.layers} />
    <p className="malatang-hint">{round.mode === "target"
      ? `${clock(round.revealAt)}에 저울에 올려요. 딱 ${round.target}g에 가까울수록 높은 점수예요.`
      : `다른 사람들은 위쪽 ${MALATANG_RULES.visibleLayers}층만 보고 있어요. 내 그릇 무게는 나도 ${clock(round.revealAt)} 계량 때 알게 돼요.`}</p>
  </section>;
}

/** Who has filled a bowl so far, without showing what is in them. */
function Waiting({ round, me }: { round: MalatangRoundView; me: string }) {
  const name = useDisplayNameLookup();
  const others = round.bowls.filter(bowl => bowl.owner.id !== me);
  return <section className="malatang-card card" aria-label="담은 사람">
    <h2>그릇을 담은 사람 {round.bowls.length}명</h2>
    {others.length ? <ul className="malatang-people">{others.map(bowl => <li key={bowl.owner.id}>
      <Avatar username={bowl.owner.username} userId={bowl.owner.id} photoVersion={bowl.owner.photoVersion} artKey={bowl.owner.character} size={30} nameFormat="plain" />
      <span className="malatang-people-name">{name(bowl.owner.username, bowl.owner.displayName)}</span><small><Pic className="malatang-lid" src={`${ART}/bowl-covered.webp`} fallback="🥣" />뚜껑 덮음</small></li>)}</ul>
      : <p className="malatang-hint">아직 다른 사람은 담지 않았어요.</p>}
    <p className="malatang-hint">{round.mode === "target" ? `${clock(round.fillEndsAt)}까지 담고, 바로 저울에 올려요.` : `${clock(round.fillEndsAt)}에 뚜껑을 열고 서로의 그릇 무게를 맞혀요.`}</p>
  </section>;
}

/** Someone else's bowl: what shows, the hints for sale and the guess. */
function GuessCard({ bowl, canGuess, gold, busy, guess, hint }: {
  bowl: MalatangBowlView; canGuess: boolean; gold: number; busy: string | null;
  guess: (owner: string, grams: number) => Promise<boolean>; hint: (owner: string, hint: MalatangHint) => Promise<boolean>;
}) {
  const name = useDisplayNameLookup();
  const [value, setValue] = useState(bowl.myGuess ? String(bowl.myGuess) : "");
  useEffect(() => { if (bowl.myGuess !== null) setValue(String(bowl.myGuess)); }, [bowl.myGuess]);
  const owner = honorific(name(bowl.owner.username, bowl.owner.displayName));
  const parsed = Number(value), valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= MALATANG_RULES.maxGuess;
  const mayBeBuried = bowl.buried === null ? bowl.layers.length >= MALATANG_RULES.visibleLayers : bowl.buried > 0;
  return <section className="malatang-card card" aria-label={`${owner}의 그릇`}>
    <div className="malatang-head malatang-owner">
      <Avatar username={bowl.owner.username} userId={bowl.owner.id} photoVersion={bowl.owner.photoVersion} artKey={bowl.owner.character} size={34} nameFormat="plain" />
      <h2>{owner}의 그릇</h2>
      {bowl.taps !== null && <span className="malatang-chip">{bowl.taps}번 담음</span>}
    </div>
    <BowlScene layers={bowl.layers} />
    <Heap layers={bowl.layers} buried={bowl.buried} unknownBelow={bowl.buried === null && bowl.layers.length >= MALATANG_RULES.visibleLayers} bottom={bowl.bottom} />
    {bowl.volume !== null && <Fullness volume={bowl.volume} />}
    {canGuess && <div className="malatang-hints">{(["side", "bottom"] as const).map(id => {
      const owned = bowl.myHints.includes(id), pointless = id === "bottom" && !mayBeBuried;
      return <button key={id} type="button" className="secondary-button malatang-hint-button" title={MALATANG_HINTS[id].body}
        disabled={owned || pointless || gold < MALATANG_RULES.hintGold || busy !== null} onClick={() => void hint(bowl.owner.id, id)}>
        <Pic className="malatang-hint-art" src={`${ART}/hints/${id}.webp`} fallback={id === "side" ? "🔍" : "🥢"} />
        {owned ? `✓ ${MALATANG_HINTS[id].label}` : busy === `hint:${bowl.owner.id}:${id}` ? "들여다보는 중…" : `${MALATANG_HINTS[id].label} · ${MALATANG_RULES.hintGold}G`}
      </button>;
    })}</div>}
    {canGuess && <small className="malatang-hint">힌트를 하나 살 때마다 이 그릇에서 받는 점수가 {Math.round(MALATANG_RULES.hintFactor * 100)}%로 줄어요.</small>}
    {canGuess ? <form className="malatang-guess" onSubmit={event => { event.preventDefault(); if (valid) void guess(bowl.owner.id, parsed); }}>
      <label><span className="sr-only">{owner}의 그릇 무게</span>
        <input inputMode="numeric" pattern="[0-9]*" placeholder="예상 무게" value={value} onChange={event => setValue(event.target.value.replace(/\D/g, "").slice(0, 4))} /><b>g</b></label>
      <button type="submit" className="primary-button" disabled={!valid || busy !== null || parsed === bowl.myGuess}>
        {busy === `guess:${bowl.owner.id}` ? "적는 중…" : bowl.myGuess === null ? "이 무게로 찍기" : parsed === bowl.myGuess ? "찍어 뒀어요" : "고쳐 찍기"}</button>
    </form> : bowl.myGuess !== null && <p className="malatang-hint">내 예상: <b>{grams(bowl.myGuess)}</b></p>}
  </section>;
}

/** Grams per layer, from the taps' weights in bowl order. */
function layerWeights(bowl: MalatangBowlView): number[] {
  const units = bowl.units ?? [];
  let index = 0;
  return bowl.layers.map(layer => { const sum = units.slice(index, index + layer.count).reduce((total, unit) => total + unit.grams, 0); index += layer.count; return sum; });
}
/** The scale under one bowl: the number counts up once. */
function Scale({ total }: { total: number }) {
  const shown = useCountUp(total, 1200);
  return <div className="malatang-scale" role="img" aria-label={`저울 ${grams(total)}`}>
    <Pic className="malatang-scale-art" src={`${ART}/scale.webp`} fallback="⚖️" />
    <b aria-hidden="true">{grams(Math.round(shown))}</b>
  </div>;
}

function WeighIn({ round, me, character }: { round: MalatangRoundView; me: string; character: string }) {
  const name = useDisplayNameLookup();
  const who = (player: CatchmindPlayer) => (player.id === me ? "나" : honorific(name(player.username, player.displayName)));
  if (round.status === "void") return <section className="malatang-card card malatang-center" aria-label="무효">
    <Pic className="malatang-result-art" src={`${ART}/void.webp`} fallback="🥣" />
    <p className="malatang-hint">오늘은 그릇이 {MALATANG_RULES.minBowls}개가 안 돼서 무효예요. 담은 그릇 값({MALATANG_RULES.joinGold}G)은 그대로 받아요.</p>
  </section>;
  if (round.status === "open") return <p className="malatang-note card">사장님이 저울을 닦는 중이에요. 곧 계량 결과가 나와요.</p>;
  const bowls = [...round.bowls].sort((a, b) => (a.owner.id === me ? -1 : b.owner.id === me ? 1 : 0));
  const event = MALATANG_EVENT_TEXT[round.event];
  return <>
    {bowls.map(bowl => {
      const weights = layerWeights(bowl), raw = weights.reduce((sum, value) => sum + value, 0);
      const extra = bowl.extra ?? 0, adjust = (bowl.total ?? 0) - raw - extra;
      return <section key={bowl.owner.id} className="malatang-card card" aria-label={`${who(bowl.owner)}의 그릇 계량`}>
        <div className="malatang-head malatang-owner">
          <Avatar username={bowl.owner.username} userId={bowl.owner.id} photoVersion={bowl.owner.photoVersion} artKey={bowl.owner.character} size={34} nameFormat="plain" />
          <h2>{bowl.owner.id === me ? "내 그릇" : `${who(bowl.owner)}의 그릇`}</h2>
          {round.mode === "target" && round.target !== null && bowl.total !== null && <span className="malatang-chip">{signed(bowl.total - round.target)}g</span>}
        </div>
        {bowl.total !== null && <Scale total={bowl.total} />}
        <Heap layers={bowl.layers} weights={weights} />
        {(extra > 0 || adjust !== 0) && <p className="malatang-extra">{event.emoji} {event.title}: {signed(extra + adjust)}g</p>}
        {bowl.guesses.length > 0 && <ul className="malatang-guesses">{[...bowl.guesses].sort((a, b) => a.bp - b.bp).map(guess => <li key={guess.guesser.id} className={guess.guesser.id === me ? "is-me" : ""}>
          <span>{who(guess.guesser)}{guess.hints ? <small> · 힌트 {guess.hints}</small> : null}</span>
          <span>{grams(guess.grams)}</span><small>{errorText(guess.bp)} 차이</small><b>{guess.points ? `+${guess.points}점` : "0점"}</b>
        </li>)}</ul>}
      </section>;
    })}
    <Results round={round} me={me} character={character} />
  </>;
}

function Results({ round, me, character }: { round: MalatangRoundView; me: string; character: string }) {
  const name = useDisplayNameLookup();
  const who = (player: CatchmindPlayer) => (player.id === me ? "나" : honorific(name(player.username, player.displayName)));
  const mine = round.results.find(entry => entry.player.id === me);
  // The picture: paying for everyone, winning the day, or just eating.
  const hero = !mine ? null : round.bet?.payer.id === me ? { src: "result-pay", text: "오늘 마라탕은 내가 쏜다…", emoji: "🧾" }
    : (round.bet?.winner.id === me || (round.results[0]?.player.id === me && mine.points > 0)) ? { src: "result-win", text: "오늘의 1등!", emoji: "👑" }
      : { src: `eat/${character}`, text: "잘 먹겠습니다!", emoji: "🍜" };
  return <section className="malatang-card card" aria-label="오늘의 결과">
    <h2>오늘의 결과</h2>
    {hero && <figure className="malatang-hero"><Pic className="malatang-result-art" src={`${ART}/${hero.src}.webp`} fallback={hero.emoji} /><figcaption>{hero.text}</figcaption></figure>}
    <ol className="malatang-results">{round.results.map((result, index) => <li key={result.player.id} className={result.player.id === me ? "is-me" : ""}>
      <span className="malatang-rank">{index + 1}</span>
      <Avatar username={result.player.username} userId={result.player.id} photoVersion={result.player.photoVersion} artKey={result.player.character} size={30} nameFormat="plain" />
      <span className="malatang-result-name"><strong>{name(result.player.username, result.player.displayName)}</strong>
        <small>{round.mode === "target"
          ? result.bestBp === null ? "그릇 없음" : `${errorText(result.bestBp)} 차이`
          : `눈썰미 ${result.sight} · 블러핑 ${result.bluff}${result.fooled ? ` (${result.fooled}명 속임)` : ""}`}{result.bet ? ` · ${signed(result.bet)}G` : ""}</small></span>
      <b>{result.points}점</b>
    </li>)}</ol>
    {round.bet && <p className="malatang-bet">🧾 <b>꼴찌가 쏜다</b> — {who(round.bet.payer)}{round.bet.payer.id === me ? "가" : "이"} {who(round.bet.winner)}에게 마라탕값 {round.bet.amount}G를 쐈어요.</p>}
    {round.dumplings !== null && round.stockBp !== null && <p className="malatang-stock">🥟 오늘 물만두 {round.dumplings}개 → 민두래곤(MDRG) {signed(round.stockBp / 100)}%</p>}
  </section>;
}

type Engine = ReturnType<typeof previewMalatang> | null;
/** 그릇 갤러리: earlier weighed days, a page at a time. */
function History({ engine, me }: { engine: Engine; me: string }) {
  const name = useDisplayNameLookup();
  const [rounds, setRounds] = useState<MalatangRoundView[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = async (before?: string) => {
    setLoading(true); setError("");
    try {
      const page = engine ? engine.history(before) : await api.malatangHistory(before);
      setRounds(current => [...(before ? current ?? [] : []), ...page.rounds]); setNext(page.nextBefore);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "지난 그릇을 불러오지 못했어요."); }
    finally { setLoading(false); }
  };
  return <details className="malatang-card card malatang-more" onToggle={event => { if ((event.target as HTMLDetailsElement).open && rounds === null) void load(); }}>
    <summary>지난 그릇 갤러리</summary>
    {error && <p className="malatang-error">{error}</p>}
    {rounds === null ? <p className="malatang-hint">{loading ? "불러오는 중…" : ""}</p> : rounds.length === 0 ? <p className="malatang-hint">아직 저울에 올린 날이 없어요.</p> : rounds.map(round => {
      const mine = round.results.find(entry => entry.player.id === me);
      return <article key={round.date} className="malatang-past">
        <header><b>{dateLabel(round.date)}</b><small>{round.mode === "target" ? `딱 ${round.target}g` : MALATANG_EVENT_TEXT[round.event].title}{round.status === "void" ? " · 무효" : mine ? ` · 나 ${mine.points}점` : ""}</small></header>
        <ul>{round.bowls.map(bowl => <li key={bowl.owner.id}>
          <span>{bowl.owner.id === me ? "나" : name(bowl.owner.username, bowl.owner.displayName)}</span>
          <span className="malatang-strip" aria-hidden="true">{bowl.layers.slice().reverse().slice(0, 8).map((layer, index) => <Food key={index} id={layer.id} />)}</span>
          <b>{bowl.total !== null ? grams(bowl.total) : "-"}</b>
        </li>)}</ul>
      </article>;
    })}
    {next && <button type="button" className="secondary-button" disabled={loading} onClick={() => void load(next)}>{loading ? "불러오는 중…" : "더 보기"}</button>}
  </details>;
}

/** 마라탕 도감: what each ingredient has weighed so far. Unweighed ones stay a mystery. */
function Codex({ engine }: { engine: Engine }) {
  const [codex, setCodex] = useState<MalatangCodexResponse | null>(null);
  const [error, setError] = useState("");
  const load = async () => {
    try { setCodex(engine ? engine.codex() : await api.malatangCodex()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "도감을 불러오지 못했어요."); }
  };
  const stats = new Map(codex?.entries.map(entry => [entry.id, entry]) ?? []);
  return <details className="malatang-card card malatang-more" onToggle={event => { if ((event.target as HTMLDetailsElement).open) void load(); }}>
    <summary>마라탕 도감 {codex ? <small>{stats.size}/{MALATANG_INGREDIENTS.length}</small> : null}</summary>
    {error && <p className="malatang-error">{error}</p>}
    {codex && <>
      <p className="malatang-hint">지금까지 저울에 오른 그릇 {codex.bowls}개에서 잰 한 집게(한 개)의 무게예요. 아직 아무도 안 담은 재료는 비어 있어요.</p>
      {MALATANG_CATEGORIES.map(category => <section key={category.id} className="malatang-codex">
        <h3>{category.label}</h3>
        <ul>{MALATANG_INGREDIENTS.filter(item => item.category === category.id).map(item => {
          const entry = stats.get(item.id);
          return <li key={item.id} className={entry ? "" : "is-unknown"}>
            <span aria-hidden="true"><Food id={item.id} className={entry ? "" : "is-unknown"} /></span><b>{item.name}</b>
            <small>{entry ? `1${item.unit} 평균 ${entry.average}g${entry.min === entry.max ? "" : ` · ${entry.min}~${entry.max}g`} · ${entry.taps}번 잼` : "아직 안 재 봤어요"}</small>
          </li>;
        })}</ul>
      </section>)}
    </>}
  </details>;
}

function Rules() {
  const tiers = MALATANG_RULES.sightTiers;
  return <details className="malatang-rules card"><summary>게임 방법 &amp; 점수</summary><ol>
    <li>매일 13시까지 재료를 골라 그릇을 담아요(최대 {MALATANG_RULES.maxTaps}번). 그릇을 담으면 저녁에 {MALATANG_RULES.joinGold}G를 받아요.</li>
    <li>13시부터 18시까지 다른 사람 그릇의 위쪽 {MALATANG_RULES.visibleLayers}층과 그릇 높이를 보고 무게를 맞혀요. 18시에 모두 저울에 올려요.</li>
    <li>눈썰미 점수: 오차 {tiers.map(tier => `${tier.maxBp / 100}% 안 ${tier.points}점`).join(", ")}.</li>
    <li>블러핑 점수: 내 그릇을 {MALATANG_RULES.bluffTiers.map(tier => `${tier.minBp / 100}% 넘게 틀린 사람 한 명마다 ${tier.points}점`).join(", ")}.</li>
    <li>힌트(옆에서 보기·바닥 들춰보기)는 하나에 {MALATANG_RULES.hintGold}G예요. 힌트를 쓴 그릇은 점수가 {Math.round(MALATANG_RULES.hintFactor * 100)}%씩 줄어요.</li>
    <li>꼴찌가 쏜다: 내 그릇 말고 모든 그릇을 맞힌 사람끼리 눈썰미 점수를 겨뤄, 꼴찌가 1등에게 그날 마라탕값(100g당 {MALATANG_RULES.bet.pricePer100g}G)을 내요. 금요일은 목표 무게에서 가장 먼 사람이 내요.</li>
    <li>금요일은 딱 맞추기 챌린지예요. 18시까지 담고, 정해진 무게에 가까울수록 점수가 {MALATANG_RULES.targetMultiplier}배예요.</li>
    <li>그날 그릇에 담긴 물만두 수에 따라 민두래곤(MDRG) 주가가 움직여요.</li>
  </ol></details>;
}
