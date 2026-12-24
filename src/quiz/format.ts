import type { QuizLevel } from "../../shared/quiz";
import { quizDate, quizTime } from "../../shared/quiz";

export const gold = (amount: number) => `${amount.toLocaleString("ko-KR")}G`;
/** "8분 12초", "42초". */
export const span = (seconds: number) => seconds < 60 ? `${seconds}초` : `${Math.floor(seconds / 60)}분 ${seconds % 60}초`;
/** "오늘 14시 10분", "어제 13시 20분", "12월 22일 9시". */
export function when(at: string, now: number): string {
  const day = quizDate(at);
  if (day === quizDate(new Date(now).toISOString())) return `오늘 ${quizTime(at)}`;
  if (day === quizDate(new Date(now - 86_400_000).toISOString())) return `어제 ${quizTime(at)}`;
  return `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 ${quizTime(at)}`;
}
/** The chip's colour says how hard it is before the word is read. */
export const LEVEL_TONE: Record<QuizLevel, string> = {
  "매우 쉬움": "mint", "쉬움": "mint", "보통": "sky", "어려움": "yellow", "매우 어려움": "peach", "극악": "peach",
};
/** Why there is no answer. The round can close before my own seconds are up. */
export const missed = (cut: boolean) => cut ? "문제가 마감됐어요" : "시간 안에 답을 내지 못했어요";
