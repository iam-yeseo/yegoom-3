import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "../../shared/types";
import { nextQuizSlot, quizCursor, type QuizResponse, type QuizResult } from "../../shared/quiz";
import { api, ApiFailure } from "../api";
import { offsetFromAnswer } from "../clock";
import { Toolbar } from "../components/UI";
import { QuizDetail } from "../quiz/Detail";
import { QuizLobby } from "../quiz/Lobby";
import { answerPreview, closePreview, createQuizPreview, latePreview, reopenPreview, startPreview, type QuizPreview } from "../quiz/preview";
import { QuizResultSheet } from "../quiz/ResultSheet";
import { QuizSolve } from "../quiz/Solve";
import "../quiz/quiz.css";

type Props = {
  user: User; onBack: () => void; demo: boolean; preview: QuizPreview | null;
  /** The question page, or one past question; the lobby when neither. */
  solving: boolean; resultId?: string;
  go: (path: string) => void;
  /** Like go, but leaves no way back to a page that no longer applies. */
  leave: (path: string) => void;
  onPreview: (game: QuizPreview) => void; onRefresh: () => void;
  transact: (action: () => Promise<QuizResponse>) => Promise<QuizResponse>;
};
const LOBBY = "/play/quiz";

/** 벼락퀴즈대회: one clock and one copy of the state behind its three pages, so
 * moving between them neither asks again nor restarts my seconds. */
export function Quiz(props: Props) {
  const { user, demo, preview, solving, resultId } = props;
  const [sample] = useState(() => demo ? preview ?? createQuizPreview(user) : null);
  const [live, setLive] = useState<QuizResponse | null>(null);
  const received = demo ? preview ?? sample : live;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sheet, setSheet] = useState<QuizResult | null>(null);
  const [linked, setLinked] = useState<QuizResult | null>(null);
  const offset = useRef<number | null>(null);
  const clock = () => Date.now() + (offset.current ?? 0);
  const [now, setNow] = useState(clock);
  // My time runs out here first; the server says so a moment later. Once over
  // it stays over, even if the next answer sets the clock back a little.
  const spent = useRef("");
  const { open, mine: told, solveUntil } = received?.summary ?? {};
  if (open && told === "solving" && solveUntil && now >= Date.parse(solveUntil)) spent.current = open.id;
  const mine = told === "solving" && spent.current === open!.id ? "late" : told;
  const data = received && mine !== told ? { ...received, summary: { ...received.summary, mine: mine!, solveUntil: null } } : received;
  const generation = useRef(0), writing = useRef(false);
  const latest = useRef({ data, props });
  latest.current = { data, props };

  /** Take in an answer from the server, and show the result of a round of mine that closed meanwhile. */
  const accept = useCallback((next: QuizResponse, sentAt: number) => {
    const { data: old, props } = latest.current;
    if (next.viewerId !== props.user.id) {
      props.onRefresh();
      throw new Error("계정이 바뀌었어요. 다시 접속해 주세요.");
    }
    offset.current = offsetFromAnswer(offset.current, next.serverTime, sentAt, Date.now());
    setLive(next);
    setNow(Date.now() + offset.current);
    const before = old?.summary;
    if (before?.open && before.open.id !== next.summary.open?.id && before.mine && before.mine !== "new") {
      const closed = next.history.find(result => result.id === before.open!.id);
      if (closed) setSheet(closed);
    }
    if (next.gold !== props.user.gold || (before && (before.open?.id !== next.summary.open?.id || before.lastId !== next.summary.lastId))) props.onRefresh();
  }, []);

  const load = useCallback(async (before?: string, keepError = false) => {
    if (demo || writing.current) return;
    const request = ++generation.current, sentAt = Date.now();
    setLoadingMore(!!before);
    try {
      const next = await api.quiz(user.id, before);
      if (request !== generation.current) return;
      const old = latest.current.data;
      // A round that closed meanwhile starts the list anew: ask again for its top.
      if (before && old?.summary.lastId !== next.summary.lastId) return void load();
      if (before && old) next.history = [...old.history, ...next.history];
      else if (old && old.summary.lastId === next.summary.lastId && old.history.length > next.history.length) {
        next.history = old.history; next.nextBefore = old.nextBefore;
      }
      accept(next, sentAt);
      if (!keepError) setError("");
    } catch (err) {
      if (request !== generation.current) return;
      if (err instanceof ApiFailure && (err.code === "ACCOUNT_CHANGED" || err.status === 401)) latest.current.props.onRefresh();
      setError(err instanceof Error ? err.message : "벼락퀴즈를 불러오지 못했어요.");
    } finally { if (request === generation.current) setLoadingMore(false); }
  }, [demo, user.id, accept]);

  useEffect(() => {
    if (demo) return;
    const visible = () => { if (!document.hidden) void load(); };
    void load();
    window.addEventListener("online", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      generation.current++;
      window.removeEventListener("online", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load, demo]);

  // The clocks run here. The server is asked again only when something ends:
  // my seconds, the round, or the ten-minute mark a new one can open on.
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(clock()), mine === "solving" ? 200 : 1000);
    return () => clearInterval(timer);
  }, [open, mine]);
  const closeDemo = useCallback(() => {
    const { data: game, props } = latest.current;
    if (!props.demo || !game?.summary.open) return;
    const next = closePreview(props.preview ?? sample!, props.user);
    props.onPreview(next);
    if (game.summary.mine && game.summary.mine !== "new") setSheet(next.history[0]!);
  }, [sample]);
  useEffect(() => {
    if (!received || (demo && !open)) return;
    const { open: round, mine, solveUntil } = received.summary, current = clock();
    const at = (end: number, sampled: () => void) => window.setTimeout(() => {
      if (demo) sampled();
      else if (!document.hidden) void load();
    }, end > current ? end - current + 150 : 1000);
    const closes = round ? Date.parse(round.closesAt) : nextQuizSlot(current), mineEnds = mine === "solving" && solveUntil ? Date.parse(solveUntil) : closes;
    const timers = [at(closes, closeDemo)];
    if (mineEnds < closes) timers.push(at(mineEnds, () => {
      const { props } = latest.current;
      props.onPreview(latePreview(props.preview ?? sample!));
    }));
    return () => timers.forEach(clearTimeout);
  }, [received, demo, open, load, closeDemo, sample]);

  // The question page is only for someone whose seconds are running.
  const over = solving && !!data && mine !== "solving";
  useEffect(() => { if (over) latest.current.props.leave(LOBBY); }, [over]);

  // A notification may point at a question that is not in the list yet.
  const shown = resultId ? data?.history.find(result => result.id === resultId) ?? (linked?.id === resultId ? linked : null) : null;
  const missing = !!resultId && !!data && !shown;
  useEffect(() => {
    if (!missing) return;
    if (demo) { latest.current.props.leave(LOBBY); return; }
    let cancelled = false;
    void api.quiz(user.id, quizCursor(resultId!)).then(page => {
      if (cancelled) return;
      const result = page.history.find(item => item.id === resultId);
      if (result) setLinked(result);
      else setError("아직 공개된 문제가 아니에요.");
    }).catch(() => { if (!cancelled) setError("지난 문제를 불러오지 못했어요."); });
    return () => { cancelled = true; };
  }, [missing, resultId, demo, user.id]);
  useEffect(() => { setError(""); }, [solving, resultId]);

  /** One write at a time. When its response is lost, the server says how it ended. */
  async function write(action: () => Promise<QuizResponse>): Promise<boolean> {
    if (writing.current) return false;
    writing.current = true;
    generation.current++;
    setLoadingMore(false);
    setBusy(true);
    setError("");
    const sentAt = Date.now();
    let failed = true;
    try {
      accept(await props.transact(action), sentAt);
      failed = false;
    } catch (err) {
      setError(err instanceof Error ? err.message : "문제를 확인하지 못했어요.");
      if (err instanceof ApiFailure && (err.code === "ACCOUNT_CHANGED" || err.status === 401)) props.onRefresh();
    }
    writing.current = false;
    setBusy(false);
    if (failed) void load(undefined, true);
    return !failed;
  }
  async function start() {
    if (!open || busy || mine !== "new" || clock() >= Date.parse(open.closesAt)) return;
    if (demo) props.onPreview(startPreview(preview ?? sample!, user));
    else if (!await write(() => api.quizStart(user.id, open.id))) return;
    setNow(clock());
    props.go(`${LOBBY}/solve`);
  }
  async function answer(choice: number) {
    if (!open || busy || mine !== "solving") return;
    if (demo) props.onPreview(answerPreview(preview ?? sample!, choice));
    else await write(() => api.quizAnswer(user.id, open.id, choice));
  }

  // The moment my seconds are over the lobby stands here, before the address follows.
  const lobby = !resultId && (!solving || over);
  const paper = solving && mine === "solving" ? data?.paper : null;
  const desktopInfo: [string, string] | undefined = !data ? undefined
    : shown ? ["지난 문제와 해설", "지난 문제"]
    : !open ? ["문제와 해설", "결과 공개"]
    : mine === "late" ? ["시간 안에 답을 내지 못했어요", "시간 초과"]
    : mine === "answered" ? ["내가 고른 답", "제출 완료"]
    : mine === "solving" ? ["정답을 골라 주세요", "풀이 중"]
    : ["문제가 열렸어요", user.role === "admin" ? "관전 중" : "참여 가능"];
  return <section className={`page quiz-page${paper ? " is-solving" : ""}`} data-tone="yellow">
    <Toolbar title={<>벼락퀴즈<span className="quiz-wide">대회</span></>} onBack={lobby ? props.onBack : () => props.go(LOBBY)} gold={user.gold} desktopInfo={desktopInfo} />
    <div className="page-body quiz-body">
      {error && !paper && <div className="card tab-card quiz-error" role="alert"><p>{error}</p>
        <button type="button" className="small-button" onClick={() => { setError(""); setLinked(null); void load(); }}>다시 확인</button></div>}
      {!data ? !error && <p className="page-note" role="status">구름을 살펴보는 중…</p>
        : paper && open ? <QuizSolve key={paper.roundId} paper={paper} round={open} now={now} busy={busy} error={error} onAnswer={choice => void answer(choice)} />
        : shown ? <QuizDetail result={shown} viewer={user.id} now={now} />
        : lobby ? <>
          <QuizLobby data={data} now={now} admin={user.role === "admin"} busy={busy} loadingMore={loadingMore}
            onStart={() => void start()} onResume={() => props.go(`${LOBBY}/solve`)} onOpen={id => props.go(`${LOBBY}/${id}`)}
            onMore={data.nextBefore ? () => void load(data.nextBefore!) : undefined} />
          {demo && <button type="button" className="text-button quiz-demo" onClick={() => {
            if (open) closeDemo();
            else { props.onPreview(reopenPreview(preview ?? sample!, user)); setNow(clock()); }
          }}>미리보기 · {open ? "지금 마감하기" : "다음 문제 열기"}</button>}
        </> : !error && <p className="page-note" role="status">지난 문제를 찾는 중…</p>}
    </div>
    {sheet && <QuizResultSheet key={sheet.id} result={sheet} viewer={user.id} onClose={() => setSheet(null)}
      onRead={() => { setSheet(null); props.go(`${LOBBY}/${sheet.id}`); }} />}
  </section>;
}
