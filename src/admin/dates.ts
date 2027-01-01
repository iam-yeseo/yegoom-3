const KST = 9 * 3_600_000;
/** Today (or the day of `at`) in Korea, as YYYY-MM-DD. */
export const kstDay = (at = Date.now()) => new Date(at + KST).toISOString().slice(0, 10);
export const kstClock = (at: number | string) => new Date(new Date(at).getTime() + KST).toISOString().slice(11, 16);
export const nextDay = (date: string, days = 1) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** '1월 4일' and, when it is not the day's start, the time. */
export function momentText(at: number | string): string {
  const day = kstDay(new Date(at).getTime()), time = kstClock(at), [h, m] = time.split(":").map(Number);
  return `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 ${h}시${m ? ` ${m}분` : ""}`;
}
export const won = (gold: number) => `${gold.toLocaleString("ko-KR")}G`;
export const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
export const explain = (error: unknown) => error instanceof Error ? error.message : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
