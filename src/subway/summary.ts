import { subwaySlot, subwaySlotStart } from "../../shared/balance";
import { soloClockLabel } from "../../shared/solo-hours";
import { subwayErrorLabel } from "../../shared/subway-engine";
import type { SubwayKind, SubwaySummary } from "../../shared/types";

/** The home tile before the preview has driven anything (no engine import). */
export function previewSubwaySummary(now = Date.now()): SubwaySummary {
  return { available: true, played: false, completed: false, kind: null, errorCm: null, gold: 0,
    nextSlotAt: subwaySlotStart(subwaySlot(now) + 1), serverNow: now, isAdmin: false };
}
/** Sparse schedules can span six dates. Use a calendar date beyond tomorrow. */
export function subwayHour(time: number, now: number): string {
  const local = new Date(time + 9 * 3_600_000);
  const day = Math.floor(local.getTime() / 86_400_000) - Math.floor((now + 9 * 3_600_000) / 86_400_000);
  if (Math.abs(day) <= 1) return soloClockLabel(time, now);
  return `${local.getUTCMonth() + 1}/${local.getUTCDate()} ${soloClockLabel(time, time)}`;
}
/** A recorded run in a few words: "+12cm", "−3cm" or "통과". */
export const subwayStopLabel = (kind: SubwayKind, errorCm: number) => (kind === "pass" ? "통과" : subwayErrorLabel(errorCm));
/** Home tile line. */
export function subwayTileText(summary: SubwaySummary): string {
  if (summary.isAdmin) return "기록 구경하기";
  if (summary.available) return "지금 운행할 수 있어요";
  if (!summary.played) return "자정에 다시 출발할 수 있어요";
  const next = `다음 열차 ${subwayHour(summary.nextSlotAt, summary.serverNow)}`;
  return summary.completed && summary.kind && summary.errorCm !== null ? `이번 운행 ${subwayStopLabel(summary.kind, summary.errorCm)} · ${next}` : next;
}
