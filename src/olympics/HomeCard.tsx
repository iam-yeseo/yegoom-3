import type { OlympicsSummary } from "../../shared/olympics/types";
import { useDisplayNameByIdLookup } from "../components/UI";
import { CUP, MEDAL_ART, TORCH } from "./art";
import { olympicsCard } from "./words";
import "./home-card.css";

const ART = { torch: TORCH, gold: MEDAL_ART[0], cup: CUP };
/** 제1회 예굼 올림픽 on home, above everything that is waiting for the reader. */
export function OlympicsHomeCard({ summary, now, paused, go }: { summary: OlympicsSummary; now: number; /** Switched off by the operator. */ paused: boolean; go: (path: string) => void }) {
  const nameOf = useDisplayNameByIdLookup();
  const card = olympicsCard(summary, now, id => nameOf(id, "친구"));
  const text = paused && summary.phase === "play" ? { ...card, sub: "잠시 쉬는 중이에요", tone: "plain" as const } : card;
  return <button type="button" className="card olympics-card" onClick={() => go(card.to)}>
    <img src={ART[card.art]} alt="" width="52" height="60" />
    <span className="olympics-card-text"><strong>{text.title}</strong><small data-tone={text.tone}>{text.sub}</small></span>
    <span className={`todo-action ${card.button}`}>{card.action}</span>
  </button>;
}
