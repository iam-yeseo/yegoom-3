import { OLYMPICS, OLYMPIC_END, OLYMPIC_SPORTS, olympicMoment } from "../../shared/olympics/rules";
import type { OlympicsSummary } from "../../shared/olympics/types";

/** The home card before the preview's own event was opened (no engines imported):
 * the morning of January 6 with five sports to go, as src/olympics/preview.ts sets it. */
export function previewOlympicsSummary(isAdmin = false): OlympicsSummary {
  const serverNow = Date.parse("2027-01-06T10:24:00+09:00");
  return { ...olympicMoment(serverNow), serverNow, isAdmin, left: isAdmin ? 0 : 5, tonight: null, champions: [] };
}
/** The summary as it stands at `now`: a session that has ended since it was read
 * opens the next one at once. Null once the event is a day behind. */
export function summaryAt(summary: OlympicsSummary, now: number): OlympicsSummary | null {
  if (now >= OLYMPIC_END + OLYMPICS.afterglowMs) return null;
  if (summary.changesAt === null || now < summary.changesAt) return summary;
  const moment = olympicMoment(now);
  return { ...summary, ...moment, left: moment.phase === "play" && !summary.isAdmin ? OLYMPIC_SPORTS.length : 0, tonight: null, champions: [] };
}
