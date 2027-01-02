import { REST_RULES, restReason, type RestGame } from './balance';
// The games an operator can switch off from the admin page.
export const SWITCH_GAMES = [
  { id: 'olympics', name: '제1회 예굼 올림픽' },
  { id: 'catchmind', name: '캐치마인드' },
  { id: 'vault', name: '금고 털기' },
  { id: 'quiz', name: '벼락퀴즈대회' },
  { id: 'snack', name: '예기요' },
  { id: 'bingo', name: '빙고 플러스' },
  { id: 'yacht', name: '야추다이스' },
  { id: 'toilet', name: '변기 폭파' },
  { id: 'bungeo', name: '[실험실] 붕어빵 타이쿤' },
  { id: 'santa', name: '산타 선물 배달' },
  { id: 'subway', name: '초속 0cm' },
  { id: 'escape', name: '예굼방탈출' },
  { id: 'mystery', name: '예굼탐정단' },
  { id: 'claw', name: '캐릭터 뽑기' },
  { id: 'freethrow', name: '자유투 익스트림' },
  { id: 'curling', name: '컬링' },
  { id: 'penalty', name: '승부차기' },
  { id: 'yacht-single', name: '야추다이스 싱글' },
] as const;
export type SwitchGame = typeof SWITCH_GAMES[number]['id'];
// What the shop sells. Each has the same on/off switch, kept on the shop tab.
// Off means nothing new is sold; a ticket already bought can still be scratched
// and a lotto ticket already bought is still drawn.
export const SWITCH_SHOP = [
  { id: 'lotto', name: '데일리 로또' },
  { id: 'speetto', name: '스피또' },
  { id: 'slot', name: '슬롯머신' },
  { id: 'tag', name: '별명 태그 뽑기' },
  { id: 'kuji', name: '예굼쿠지' },
] as const;
export type SwitchShop = typeof SWITCH_SHOP[number]['id'];
// The prediction games. Off before anybody joined means no round that day; a round somebody
// has joined takes no more predictions, but is still answered, revealed and paid.
export const SWITCH_PREDICTIONS = [
  { id: 'wake', name: '기상 시간 맞히기' },
  { id: 'commute', name: '출근 시간 맞히기' },
  { id: 'offwork', name: '퇴근 시간 맞히기' },
  { id: 'luck', name: '행운 점수 맞히기' },
] as const;
export type SwitchPrediction = typeof SWITCH_PREDICTIONS[number]['id'];
/** Everything an operator can switch: the prediction games, the other games, then the shop's products. */
export const SWITCHES = [...SWITCH_PREDICTIONS, ...SWITCH_GAMES, ...SWITCH_SHOP] as const;
export type SwitchId = SwitchPrediction | SwitchGame | SwitchShop;
export type GameSwitches = Record<SwitchId, boolean>;

const IDS = new Set<string>(SWITCH_GAMES.map(game => game.id));
const ALL = new Set<string>(SWITCHES.map(item => item.id));
/** A game with its own play screen. The shop's products are not games. */
export const isSwitchGame = (value: unknown): value is SwitchGame => typeof value === 'string' && IDS.has(value);
export const isSwitchId = (value: unknown): value is SwitchId => typeof value === 'string' && ALL.has(value);
export const switchGameName = (id: SwitchId) => SWITCHES.find(item => item.id === id)!.name;
export const GAME_OFF_MESSAGE = '지금은 쉬는 중인 게임이에요. 다시 열리면 만나요.';
export const SHOP_OFF_MESSAGE = '지금은 판매를 쉬고 있어요. 다시 열리면 만나요.';

/** The game an API path or a screen path (`/play/<game>`) belongs to. */
export function switchGameForPath(pathname: string): SwitchGame | null {
  const game = /^\/(?:api|play)\/(?:arcade\/)?([a-z-]+)(?:\/|$)/.exec(pathname)?.[1];
  return isSwitchGame(game) ? game : null;
}
/** The shop product an API path (`/api/shop/<product>`) or a shop screen (`/shop/<product>`) belongs to. */
export function switchShopForPath(pathname: string): SwitchShop | null {
  const product = /^(?:\/api)?\/shop\/([a-z]+)(?:\/|$)/.exec(pathname)?.[1];
  return SWITCH_SHOP.find(item => item.id === product)?.id ?? null;
}

/**
 * What a switched-off game refuses: every write except the one that closes a
 * set or run already under way, so nobody loses a paid or counted attempt.
 * A switched-off shop product refuses a new purchase, never the scratching of
 * a ticket already bought.
 */
export function blockedWhileOff(pathname: string, method: string): SwitchId | null {
  if (method === 'GET' || method === 'HEAD' || !pathname.startsWith('/api/')) return null;
  if (/\/finish$/.test(pathname) || pathname === '/api/mystery/actions' || pathname === '/api/mystery/keep' || pathname === '/api/olympics/save' || pathname === '/api/quiz/answer') return null;
  if (pathname === '/api/shop/speetto/reveal') return null;
  return switchGameForPath(pathname) ?? switchShopForPath(pathname);
}
/** Whether a game or a shop product rests on a KST day (쉬는 날). The prediction games and 예기요 say so themselves. */
export const restsOn = (id: SwitchId, date: string): boolean => id in REST_RULES.games && !!restReason(id as RestGame, date);
/** Whether it rests at this moment, by the day in Korea. */
export const restsNow = (id: SwitchId, now = Date.now()): boolean => restsOn(id, new Date(now + 9 * 3_600_000).toISOString().slice(0, 10));
export const REST_MESSAGE = '오늘은 쉬는 날이에요. 다음에 만나요.';
