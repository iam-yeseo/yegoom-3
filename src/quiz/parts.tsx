import { quizPeople, quizRulesOf, type QuizCategory, type QuizEntry, type QuizLevel, type QuizResponse, type QuizResult } from "../../shared/quiz";
import { Avatar, Coin, useDisplayNameByIdLookup, useUsernameByIdLookup } from "../components/UI";
import { PersonRow } from "../components/Page";
import { gold, LEVEL_TONE } from "./format";

/** The pieces every page of the game shares: the question, its options, the
 * explanation and who took part. */
export function QuizTags({ category, level }: { category: QuizCategory; level: QuizLevel }) {
  return <p className="quiz-tags"><span className="tab-chip lavender">{category}</span><span className={`tab-chip ${LEVEL_TONE[level]}`}>{level}</span></p>;
}

/** The five options to read, not to press. `answer` is known only once the round has closed. */
export function QuizOptions({ options, mine, answer }: { options: string[]; mine: number | null; answer?: number }) {
  return <ol className="quiz-options" aria-label="보기">{options.map((option, i) => {
    const right = i === answer, chosen = i === mine;
    const state = right ? " is-answer" : !chosen ? " is-past" : answer === undefined ? " is-picked" : " is-miss";
    const tag = right ? chosen ? "내 답 · 정답" : "정답" : chosen ? "내 답" : "";
    return <li key={i} className={`quiz-option${state}`}><i>{i + 1}</i><span>{option}</span>{tag && <b>{tag}</b>}</li>;
  })}</ol>;
}

/** The question with its answer and why, after the round has closed. */
export function QuizSolution({ result, viewer, title }: { result: QuizResult; viewer: string; title?: React.ReactNode }) {
  const mine = result.entries.find(entry => entry.userId === viewer);
  return <section className="card tab-card quiz-card" aria-label={title ? "직전 문제" : "문제와 정답"}>
    {title}
    <QuizTags {...result} />
    <h3 className="quiz-question">{result.question}</h3>
    <QuizOptions options={result.options} mine={mine?.answer ?? null} answer={result.answer} />
    <div className="quiz-why"><strong>해설</strong><p>{result.explanation}</p></div>
  </section>;
}

/** "3번 · 정답 · 14초". Someone who gave no answer has no number to show. */
const did = ({ answer, seconds, cut }: QuizEntry, right: number) => answer === null ? `답 없음 · ${cut ? "문제 마감" : "시간 초과"}`
  : `${answer + 1}번 · ${answer === right ? "정답" : "오답"} · ${seconds}초`;
/** Everyone who opened the question, right or wrong, and what each really got. */
export function QuizPeople({ result, viewer }: { result: QuizResult; viewer: string }) {
  const name = useDisplayNameByIdLookup(), username = useUsernameByIdLookup();
  const { winners, entries, total, score } = result, { carry } = quizRulesOf(result);
  return <section className="card tab-card quiz-people" aria-label="참가자">
    <div className="tab-card-head">
      <h2>{entries.length ? `참가자 ${entries.length}명` : "아무도 풀지 않았어요"}</h2>
      {winners ? <b className="tab-chip mint">{gold(total)} · {score}점</b> : <b className="tab-chip yellow">{gold(total)}{carry && " 이월"}</b>}
    </div>
    {!winners && entries.length > 0 && <p className="quiz-note">{carry ? "맞힌 사람이 없어서 상금이 다음 문제로 넘어가요." : "맞힌 사람이 없어서 상금은 사라졌어요."}</p>}
    {entries.length > 0 && <ul className="person-list">{entries.map(entry => <PersonRow key={entry.userId} userId={entry.userId} username={username(entry.userId) ?? undefined}
      name={name(entry.userId, entry.displayName)} detail={did(entry, result.answer)} me={entry.userId === viewer}
      side={entry.gold || entry.points ? <span className="quiz-gain">{entry.gold > 0 && <b>+{gold(entry.gold)}</b>}{entry.points > 0 && <small>+{entry.points}점</small>}</span> : undefined} />)}</ul>}
  </section>;
}

/** Faces of those who have opened the question. What they chose stays secret. */
export function QuizTried({ tried }: { tried: QuizResponse["tried"] }) {
  const username = useUsernameByIdLookup();
  if (!tried.length) return <p className="quiz-tried">아직 아무도 안 열었어요</p>;
  return <p className="quiz-tried">{tried.slice(0, 5).map(person => <Avatar key={person.userId} userId={person.userId} username={username(person.userId) ?? undefined} size={28} nameFormat="plain" />)}
    <span>{quizPeople(tried.length)}이 도전했어요</span></p>;
}
export function QuizPrize({ amount }: { amount: number }) {
  return <p className="quiz-prize"><Coin size={22} /><span className="sr-only">상금 </span>{gold(amount)}</p>;
}
