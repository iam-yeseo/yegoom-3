import { kstDateOf, kstTimestamp } from "../../shared/market-calendar";
import { snackWindow, type SnackSummary } from "../../shared/snack";

/** Preview days start at dinner time. Saturday and Sunday still show the day off. */
export function previewSnackSummary(date = kstDateOf(Date.now())): SnackSummary {
  const window = snackWindow(kstTimestamp(date, "18:00"));
  return { ...window, players: window.status === "open" ? 3 : 0, ordered: false };
}
