import { ALL, KIND_NAMES, activeEvents, eventCap, eventText, type GameEvent } from "../../shared/events";
import { Chevron } from "./UI";
import "../happening.css";

const PREDICTIONS = ["wake", "commute", "offwork", "luck"];
/** Where the event can be used. */
const pathOf = ({ kind, target }: GameEvent) => kind === "sale" || kind === "free" ? (target === ALL ? "/shop" : `/shop/${target}`)
  : target === ALL ? "/games" : target === "attendance" ? "/attendance" : PREDICTIONS.includes(target) ? `/game/${target}` : `/play/${target}`;

/** One 이벤트 in the words a player reads. The operator's screen shows the same card before it is saved. */
export function EventCard({ event, go }: { event: GameEvent; go?: (path: string) => void }) {
  const cap = eventCap(event), body = <>
    <span><i>{KIND_NAMES[event.kind]}</i><strong>{event.name || "이벤트 이름"}</strong><small>{eventText(event)}{cap && ` ${cap}`}</small></span>
    {go && <Chevron direction="right" size={16} width={3} />}</>;
  return go ? <button type="button" className="card happening" data-kind={event.kind} onClick={() => go(pathOf(event))}>{body}</button> : <div className="card happening" data-kind={event.kind}>{body}</div>;
}
/** The events that are on now, at the top of 홈. */
export function EventCards({ now, go }: { now: number; go: (path: string) => void }) {
  return <>{activeEvents(now).map(event => <EventCard key={event.id} event={event} go={go} />)}</>;
}
