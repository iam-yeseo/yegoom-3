import type { BingoSummary } from "../shared/types";

/** The home row before the preview has opened anything. In a file of its own, so the first screen
 * does not carry the whole preview game (src/bingo-preview.ts) with it. */
export const previewBingoSummary = (): BingoSummary => ({ status: "idle", topic: null, leader: null, turn: null, winner: null, joined: false, players: 0 });
