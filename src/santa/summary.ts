import { useEffect, useMemo, useReducer } from "react";
import { SANTA_LAST_START_CUTOFF, SANTA_RECAP_END, SANTA_RECAP_START, SANTA_RULES, santaOpen, santaPhase, santaSlot, santaSlotStart } from "../../shared/balance";
import type { SantaSummary } from "../../shared/types";

/** Switch a mounted tile or card at the server's deadlines even without a reload. */
export function useSantaPhase(serverNow?: number) {
  // Preserve even sub-second offsets: a read just before 00:10 still has no report.
  const offset = useMemo(() => serverNow == null ? 0 : serverNow - Date.now(), [serverNow]);
  const [tick, refresh] = useReducer(value => value + 1, 0);
  const phase = santaPhase(Date.now() + offset);
  useEffect(() => {
    if (phase === "ended" || serverNow == null) return;
    const next = phase === "play" ? SANTA_LAST_START_CUTOFF : phase === "settling" ? SANTA_RECAP_START : SANTA_RECAP_END;
    const delay = next - (Date.now() + offset);
    const timer = window.setTimeout(refresh, Math.max(0, Math.min(delay, 2_147_483_647)));
    document.addEventListener("visibilitychange", refresh);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [phase, offset, serverNow, tick]);
  return phase;
}

/** The home tile before the preview has delivered anything (no engine import). */
export function previewSantaSummary(now = Date.now()): SantaSummary {
  return { open: santaOpen(now), available: santaPhase(now) === "play", played: false, completed: false, hits: 0,
    nextSlotAt: santaSlotStart(santaSlot(now) + 1), endsAt: SANTA_RULES.endsAt, serverNow: now, isAdmin: false };
}
/** When the next run opens: "오후 12시" or "자정". */
export const santaOpensAt = (time: number) => (new Date(time + 9 * 3_600_000).getUTCHours() === 12 ? "오후 12시" : "자정");
/** Home tile line. */
export function santaTileText(summary: SantaSummary, phase = santaPhase(summary.serverNow)): string {
  if (phase === "settling") return "결산 준비 중 · 0시 10분 공개";
  if (phase === "recap") return "12월 29일 0시 10분까지";
  if (summary.isAdmin) return "기록 구경하기";
  if (summary.available) return "지금 출발할 수 있어요";
  const next = summary.nextSlotAt >= summary.endsAt ? "올해 배달 끝" : `다음 배달 ${santaOpensAt(summary.nextSlotAt)}`;
  return summary.completed ? `이번 배달 ${summary.hits}곳 성공 · ${next}` : next;
}
