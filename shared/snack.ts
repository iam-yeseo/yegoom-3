import { nextOpenAt, restReason } from './balance';
import { kstDateOf, kstTimestamp } from './market-calendar';
import { live, rulesAt } from './live';
import { stockInfo } from './stocks';

/** `points` and `gold` are what each of the five dishes pays, from the first in the list. The average card of a
 * delivered dish moves its shop's share by `percentPerCard` for every step away from 3, at most `maxPercent`. */
export const SNACK_RULES = live('snack', { points: [5, 4, 3, 2, 1], gold: [0, 0, 0, 0, 0], minPlayers: 2, percentPerCard: 1, maxPercent: 2 });
/** The day's rules: a change counts from the next day's orders. */
export const snackRulesOn = (roundDate: string) => rulesAt(SNACK_RULES, kstTimestamp(roundDate, '00:00'));
export type SnackTicker = 'GEUU' | 'EEVA' | 'PZUV' | 'MDRG';
export interface SnackSummary {
  roundDate: string;
  status: 'open' | 'closed' | 'cancelled' | 'rest';
  closesAt: string;
  nextOpenAt: string;
  ordered: boolean;
  players: number;
}
export interface SnackOrder { cards: number[]; request: number; orderNo: number; orderedAt: string }
export interface SnackEntry { userId: string; displayName: string; cards: number[]; request: number }
export interface SnackMarket {
  ticker: SnackTicker;
  effectBp: number;
  totalBp: number;
  applyDate: string;
  applied: boolean;
  basePrice: number | null;
  openPrice: number | null;
  headline: string;
}
export interface SnackResult { roundDate: string; menus: string[]; orders: SnackEntry[]; market: SnackMarket[] }
export interface SnackResponse {
  serverTime: string;
  summary: SnackSummary;
  menus: string[];
  mine: SnackOrder | null;
  history: SnackResult[];
}

export const SNACK_REQUESTS = [
  '문 앞에 두고 벨은 누르지 마세요.', '친구들 몰래 저한테만 주세요.', '겹치는 건 빼고 다 주세요.',
  '많이 시켰지만 혼자 먹어요.', '젓가락은 일단 네 벌 주세요.', '요청사항 없어요.',
];

// Names and artwork numbers are stable identifiers for old receipts.
const shops: { ticker: SnackTicker | null; menu: string[] }[] = [
  { ticker: 'GEUU', menu: ['알뜰 도시락', '더블 치즈버거', '치즈 라면', '김치볶음밥'] },
  { ticker: 'EEVA', menu: ['참치마요 삼각김밥', '국물 떡볶이', '팥 붕어빵', '딸기 와플'] },
  { ticker: 'PZUV', menu: ['페퍼로니 피자', '고구마 피자', '불고기 피자', '콰트로 치즈 피자'] },
  { ticker: 'MDRG', menu: ['바삭 민두', '김치 민두', '고기 왕민두', '새우 민두'] },
  { ticker: null, menu: ['반반 치킨', '불향 족발', '매콤 닭발', '연어 초밥', '새우튀김', '고기 타코', '크림 파스타', '마라탕'] },
];
const foods = shops.flatMap(({ ticker, menu }) => menu.map(name => ({ name, ticker })));
export function snackFood(name: string) {
  const index = foods.findIndex(food => food.name === name);
  const ticker = foods[index]?.ticker ?? null;
  return { name, ticker, art: index < 0 ? '/snack/rider.webp' : `/snack/${index}.webp`, shop: ticker ? stockInfo(ticker)!.name : '동네 맛집' };
}

/** One draw per shop, in decreasing point order. The Worker supplies a fresh seed
 * and freezes the winning draw in D1. Previews repeat the same draw for a date. */
export function snackMenus(roundDate: string, seed = (Date.parse(roundDate) / 86400000 + 991) * 2654435761 >>> 0): string[] {
  if (restReason('snack', roundDate)) return [];
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * n);
  };
  const result = shops.map(({ menu }) => menu[pick(menu.length)]!);
  for (let i = result.length - 1; i > 0; --i) {
    const j = pick(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function snackWindow(now: number): Pick<SnackSummary, 'roundDate' | 'closesAt' | 'nextOpenAt' | 'status'> {
  const roundDate = kstDateOf(now);
  const close = kstTimestamp(roundDate, '21:00');
  return {
    roundDate, closesAt: new Date(close).toISOString(), nextOpenAt: new Date(nextOpenAt('snack', roundDate)).toISOString(),
    status: restReason('snack', roundDate) ? 'rest' : now < close ? 'open' : 'closed',
  };
}

export function validSnackOrder(cards: unknown, request: unknown): boolean {
  return Array.isArray(cards) && cards.length === 5 && [1, 2, 3, 4, 5].every(n => cards.includes(n))
    && typeof request === 'number' && Number.isInteger(request) && request >= 0 && request < SNACK_REQUESTS.length;
}

/** Players submit one permutation each. Duplicates lose, but still count toward demand when there is a sale. */
export function resolveSnack(menus: string[], orders: SnackEntry[], rules: Pick<typeof SNACK_RULES, 'points' | 'gold' | 'percentPerCard' | 'maxPercent'> = SNACK_RULES) {
  const scores = orders.map(() => 0), golds = orders.map(() => 0);
  const rows = menus.map((name, i) => {
    const bids = orders.map(o => o.cards[i]!);
    const counts = [0, 0, 0, 0, 0, 0];
    for (const v of bids) counts[v] = counts[v]! + 1;
    const out = bids.map(v => counts[v]! > 1);
    const best = bids.reduce((top, n, p) => out[p] ? top : Math.max(top, n), 0);
    const winner = bids.length < 2 || !best ? -1 : bids.indexOf(best);
    /** `step`: the envelopes are opened from the last dish (1) to the first (5). */
    const step = menus.length - i, points = rules.points[i] ?? 0, gold = rules.gold[i] ?? 0;
    if (winner >= 0) { scores[winner] = scores[winner]! + points; golds[winner] = golds[winner]! + gold; }
    const { ticker } = snackFood(name);
    const moved = Math.round(bids.reduce((sum, v) => sum + v - 3, 0) * 100 * rules.percentPerCard / bids.length), most = rules.maxPercent * 100;
    const effectBp = ticker && winner >= 0 ? Math.max(-most, Math.min(most, moved)) : 0;
    return { bids, winner, step, points, gold, out, ticker, effectBp };
  });
  return { scores, golds, rows };
}

const headlines: Record<SnackTicker, [string, string]> = {
  GEUU: ['GU 야식 인기 급등… 에바참치 직원도 줄 섰다', 'GU 야식 고전… 음료수 한 병 더 끼워주기로'],
  EEVA: ['에바참치 야식 인기 껑충… 직원들 오늘은 자사 메뉴 주문', '에바참치 야식 부진… 직원들 저녁은 또 GU'],
  PZUV: ['피자대학, 야식 주문 열기에 야간반 증설 검토', '피자대학 야간반 미달… 남은 피자는 교직원실로'],
  MDRG: ['민두래곤 야식 인기 폭발… 공장에 민두피 비상', '민두래곤 야식 부진… 사장 “만두로 개명 검토”'],
};
export function snackArticle(ticker: SnackTicker, menu: string, effectBp: number, cancelled: boolean) {
  const company = stockInfo(ticker)!.name;
  const title = cancelled ? company + ' 배달 취소… 겹친 카드만 한가득'
    : effectBp === 0 ? company + ' 야식 인기 평소 수준' : headlines[ticker][effectBp > 0 ? 0 : 1];
  const body = cancelled ? '카드가 전부 겹쳐 주인 없이 주방으로 돌아왔다.'
    : effectBp === 0 ? '주문 카드 평균이 정확히 3이었다.' : effectBp > 0 ? '높은 숫자 카드가 몰렸다.' : '낮은 숫자 카드가 더 눈에 띄었다.';
  return { headline: '[예기요] ' + title, body: '오늘의 메뉴는 ‘' + menu + '’. ' + body };
}
