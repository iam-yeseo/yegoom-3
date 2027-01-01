import { DAILY_FREE, KUJI_EVENT, KUJI_RULES, LOTTO_RULES, NICKNAME_TAG_RULES, SLOT_RULES, SPEETTO_RULES } from './balance';
import { eventFree, eventSale } from './events';
import { rulesAt } from './live';
import type { KujiTemplate } from './kuji';
import type { DailyFreeLeft, ShopKind } from './types';

/** What every product of the shop has in common: its price now, when it is sold, and how many are. */
interface Selling { price: number; salePercent: number; sellFrom: string; sellUntil: string; totalMax: number; dailyMax?: number }
const RULES: Record<ShopKind, Selling> = { kuji: KUJI_RULES, lotto: LOTTO_RULES, speetto: SPEETTO_RULES, slot: SLOT_RULES, tag: NICKNAME_TAG_RULES };
/** The last time that can be chosen means "until the day ends" (games and the shop close at 23:50 anyway). */
const DAY_END = '23:50';
const kst = (now: number) => new Date(now + 9 * 3_600_000).toISOString();
const clockText = (time: string) => `${Number(time.slice(0, 2))}시${time.endsWith('00') ? '' : ` ${Number(time.slice(3))}분`}`;
/** A price after `percent` off, in steps of 10G and never free. */
export const discounted = (price: number, percent: number) => percent > 0 ? Math.max(10, Math.round(price * (100 - percent) / 1000) * 10) : price;
/** Percent off now: the product's own discount or an event's, whichever is more. */
export const salePercent = (kind: ShopKind): number => Math.max(RULES[kind].salePercent, eventSale(kind, Date.now()));
export const shopPrice = (kind: ShopKind): number => discounted(RULES[kind].price, salePercent(kind));
/** What a product costs without today's discount, or null when there is none. */
export const priceBefore = (kind: ShopKind): number | null => shopPrice(kind) < RULES[kind].price ? RULES[kind].price : null;
/** Why a product cannot be bought at this hour, or null. */
export function outsideHours(kind: ShopKind, now: number): string | null {
  const { sellFrom, sellUntil } = RULES[kind], time = kst(now).slice(11, 16);
  if (time >= sellFrom && (sellUntil === DAY_END || time < sellUntil)) return null;
  return `${clockText(sellFrom)}부터 ${sellUntil === DAY_END ? '자정' : clockText(sellUntil)}까지 팔아요.`;
}
const UNIT: Record<ShopKind, string> = { kuji: '장', lotto: '장', speetto: '장', slot: '번', tag: '번' };
/** The day's limits in words, or null when there are none. Tickets that are used up instead of gold never count. */
export function limitText(kind: ShopKind): string | null {
  const { dailyMax = 0, totalMax } = RULES[kind], paid = kind === 'kuji' ? '' : '골드로는 ';
  const parts = [dailyMax > 0 && `한 사람이 ${dailyMax}${UNIT[kind]}`, totalMax > 0 && `모두 합쳐 ${totalMax}${UNIT[kind]}`].filter(Boolean);
  const order = kind === 'kuji' && KUJI_RULES.orderMax ? `한 번에 ${KUJI_RULES.orderMax}장까지 살 수 있어요.` : '';
  return [order, parts.length && `${paid}하루에 ${parts.join(', ')}까지 살 수 있어요.`].filter(Boolean).join(' ') || null;
}
export const dayLimits = (kind: ShopKind): { mine: number; all: number } => ({ mine: RULES[kind].dailyMax ?? 0, all: RULES[kind].totalMax });

export interface KujiEvent { id: string; boards: number; template: KujiTemplate }
/** The event boards on sale today. They take the place of the ordinary board, which waits as it is. */
export function kujiEvent(now: number): KujiEvent | null {
  const { on, name, from, until, boards, price, lastOneGold, lastOneScore, grades } = KUJI_EVENT, today = kst(now).slice(0, 10);
  return on && from <= today && today <= until
    ? { id: from, boards, template: { event: from, name, price, lastOneGold, lastOneScore, grades } } : null;
}
/** What one ticket of a board costs: an event board keeps the price it was opened with. */
export const kujiPrice = (template: KujiTemplate | null): number => template?.price ?? shopPrice('kuji');
/** How many free uses of each a KST day brings, given its 0시: the day's own and an event's. */
export function dailyFree(midnight: number): DailyFreeLeft {
  const { lotto, speetto, slot, tag } = rulesAt(DAILY_FREE, midnight);
  return { lotto: lotto + eventFree('lotto', midnight), speetto: speetto + eventFree('speetto', midnight), slot: slot + eventFree('slot', midnight), tag: tag + eventFree('tag', midnight) };
}
