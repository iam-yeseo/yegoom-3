import { useState } from "react";
import { QUIZ_RULES } from "../../shared/balance";
import type { QuizPaper, QuizRound } from "../../shared/quiz";
import { BottomBar } from "../components/BottomBar";
import { QuizTags } from "./parts";

/** 문제 풀기: the clock on top, the question, and one answer. */
export function QuizSolve({ paper, round, now, busy, error, onAnswer }: {
  paper: QuizPaper; round: QuizRound; now: number; busy: boolean; error: string; onAnswer: (answer: number) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const ms = Math.max(0, Date.parse(paper.until) - now), seconds = Math.ceil(ms / 1000);
  const last = seconds <= 10;
  return <>
    <div className={`quiz-clock${last ? " is-last" : ""}`}>
      <p role="timer"><b>{seconds}</b>초 남았어요</p>
      <div aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, ms / QUIZ_RULES.solveMs)})` }} /></div>
      <span className="sr-only" aria-live="assertive">{last && seconds > 0 ? "10초도 안 남았어요" : ""}</span>
    </div>
    <section className="card tab-card quiz-card" aria-label="문제">
      <QuizTags {...round} />
      <h2 className="quiz-question" id="quiz-question">{paper.question}</h2>
      <div className="quiz-options" role="radiogroup" aria-labelledby="quiz-question">{paper.options.map((option, i) =>
        <label key={i} className={`quiz-option${picked === i ? " is-picked" : ""}`}>
          <input type="radio" className="sr-only" name="quiz-answer" checked={picked === i} disabled={busy || !seconds} onChange={() => setPicked(i)} />
          <i aria-hidden="true">{i + 1}</i><span>{option}</span>
        </label>)}</div>
    </section>
    <BottomBar label="정답 내기" note={error ? <span className="bottom-bar-error" role="alert">{error}</span> : picked !== null ? "한 번 내면 바꿀 수 없어요" : undefined}>
      <button type="button" className="primary-button" disabled={picked === null || busy || !seconds} onClick={() => onAnswer(picked!)}>
        {!seconds ? "시간이 다 됐어요" : busy ? "내는 중…" : picked === null ? "보기를 골라 주세요" : `${picked + 1}번으로 정답 내기`}</button>
    </BottomBar>
  </>;
}
