import { subwaySlot, subwaySlotStart } from "../../shared/balance";
import { subwayErrorLabel } from "../../shared/subway-engine";
import type { SubwayKind, SubwaySummary } from "../../shared/types";

/** The home tile before the preview has driven anything (no engine import). */
export function previewSubwaySummary(now = Date.now()): SubwaySummary {
  return { available: true, played: false, completed: false, kind: null, errorCm: null, gold: 0,
    nextSlotAt: subwaySlotStart(subwaySlot(now) + 1), serverNow: now, isAdmin: false };
}
/** KST clock hour of an epoch time, e.g. "15시". */
export const subwayHour = (time: number) => `${String(new Date(time + 9 * 3_600_000).getUTCHours()).padStart(2, "0")}시`;
/** A recorded run in a few words: "+12cm", "−3cm" or "통과". */
export const subwayStopLabel = (kind: SubwayKind, errorCm: number) => (kind === "pass" ? "통과" : subwayErrorLabel(errorCm));
/** Home tile line. */
export function subwayTileText(summary: SubwaySummary): string {
  if (summary.isAdmin) return "기록 구경하기";
  if (summary.available) return "지금 운행할 수 있어요";
  const next = `다음 열차 ${subwayHour(summary.nextSlotAt)}`;
  return summary.completed && summary.kind && summary.errorCm !== null ? `이번 운행 ${subwayStopLabel(summary.kind, summary.errorCm)} · ${next}` : next;
}
