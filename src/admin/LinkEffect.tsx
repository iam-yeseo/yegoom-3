import { useState } from "react";
import { gameEffectBp, type LinkRule } from "../../shared/stock-games";
import { stockInfo } from "../../shared/stocks";
import type { GameId } from "../../shared/types";
import { useDraft } from "./draft";
import { won } from "./dates";

const DONE: Record<GameId, string> = { wake: "일어나면", commute: "출근하면", offwork: "퇴근하면", luck: "나오면" };
const USUAL_LUCK = 90;
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`;
/** What one result would do to the share under the values on the card, saved or not: the market's own formula. */
export function LinkEffect({ game }: { game: GameId }) {
  const draft = useDraft(), read = (key: string) => draft.read(`link.${game}.${key}`), luck = game === "luck";
  const rule = Object.fromEntries(["max", "percent", "drop", "better"].map(key => [key, read(key)])) as unknown as LinkRule;
  const steps = luck ? Array.from({ length: 21 }, (_, i) => 80 + i) : Array.from({ length: 17 }, (_, i) => (i - 8) * 15);
  const [picked, setPicked] = useState(luck ? 14 : 5);
  const effect = (step: number) => luck ? gameEffectBp(game, String(step), String(USUAL_LUCK), rule) : gameEffectBp(game, clock(720 + step), "12:00:00", rule);
  const stock = stockInfo(String(read("ticker")))!, at = steps[picked]!, bp = effect(at), limit = Number(draft.read("stock.dailyLimit")) * 10_000;
  const moved = Math.max(-limit, Math.min(limit, bp)), tone = moved > 0 ? "up" : moved < 0 ? "down" : "";
  const gap = luck ? at - USUAL_LUCK : at, size = Math.abs(gap), time = size >= 60 ? `${Math.floor(size / 60)}시간${size % 60 ? ` ${size % 60}분` : ""}` : `${size}분`;
  const words = !gap ? `평소대로 ${DONE[game]}` : luck ? `평소보다 ${size}점 ${gap > 0 ? "높게" : "낮게"} ${DONE[game]}` : `평소보다 ${time} ${gap < 0 ? "일찍" : "늦게"} ${DONE[game]}`;
  return <figure className="ops-effect">
    <figcaption><strong>{words}</strong><span className={tone}>{won(stock.listingPrice)} → <b>{won(Math.round(stock.listingPrice * (1 + moved / 10_000)))}</b> {moved > 0 ? "+" : ""}{Math.round(moved / 10) / 10}%</span></figcaption>
    <div aria-hidden="true">{steps.map((step, index) => { const value = Math.max(-limit, Math.min(limit, effect(step))); return <i key={step} className={`${value < 0 ? "down" : "up"}${index === picked ? " picked" : ""}`} style={{ "--size": `${Math.abs(value) / 3000 * 50}%` } as React.CSSProperties} />; })}</div>
    <input type="range" min={0} max={steps.length - 1} value={picked} aria-label={luck ? "나온 점수" : "평소와의 차이"} aria-valuetext={words} onChange={event => setPicked(Number(event.target.value))} />
    <p aria-hidden="true"><span>{luck ? "80점" : "2시간 일찍"}</span><span>{luck ? `평소 ${USUAL_LUCK}점` : "평소대로"}</span><span>{luck ? "100점" : "2시간 늦게"}</span></p>
  </figure>;
}
