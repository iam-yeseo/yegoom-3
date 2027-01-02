import type { ReactNode } from "react";
import type { ScoreGame } from "../../shared/ranking-periods";
import { PREDICTION_ART } from "../prediction-art";
import { art, artSrc, type ArtKey } from "./UI";

type Icon = ArtKey | { src: string; tint: string };

/** Icons for ledger rows, shared by 내 정보 내역 and 랭킹 점수 기록. */
export const SCORE_GAME_ICONS: Record<ScoreGame, Icon> = {
  wake: "moon", commute: PREDICTION_ART.commute, offwork: "manta", luck: "monkey", catchmind: "bread", kuji: "drop", claw: "cat", freethrow: "bunny", curling: "manta", penalty: "monkey", bingo: "bread", toilet: "monkey", yacht: "axolotl", quiz: "moon", snack: { src: "/snack/rider.webp", tint: "#FFE6DF" }, santa: "drop", other: "axolotl",
};
/** Picks an icon for a ledger reason by the game it mentions (gold rows have no game reference). */
export function reasonIcon(reason: string): Icon {
  if (reason.includes("기상")) return PREDICTION_ART.wake;
  if (reason.includes("출근")) return PREDICTION_ART.commute;
  if (reason.includes("퇴근")) return PREDICTION_ART.offwork;
  if (reason.includes("행운")) return PREDICTION_ART.luck;
  if (reason.includes("주식")) return "monkey";
  if (reason.includes("캐치") || reason.includes("로또")) return "bread";
  if (reason.includes("쿠지") || reason.includes("스피또") || reason.includes("슬롯")) return "drop";
  if (reason.includes("예기요")) return SCORE_GAME_ICONS.snack;
  if (reason.includes("벼락퀴즈")) return "moon";
  if (reason.includes("뽑기")) return "cat";
  if (reason.includes("자유투") || reason.includes("금고")) return "bunny";
  if (reason.includes("산타")) return "drop";
  if (reason.includes("초속 0cm")) return "manta";
  return "axolotl";
}

/** A ledger row keeps the words of its day, and these two games were once written without the space. */
export const reasonText = (reason: string): string => reason.replace(/(기상|퇴근)시간/g, "$1 시간");

/** One ledger line: leading icon (or avatar), title, detail and a signed amount. */
export function HistoryRow({ icon, leading, title, detail, amount, unit }: {
  icon?: Icon; leading?: ReactNode; title: ReactNode; detail: ReactNode; amount: number; unit: "G" | "점";
}) {
  const character = typeof icon === "string", picture = typeof icon === "string" ? { src: artSrc(icon), tint: art[icon].tint } : icon;
  return <div className="history-row">
    {leading ?? (picture && <span className="history-icon" style={{ background: picture.tint }}>
      <img className={character ? "character" : undefined} src={picture.src} alt="" />
    </span>)}
    <span className="history-text">
      <strong>{title}</strong>
      <small>{detail}</small>
    </span>
    <b className={amount > 0 ? "gain" : "loss"}>
      {amount > 0 ? "+" : "−"}
      {Math.abs(amount).toLocaleString("ko-KR")}
      {unit}
    </b>
  </div>;
}
