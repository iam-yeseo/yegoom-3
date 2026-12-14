// The games an operator can switch off from the admin page. The prediction
// games (기상·퇴근·운세) keep their own dated switch in their rules.
export const SWITCH_GAMES = [
  { id: 'catchmind', name: '캐치마인드' },
  { id: 'vault', name: '금고 털기' },
  { id: 'bingo', name: '빙고' },
  { id: 'toilet', name: '변기 폭파' },
  { id: 'malatang', name: '마라탕의 무게는?' },
  { id: 'kuji', name: '예굼쿠지' },
  { id: 'bungeo', name: '[실험실] 붕어빵 타이쿤' },
  { id: 'santa', name: '산타 선물 배달' },
  { id: 'subway', name: '초속 0cm' },
  { id: 'mystery', name: '예굼탐정단' },
  { id: 'claw', name: '캐릭터 뽑기' },
  { id: 'freethrow', name: '자유투 대결' },
  { id: 'curling', name: '컬링' },
  { id: 'penalty', name: '승부차기' },
] as const;
export type SwitchGame = typeof SWITCH_GAMES[number]['id'];
export type GameSwitches = Record<SwitchGame, boolean>;

const IDS = new Set<string>(SWITCH_GAMES.map(game => game.id));
export const isSwitchGame = (value: unknown): value is SwitchGame => typeof value === 'string' && IDS.has(value);
export const switchGameName = (id: SwitchGame) => SWITCH_GAMES.find(game => game.id === id)!.name;
export const GAME_OFF_MESSAGE = '지금은 쉬는 중인 게임이에요. 다시 열리면 만나요.';

/** The game an API path or a screen path (`/play/<game>`) belongs to. */
export function switchGameForPath(pathname: string): SwitchGame | null {
  const game = /^\/(?:api|play)\/(?:arcade\/|shop\/)?([a-z]+)(?:\/|$)/.exec(pathname)?.[1];
  return isSwitchGame(game) ? game : null;
}

/**
 * What a switched-off game refuses: every write except the one that closes a
 * set or run already under way, so nobody loses a paid or counted attempt.
 */
export function blockedWhileOff(pathname: string, method: string): SwitchGame | null {
  if (method === 'GET' || method === 'HEAD' || !pathname.startsWith('/api/')) return null;
  if (/\/finish$/.test(pathname) || pathname === '/api/mystery/actions' || pathname === '/api/mystery/keep') return null;
  return switchGameForPath(pathname);
}
