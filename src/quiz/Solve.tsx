import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { QUIZ_RULES } from "../../shared/balance";
import type { QuizPaper, QuizRound } from "../../shared/quiz";
import { BottomBar } from "../components/BottomBar";
import { useFit } from "./fit";
import { QuizTags } from "./parts";

/** How many options end under the bar, and whether the page has left its top. */
function useHidden(scrolls: boolean) {
  const options = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState({ below: 0, moved: false });
  useEffect(() => {
    if (!scrolls) return;
    const look = () => {
      const bar = document.querySelector(".bottom-bar")!.getBoundingClientRect().top;
      const below = [...options.current!.children].filter(option => option.getBoundingClientRect().bottom > bar).length, moved = window.scrollY > 0;
      setHidden(old => old.below === below && old.moved === moved ? old : { below, moved });
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => { window.removeEventListener("scroll", look); window.removeEventListener("resize", look); };
  }, [scrolls]);
  return { options, ...(scrolls ? hidden : { below: 0, moved: false }) };
}

/** 문제 풀기: the clock on top, the question, and one answer. */
export function QuizSolve({ paper, round, now, busy, error, onAnswer }: {
  paper: QuizPaper; round: QuizRound; now: number; busy: boolean; error: string; onAnswer: (answer: number) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const ms = Math.max(0, Date.parse(paper.until) - now), seconds = Math.ceil(ms / 1000);
  const last = seconds <= 10;
  const { options, below, moved } = useHidden(useFit(".quiz-options", 1, paper.roundId));
  // The whole option, not only the round button in it, and only as far as it takes.
  useLayoutEffect(() => { if (picked !== null) options.current!.children[picked]!.scrollIntoView({ block: "nearest" }); }, [picked, options]);
  return <>
    <div className={`quiz-clock${last ? " is-last" : ""}`}>
      <p role="timer"><b>{seconds}</b>초 남았어요</p>
      <div aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, ms / QUIZ_RULES.solveMs)})` }} /></div>
      <span className="sr-only" aria-live="assertive">{last && seconds > 0 ? "10초도 안 남았어요" : ""}</span>
    </div>
    <section className="card tab-card quiz-card" aria-label="문제">
      <QuizTags {...round} />
      <h2 className="quiz-question" id="quiz-question">{paper.question}</h2>
      <div className="quiz-options" role="radiogroup" aria-labelledby="quiz-question" ref={options}>{paper.options.map((option, i) =>
        <label key={i} className={`quiz-option${picked === i ? " is-picked" : ""}`}>
          <input type="radio" className="sr-only" name="quiz-answer" checked={picked === i} disabled={busy || !seconds} onChange={() => setPicked(i)} />
          <i aria-hidden="true">{i + 1}</i><span>{option}</span>
        </label>)}</div>
    </section>
    {/* The line over the button is there from the start: were it to come with the first choice, the bar would grow over the options. */}
    <BottomBar desktopInline label="정답 내기" keep=".quiz-option.is-picked" split={below > 0 || moved} note={<>
      {error ? <span className="bottom-bar-error" role="alert">{error}</span> : <span>{picked === null ? "답은 한 번만 낼 수 있어요" : "한 번 내면 바꿀 수 없어요"}</span>}
      {below > 0 ? <button type="button" onClick={() => options.current!.lastElementChild!.scrollIntoView({ block: "nearest" })}>보기 {below}개 더 ↓</button>
        : moved && <button type="button" onClick={() => window.scrollTo(0, 0)}>처음으로 ↑</button>}
    </>}>
      <button type="button" className="primary-button" disabled={picked === null || busy || !seconds} onClick={() => onAnswer(picked!)}>
        {!seconds ? "시간이 다 됐어요" : busy ? "내는 중…" : picked === null ? "보기를 골라 주세요" : `${picked + 1}번으로 정답 내기`}</button>
    </BottomBar>
  </>;
}
