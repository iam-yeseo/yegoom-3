import { TOILET_RULES } from "../shared/balance";
import type { ToiletSummary } from "../shared/types";

/** The home row before the preview has been opened. In a file of its own, so the first screen
 * does not carry the whole preview game (src/toilet-preview.ts) with it. */
export const previewToiletSummary = (): ToiletSummary => ({ half: "pm", label: "오후", status: "waiting", turn: null, loser: null, points: 0, pushes: 0, slots: 3 * TOILET_RULES.slotsPerPlayer });
