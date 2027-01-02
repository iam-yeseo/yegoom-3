import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { CATCHMIND_RULES, PLAY_RULES, rewardText, rulesFrom } from "../../shared/balance";
import { kstDateOf } from "../../shared/ranking-periods";
import { todayKst } from "../play-window";
import type { CatchmindAction, CatchmindInput, CatchmindRound, CatchmindState, User } from "../../shared/types";
import { useCatchmind } from "../catchmind";
import { catchmindKey, catchmindWordProblem, cleanCatchmindWord, suggestCatchmindWord } from "../../shared/catchmind";
import { BottomBar } from "../components/BottomBar";
import { DrawingCanvas } from "../components/DrawingCanvas";
import { InfoRow, PersonRow } from "../components/Page";
import { QuitDialog } from "../components/PlayShell";
import { SettingRow } from "../components/SettingSheet";
import { PreviousCatchmindRound } from "./CatchmindGallery";
import { honorific, Avatar, PersonName, Toolbar, useDisplayNameLookup } from "../components/UI";
import { confetti, flipY, hop, openSheet, pop, popIn, rise, shake, toast, useMountMotion, useOnChange } from "../motion";
import { formatTime } from "../format";
import "../catchmind.css";
import { GuideList } from "../components/Guide";
import { useNavigationGuard } from "../useNavigationGuard";

function HintTiles({ hint }: { hint: NonNullable<CatchmindRound["hint"]> }) {
  const first = useMountMotion<HTMLSpanElement>(element => flipY(element));
  return <div className="pg-hint" role="status" aria-label={`첫 글자 힌트: ${hint.firstCharacter}, ${hint.length}글자`}>
    {Array.from({ length: hint.length }, (_, i) => <span key={i} ref={i === 0 ? first : undefined}>{i === 0 ? hint.firstCharacter : ""}</span>)}
  </div>;
}
/** Every answer for screen readers; the visible record is the avatars in
 * FailCount, whose tooltips show each wrong answer. */
const GuessLog = memo(function GuessLog({ round }: { round: CatchmindRound }) {
  return <ul className="pg-wrong-words sr-only" aria-label="모두의 답">
    {round.guesses.map(guess => <li key={guess.id}><PersonName username={guess.player.username} fallback={guess.player.displayName} /> · {guess.answer}{guess.correct ? " · 정답" : ""}</li>)}
  </ul>;
}, (before, after) => before.round.id === after.round.id && JSON.stringify(before.round.guesses) === JSON.stringify(after.round.guesses));
function FailCount({ round, demo }: { round: CatchmindRound; demo: boolean }) {
  const nodes = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const ended = round.status === "ended";
  const rules = rulesFrom(CATCHMIND_RULES, round.createdAt);
  const hinted = round.wrongCount >= rules.hintAfter;
  const wrong = round.guesses.filter(guess => !guess.correct);
  useOnChange(round.wrongCount, before => {
    if (round.wrongCount > before) pop(nodes.current?.children[round.wrongCount - 1], 1.25);
  });
  useEffect(() => {
    if (open === null) return;
    const close = (event: PointerEvent) => { if (!nodes.current?.contains(event.target as Node)) setOpen(null); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return <section className="card tab-card pg-fails">
    <div className="tab-card-head"><h2>모두의 오답 {round.wrongCount}번</h2>
      <span>{ended ? round.winner ? "정답이 나왔어요" : "판이 끝났어요" : hinted ? `${rules.endAfter - round.wrongCount}번 더 틀리면 끝` : `${rules.hintAfter - round.wrongCount}번 더 틀리면 힌트`}</span></div>
    <div className="pg-fail-nodes" ref={nodes} aria-label={`오답 ${round.wrongCount}회, ${rules.endAfter}회면 종료`}>
      {Array.from({ length: rules.endAfter }, (_, i) => {
        const guess = i < round.wrongCount ? wrong[i] : undefined;
        const edge = i < 2 ? "left" : i > rules.endAfter - 3 ? "right" : "";
        const className = `${i < round.wrongCount ? "hit" : ""} ${guess ? "who" : ""} ${i === rules.hintAfter - 1 ? "hint" : ""} ${open === i ? "open" : ""} ${edge}`;
        if (guess) return <span key={i} className={className}>
          <button type="button" aria-label={`${i + 1}번째 오답: ${guess.answer}`} aria-expanded={open === i} onClick={() => setOpen(current => current === i ? null : i)}>
            <Avatar username={guess.player.username} userId={guess.player.id} photoVersion={guess.player.photoVersion} artKey={demo ? undefined : guess.player.character} size={30} />
          </button>
          <em className="pg-fail-tip" role="tooltip">{guess.answer}</em>
        </span>;
        return <span key={i} className={className}>
          {i < round.wrongCount ? "×" : i === rules.hintAfter - 1 ? "힌트" : i === rules.endAfter - 1 ? "끝" : i + 1}
        </span>;
      })}
    </div>
    {round.hint && !ended && <HintTiles key={round.id} hint={round.hint} />}
  </section>;
}
const Picture = memo(function Picture({ round, mine = false, result = false, fresh = true, demo }: {
  round: CatchmindRound; mine?: boolean; result?: boolean; /** Published today: a right answer still scores. */ fresh?: boolean; demo: boolean;
}) {
  const displayNameOf = useDisplayNameLookup(), rules = rulesFrom(CATCHMIND_RULES, round.createdAt);
  return <section className={`card pg-drawing-card${result ? " pg-result-picture" : ""}`}>
    <div className="pg-author">
      <Avatar username={round.drawer.username} userId={round.drawer.id} photoVersion={round.drawer.photoVersion} artKey={demo ? undefined : round.drawer.character} size={32} />
      <span className="person-text"><strong>{mine ? "내가 그린 그림" : <><PersonName username={round.drawer.username} fallback={round.drawer.displayName} />의 그림</>}</strong>
        <small><span className="cm-round-label">제 {round.number}판</span>{round.publishedAt && ` · ${formatTime(round.publishedAt)}`}</small></span>
      {result ? <span className="tab-chip yellow">정답 공개</span> : <span className="tab-chip peach">맞히면 {rewardText(fresh ? rules.score : 0, rules.gold, "박수", " · ")}</span>}
    </div>
    <div className="pg-picture">{round.image ? <img src={round.image} decoding="async" alt={`${honorific(displayNameOf(round.drawer.username, round.drawer.displayName))}이 그린 그림`} /> : <p className="page-note">공개된 그림이 없어요.</p>}</div>
    {(result || mine) && round.word && <p className="pg-prompt"><span>정답</span><strong>{round.word}</strong></p>}
  </section>;
}, (before, after) => before.demo === after.demo && before.result === after.result && before.mine === after.mine && before.fresh === after.fresh
  && before.round.id === after.round.id && before.round.image === after.round.image
  && before.round.word === after.round.word && before.round.publishedAt === after.round.publishedAt
  && JSON.stringify(before.round.drawer) === JSON.stringify(after.round.drawer));
function Result({ state, user, demo }: { state: CatchmindState; user: User; demo: boolean }) {
  const round = state.round!, rules = rulesFrom(CATCHMIND_RULES, round.createdAt);
  const winner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!round.winner) return;
    popIn(winner.current);
    confetti(winner.current);
    hop(winner.current?.querySelector(".avatar"));
  }, [round.id, round.winner?.id]);
  return <>
    <Picture round={round} result demo={demo} />
    {round.winner ? <section className="card tab-card pg-winner" ref={winner} aria-label="맞힌 사람">
      <Avatar username={round.winner.username} userId={round.winner.id} photoVersion={round.winner.photoVersion} artKey={demo ? undefined : round.winner.character} size={46} />
      <div><h2>{round.winner.id === user.id ? "내가 맞혔어요!" : <><PersonName username={round.winner.username} fallback={round.winner.displayName} />이 맞혔어요</>}</h2>
        <p className="pg-winner-points">{round.winnerScored && !!rules.score && <span className="tab-chip peach">+{rules.score}점</span>}{!!rules.gold && <span className="tab-chip yellow">+{rules.gold}G</span>}
          {!round.winnerScored && <small>마감 뒤에 맞혀서 점수는 없어요</small>}</p></div>
    </section> : <section className="card tab-card pg-ended" role="status"><h2>{round.endReason === "manual" ? "출제자가 판을 마쳤어요" : "아무도 맞히지 못했어요"}</h2><p>보상 없이 판이 끝났어요.</p></section>}
    <FailCount round={round} demo={demo} />
    <GuessLog round={round} />
    <section className="card person-card pg-next-player" aria-label="다음에 그릴 사람"><PersonRow as="div" username={state.turn?.username} userId={state.turn?.id}
      name={state.turn ? <PersonName username={state.turn.username} fallback={state.turn.displayName} /> : "차례를 기다리고 있어요"} detail="다음에 그릴 사람"
      side={state.turn && <span className={`tab-chip ${state.canNext ? "mint" : "grey"}`}>{state.canNext ? "내 차례예요" : "기다리는 중"}</span>} /></section>
  </>;
}

/** The answer the drawer writes. Once written it folds into one line, which leaves the
 * screen to the canvas and its tools; 바꾸기 opens it again. */
function WordCard({ number, word, onWord, previous, locked }: {
  number: number; word: string; onWord: (word: string) => void;
  /** The last round's answer, which is not suggested again. */
  previous?: string; locked: boolean;
}) {
  const [writing, setWriting] = useState(true);
  const [suggestion, setSuggestion] = useState(() => suggestCatchmindWord([previous]));
  const card = useRef<HTMLElement>(null);
  /** Who gets the focus when the card turns: it goes with what had it. */
  const focus = useRef(false);
  const written = !catchmindWordProblem(word);
  function turn(next: boolean) {
    focus.current = next || !!card.current?.contains(document.activeElement);
    setWriting(next);
  }
  useLayoutEffect(() => {
    if (focus.current) card.current!.querySelector<HTMLElement>("input, button")!.focus({ preventScroll: true });
    focus.current = false;
    if (!writing) window.scrollTo(0, 0);
  }, [writing]);
  // Leaving the card folds it, but the page moves then: a press on the canvas or a tool
  // is first let through to its click, and strokes in quick succession to the last one.
  useEffect(() => {
    if (!writing || !written) return;
    const inside = (target: EventTarget | null) => target instanceof Node && !!card.current?.contains(target);
    // Within until something else is pressed: the click that opened the card is still on its way.
    let down = false, within = true, timer = 0;
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(() => { if (!down) turn(false); }, 350); };
    const listeners: [string, (event: Event) => void][] = [
      ["pointerdown", event => { down = true; within = inside(event.target); clearTimeout(timer); }],
      ["pointerup", () => { down = false; if (!within) soon(); }],
      ["pointercancel", () => { down = false; }],
      ["click", () => { if (!within) turn(false); }],
      ["keydown", () => { within = false; }],
      ["focusout", event => { if (!down && !within && inside(event.target) && !inside((event as FocusEvent).relatedTarget)) soon(); }],
    ];
    for (const [name, listener] of listeners) document.addEventListener(name, listener);
    return () => { clearTimeout(timer); for (const [name, listener] of listeners) document.removeEventListener(name, listener); };
  }, [writing, written]);
  if (!writing) return <section className="card cm-word is-set" ref={card} aria-label="내가 정한 정답">
    <span>정답</span><strong>{cleanCatchmindWord(word)}</strong>
    <button type="button" className="small-button" aria-label="정답 바꾸기" disabled={locked} onClick={() => turn(true)}>바꾸기</button>
  </section>;
  return <section className="card tab-card cm-word" ref={card}>
    <div className="tab-card-head"><label htmlFor="cm-word-input">친구들이 맞힐 정답</label><span id="cm-word-note"><span className="cm-round-label">제 {number}판</span> · 나에게만 보여요</span></div>
    <input id="cm-word-input" value={word} onChange={event => onWord(event.target.value)} placeholder="정답을 적어 주세요" aria-describedby="cm-word-note"
      onKeyDown={event => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing || !written) return;
        event.preventDefault(); // or the same key presses 바꾸기, which gets the focus
        turn(false);
      }}
      maxLength={CATCHMIND_RULES.maxWordLength} disabled={locked} autoComplete="off" enterKeyHint="done" />
    <div className="cm-suggestion">
      <span>추천</span>
      <button type="button" className="cm-suggestion-word" disabled={locked} aria-label={`추천 제시어 ${suggestion} 정답 칸에 쓰기`} onClick={() => { onWord(suggestion); turn(false); }}>{suggestion}</button>
      <button type="button" className="cm-suggestion-change" disabled={locked} onClick={() => setSuggestion(current => suggestCatchmindWord([current, word]))}>다른 제시어</button>
    </div>
  </section>;
}

export function Catchmind({ user, onBack, demo = false }: { user: User; onBack: () => void; demo?: boolean }) {
  const displayNameOf = useDisplayNameLookup();
  const game = useCatchmind();
  // Publishing and guessing close at 23:50 and reopen at midnight on the
  // server's clock. The board's own permissions (state.canPublish/canGuess)
  // do not change with time, so both are checked wherever input is enabled.
  const closed = game.playClosed;
  const latest = useRef(game);
  latest.current = game;
  const [answer, setAnswer] = useState("");
  /** The answer the drawer is writing; sent together with the drawing. */
  const [word, setWord] = useState("");
  const wordRef = useRef(word);
  wordRef.current = word;
  const [acting, setActing] = useState(false);
  const actionInFlight = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const round = game.state?.round ?? null;
  const locked = acting || game.busy || Boolean(game.pending);
  const isDrawer = round?.drawer.id === user.id && user.role === "player";
  const pollInterval = round?.status === "draft" && isDrawer && !game.error ? null
    : round?.status === "open" ? CATCHMIND_RULES.pollIntervalMs : CATCHMIND_RULES.idlePollIntervalMs;
  useEffect(() => {
    if (document.visibilityState === "visible" && navigator.onLine) void latest.current.refresh().catch(() => {});
  }, []);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void latest.current.refresh().catch(() => {});
    };
    // Drawing has no interval. A visibility/online return still verifies the
    // session so a cookie switch cannot leave another account's private prompt.
    // When that read fails, it is repeated until one gets through.
    const timer = pollInterval === null ? undefined : window.setInterval(refresh, pollInterval);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [pollInterval]);
  // When the window flips, ask the server once: it confirms the new window and
  // brings anything that happened meanwhile. The drawer of a draft has no
  // interval, so this is their only read at 23:50 and at midnight. The words
  // and the drawing being written stay where they are: nothing is remounted.
  const windowSeen = useRef(closed);
  useEffect(() => {
    if (windowSeen.current === closed) return;
    windowSeen.current = closed;
    if (document.visibilityState === "visible" && navigator.onLine) void latest.current.refresh().catch(() => {});
  }, [closed]);
  const [skipReady, setSkipReady] = useState(false);
  useEffect(() => {
    setSkipReady(false);
    if (!game.state?.skipAvailableAt) return;
    const wait = Date.parse(game.state.skipAvailableAt) - game.serverNow();
    if (wait <= 0) { setSkipReady(true); return; }
    const timer = window.setTimeout(() => setSkipReady(true), wait);
    return () => window.clearTimeout(timer);
  }, [game.state?.skipAvailableAt, game.state?.turn?.id, game.serverNow]);
  useEffect(() => { setAnswer(""); }, [round?.id]);
  // A new draft starts blank (a draft from the old prompt flow keeps its prompt).
  useEffect(() => { setWord(round?.status === "draft" ? round.word ?? "" : ""); }, [round?.id]);
  useEffect(() => { if (!game.state?.canEnd) confirmation.current?.close(); }, [game.state?.canEnd]);
  useEffect(() => {
    if (confirming && confirmation.current) return openSheet(confirmation.current);
  }, [confirming]);
  useOnChange(round?.wrongCount, before => {
    if (typeof before === "number" && round && round.wrongCount > before) shake(form.current);
  });
  async function run(action: CatchmindAction, input: CatchmindInput, success?: string) {
    if (actionInFlight.current || game.busy) return false;
    actionInFlight.current = true;
    setActing(true);
    try {
      await game.mutate(action, input);
      if (success) toast(success);
      return true;
    } catch { return false; }
    finally { actionInFlight.current = false; setActing(false); }
  }
  const mutation = () => ({ requestId: crypto.randomUUID(), roundId: round?.id ?? null });
  async function guess(event: FormEvent) {
    event.preventDefault();
    if (!game.state?.canGuess || closed || locked || !catchmindKey(answer)) return;
    if (await run("guess", { ...mutation(), answer })) setAnswer("");
  }
  const publish = useCallback(async (image: string) => {
    const current = latest.current;
    const shown = current.state?.round;
    if (current.playClosed) throw new Error(PLAY_RULES.closedMessage);
    if (!shown || shown.id !== round?.id || !current.state?.canPublish
      || actionInFlight.current || current.busy || current.pending) throw new Error("그림을 올릴 차례인지 확인해 주세요.");
    const problem = catchmindWordProblem(wordRef.current);
    if (problem) throw new Error(problem);
    // Preserve the round shown by this canvas, even if polling finds a new one.
    await current.mutate("publish", { requestId: crypto.randomUUID(), roundId: shown.id, word: cleanCatchmindWord(wordRef.current), image });
    toast("그림을 올렸어요");
  }, [round?.id]);
  const wordProblem = catchmindWordProblem(word);
  const state = game.state;
  const galleryHref = `#${demo ? "/preview" : ""}/play/catchmind/gallery`;
  const fresh = !round?.publishedAt || kstDateOf(round.publishedAt) >= todayKst();
  const canSkip = Boolean(user.role === "player" && round?.status === "ended" && state?.turn && state.turn.id !== user.id && (state.canSkip || skipReady));
  const drawing = round?.status === "draft" && isDrawer;
  // Only the canvas has the drawing: leaving keeps the turn but loses the picture. Once a round has
  // been drawn in, every way out is watched; with the canvas blank again there is nothing to ask.
  const [drawnRound, setDrawnRound] = useState<string | null>(null);
  const hasDrawing = useRef(false);
  const onDrawing = useCallback((present: boolean) => {
    hasDrawing.current = present;
    if (present) setDrawnRound(round?.id ?? null);
  }, [round?.id]);
  const unsent = drawing && drawnRound === round.id;
  const [leaving, setLeaving] = useState<{ to: () => void } | null>(null);
  useEffect(() => { if (!unsent) setLeaving(null); }, [unsent]);
  const askToLeave = (to: () => void) => { if (unsent && hasDrawing.current) setLeaving({ to }); else leave(to); };
  const leave = useNavigationGuard(unsent, move => { if (leaving) setLeaving(null); else askToLeave(move ?? onBack); });
  return <section className="page catchmind-page">
    <Toolbar title={drawing ? "그림 그리기" : "캐치마인드"} onBack={() => askToLeave(onBack)} gold={user.gold}
      desktopInfo={drawing ? ["친구들이 맞힐 그림을 그려요", "같이 하기"] : undefined} />
    <div className="page-body">
      {user.role === "admin" && <p className="page-note">운영자 계정은 게임에 참여하지 않아요.</p>}
      {game.error && <div className="cm-error"><p className="form-message error" role="alert">{game.error}</p><button className="small-button" disabled={acting || game.busy} onClick={() => void game.refresh().catch(() => {})}>다시 불러오기</button></div>}
      {/* `pending` is recorded before every write so a lost response can be
          retried with the same identity; only surface it once that write is
          no longer in flight, i.e. its result really went missing. */}
      {game.pending && !game.busy && <div className="card tab-card cm-pending" role="status"><p>아직 처리 결과를 확인하지 못했어요. 같은 요청으로 다시 확인해 주세요.</p><button className="small-button" disabled={acting || game.busy} onClick={() => { if (game.pending) void run(game.pending.action, game.pending.input); }}>처리 결과 다시 확인</button></div>}
      {game.loading && !state && <p className="page-note" role="status">그림을 불러오는 중…</p>}
      {state && !round && <section className="card tab-card cm-waiting">
        <h2>누가 먼저 그려볼까요?</h2><p>그릴 차례를 맡으면 정답을 직접 정하고 그림을 그려요.</p>
      </section>}
      {state && round?.status === "draft" && (isDrawer ? <>
        <WordCard key={`word-${round.id}`} number={round.number} word={word} onWord={setWord} previous={state.previousRound?.answer} locked={locked} />
        <DrawingCanvas key={round.id} disabled={locked || !state.canPublish || closed} blockedReason={wordProblem ?? undefined} notice={closed ? PLAY_RULES.closedMessage : undefined}
          publishing={game.busy && game.pending?.action === "publish"} onPublish={publish} onDrawing={onDrawing} />
      </> : <section className="card tab-card cm-waiting">
        <Avatar username={round.drawer.username} userId={round.drawer.id} photoVersion={round.drawer.photoVersion} artKey={demo ? undefined : round.drawer.character} size={64} />
        <span className="cm-round-label">제 {round.number}판</span>
        {state.canNext ? <><h2>출제자가 자리를 비웠어요</h2><p>차례를 이어서 새 그림을 그려 주세요.</p></>
          : <><h2><PersonName username={round.drawer.username} fallback={round.drawer.displayName} />이 그림을 그리고 있어요</h2><p>그림이 올라오면 함께 맞혀 보세요.</p></>}
      </section>)}
      {state && round?.status === "open" && <>
        <Picture round={round} mine={isDrawer} fresh={fresh} demo={demo} />
        <FailCount round={round} demo={demo} />
        <GuessLog round={round} />
        {isDrawer && <p className="page-note">{closed ? PLAY_RULES.closedMessage : "내가 낸 그림에는 답할 수 없어요. 친구들의 답을 기다려 주세요."}</p>}
      </>}
      {state && round?.status === "ended" && <Result key={round.id} state={state} user={user} demo={demo} />}
      {state?.canClaim && !round && <BottomBar desktopInline label="그릴 차례 맡기"><button className="primary-button" disabled={locked} onClick={() => void run("claim", mutation())}>그리기 맡기</button></BottomBar>}
      {state && round && round.status !== "open" && !drawing && (state.canNext || canSkip) && <BottomBar desktopInline label="다음 그림"
        note={!state.canNext && `${honorific(displayNameOf(state.turn!.username, state.turn!.displayName))}이 아직 시작하지 않았어요.`}>
        {state.canNext ? <button className="primary-button" disabled={locked} onClick={() => void run("next", mutation())}>다음 그림 그리기</button>
          : <button className="secondary-button half" disabled={locked} onClick={() => { if (state.turn) void run("skip", { ...mutation(), expectedTurnId: state.turn.id }); }}>차례 넘기기</button>}
      </BottomBar>}
      {state && round?.status === "open" && user.role === "player" && !isDrawer && <BottomBar desktopInline label="정답 적기"
        note={closed ? PLAY_RULES.closedMessage : !fresh && `지난 날 그림이라 맞혀도 점수는 없고 골드만 받아요.`}>
        <form className="pg-answer" onSubmit={guess} ref={form}>
          <input aria-label="캐치마인드 정답" value={answer} onChange={event => setAnswer(event.target.value)} placeholder="정답을 적어 보세요" maxLength={CATCHMIND_RULES.maxAnswerLength}
            disabled={locked || !state.canGuess || closed} autoComplete="off" enterKeyHint="send" />
          <button type="submit" disabled={locked || !state.canGuess || closed || !catchmindKey(answer)}>{acting || game.busy ? "확인 중…" : "정답"}</button>
        </form>
      </BottomBar>}
      <PreviousCatchmindRound round={state?.previousRound ?? null} userId={user.id} demo={demo} galleryHref={galleryHref} loading={!state && game.loading} />
      <section className="card setting-list">
        <InfoRow label="게임 방법과 보상"><GuideList id="catchmind" /></InfoRow>
        {state?.canEnd && <SettingRow label="이번 판 끝내기" disabled={locked} onClick={() => setConfirming(true)} />}
      </section>
    </div>
    {leaving && unsent && <QuitDialog title="그리던 그림을 두고 나갈까요?" detail="지금 나가면 그리던 그림은 사라져요. 그릴 차례는 그대로라 다시 들어와서 새로 그릴 수 있어요."
      stay="계속 그리기" quit="나가기" onStay={() => setLeaving(null)} onQuit={() => { setLeaving(null); leave(leaving.to); }} />}
    <dialog className="cm-confirmation" ref={confirmation} aria-labelledby="cm-end-title" aria-describedby="cm-end-description" onClose={event => { if (!event.currentTarget.open) setConfirming(false); }} onClick={event => { if (event.target === event.currentTarget && !locked) event.currentTarget.close(); }}>
      <h2 id="cm-end-title">이번 판을 끝낼까요?</h2><p id="cm-end-description">정답을 공개하고 보상 없이 판을 끝내요. {state?.nextDrawer ? `다음 그리기 차례는 ${honorific(displayNameOf(state.nextDrawer.username, state.nextDrawer.displayName))}에게 넘어가요.` : "다음 출제자를 기다려요."}</p>
      <button className="primary-button" disabled={locked || !state?.canEnd} onClick={() => { confirmation.current?.close(); void run("end", mutation()); }}>판 종료</button>
      <button className="text-button" onClick={() => confirmation.current?.close()}>취소</button>
    </dialog>
  </section>;
}
