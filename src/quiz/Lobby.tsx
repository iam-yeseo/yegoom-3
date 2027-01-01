import { useState } from "react";
import { QUIZ_RULES } from "../../shared/balance";
import { rulesAt } from "../../shared/live";
import { quizCut, quizHours, quizPeople, quizRulesOf, quizTime, type QuizResponse, type QuizResult } from "../../shared/quiz";
import { BottomBar } from "../components/BottomBar";
import { FactRow, InfoRow, PageHero } from "../components/Page";
import { useDesktop } from "../desktop/viewport";
import { ExpandButton } from "../screens/GameTiles";
import { useFit } from "./fit";
import { gold, missed, span, when } from "./format";
import { QuizOptions, QuizPeople, QuizPrize, QuizSolution, QuizTags, QuizTried } from "./parts";

const OPEN = QUIZ_RULES.slotMs / 60_000;

type Props = {
  data: QuizResponse; now: number; admin: boolean; busy: boolean; loadingMore: boolean;
  onStart: () => void; onResume: () => void; onOpen: (id: string) => void; onMore?: () => void;
};
/** 문제가 열렸을 때, 답을 낸 뒤, 시간을 넘긴 뒤, 그리고 닫혀 있을 때의 첫 화면. */
export function QuizLobby(props: Props) {
  const { data, now, admin } = props;
  const { open, mine } = data.summary;
  const left = open ? Math.max(0, Math.ceil((Date.parse(open.closesAt) - now) / 1000)) : 0;
  const waiting = mine === "answered" || mine === "late";
  return <>
    {!open ? <Resting data={data} now={now} /> : waiting ? <Waiting data={data} left={left} /> : <Struck {...props} left={left} />}
    {!waiting && <QuizHistory {...props} history={open ? data.history : data.history.slice(1)} viewer={data.viewerId} hidden={!open && data.history.length < 2 && !props.onMore} />}
    <section className="card setting-list"><InfoRow label="게임 방법과 보상"><QuizRules /></InfoRow></section>
    {open && !admin && !waiting && <BottomBar desktopInline label="문제 풀기">
      <button type="button" className="primary-button" disabled={props.busy || !left} onClick={mine === "solving" ? props.onResume : props.onStart}>
        {!left ? "문제가 닫히고 있어요" : mine === "solving" ? "이어서 풀기" : props.busy ? "문제를 여는 중…" : "문제 풀기"}</button>
    </BottomBar>}
  </>;
}

/** A question is open and still unanswered. What it asks is not said yet. */
function Struck({ data, now, left, admin }: Props & { left: number }) {
  const desktop = useDesktop();
  const { mine, solveUntil } = data.summary, open = data.summary.open!, SOLVE = quizRulesOf(open).solveMs / 1000;
  const mineLeft = solveUntil ? Math.max(0, Math.ceil((Date.parse(solveUntil) - now) / 1000)) : 0;
  const [title, body] = admin ? ["운영자는 구경만 할 수 있어요", "문제와 정답은 닫힌 뒤에 모두에게 공개돼요."]
    : mine === "solving" ? [`${mineLeft}초 남았어요`, "나와 있는 동안에도 시간은 계속 가요. 얼른 돌아가세요."]
    : !left ? [missed(true), "곧 정답과 결과를 보여 드려요."]
    : left < SOLVE ? [`지금 누르면 ${left}초만 쓸 수 있어요`, "문제가 닫히면 답을 낼 수 없어요. 벼락보다 빨라야 해요."]
    : [`누르는 순간 ${SOLVE}초가 시작돼요`, "페이지를 나가도 시간은 계속 가요. 시간을 넘기면 이번 문제는 안 푼 걸로 남아요."];
  // What pressing the button costs has to be read before it is pressed.
  useFit(".quiz-strip", 3, `${open.id} ${mine} ${title} ${data.tried.length}`);
  return <>
    <section className="card tab-card quiz-card quiz-stage quiz-open" aria-label="열린 문제">
      <div className="tab-card-head"><h2>벼락이 떨어졌어요!</h2>
        <b className="tab-chip peach" role="timer">{!left ? "닫히는 중" : desktop ? `참여 마감까지 ${span(left)}` : `${span(left)} 남음`}</b>
      </div>
      <img className="quiz-art is-struck" src="/quiz/open.webp" alt="" width={150} height={150} fetchPriority="high" />
      <QuizPrize amount={open.total} />
      {open.carry > 0 && <p className="quiz-carry">지난 문제의 {gold(open.carry)}가 넘어와 더 커졌어요</p>}
      <FactRow label="문제 정보" facts={[["점수", `${open.score}점`], ["난이도", open.level], ["분야", open.category]]} />
      <QuizTried tried={data.tried} />
    </section>
    <div className="quiz-strip peach"><strong>{title}</strong><p>{body}</p></div>
  </>;
}

/** My part is over. Whether it was right is told only when the round closes. */
function Waiting({ data, left }: { data: QuizResponse; left: number }) {
  const { summary: { mine }, paper, myAnswer, tried } = data, open = data.summary.open!;
  const late = mine === "late", at = quizTime(open.closesAt), cut = !!paper && quizCut(paper.startedAt, open.closesAt);
  const chip = left ? `${span(left)} 뒤 공개` : "결과를 여는 중";
  return <>
    <section className="card tab-card quiz-card quiz-stage" aria-label="내 도전">
      <div className="tab-card-head"><h2>{late ? missed(cut) : "답을 냈어요"}</h2>
        <b className={`tab-chip ${late ? "grey" : "lavender"}`} role="timer">{chip}</b></div>
      {late ? <><img className="quiz-art" src="/quiz/carry.webp" alt="" width={130} height={130} />
        <p className="quiz-note">이번 문제는 안 푼 걸로 남아요.<br />정답은 {at}에 공개해요.</p></>
        : <><QuizPrize amount={open.total} /><QuizTried tried={tried} /></>}
    </section>
    {!late && <div className="quiz-strip lavender"><strong>맞았는지는 {at}에 알려드려요</strong><p>{quizRulesOf(open).split === "fast" ? "맞힌 사람이 여럿이면 빨리 푼 사람이 상금을 더 받아요." : "맞힌 사람이 여럿이면 상금과 점수를 똑같이 나눠요."}</p></div>}
    {paper && <section className="card tab-card quiz-card" aria-label="문제">
      <QuizTags {...open} />
      <h3 className="quiz-question">{paper.question}</h3>
      <QuizOptions options={paper.options} mine={myAnswer} />
    </section>}
  </>;
}

/** Between questions: what the next one inherits, and the last one in full. */
function Resting({ data, now }: { data: QuizResponse; now: number }) {
  const { carry, openedToday } = data.summary, last = data.history[0], hours = quizHours(now);
  const { firstHour, lastHour, minRounds, maxRounds } = rulesAt(QUIZ_RULES, now), tomorrow = rulesAt(QUIZ_RULES, now + 86_400_000);
  const often = `하루 ${range(minRounds, maxRounds)}번 열려요. 열리면 ${OPEN}분 동안 풀 수 있어요.`;
  const [title, body] = hours === "after" ? ["오늘 벼락은 여기까지예요", `내일 ${tomorrow.firstHour}시부터 다시 떨어져요. ${often}`]
    : hours === "before" ? [`벼락은 ${firstHour}시부터 떨어져요`, `${firstHour}시부터 ${lastHour}시 사이, ${often}`]
    : ["다음 벼락은 예고 없이 떨어져요", `${firstHour}시부터 ${lastHour}시 사이, ${often}`];
  return <>
    <PageHero caption={carry ? "다음 문제에 얹힐 상금" : "오늘 열린 문제"} art={<img src={`/quiz/${carry ? "carry" : "sleep"}.webp`} alt="" width={116} height={116} />}>
      <strong>{carry ? carry.toLocaleString("ko-KR") : openedToday}<small>{carry ? "G" : "개"}</small></strong>
    </PageHero>
    <div className="quiz-strip sky"><strong>{title}</strong><p>{body}</p></div>
    {last ? <>
      <QuizSolution result={last} viewer={data.viewerId} title={<div className="tab-card-head"><h2>직전 문제</h2><b className="tab-chip grey">{when(last.opensAt, now)}</b></div>} />
      <QuizPeople result={last} viewer={data.viewerId} />
    </> : <section className="card tab-card"><div className="tab-card-head"><h2>직전 문제</h2></div>
      <p className="list-empty">아직 낸 문제가 없어요. 첫 벼락을 기다리는 중이에요.</p></section>}
  </>;
}

const range = (low: number, high: number) => low === high ? `${low}` : `${low}~${high}`;
const SHOWN = 3;
function QuizHistory({ history, viewer, now, onOpen, onMore, loadingMore, hidden }: Props & { history: QuizResult[]; viewer: string; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  if (hidden || !history.length) return null;
  const rest = history.length - SHOWN;
  return <section className="card tab-card quiz-history" aria-label="지난 문제">
    <div className="tab-card-head"><h2>지난 문제</h2></div>
    <div id="quiz-past">{history.slice(0, open ? undefined : SHOWN).map(result => {
      const mine = result.entries.find(entry => entry.userId === viewer);
      const [tag, tone] = !result.winners ? quizRulesOf(result).carry ? ["이월", "yellow"] : ["정답자 없음", "grey"] : !mine ? ["안 풀었어요", "grey"] : mine.answer === null ? [mine.cut ? "문제 마감" : "시간 초과", "grey"]
        : mine.answer === result.answer ? ["정답", "mint"] : ["오답", "peach"];
      return <button type="button" key={result.id} className="quiz-past" onClick={() => onOpen(result.id)}>
        <span className="person-text"><strong>{result.question}</strong>
          <small>{when(result.opensAt, now)} · {result.winners ? `${quizPeople(result.winners)} 정답` : "정답자 없음"}</small></span>
        <span className={`tab-chip ${tone}`}>{tag}</span>
      </button>;
    })}</div>
    {open && onMore && <button type="button" className="small-button grey" disabled={loadingMore} onClick={onMore}>{loadingMore ? "불러오는 중…" : "이전 문제 더 보기"}</button>}
    {(rest > 0 || (!open && onMore)) && <ExpandButton label={onMore ? "지난 문제 더 펼치기" : `${rest}개 더 펼치기`} open={open} controls="quiz-past" onClick={() => setOpen(!open)} />}
  </section>;
}

function QuizRules() {
  const { firstHour, lastHour, minRounds, maxRounds, minPrize, maxPrize, minScore, maxScore, unit, carry, split, shares, dayGold } = QUIZ_RULES, SOLVE = QUIZ_RULES.solveMs / 1000;
  const scores = Array.from({ length: (maxScore - minScore) / unit + 1 }, (_, i) => minScore + unit * i).filter(Boolean).join("·");
  return <dl className="quiz-rules">{([
    ["언제 열려요?", `${firstHour}시부터 ${lastHour}시 사이, 하루 ${range(minRounds, maxRounds)}번 예고 없이 열려요. 한 번 열리면 ${OPEN}분 동안 풀 수 있어요.`],
    [`문제를 연 순간부터 ${SOLVE}초`, "페이지를 나가도 시간은 계속 가요. 시간을 넘기면 안 푼 걸로 남아요."],
    ["보기 다섯 개 중 정답은 하나", "답은 한 번만 낼 수 있고, 맞았는지는 문제가 닫히면 공개해요."],
    [`상금 ${minPrize === maxPrize ? gold(maxPrize) : `${minPrize.toLocaleString("ko-KR")}~${gold(maxPrize)}`}${scores ? `, 점수 ${scores}점` : ""}`, `${split === "fast"
      ? `상금은 빨리 푼 순서대로 ${shares.filter(Boolean).join(" : ")}으로 나누고, 점수는 똑같이 나눠요.` : "맞힌 사람끼리 똑같이 나눠요."} 나누고 남는 소수점 아래는 버려요.${
      dayGold ? ` 상금은 하루에 ${gold(dayGold)}까지 받을 수 있어요.` : ""}`],
    carry ? ["아무도 못 맞히면 이월", "상금은 다음 문제에 그대로 얹혀요. 점수는 넘어가지 않아요."] : ["아무도 못 맞히면", "상금과 점수는 사라져요. 다음 문제는 새 상금으로 열려요."],
  ] as [string, string][]).map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>;
}
