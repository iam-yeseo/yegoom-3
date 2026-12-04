import type { ReactNode } from "react";
import type { LedgerEntry } from "../../shared/types";

// Ledger entries expose the display reason, including older rows without a game id.
// Match compound reasons like “별명 태그 뽑기” before the general claw-game label.
const reasonArt: ReadonlyArray<readonly [RegExp, string]> = [
  [/도전과제/, "/art/ledger/achievement.svg"],
  [/주식/, "/art/ledger/stock.svg"],
  [/별명\s?태그/, "/art/ledger/tag.svg"],
  [/출석/, "/art/ledger/attendance.svg"],
  [/기상/, "/art/ledger/wake.svg"],
  [/퇴근/, "/art/ledger/offwork.svg"],
  [/행운/, "/art/ledger/luck.svg"],
  [/슬롯/, "/art/ledger/slot.svg"],
  [/캐치/, "/art/tiles/catchmind.svg"],
  [/쿠지/, "/art/decor/kuji-drop.svg"],
  [/로또|스피또/, "/art/flat-shop/speetto/ticket.svg"],
  [/뽑기/, "/art/admin/claw.svg"],
  [/자유투/, "/art/tiles/freethrow.svg"],
  [/컬링/, "/art/tiles/curling.svg"],
  [/승부차기/, "/art/tiles/penalty.svg"],
  [/빙고/, "/art/tiles/bingo.svg"],
  [/변기|화장실/, "/art/tiles/toilet.svg"],
  [/마라탕/, "/art/tiles/malatang.svg"],
  [/초속 0cm|지하철/, "/art/tiles/subway.svg"],
  [/탐정단/, "/art/tiles/mystery.svg"],
  [/산타/, "/art/tiles/santa.svg"],
  [/런칭 기념 선물/, "/art/santa/gift-red.svg"],
];

export function reasonIcon(reason: string, currency: LedgerEntry["currency"]): string {
  const match = reasonArt.find(([pattern]) => pattern.test(reason));
  return match?.[1] ?? (currency === "gold" ? "/art/ledger/gold.svg" : "/art/ledger/score.svg");
}

/** One ledger line: leading icon (or avatar), title, detail and a signed amount. */
export function HistoryRow({ icon, leading, title, detail, amount, unit }: {
  icon?: string; leading?: ReactNode; title: ReactNode; detail: ReactNode; amount: number; unit: "G" | "점";
}) {
  return <div className="history-row">
    {leading ?? (icon && <span className="history-icon">
      <img src={icon} alt="" width={34} height={34} />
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
