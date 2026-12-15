import { arcadeSlot, arcadeSlotStart, type ArcadeGame } from "../../shared/balance";
import { soloClockLabel } from "../../shared/solo-hours";
import type { ArcadeSummary } from "../../shared/types";

/** The home tile before the preview has played anything (no engine import). */
export function previewArcadeSummary(game: ArcadeGame, now = Date.now()): ArcadeSummary {
  return { available: true, played: false, completed: false, made: 0, nextSlotAt: arcadeSlotStart(game, arcadeSlot(game, now) + 1), serverNow: now, isAdmin: false };
}
/** Home tile line: whether a set can be played now, else when the next opens. */
export function arcadeTileText(summary: ArcadeSummary, unit: string): string {
  if (summary.isAdmin) return "연습 모드";
  if (summary.available) return "이번 세트 도전 가능";
  const next = `다음 세트 ${soloClockLabel(summary.nextSlotAt, summary.serverNow)}`;
  return summary.completed ? `이번 세트 ${summary.made}${unit} · ${next}` : next;
}
