import type { OlympicsSummary } from "../../shared/olympics/types";
import { useEffect, useState } from "react";
import { useServerOffset } from "../clock";
import { useDisplayNameByIdLookup } from "../components/UI";
import { CUP, MEDAL_ART, TORCH } from "./art";
import { summaryAt } from "./summary";
import { hasUnsent } from "./unsent";
import { olympicsCard } from "./words";
import "./home-card.css";

const ART = { torch: TORCH, gold: MEDAL_ART[0], cup: CUP };
/** 제1회 예굼 올림픽 on home, above everything that is waiting for the reader. */
export function OlympicsHomeCard(props: { userId: string; summary: OlympicsSummary | null; /** Switched off by the operator. */ paused: boolean; go: (path: string) => void }) {
  return props.summary && <Card {...props} summary={props.summary} />;
}
function Card({ userId, summary: read, paused, go }: { userId: string; summary: OlympicsSummary; paused: boolean; go: (path: string) => void }) {
  const nameOf = useDisplayNameByIdLookup();
  const offset = useServerOffset(new Date(read.serverNow).toISOString()), now = Date.now() + offset;
  // Drawn again as the next session opens, and every minute for the words that count down.
  const [, tick] = useState(0);
  useEffect(() => {
    const timers = [window.setInterval(() => tick(value => value + 1), 60_000)];
    if (read.changesAt !== null) timers.push(window.setTimeout(() => tick(value => value + 1), Math.min(2_147_483_647, Math.max(0, read.changesAt - Date.now() - offset) + 100)));
    return () => { clearInterval(timers[0]); clearTimeout(timers[1]); };
  }, [read.changesAt, offset]);
  const summary = summaryAt(read, now);
  if (!summary) return null;
  const card = olympicsCard(summary, now, id => nameOf(id, "친구"));
  const text = summary.phase === "play" && hasUnsent(userId, summary.date) ? { ...card, sub: "아직 보내지 못한 기록이 있어요", tone: "urgent" as const, action: "보내기", button: "strong" as const }
    : paused && summary.phase === "play" ? { ...card, sub: "잠시 쉬는 중이에요", tone: "plain" as const } : card;
  return <button type="button" className="card olympics-card" onClick={() => go(card.to)}>
    <img src={ART[card.art]} alt="" width="52" height="60" />
    <span className="olympics-card-text"><strong>{text.title}</strong><small data-tone={text.tone}>{text.sub}</small></span>
    <span className={`todo-action ${text.button}`}>{text.action}</span>
  </button>;
}
