import { useEffect, useRef } from "react";
import { quizPeople, quizRulesOf, type QuizResult } from "../../shared/quiz";
import { CloseIcon } from "../components/UI";
import { confetti, openSheet } from "../motion";
import { gold, missed } from "./format";

function verdict(result: QuizResult, viewer: string): { title: string; body: string; won: boolean } {
  const { entries, winners, total, answer } = result;
  const mine = entries.find(entry => entry.userId === viewer), number = answer + 1;
  if (mine && mine.answer === answer) {
    const got = mine.gold ? `${gold(mine.gold)}${mine.points ? `와 ${mine.points}점을` : "를"}` : mine.points ? `${mine.points}점을` : "박수를";
    return { won: true, title: "정답이에요!", body: winners === 1 ? `혼자 맞혀서 ${got} 통째로 받았어요.`
      : quizRulesOf(result).split === "fast" ? `${quizPeople(winners)}이 맞혀서 나는 ${got} 받았어요.` : `${quizPeople(winners)}이 ${gold(total)}를 나눠 ${got} 받았어요.` };
  }
  const rest = winners ? `상금은 ${quizPeople(winners)}이 ${winners === 1 ? "가져갔어요" : "나눠 가졌어요"}.` : quizRulesOf(result).carry ? `${gold(total)}는 다음 문제에 얹혀요.` : "상금은 사라졌어요.";
  return { won: false, title: mine?.answer === null ? missed(mine.cut) : winners ? "아쉽게 틀렸어요" : "아무도 못 맞혔어요", body: `정답은 ${number}번이에요. ${rest}` };
}

/** 결과 창: once, when the round I tried closes while I am here. */
export function QuizResultSheet({ result, viewer, onClose, onRead }: { result: QuizResult; viewer: string; onClose: () => void; onRead: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), picture = useRef<HTMLImageElement>(null);
  const { title, body, won } = verdict(result, viewer);
  useEffect(() => openSheet(dialog.current!), []);
  useEffect(() => { if (won) confetti(picture.current); }, [won]);
  return <dialog ref={dialog} className="launch-dialog quiz-result" aria-labelledby="quiz-verdict"
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <button type="button" className="launch-dialog-close" onClick={onClose} aria-label="닫기"><CloseIcon /></button>
    <img ref={picture} src={`/quiz/${won ? "win" : "carry"}.webp`} alt="" width={132} height={132} />
    <h2 id="quiz-verdict">{title}</h2>
    <p>{body}</p>
    <button type="button" className="primary-button" onClick={onRead}>해설 보기</button>
  </dialog>;
}
