import type { SoloHours } from './operation-settings';

const HOUR = 3_600_000, DAY = 24 * HOUR, KST = 9 * HOUR;
const pad = (hour: number) => String(hour).padStart(2, '0');

/** KST refill times restart from the first hour each day. A 5-hour
 * interval starting at 09 gives 09, 14, 19 and then 09 the next day. */
export function soloHourList({ startHour, intervalHours }: SoloHours): number[] {
  return Array.from({ length: Math.ceil((24 - startHour) / intervalHours) }, (_, i) => startHour + i * intervalHours);
}
export function soloHoursText(hours: SoloHours) {
  const list = soloHourList(hours).map(pad);
  if (list.length > 1 && hours.intervalHours === 1) return `${list[0]}시부터 23시까지 매시 정각`;
  // Let long lists break at noon in the small game guides.
  if (list.length > 8) return `${list.slice(0, 6).join('·')}시, ${list.slice(6).join('·')}시`;
  return list.join('·') + '시';
}

/** A slot displayed before the first opening can be yesterday's last
 * one. A daily slot can even show the same hour for today and tomorrow. */
export function soloClockLabel(time: number, now: number) {
  const day = Math.floor((time + KST) / DAY) - Math.floor((now + KST) / DAY);
  const prefix = day < 0 ? '어제 ' : day > 0 ? '내일 ' : '';
  return `${prefix}${pad(new Date(time + KST).getUTCHours())}시`;
}

/** An admin can change tomorrow's hours after the page opened. Recheck
 * at KST midnight even if today's final window extends into the morning. */
export function soloRefreshDelay({ nextSlotAt, serverNow }: { nextSlotAt: number; serverNow: number }) {
  return Math.min(nextSlotAt - serverNow, DAY - (serverNow + KST) % DAY);
}
