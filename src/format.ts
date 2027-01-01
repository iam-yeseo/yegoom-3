import { REST_RULES, type RestGame } from "../shared/balance";
/** Display formatting only. Date-only and clock-only values already represent KST. */
const kst = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function parts(value: string): Record<string, string> | null {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (date) return { year: date[1], month: date[2], day: date[3] };
  const time = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (time) return { hour: time[1], minute: time[2], second: time[3] ?? "00" };
  // A timestamp without an offset must not depend on the device's time zone.
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value) ? `${value}+09:00` : value;
  const parsed = new Date(iso);
  return Number.isFinite(parsed.getTime())
    ? Object.fromEntries(kst.formatToParts(parsed).map(part => [part.type, part.value]))
    : null;
}

export function formatDate(value: string): string {
  const p = parts(value);
  return p?.year ? `${p.year}년 ${p.month}월 ${p.day}일` : value;
}
export function formatTime(value: string): string {
  const p = parts(value);
  return p?.hour ? `${p.hour}시 ${p.minute}분` : value;
}
export function formatTimeSeconds(value: string): string {
  const p = parts(value);
  return p?.hour ? `${p.hour}시 ${p.minute}분 ${p.second}초` : value;
}
export function formatDateTime(value: string): string {
  const p = parts(value);
  return p?.year && p.hour ? `${p.year}년 ${p.month}월 ${p.day}일 ${p.hour}시 ${p.minute}분` : value;
}
/** "2026년 12월 28일" and "오후 2:20", for two short lines instead of one long one. */
export function formatDayAndTime(value: string): [day: string, time: string] {
  const p = parts(value);
  if (!p?.year || !p.hour) return [value, ""];
  const hour = Number(p.hour);
  return [`${p.year}년 ${Number(p.month)}월 ${Number(p.day)}일`, `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${p.minute}`];
}
/** "오늘 20시 52분", "어제 17시 48분", then "12월 20일 …": for lists of what just happened. */
export function formatRecent(value: string, now = Date.now()): string {
  const p = parts(value), today = parts(new Date(now).toISOString())!;
  if (!p?.year || !p.hour) return value;
  const day = (q: Record<string, string>) => Date.UTC(Number(q.year), Number(q.month) - 1, Number(q.day)) / 86_400_000;
  const ago = day(today) - day(p);
  const time = `${p.hour}시 ${p.minute}분`;
  if (ago === 0) return `오늘 ${time}`;
  if (ago === 1) return `어제 ${time}`;
  return `${p.year === today.year ? "" : `${p.year}년 `}${Number(p.month)}월 ${Number(p.day)}일 ${time}`;
}
/** "방금", "12분 전", "3시간 전", and from a day on the date and time. */
export function formatAgo(value: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(value)) / 60_000);
  if (!(minutes >= 0 && minutes < 24 * 60)) return minutes < 0 ? "방금" : formatRecent(value, now);
  if (minutes < 2) return "방금";
  return minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`;
}
/** "오늘", "어제", "3일 전에", and after a month "2025년 12월 28일에": when something was last done, for whom the hour does not matter. */
export function formatDaysAgo(value: string, now = Date.now()): string {
  const p = parts(value), today = parts(new Date(now).toISOString())!;
  if (!p?.year) return value;
  const day = (q: Record<string, string>) => Date.UTC(Number(q.year), Number(q.month) - 1, Number(q.day)) / 86_400_000;
  const ago = Math.max(0, day(today) - day(p));
  if (ago > 30) return `${p.year}년 ${Number(p.month)}월 ${Number(p.day)}일에`;
  return ago === 0 ? "오늘" : ago === 1 ? "어제" : `${ago}일 전에`;
}
/** The day a list is grouped under: "오늘", "어제", then "12월 20일". */
export function formatDay(value: string, now = Date.now()): string {
  return formatRecent(value, now).replace(/ \d{2}시 \d{2}분$/, "");
}

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
/** When something that rests opens again: the weekday within the coming week, otherwise the date. */
export function openingDay(at: string, now = Date.now()): string {
  const day = new Date(Date.parse(at) + 9 * 3_600_000);
  return Date.parse(at) - now < 6 * 86_400_000 ? `${DAYS[day.getUTCDay()]}요일` : `${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일`;
}
/** "주말과 공휴일에는 쉬어요." for the days a game rests, or nothing when it is open every day. */
export function restText(game: RestGame): string {
  const { weekend, holiday, extra } = REST_RULES.games[game];
  const days = [weekend && "주말", holiday && "공휴일"].filter(Boolean).join("과 ");
  return days ? `${days}에는 쉬어요.` : extra ? "운영자가 정한 날에는 쉬어요." : "";
}
