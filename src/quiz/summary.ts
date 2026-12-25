import type { QuizSummary } from "../../shared/quiz";

/** The sample round on the preview's home: just struck, with a prize nobody won
 * last time on top. The questions themselves load with the game's screen. */
export function previewQuizSummary(now = Date.now()): QuizSummary {
  const opened = Math.floor(now / 60_000) * 60_000 - 60_000;
  const day = new Date(opened + 9 * 3_600_000).toISOString().slice(0, 10);
  return {
    open: { id: `${day}:0900`, opensAt: new Date(opened).toISOString(), closesAt: new Date(opened + 600_000).toISOString(),
      prize: 240, carry: 480, total: 720, score: 12, category: "과학/IT", level: "보통" },
    mine: "new", solveUntil: null, players: 2, openedToday: 1, carry: 0, lastId: null,
  };
}
