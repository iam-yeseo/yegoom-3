import { LOTTO_RULES } from './balance';
import { clock, day, gold, num, points, words, type Card, type Line, type Subject } from './console';
import { restCard } from './console-rest';
import { ALL, type GameEvent } from './events';
import { KUJI_GRADES, KUJI_MAX_SIZE, type KujiPrize } from './kuji';
import { discounted } from './shop-rules';
import type { ShopKind } from './types';

type Read = (key: string) => unknown;
const whole = (value: unknown, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
export const kujiCount = (grades: readonly KujiPrize[]) => grades.reduce((sum, prize) => sum + prize.count, 0);
const kujiPrize = (prize: KujiPrize) => [prize.score && `${prize.score}점`, prize.gold && `${prize.gold}G`, prize.lottoTickets && `로또 ${prize.lottoTickets}장`, prize.speettoTickets && `스피또 ${prize.speettoTickets}장`, prize.tagTickets && `별명 뽑기권 ${prize.tagTickets}장`].filter(Boolean).join(' + ') || '꽝';
const kujiTable = (key: string): Line => ({ type: 'table', key, label: '상품 구성',
  rows: value => (value as KujiPrize[]).map(prize => `${prize.grade}상 ${prize.count}장(${kujiPrize(prize)})`),
  valid: value => {
    const grades = value as KujiPrize[];
    if (!Array.isArray(grades) || grades.length !== KUJI_GRADES.length || grades.some((prize, at) => prize?.grade !== KUJI_GRADES[at])) return '상품 구성을 다시 확인해 주세요.';
    if (grades.some(prize => !whole(prize.count, KUJI_MAX_SIZE) || !(prize.score >= 0 && prize.score <= 1000 && Number.isInteger(prize.score * 2)) || !whole(prize.gold, 100_000)
      || !whole(prize.lottoTickets, 100) || !whole(prize.speettoTickets, 100) || !whole(prize.tagTickets ?? 0, 100)))
      return '장수와 상품은 0 이상의 숫자로, 점수는 0.5점 단위로 적어 주세요.';
    const size = kujiCount(grades);
    return size < 50 || size > KUJI_MAX_SIZE ? `한 판은 50장부터 ${KUJI_MAX_SIZE}장까지예요. 지금은 ${size}장이에요.` : null;
  } });

/** The gold one ticket pays back on average. */
type Payout = (read: Read) => number;
const percent = (read: Read, key: string) => Number(read(key)) / 100;
const PAYOUTS: Partial<Record<ShopKind, Payout>> = {
  speetto: read => percent(read, 'speetto.winPercent') * Number(read('speetto.prize')) + percent(read, 'speetto.pairPercent') * Number(read('speetto.pairPrize')),
  slot: read => percent(read, 'slot.jackpotPercent') * Number(read('slot.jackpotPrize')) + percent(read, 'slot.fruitPercent') * Number(read('slot.fruitPrize')),
  lotto: read => [5, 4, 3, 2].reduce((sum, hits) => sum + lottoChance(hits) * Number(read(`lotto.prizes.${hits}`)), 0),
};
const choose = (n: number, k: number): number => k === 0 ? 1 : choose(n - 1, k - 1) * n / k;
function lottoChance(hits: number): number {
  const { pickCount, maxNumber } = LOTTO_RULES;
  return choose(pickCount, hits) * choose(maxNumber - pickCount, pickCount - hits) / choose(maxNumber, pickCount);
}
const priceNow = (read: Read, kind: ShopKind) => discounted(Number(read(`${kind}.price`)), Number(read(`${kind}.salePercent`)));
/** The lowest price it will have: a sale event that is on or still to come counts already. */
function lowestPrice(read: Read, kind: ShopKind): number {
  const sales = ((read('event.list') ?? []) as GameEvent[]).filter(event => event.kind === 'sale' && (event.target === ALL || event.target === kind) && event.until > Date.now());
  return discounted(Number(read(`${kind}.price`)), Math.max(Number(read(`${kind}.salePercent`)), ...sales.map(event => event.amount)));
}
/** A ticket that pays more than it costs would be free gold for whoever buys the most. */
const tooGenerous = (kind: ShopKind) => (read: Read) => {
  const pays = PAYOUTS[kind]?.(read) ?? 0, price = lowestPrice(read, kind);
  if (pays > price && price < priceNow(read, kind)) return `할인 이벤트 동안 ${price.toLocaleString('ko-KR')}G에 파는데 평균 당첨금이 ${Math.round(pays).toLocaleString('ko-KR')}G라서, 살수록 골드가 늘어나요. 할인이나 당첨을 줄여 주세요.`;
  return pays > price ? `평균 당첨금 ${Math.round(pays).toLocaleString('ko-KR')}G가 파는 가격 ${price.toLocaleString('ko-KR')}G보다 커요. 살수록 골드가 늘어나니 가격을 올리거나 당첨을 줄여 주세요.` : null;
};
const tellPayout = (kind: ShopKind) => (read: Read) => {
  const pays = PAYOUTS[kind]!(read), price = priceNow(read, kind);
  return `평균으로 ${price.toLocaleString('ko-KR')}G에 ${Math.round(pays).toLocaleString('ko-KR')}G를 돌려줘요(${Math.round(pays / price * 100)}%)`;
};
const atMost100 = (read: Read, keys: string[], what: string) => keys.reduce((sum, key) => sum + Number(read(key)), 0) > 100 ? `${what} 확률을 더하면 100%가 넘어요.` : null;

const sale = (kind: ShopKind, unit: string): Card => ({ title: '가격과 파는 시간', when: 'now', lines: [
  num(`${kind}.price`, `${unit} 가격`, 'G', 10, 100_000, { step: 10 }),
  num(`${kind}.salePercent`, '할인', '%', 0, 90, { step: 5, zero: '할인 없음', desc: '10G 단위로 맞추고, 상점에는 원래 가격도 함께 보여요' }),
  { label: '파는 시간', desc: '닫는 시각이 23시 50분이면 하루가 끝날 때까지예요', pair: [clock(`${kind}.sellFrom`, '여는 시각', '00:00', '23:40'), clock(`${kind}.sellUntil`, '닫는 시각', '00:10', '23:50')] },
], tell: read => Number(read(`${kind}.salePercent`)) ? `지금 파는 가격 ${priceNow(read, kind).toLocaleString('ko-KR')}G` : '',
  check: read => String(read(`${kind}.sellFrom`)) >= String(read(`${kind}.sellUntil`)) ? '닫는 시각이 여는 시각보다 늦어야 해요.' : tooGenerous(kind)(read) });
const limits = (kind: ShopKind, unit: string, lines: Line[] = []): Card => ({ title: '구매 제한', when: 'now', desc: kind === 'kuji' ? undefined : '골드로 산 것만 세고, 이용권을 쓴 것은 세지 않아요.', lines: [
  ...lines, ...(kind === 'tag' ? [] : [num(`${kind}.dailyMax`, '한 사람이 하루', unit, 0, 1000, { zero: '제한 없음' })]), num(`${kind}.totalMax`, '모두 합쳐 하루', unit, 0, 10_000, { step: 10, zero: '제한 없음' }),
] });
const free = (id: 'lotto' | 'speetto' | 'slot' | 'tag', max: number): Card =>
  ({ title: '하루 무료 이용', when: 'tomorrow', lines: [num(`free.${id}`, '하루 무료', '번', 0, max, { zero: '없음', desc: '날마다 0시에 새로 채워지고, 남은 것은 사라져요' })] });
const win = (label: string, chance: string, prize: string, desc?: string): Line => ({ label, desc, pair: [num(chance, `${label} 확률`, '%', 0, 100), gold(prize, `${label} 당첨금`, 50)] });

/** The 이벤트 screen's own check: what a sale does to each product. */
export function saleProblem(read: Read): string | null {
  for (const [kind, name] of [['speetto', '스피또'], ['lotto', '데일리 로또'], ['slot', '슬롯머신']] as const) { const problem = tooGenerous(kind)(read); if (problem) return `${name}: ${problem}`; }
  return null;
}
/** The shop's products. What was bought or opened before a change keeps the values of that moment. */
export const SHOP_SUBJECTS: Subject[] = [
  { id: 'speetto', name: '스피또', cards: [
    sale('speetto', '1장'), limits('speetto', '장'),
    { title: '당첨', when: 'tomorrow', lines: [win('같은 캐릭터 3개', 'speetto.winPercent', 'speetto.prize'), win('같은 캐릭터 2개', 'speetto.pairPercent', 'speetto.pairPrize', '0%면 2개는 꽝이에요')],
      tell: tellPayout('speetto'), check: read => atMost100(read, ['speetto.winPercent', 'speetto.pairPercent'], '두') ?? tooGenerous('speetto')(read) },
    free('speetto', 100), restCard('speetto')] },
  { id: 'lotto', name: '데일리 로또', cards: [
    sale('lotto', '1장'), limits('lotto', '장'),
    { title: '추첨과 당첨금', when: 'tomorrow', desc: '이미 산 표는 산 때의 당첨금을 그대로 받아요.', lines: [
      clock('lotto.drawTime', '추첨 시각', '09:00:00', '22:00:00'), ...[5, 4, 3, 2].map((hits, at) => gold(`lotto.prizes.${hits}`, `${at + 1}등(${hits}개 맞음)`, 100)),
    ], tell: tellPayout('lotto'), check: tooGenerous('lotto') },
    free('lotto', 100), restCard('lotto')] },
  { id: 'slot', name: '슬롯머신', cards: [
    sale('slot', '1회'), limits('slot', '번'),
    { title: '당첨', when: 'tomorrow', lines: [win('7 · 7 · 7', 'slot.jackpotPercent', 'slot.jackpotPrize'), win('같은 과일 셋', 'slot.fruitPercent', 'slot.fruitPrize', '0%면 나오지 않아요')],
      tell: tellPayout('slot'), check: read => atMost100(read, ['slot.jackpotPercent', 'slot.fruitPercent'], '두') ?? tooGenerous('slot')(read) },
    free('slot', 100), restCard('slot')] },
  { id: 'tag', name: '별명 태그', cards: [
    sale('tag', '1회'), limits('tag', '번', [num('tag.dailyLimit', '한 사람이 하루', '번', 1, 50, { desc: '뽑기권을 쓴 것도 함께 세요' })]),
    { title: '나올 확률', when: 'tomorrow', lines: (['S', 'A', 'B', 'C'] as const).map(grade => num(`tag.odds.${grade}`, `${grade}등급`, '%', 0, 100)),
      tell: read => `모두 더하면 ${tagSum(read)}%`, check: read => tagSum(read) === 100 ? null : `네 등급을 더하면 100%여야 해요. 지금은 ${tagSum(read)}%예요.` },
    { title: '진화', when: 'tomorrow', lines: [
      num('evolve.dailyFree', '하루 무료 도전', '번', 0, 50, { zero: '없음' }), gold('evolve.price', '그다음 1번에', 10, 10_000),
      num('evolve.chance.B', 'C에서 B로', '%', 0, 100), num('evolve.chance.A', 'B에서 A로', '%', 0, 100), num('evolve.chance.S', 'A에서 S로', '%', 0, 100),
      num('evolve.bonusPerStep', '다른 등급 재료 보너스', '%', 0, 50, { desc: '재료와 한 등급 다를 때마다, 두 등급까지 더해요', zero: '없음' }), num('evolve.loseOnFailPercent', '실패하면 재료가 사라질 확률', '%', 0, 100, { step: 5 }),
    ] },
    free('tag', 50), restCard('tag')] },
  { id: 'kuji', name: '예굼쿠지', cards: [
    sale('kuji', '1장'), limits('kuji', '장', [num('kuji.orderMax', '한 번에', '장', 0, KUJI_MAX_SIZE, { zero: '제한 없음' })]),
    { title: '상품 구성', when: 'board', wide: true, desc: '열려 있는 판은 그대로 두고 다음 판부터 이 구성으로 열려요.', lines: [kujiTable('kuji.grades')] },
    { title: '마지막 한 장', when: 'board', lines: [points('kuji.lastOneScore', '마지막 한 장 점수'), gold('kuji.lastOneGold', '마지막 한 장 골드', 50)] },
    { title: '이벤트판', when: 'now', gate: 'kujiEvent.on', off: '정한 기간 동안 상품이 다른 판을 따로 열 수 있어요. 기본판은 그동안 멈췄다가 그대로 이어져요.', lines: [
      words('kujiEvent.name', '이름', 20), { label: '기간', pair: [day('kujiEvent.from', '시작하는 날'), day('kujiEvent.until', '끝나는 날')] },
      num('kujiEvent.boards', '여는 판', '판', 1, 20, { desc: '다 팔리면 남은 기간에도 기본판으로 돌아가요' }), num('kujiEvent.price', '1장 가격', 'G', 10, 100_000, { step: 10 }),
      points('kujiEvent.lastOneScore', '마지막 한 장 점수'), gold('kujiEvent.lastOneGold', '마지막 한 장 골드', 50),
    ], check: read => String(read('kujiEvent.from')) > String(read('kujiEvent.until')) ? '끝나는 날이 시작하는 날보다 빨라요.' : null },
    { title: '이벤트판 상품', when: 'board', wide: true, desc: '이벤트판이 열릴 때 이 구성으로 만들어요. 이미 열린 이벤트판은 그대로예요.', lines: [kujiTable('kujiEvent.grades')] },
    restCard('kuji'),
  ] },
];
const tagSum = (read: Read) => ['S', 'A', 'B', 'C'].reduce((sum, grade) => sum + Number(read(`tag.odds.${grade}`)), 0);
