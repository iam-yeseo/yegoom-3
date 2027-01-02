import { quizRulesOf, type QuizResult } from "../../shared/quiz";
import { PageHero } from "../components/Page";
import { when } from "./format";
import { QuizPeople, QuizSolution } from "./parts";

/** 지난 문제 자세히: one closed question, opened from the list or a notification. */
export function QuizDetail({ result, viewer, now }: { result: QuizResult; viewer: string; now: number }) {
  const mine = result.entries.find(entry => entry.userId === viewer);
  return <>
    <PageHero caption={`${when(result.opensAt, now)} · ${mine?.gold ? "내가 받은 상금" : result.winners || !quizRulesOf(result).carry ? "상금" : "넘어간 상금"}`}
      art={<img src={`/quiz/${mine?.gold ? "win" : result.winners ? "open" : "carry"}.webp`} alt="" width={116} height={116} />}>
      <strong>{(mine?.gold || result.total).toLocaleString("ko-KR")}<small>G</small></strong>
    </PageHero>
    <QuizSolution result={result} viewer={viewer} />
    <QuizPeople result={result} viewer={viewer} />
  </>;
}
