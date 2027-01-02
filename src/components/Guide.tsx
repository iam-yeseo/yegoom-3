import { Fragment } from "react";
import { closedText, fillLine, GUIDES, guideLines, type ClosableId, type Given, type GuideId, type Part } from "../../shared/guides";

/** One filled line: the numbers out of the settings stand out. */
export const GuideText = ({ parts }: { parts: readonly Part[] }) => <>{parts.map((part, at) => part.kind === "plain" || part.kind === "unknown" ? <Fragment key={at}>{part.text}</Fragment> : <strong key={at}>{part.text}</strong>)}</>;
const ROWS: readonly GuideId[] = ["wake", "commute", "offwork", "luck", "catchmind", "vault", "bingo", "lotto", "tag"];
/** 게임 방법 as it is now: the operator's words or the original ones (shared/guides.ts), with today's numbers in them. */
export function GuideList({ id, given = {}, lines = guideLines(id, given) }: { id: GuideId; given?: Given; lines?: readonly string[] }) {
  const values = GUIDES[id].values(given), shown = lines.map(line => line.split("\n").map(text => fillLine(text, values)));
  if (GUIDES[id].titled) return <dl className="quiz-rules">{shown.map(([title, body], at) => title && body && <div key={at}><dt><GuideText parts={title} /></dt><dd><GuideText parts={body} /></dd></div>)}</dl>;
  const List = ROWS.includes(id) ? "ul" : "ol";
  return <List className="rule-list">{shown.map(([parts], at) => parts && <li key={at}><GuideText parts={parts} /></li>)}</List>;
}
/** Why it cannot be played now: a heading and a sentence. */
export function ClosedText({ id, why }: { id: ClosableId; why: "rest" | "off" }) {
  const { title, body } = closedText(id, why);
  return <><h2>{title}</h2><p>{body.split("\n").map((line, at) => <Fragment key={at}>{at > 0 && <br />}{line}</Fragment>)}</p></>;
}
