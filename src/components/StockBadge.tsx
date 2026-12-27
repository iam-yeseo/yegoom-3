import { useState } from "react";
import type { StockInfo } from "../../shared/stocks";
import "./stock-badge.css";

/** The company logo (public/stocks/<ticker>.webp). If the image cannot load,
 * the ticker's two letters show on its pastel circle instead. */
export function StockBadge({ stock, size = "row", gray }: { stock: StockInfo; size?: "row" | "detail" | "small"; gray?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`stock-badge ${size} ${gray ? "gray" : ""} ${failed ? "" : "logo"}`} style={gray || !failed ? undefined : { background: stock.tint, color: stock.ink }} aria-hidden="true">
      {failed ? stock.badge : <img src={`/stocks/${stock.ticker}.webp`} alt="" draggable={false} decoding="async" onError={() => setFailed(true)} />}
    </span>
  );
}
