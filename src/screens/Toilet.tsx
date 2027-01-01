import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toiletWindow } from "../../shared/toilet";
import { TOILET_RULES, playClosed, rewardText } from "../../shared/balance";
import type { CatchmindPlayer, LedgerEntry, ToiletAction, ToiletPollResponse, ToiletRoundView, ToiletState, ToiletSummary, User } from "../../shared/types";
import { api, ApiFailure } from "../api";
import { BottomBar } from "../components/BottomBar";
import { InfoRow, PersonRow } from "../components/Page";
import { Toolbar, honorific, useDisplayNameLookup } from "../components/UI";
import { previewToilet } from "../toilet-preview";
import { useGameViewer } from "./use-game-viewer";
import "../toilet.css";

/** What the home row needs, taken from the round the screen already holds. */
function summaryOf(state: ToiletState, me: string): ToiletSummary {
  const round = state.current, short = (player: CatchmindPlayer | null | undefined) => (player ? { username: player.username, displayName: player.displayName } : null);
  if (!round) return { half: null, label: null, status: "closed", turn: null, loser: null, points: 0, pushes: 0, slots: 0 };
  return {
    half: round.half, label: round.label, status: round.status, turn: short(round.turn), loser: short(round.loser),
    points: round.results.find(entry => entry.player.id === me)?.points ?? 0, pushes: round.pushes.length, slots: round.slots,
  };
}
const minutesLeft = (until: number, now: number) => Math.max(1, Math.ceil((until - now) / 60_000));
const clock = (iso: string) => { const date = new Date(Date.parse(iso) + 9 * 3_600_000); return `${date.getUTCHours()}시${date.getUTCMinutes() ? ` ${date.getUTCMinutes()}분` : ""}`; };
const percent = (chance: number) => `${Math.round(chance * 100)}%`;

/** A picture that may not be there yet: until it loads, the emoji stands in. */
function Art({ src, fallback, className }: { src: string; fallback: string; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return failed ? <span className={`${className} toilet-emoji`} aria-hidden="true">{fallback}</span>
    : <img className={className} src={src} alt="" onError={() => setFailed(true)} />;
}

/** What the toilet is doing on screen right now. */
type Scene = "idle" | "drop" | "flush" | "boom";

export function Toilet({ user, onBack, demo = false, onSummary, onPreviewChange, onScored, onAccountChanged }: {
  user: User; onBack: () => void; demo?: boolean;
  onAccountChanged?: () => void;
  onSummary?: (summary: ToiletSummary) => void;
  onPreviewChange?: (summary: ToiletSummary, score: number, ledger: LedgerEntry[]) => void;
  /** The toilet burst: refresh the reader's score (signed in only). */
  onScored?: () => void;
}) {
  const admin = user.role === "admin";
  const viewer = useMemo<CatchmindPlayer>(() => ({ id: user.id, username: user.username, displayName: user.displayName, photoVersion: user.photoVersion ?? null, character: user.character ?? "axolotl" }),
    [user.id, user.username, user.displayName, user.photoVersion, user.character]);
  const engine = useMemo(() => (demo ? previewToilet(viewer, admin) : null), [demo, viewer, admin]);
  const [state, setState] = useState<ToiletState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [scene, setScene] = useState<Scene>("idle");
  const stamp = useRef<string | null>(null);
  const offset = useRef(0);
  const writing = useRef(false);
  const callbacks = useRef({ onSummary, onPreviewChange, onScored });
  callbacks.current = { onSummary, onPreviewChange, onScored };
  const scored = useRef<string | null>(null);
  const withViewer = useGameViewer(user.id, () => {
    stamp.current = null; scored.current = null;
    setState(null); setScene("idle"); setError("로그인한 계정을 다시 확인하고 있어요.");
  }, onAccountChanged);

  const apply = useCallback((next: ToiletPollResponse) => {
    offset.current = Date.parse(next.serverTime) - Date.now();
    setNow(Date.now() + offset.current);
    if ("unchanged" in next) return;
    stamp.current = next.stamp;
    setState(next.toilet);
    const summary = summaryOf(next.toilet, user.id);
    if (engine) callbacks.current.onPreviewChange?.(summary, engine.score, [...engine.ledger]);
    else {
      callbacks.current.onSummary?.(summary);
      // The round just burst while this screen watched: the weekly score changed.
      const round = next.toilet.current;
      if (round?.status === "burst") { if (scored.current !== null && scored.current !== round.id) callbacks.current.onScored?.(); scored.current = round.id; }
      else if (round) scored.current = "";
    }
  }, [engine, user.id]);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    try {
      const next = await withViewer("read", () => engine ? engine.read(stamp.current ?? undefined) : api.toilet(stamp.current ?? undefined));
      if (!next) return;
      if (stamp.current === null) setError("");
      apply(next);
    }
    catch (failure) { if (stamp.current === null) setError(failure instanceof Error ? failure.message : LOAD_ERROR); }
  }, [apply, engine, withViewer]);
  const live = state?.current?.status === "waiting" || state?.current?.status === "playing";
  useEffect(() => {
    void refresh();
    const tick = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(tick, engine ? 600 : live ? TOILET_RULES.pollIntervalMs : TOILET_RULES.idlePollIntervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [refresh, live, engine]);
  // The clock moves the skip countdown and the round's end even between polls.
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now() + offset.current), 15_000); return () => clearInterval(timer); }, []);

  const act = useCallback(async (action: ToiletAction) => {
    const round = state?.current;
    if (writing.current || !round?.turn) return;
    writing.current = true; setBusy(true); setError(""); setScene("drop");
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    try {
      // The poop falls while the server decides; the answer is shown once it lands.
      const input = { roundId: round.id, pushes: round.pushes.length, expectedTurnId: round.turn.id, expectedUserId: user.id, expectedStamp: stamp.current ?? undefined };
      const next = await withViewer("write", () => Promise.all([
        engine ? engine.mutate(action, input) : api.toiletAction(action, input),
        new Promise(resolve => setTimeout(resolve, reduced ? 0 : 900)),
      ]).then(([result]) => result));
      if (!next) return;
      apply(next);
      const burst = next.toilet.current?.id === round.id && next.toilet.current.status === "burst";
      setScene(burst ? "boom" : "flush");
      if (!burst) window.setTimeout(() => setScene(current => (current === "flush" ? "idle" : current)), reduced ? 600 : 1400);
    } catch (failure) {
      setScene("idle");
      setError(failure instanceof Error ? failure.message : "요청을 처리하지 못했어요.");
      if (failure instanceof ApiFailure && (failure.status === 409 || failure.code === "TIMEOUT")) { writing.current = false; void refresh(); }
    } finally { writing.current = false; setBusy(false); }
  }, [state, engine, apply, refresh, user.id, withViewer]);

  const round = state?.current ?? null;
  // A new round starts with a calm toilet.
  useEffect(() => { setScene("idle"); }, [round?.id]);
  return <section className="page" data-tone="sky">
    <Toolbar title="변기 폭파" onBack={onBack} gold={user.gold} />
    <div className="page-body">
      {!state ? <p className="toilet-note card">{error || "변기를 살펴보는 중…"}</p> : <>
        {error && <p className="toilet-error card" role="alert">{error}</p>}
        {round ? <Stage round={round} me={user.id} myTurn={state.canPush} scene={scene} />
          : <section className="card tab-card stack-card toilet-stage" aria-label="변기 폭파">
            <div className="toilet-scene is-calm"><Art className="toilet-art" src="/toilet/calm.webp" fallback="🚽" /></div>
            <p className="toilet-status">{toiletWindow(now) === null ? playClosed(now) ? "오늘 변기는 문을 닫았어요." : `${TOILET_RULES.open.am ? "오전" : "오후"}에만 변기가 열려요.`
              : `플레이어가 ${TOILET_RULES.minPlayers}명은 있어야 변기가 열려요.`}</p>
          </section>}
        <Controls round={round} state={state} me={user.id} admin={admin} busy={busy} now={now} act={act} />
        {round && <Seats round={round} me={user.id} />}
        {state.previous && <Previous round={state.previous} me={user.id} />}
        <section className="card setting-list"><InfoRow label="게임 방법과 보상"><Rules /></InfoRow></section>
      </>}
    </div>
  </section>;
}
const LOAD_ERROR = "변기 상황을 불러오지 못했어요.";

/** "나는", "min님은". */
const topic = (name: string) => `${name}${name === "나" ? "는" : "은"}`;
function useWho(me: string) {
  const name = useDisplayNameLookup();
  return (player: CatchmindPlayer) => (player.id === me ? "나" : honorific(name(player.username, player.displayName)));
}

/** The toilet, how likely it is to burst next, and whose turn it is. */
function Stage({ round, me, myTurn, scene }: { round: ToiletRoundView; me: string; myTurn: boolean; scene: Scene }) {
  const who = useWho(me);
  const burst = round.status === "burst", over = burst || round.status === "void";
  const nervous = !over && round.pushes.length >= round.slots * TOILET_RULES.nervousShare;
  const mood = burst || scene === "boom" ? "boom" : nervous ? "nervous" : "calm";
  const level = Math.min(1, round.pushes.length / round.slots);
  const last = round.pushes[round.pushes.length - 1];
  const lastBy = last ? round.order.find(player => player.id === last.by) : null, lastFor = last ? round.order.find(player => player.id === last.for) : null;
  const mine = round.results.find(entry => entry.player.id === me);
  const before = lastBy ? <span>{`방금 ${lastFor && lastFor.id !== lastBy.id ? `${lastBy.id === me ? "내가" : `${who(lastBy)}이`} ${who(lastFor)} 대신` : topic(who(lastBy))} 무사히 내렸어요.`}</span> : null;
  return <section className="card tab-card stack-card toilet-stage" aria-label={`${round.label} 변기`}>
    <div className="tab-card-head"><h2>{round.label} 변기</h2>
      <span className={`tab-chip ${burst ? "peach" : over ? "grey" : "sky"}`}>{over ? (burst ? "펑!" : "무효") : `${clock(round.endsAt)}까지`}</span></div>
    <div className={`toilet-scene is-${mood} scene-${scene}`}>
      {mood === "boom"
        ? <Art key="boom" className="toilet-art is-boom" src="/toilet/boom.webp" fallback="💥" />
        : <Art key={mood} className="toilet-art" src={`/toilet/${mood}.webp`} fallback="🚽" />}
      {scene === "drop" && <Art className="toilet-poop" src="/toilet/poop.webp" fallback="💩" />}
      {scene === "flush" && <span className="toilet-swirl" aria-hidden="true" />}
    </div>
    {!over && <div className="toilet-gauge">
      <span>다음에 터질 확률</span>
      <div><strong>{percent(round.chance)}</strong><span>수위 {round.pushes.length} / {round.slots}</span></div>
      <div className="toilet-gauge-bar" role="progressbar" aria-label="변기 수위" aria-valuemin={0} aria-valuemax={round.slots} aria-valuenow={round.pushes.length}><i style={{ width: `${level * 100}%` }} /></div>
    </div>}
    <p className="toilet-status" role="status" aria-live="polite">{
      burst ? <>{round.loser ? round.loser.id === me ? "내" : `${who(round.loser)}의` : "누군가의"} 차례에 변기가 터졌어요!{mine ? ` ${mine.points > 0 ? `+${mine.points}` : mine.points}점` : ""}</>
        : round.status === "void" ? "이번 판은 끝까지 안 터져서 무효예요."
          : scene === "drop" ? "끄응…"
            : scene === "flush" ? "휴, 무사히 내려갔어요."
              : myTurn ? <>내 차례예요! {before}</>
                : round.turn ? <>{round.turn.id === me ? "내" : `${who(round.turn)}의`} 차례예요. {before}</> : null
    }</p>
    {burst && mine && <Art className="toilet-result-art" src={mine.points < 0 ? "/toilet/result-lose.webp" : "/toilet/result-safe.webp"} fallback={mine.points < 0 ? "🪠" : "🧻"} />}
  </section>;
}

/** The pinned button: my push, a push for someone who left, or when the next round opens. */
function Controls({ round, state, me, admin, busy, now, act }: {
  round: ToiletRoundView | null; state: ToiletState; me: string; admin: boolean; busy: boolean; now: number; act: (action: ToiletAction) => Promise<void>;
}) {
  const who = useWho(me);
  const over = !round || round.status === "burst" || round.status === "void";
  const skipAt = state.skipAvailableAt ? Date.parse(state.skipAvailableAt) : NaN;
  const seated = !!round?.order.some(player => player.id === me);
  const waitingFor = round?.turn && round.turn.id !== me ? round.turn : null;
  const canSkip = !admin && seated && !!waitingFor && (state.canSkip || now >= skipAt);
  let note: ReactNode = admin ? "운영자는 구경만 할 수 있어요." : "", button: ReactNode;
  if (over) {
    const opens = clock(state.nextOpensAt);
    button = <button type="button" className="primary-button" disabled>{opens === "0시" ? "자정" : opens}에 다음 판이 열려요</button>;
  } else if (state.canPush) button = <button type="button" className="primary-button" disabled={busy} onClick={() => void act("push")}>{busy ? "볼일 보는 중…" : "볼일 보고 물 내리기"}</button>;
  else if (canSkip) {
    note = `대신 눌러도 터지면 ${who(waitingFor!)}이 져요.`;
    button = <button type="button" className="primary-button" disabled={busy} onClick={() => void act("skip")}>{busy ? "누르는 중…" : `${who(waitingFor!)} 대신 누르기`}</button>;
  } else {
    if (!admin) note = !seated ? "이번 판이 시작된 뒤에 들어와서 다음 판부터 참여해요."
      : waitingFor && Number.isFinite(skipAt) && skipAt - now < TOILET_RULES.skipAfterMs - 60_000 ? `${minutesLeft(skipAt, now)}분 뒤부터 대신 누를 수 있어요.` : "";
    button = <button type="button" className="primary-button" disabled>{waitingFor ? `${who(waitingFor)} 차례예요` : "차례를 확인하고 있어요"}</button>;
  }
  return <BottomBar desktopInline label="변기 폭파 진행" note={note}>{button}</BottomBar>;
}

/** Turn order: whose go it is, how often each has pushed, and what the burst paid. */
function Seats({ round, me }: { round: ToiletRoundView; me: string }) {
  const name = useDisplayNameLookup();
  const counts = new Map<string, number>();
  for (const push of round.pushes) counts.set(push.for, (counts.get(push.for) ?? 0) + 1);
  return <section className="card tab-card" aria-label="차례">
    <div className="tab-card-head"><h2>이번 판 순서</h2></div>
    <ol className="person-list toilet-seats">{round.order.map((player, index) => {
      const result = round.results.find(entry => entry.player.id === player.id), pushed = counts.get(player.id) ?? 0;
      const turn = round.turn?.id === player.id, mine = player.id === me;
      return <li key={player.id} className={turn ? "is-turn" : round.loser?.id === player.id ? "is-loser" : undefined}>
        <span className="toilet-seat-number">{index + 1}</span>
        <PersonRow as="div" username={player.username} userId={player.id} name={`${name(player.username, player.displayName)}${mine ? " (나)" : ""}`}
          detail={round.loser?.id === player.id ? "여기서 펑!" : pushed ? `${pushed}번 무사히 내림` : "아직 안 내렸어요"}
          side={result ? <b className={result.points < 0 ? "toilet-lose" : "toilet-gain"}>{result.points > 0 ? `+${result.points}` : result.points}점</b>
            : turn ? <b className="toilet-now">{mine ? "내 차례" : "지금 차례"}</b> : undefined} />
      </li>;
    })}</ol>
  </section>;
}

function Previous({ round, me }: { round: ToiletRoundView; me: string }) {
  const name = useDisplayNameLookup();
  const mine = round.results.find(entry => entry.player.id === me);
  return <section className="card tab-card toilet-previous" aria-label="지난 판">
    <div className="tab-card-head"><h2>지난 판</h2><span>{round.label}</span></div>
    <p>{round.status === "burst" && round.loser
      ? `${round.loser.id === me ? "내" : `${honorific(name(round.loser.username, round.loser.displayName))}의`} 차례에 ${round.pushes.length}번째로 터졌어요.${mine ? ` 나는 ${mine.points > 0 ? `+${mine.points}` : mine.points}점.` : ""}`
      : `${round.pushes.length}번 볼일을 봤지만 끝까지 안 터져서 무효가 됐어요.`}</p>
  </section>;
}

function Rules() {
  const { slotsPerPlayer: slots, open, loseScore, winScore, winGold, skipAfterMs } = TOILET_RULES;
  return <ol className="rule-list">
    <li>{open.am && open.pm ? "오전(0시~12시)과 오후(12시~밤 11시 50분)에 한 판씩 열려요." : open.am ? "오전(0시~12시)에 한 판 열려요." : "오후(12시~밤 11시 50분)에 한 판 열려요."} 활성 플레이어는 모두 자동으로 참여해요.</li>
    <li>정해진 순서대로 한 명씩 볼일을 보고 물을 내려요. 첫 차례는 판마다 한 칸씩 돌아가요(1-2-3 → 2-3-1 → 3-1-2).</li>
    <li>변기는 참가자 수 × {slots}번 안에 반드시 한 번 터져요. 물을 내릴수록 다음에 터질 확률이 올라가요. 누가 걸릴지는 모두 똑같이 운이에요.</li>
    <li>{loseScore ? `터진 차례의 사람은 ${Math.abs(loseScore)}점을 잃고, ` : ""}나머지는 모두 {rewardText(winScore, winGold, "박수")}{winGold ? "를" : winScore ? "을" : "를"} 받아요.</li>
    <li>차례가 {skipAfterMs / 60_000}분 넘게 멈춰 있으면 다른 참가자가 대신 누를 수 있어요. 대신 누르다 터지면 원래 차례인 사람이 져요.</li>
    <li>판이 끝날 때까지 안 터지면 그 판은 무효예요. 점수는 아무도 받지 않아요.</li>
  </ol>;
}
