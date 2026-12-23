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
