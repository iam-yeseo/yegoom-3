import { HALF_NAME, OLYMPICS, OLYMPIC_START, ceremonyAt, noonOf, type OlympicHalf, type OlympicMoment } from "../../shared/olympics/rules";
import type { OlympicsSummary } from "../../shared/olympics/types";

/** Pieces of text the home card and the Olympic screens share. */
export const goldText = (value: number) => `${value.toLocaleString("ko-KR")}G`;
/** "오늘 0시에", "내일 0시에", "1월 4일 0시에". */
export function openingText(now: number): string {
  const day = (time: number) => Math.floor((time + 9 * 3_600_000) / 86_400_000), left = day(OLYMPIC_START) - day(now);
  return left === 1 ? "내일 0시에" : "1월 4일 0시에";
}
export const daysToOpen = (now: number): number => Math.max(0, Math.floor((OLYMPIC_START + 9 * 3_600_000) / 86_400_000) - Math.floor((now + 9 * 3_600_000) / 86_400_000));
/** "1시간 50분", "9분", "1분 안". */
export function spanText(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return "1분 안";
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours ? `${hours}시간` : "", rest ? `${rest}분` : ""].filter(Boolean).join(" ");
}
export const closingText = (half: OlympicHalf): string => (half === "am" ? "낮 12시까지" : "22시까지");
export const closesAt = (date: string, half: OlympicHalf): number => (half === "am" ? noonOf(date) : ceremonyAt(date));
export const dayHalfText = (moment: OlympicMoment): string => `${moment.day}일째 · ${HALF_NAME[moment.half!]} 경기`;
/** "금메달 2개", or what the best medal of the evening was. */
export function medalText({ gold, silver, bronze }: { gold: number; silver: number; bronze: number }): string {
  const kinds = [[gold, "금메달"], [silver, "은메달"], [bronze, "동메달"]].filter(([count]) => count) as [number, string][];
  if (!kinds.length) return "";
  return kinds.length === 1 ? `${kinds[0]![1]} ${kinds[0]![0]}개` : `메달 ${gold + silver + bronze}개`;
}

export interface OlympicsCard { art: "torch" | "gold" | "cup"; title: string; sub: string; tone: "urgent" | "plain" | "sky" | "mint"; action: string; button: "strong" | "yellow" | "green" | "lavender"; to: string }
/** The one card on home, from the release until a day after the last ceremony. */
export function olympicsCard(summary: OlympicsSummary, now: number, nameOf: (userId: string) => string): OlympicsCard {
  const { phase, tonight } = summary;
  if (phase === "before") return { art: "torch", title: OLYMPICS.title, sub: `${openingText(now)} 시작해요`, tone: "sky", action: "미리 보기", button: "lavender", to: "/olympics" };
  if (phase === "ended") {
    const names = summary.champions.map(nameOf);
    return { art: "cup", title: names.length ? `${names.join(", ")}님이 우승!` : "올림픽이 끝났어요", sub: "최종 순위와 태그 보기", tone: "plain", action: "보러 가기", button: "yellow", to: "/olympics/final" };
  }
  if (phase === "ceremony") {
    const won = tonight ? medalText(tonight) : "";
    return { art: "gold", title: won ? `${won}를 땄어요` : "오늘 시상이 끝났어요", sub: tonight?.reward ? `오늘 받은 골드 ${goldText(tonight.reward)}` : "여덟 종목 결과를 확인해 보세요", tone: "mint", action: "결과 보기", button: "green", to: `/olympics/day/${summary.date}` };
  }
  if (summary.isAdmin) return { art: "torch", title: OLYMPICS.title, sub: `${dayHalfText(summary)} 진행 중`, tone: "plain", action: "순위 보기", button: "yellow", to: "/olympics" };
  if (summary.left) return { art: "torch", title: OLYMPICS.title, sub: `${closingText(summary.half!)} ${summary.left}종목`, tone: "urgent", action: "참가하기", button: "strong", to: "/olympics" };
  return summary.half === "am"
    ? { art: "torch", title: OLYMPICS.title, sub: "낮 12시에 오후 경기가 열려요", tone: "plain", action: "순위 보기", button: "yellow", to: "/olympics" }
    : { art: "torch", title: OLYMPICS.title, sub: "22시에 시상해요", tone: "plain", action: "순위 보기", button: "yellow", to: "/olympics" };
}
