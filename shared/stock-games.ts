import { GAME_RULES } from './balance';
import { live, rulesAt } from './live';
import type { GameId } from './types';
import { stockInfo, type Ticker } from './stocks';

/** Game results that move stocks (docs/plan-stock.md §7). Authors come from
 * GAME_RULES, never hard-coded names. */
export const GAME_STOCK: Record<GameId, Ticker> = { wake: 'MINJ', commute: 'SOAR', offwork: 'SIWN', luck: 'YEDO' };
/** How a prediction's answer moves a share, by the day of its round. `better` is the side that lifts the price:
 * for a time 'early' or 'late', for the luck score 'high' or 'low'. `max` is in percent; the market's own daily
 * limit still applies. `rounds` is how many earlier answers "usual" is taken from. */
interface Link { on: boolean; ticker: Ticker; max: number; rounds: number; better: 'early' | 'late' | 'high' | 'low'; /** Times: percent for every 30 minutes. */ percent: number; /** Luck: this far under the usual score is the whole way down. */ drop: number }
const time = (ticker: Ticker): Link => ({ on: true, ticker, max: 30, rounds: 14, better: 'early', percent: 8, drop: 10 });
export const LINK_RULES = live('link', {
  /** Every 30 minutes earlier than usual: +8%, up to ±30% (about 1 hour 53 minutes). */
  wake: time('MINJ'), commute: time('SOAR'), offwork: time('SIWN'),
  /** Luck against the usual score: 100 is always limit up, `drop` points below the usual
   * is limit down. (Scores are nearly always 80–100: measured from 50, YEDO only ever rose.) */
  luck: { ...time('YEDO'), better: 'high' } as Link,
});
export const LINK_MINUTES = 30;
export type LinkRule = typeof LINK_RULES[GameId];
/** The rules of a round's day: a change counts from the next day's rounds. */
export const linkOn = (game: GameId, date: string): LinkRule => rulesAt(LINK_RULES, Date.parse(`${date}T00:00:00+09:00`))[game];
export const STOCK_GAME_RULES = live('stockgame', {
  /** "Usual" = median of the last answers published before today; fewer than 3 → default. */
  minRounds: 3,
  defaults: { wake: '08:00:00', commute: '08:30:00', offwork: '18:00:00', luck: '50' } as const,
  /** Results published within this many days still become events (weekend gap). */
  lookbackDays: 4,
  /** YEGM mosquito hunts: 0–2 per YEGM trading day, 55% success, ±10–30% (`curve`: see `effectSize`). */
  mosquito: { maxPerDay: 2, successRate: 0.55, effect: [0.1, 0.3] as const, curve: 1.5 },
});

/** The games whose result of that day moves this share. */
export const gamesForTicker = (ticker: string, date: string): GameId[] =>
  (Object.keys(GAME_STOCK) as GameId[]).filter(game => { const link = linkOn(game, date); return link.on && link.ticker === ticker; });
export const isAuthorOf = (username: string, game: GameId) => GAME_RULES[game].author === username.toLowerCase();

const seconds = (time: string) => Number(time.slice(0, 2)) * 3600 + Number(time.slice(3, 5)) * 60 + Number(time.slice(6, 8) || 0);
const clock = (total: number) => `${String(Math.floor(total / 3600)).padStart(2, '0')}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
/** Median of HH:MM:SS answers (the mean of the two middle values when even). */
export function usualTimeSeconds(answers: readonly string[], game: Exclude<GameId, 'luck'>): number {
  if (answers.length < STOCK_GAME_RULES.minRounds) return seconds(STOCK_GAME_RULES.defaults[game]);
  const sorted = answers.map(seconds).sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}
export function usualTime(answers: readonly string[], game: Exclude<GameId, 'luck'>): string {
  return clock(usualTimeSeconds(answers, game));
}
/** Median of 0–100 luck scores. */
export function usualScore(answers: readonly string[]): string {
  if (answers.length < STOCK_GAME_RULES.minRounds) return STOCK_GAME_RULES.defaults.luck;
  const sorted = answers.map(Number).sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return String(sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2));
}
/** The price effect of a published answer against the usual one, in basis points. */
export function gameEffectBp(game: GameId, answer: string, usual: string, link: Pick<LinkRule, 'max' | 'percent' | 'drop' | 'better'> = LINK_RULES[game]): number {
  const maxBp = link.max * 100, sign = link.better === 'late' || link.better === 'low' ? -1 : 1;
  const clamp = (value: number) => Math.round(Math.max(-maxBp, Math.min(maxBp, value * sign))) || 0;
  if (game === 'luck') {
    const points = Number(answer) - Number(usual);
    return clamp(points / (points > 0 ? 100 - Number(usual) : link.drop) * maxBp);
  }
  const minutesEarlier = (seconds(usual) - seconds(answer)) / 60;
  return clamp((minutesEarlier / LINK_MINUTES) * link.percent * 100);
}
/** The result card shows the same basis points as the market's event. */
export function commuteEffectBp(answer: string, baselineSeconds: number, date: string): number {
  return gameEffectBp('commute', answer, clock(baselineSeconds), linkOn('commute', date));
}

const hm = (time: string) => `${time.slice(0, 2)}시 ${time.slice(3, 5)}분`;
/** The second half of a game article (`name` is the author's nickname). */
const GAME_LINES: Record<GameId, Record<'up' | 'down', readonly ((name: string) => string)[]>> = {
  wake: {
    up: [
      () => '알람시계 주문이 몰리며 공장이 바빠졌다.',
      () => '알람은 할 일을 잃었고, 닭은 인수인계를 요청했다.',
      () => '해도 아직 준비가 안 됐다며 5분만 더 달라고 했다.',
      () => '이불이 붙잡을 틈도 없었다고 한다. 공장은 축하 토스트를 구웠다.',
    ],
    down: [
      () => '알람시계 반품 문의가 늘어 공장이 잠시 멈췄다.',
      () => '알람은 열두 번 울다 목이 쉬었다. 공장은 목캔디를 보냈다.',
      () => '이불과의 협상이 길어졌다. 이불 쪽은 "5분만"을 열 번 반복했다.',
      () => '침대가 놓아주지 않았다는 주장이다. 꿀잠 침대 개발팀만 조용히 뿌듯해했다.',
    ],
  },
  commute: {
    up: [
      () => '소니항공 첫 비행기보다 빨랐다. 기장이 출근길을 물어왔다.',
      () => '출근 도장을 찍고 나서야 모닝콜이 울렸다. 소니항공은 이 노선을 신설하기로 했다.',
      () => '신호등이 전부 초록불이었다. 관제탑도 박수를 보냈다.',
      () => '사무실 불을 켜자 활주로에도 불이 들어왔다. 오늘 첫 비행은 정시 출발이다.',
    ],
    down: [
      () => '엘리베이터가 층마다 멈췄다. 소니항공은 경유지가 너무 많았다며 고개를 저었다.',
      () => '눈앞에서 버스가 떠났다. 소니항공은 자사 출발 원칙과 같다며 환불을 거부했다.',
      () => '이불이 안전벨트를 풀어 주지 않았다. 관제탑은 이륙 지연을 알렸다.',
      () => '커피를 기다리다 탑승 마감 방송을 들었다. 얼음은 아직 녹지 않았다.',
    ],
  },
  offwork: {
    up: [
      () => '남는 저녁 시간에 휴대폰을 한 번 더 접는 사람이 늘었다.',
      () => '의자가 식기도 전에 엘리베이터가 도착했다. 휴대폰도 신나서 저절로 접혔다.',
      () => '모니터는 작별 인사도 못 들었다. 감동한 휴대폰 배터리가 한 칸 더 찼다.',
      () => '발소리가 너무 경쾌해 아래층에서 음악인 줄 알았다고 한다.',
    ],
    down: [
      () => '야근 소식에 휴대폰 접는 손이 느려졌다.',
      () => '"이것만 하고"가 어느새 저녁을 넘겼다. 휴대폰 배터리는 먼저 퇴근했다.',
      () => '경비 아저씨와 눈인사를 네 번 나눴다. 이제 말을 놓을 사이다.',
      () => '접이식 휴대폰도 지쳐서 스스로 누웠다. 의자는 이미 한 몸이 됐다.',
    ],
  },
  luck: {
    up: [
      name => `${name}님의 행운 기운이 예도어 연습실까지 번졌다. 신곡 반응이 심상치 않다는 후문이다.`,
      name => `${name}님이 지나간 자리마다 네잎클로버가 돋았다. 연습생들이 그 뒤를 줄지어 걷고 있다.`,
      name => `${name}님이 누른 자판기에서 음료수가 두 개 나왔다. 연습생 전원이 악수를 요청했다.`,
      () => '가는 길마다 초록불이었다는 소문이다. 신곡 제목도 급히 "초록불"로 바뀌었다.',
    ],
    down: [
      name => `${name}님의 행운이 잠시 쉬어 가는 날, 예도어 연습실 거울에도 김이 서렸다.`,
      name => `${name}님이 고른 계산대 줄만 유독 길었다는 소문이다. 연습생들도 왼발부터 틀렸다.`,
      () => '빵을 떨어뜨리면 꼭 잼 바른 쪽이 바닥인 날이다. 신곡은 급히 슬픈 버전으로 바뀌었다.',
      () => '엘리베이터가 눈앞에서 닫히는 날이다. 연습실에서는 안타까움의 웨이브가 나왔다.',
    ],
  },
};
const TIME_ARTICLES = {
  wake: ['기상', '일어났다', 'MJ일렉트로닉스', 'MJ일렉트로닉스 공장도 평소 속도로 돌아갔다.'],
  commute: ['출근', '출근했다', '소니항공', '소니항공 첫 비행기도 제시간에 도착했다.'],
  offwork: ['퇴근', '퇴근했다', 'SW전자', 'SW전자 휴대폰도 평소처럼 접혔다.'],
} as const;
/** Template article for a game result. `variant` (any non-negative integer) picks the joke. */
/** For a share that is not the game's usual one, or moves the other way round: the jokes above name the usual company. */
const OTHER_LINES = {
  up: ['직원들은 이유도 모른 채 하이파이브부터 나눴다.', '회사는 "우리가 한 일은 없지만 받겠다"고 밝혔다.'],
  down: ['직원들은 "이게 왜 우리 탓이냐"며 먼 산을 바라봤다.', '회사는 "그날따라 바람이 불었다"고 해명했다.'],
  flat: '직원들은 평소처럼 점심 메뉴를 고민했다.',
} as const;
export function gameArticle(game: GameId, answer: string, author: string, usual: string, effectBp: number, variant = 0, link: Pick<LinkRule, 'ticker' | 'better'> = LINK_RULES[game]): { headline: string; body: string } {
  const up = effectBp > 0, flat = effectBp === 0;
  const big = Math.abs(effectBp) >= 2000;
  const mood = flat ? '보합' : up ? big ? '떡상' : '들썩' : big ? '떡락' : '주춤';
  const lines = GAME_LINES[game][up ? 'up' : 'down'];
  const own = link.ticker === GAME_STOCK[game] && (link.better === 'early' || link.better === 'high');
  const other = OTHER_LINES[up ? 'up' : 'down'], name = own ? '' : stockInfo(link.ticker)!.name;
  const joke = own ? lines[variant % lines.length]!(author) : `${name} ${other[variant % other.length]!}`;
  if (game === 'luck') {
    const points = Math.abs(Number(answer) - Number(usual));
    return { headline: `[속보] 행운 점수 ${answer}점, ${own ? '예도어' : name} ${mood}`,
      body: flat ? own ? `${author}님의 행운이 평소만큼이라 예도어 연습생들도 평소처럼 연습했다.` : `${author}님의 행운이 평소만큼이다. ${name} ${OTHER_LINES.flat}`
        : `평소(${usual}점)보다 ${points}점 ${Number(answer) > Number(usual) ? '높다' : '낮다'}. ${joke}` };
  }
  const earlier = seconds(usual) - seconds(answer);
  const minutes = Math.round(Math.abs(earlier) / 60);
  const versus = game === 'commute' && earlier !== 0 && Math.abs(earlier) < 60
    ? `평소(${usual})보다 ${Math.abs(earlier)}초 ${earlier > 0 ? '일찍' : '늦게'}`
    : minutes === 0 ? '평소와 같은 시각에' : `평소(${hm(usual)})보다 ${minutes}분 ${earlier > 0 ? '일찍' : '늦게'}`;
  const [verb, action, company, still] = TIME_ARTICLES[game];
  return { headline: `[속보] ${author}님 ${hm(answer)} ${verb}, ${own ? company : name} ${mood}`,
    body: `${versus} ${action}는 소식이다. ${flat ? own ? still : `${name} ${OTHER_LINES.flat}` : joke}` };
}

const MOSQUITO = {
  success: [
    ['[속보] 예굼 사냥팀, 모기 포획 성공', '천장 구석에 숨어 있던 모기를 한 번에 잡아냈다. 사냥팀은 오늘 밤 푹 잘 수 있을 전망이다.'],
    ['[속보] 예굼, 귓가 "위잉" 모기 퇴치', '소리만 듣고 정확히 손뼉을 마주쳤다. 박수 소리가 사무실에 울려 퍼졌다.'],
    ['[속보] 예굼 전기채, 모기 세 마리 연속 명중', '전기채에서 경쾌한 소리가 연달아 났다. 사냥팀장은 은퇴 경기 같았다고 말했다.'],
    ['[속보] 예굼, 손뼉 한 번에 모기 퇴치', '짝 소리에 옆 사무실까지 잠에서 깼다. 사냥팀장은 손바닥을 액자에 넣겠다고 고집을 부리고 있다.'],
    ['[속보] 예굼 신입, 팔 걷자 모기 여섯 마리', '모기가 좋아하는 체질이라는 이유로 선발됐다. 전원 검거됐고 신입은 3분 만에 대리가 됐다.'],
    ['[속보] 예굼, 모기장 안에서 모기 검거', '못 들어오게 친 모기장 안에 이미 들어와 있었다. 모기는 "나가는 문을 못 찾았다"고 진술했다.'],
  ],
  fail: [
    ['[속보] 예굼 사냥팀, 모기 놓쳐', '불을 켜는 순간 모기가 사라졌다. 사냥팀은 밤새 귓가 소리에 시달릴 예정이다.'],
    ['[속보] 예굼, 모기 대신 벽만 때려', '벽에 손자국만 남았고 모기는 유유히 날아갔다. 주주들의 한숨이 이어졌다.'],
    ['[속보] 예굼 본사, 모기에 열 군데 물려', '사냥은커녕 사냥팀이 사냥당했다. 긁느라 오늘 업무는 사실상 중단됐다.'],
    ['[속보] 예굼, 모기 잡으려다 형광등 격파', '모기는 무사하고 사무실만 어두워졌다. 어둠 속의 "위잉" 소리가 승리의 노래처럼 들렸다고 한다.'],
    ['[속보] 예굼 사냥팀, 모기에게 작전 들켜', '작전 회의 내내 천장에 붙어 듣고 있던 것으로 밝혀졌다. 모기는 회의실 간식까지 물어 갔다.'],
    ['[속보] 예굼, 잡은 줄 알았는데 검은깨', '손바닥을 펼치니 점심에 먹은 김밥의 흔적이었다. 진짜 모기는 아직 귓가에 있다.'],
  ],
} as const;
export function mosquitoArticle(success: boolean, variant: number): { headline: string; body: string } {
  const list = MOSQUITO[success ? 'success' : 'fail'];
  const [headline, body] = list[variant % list.length]!;
  return { headline, body };
}
