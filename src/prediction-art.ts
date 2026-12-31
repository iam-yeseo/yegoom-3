import type { GameId } from "../shared/types";

/** The prediction games' pictures with the colour behind them, for home, the 게임 tab, 알림 and 내역. */
export const PREDICTION_ART: Record<GameId, { src: string; tint: string }> = {
  wake: { src: "/prediction/wake.webp", tint: "#E3F1FC" },
  commute: { src: "/prediction/commute.webp", tint: "#E3F6EE" },
  offwork: { src: "/prediction/offwork.webp", tint: "#FFF4CC" },
  luck: { src: "/prediction/luck.webp", tint: "#EEE8FC" },
};
