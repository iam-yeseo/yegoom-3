import { MALATANG_RULES } from './balance';

// 마라탕의 무게는? rules shared by the Worker and the preview
// (docs/plan-malatang.md). Everything here is pure: the same date always gives
// the same day (mode, event, sold-out list), and the same bowls and guesses
// always give the same scores. The weights of a bowl are rolled once, by the
// Worker, when the bowl is saved; nobody sees them before the weigh-in.

export type MalatangCategory = 'veg' | 'mushroom' | 'noodle' | 'tofu' | 'meat' | 'topping';
export type MalatangUnit = '집게' | '개' | '덩이';
export interface MalatangIngredient {
  id: string; name: string; category: MalatangCategory; unit: MalatangUnit;
  /** Grams one tap adds, rolled uniformly in [min, max]. */
  min: number; max: number;
  /** How much room one tap takes in the bowl: what a guesser sees of it. */
  volume: number;
  emoji: string;
}
export const MALATANG_CATEGORIES: readonly { id: MalatangCategory; label: string }[] = [
  { id: 'veg', label: '채소' }, { id: 'mushroom', label: '버섯' }, { id: 'noodle', label: '면' },
  { id: 'tofu', label: '두부' }, { id: 'meat', label: '고기' }, { id: 'topping', label: '토핑' },
];
const item = (id: string, name: string, category: MalatangCategory, unit: MalatangUnit, min: number, max: number, volume: number, emoji: string): MalatangIngredient =>
  ({ id, name, category, unit, min, max, volume, emoji });

/** The sheet's 마라탕 재료 tab. Bulky but light (숙주, 팽이, 유부) and small but
 * heavy (감자, 분모자, 우동면) sit side by side on purpose: that is the game. */
export const MALATANG_INGREDIENTS: readonly MalatangIngredient[] = [
  item('napa', '배추', 'veg', '집게', 30, 50, 120, '🥬'),
  item('bokchoy', '청경채', 'veg', '집게', 20, 35, 90, '🥬'),
  item('sukju', '숙주', 'veg', '집게', 20, 35, 150, '🌱'),
  item('kongnamul', '콩나물', 'veg', '집게', 20, 35, 130, '🌱'),
  item('cabbage', '양배추', 'veg', '집게', 30, 50, 110, '🥬'),
  item('albaechu', '알배추', 'veg', '집게', 30, 45, 100, '🥬'),
  item('spinach', '시금치', 'veg', '집게', 10, 18, 80, '🌿'),
  item('potato', '감자', 'veg', '집게', 45, 70, 60, '🥔'),
  item('sweetpotato', '고구마', 'veg', '집게', 45, 70, 60, '🍠'),
  item('lotus', '연근', 'veg', '개', 8, 14, 12, '🪷'),
  item('bamboo', '죽순', 'veg', '집게', 30, 45, 50, '🎋'),
  item('cilantro', '고수', 'veg', '집게', 3, 8, 60, '🌿'),
  item('ssukgat', '쑥갓', 'veg', '집게', 8, 15, 80, '🌿'),
  item('broccoli', '브로콜리', 'veg', '개', 10, 18, 30, '🥦'),
  item('enoki', '팽이버섯', 'mushroom', '집게', 20, 35, 70, '🍄'),
  item('kingoyster', '새송이버섯', 'mushroom', '집게', 30, 45, 55, '🍄'),
  item('oyster', '느타리버섯', 'mushroom', '집게', 15, 30, 70, '🍄'),
  item('shiitake', '표고버섯', 'mushroom', '개', 12, 20, 30, '🍄'),
  item('blackfungus', '흑목이버섯', 'mushroom', '집게', 10, 18, 60, '🖤'),
  item('whitefungus', '백목이버섯', 'mushroom', '집게', 8, 15, 70, '🤍'),
  item('glassnoodle', '중국당면', 'noodle', '집게', 50, 80, 70, '🍜'),
  item('fenmozi', '분모자', 'noodle', '개', 25, 35, 25, '🟤'),
  item('widenoodle', '넓적당면', 'noodle', '집게', 50, 80, 70, '🍜'),
  item('flatnoodle', '납작당면', 'noodle', '집게', 45, 70, 65, '🍜'),
  item('cornnoodle', '옥수수면', 'noodle', '집게', 60, 90, 70, '🌽'),
  item('ricenoodle', '쌀국수면', 'noodle', '집게', 40, 60, 60, '🍜'),
  item('ramen', '라면', 'noodle', '덩이', 100, 120, 110, '🍜'),
  item('udon', '우동면', 'noodle', '덩이', 190, 210, 120, '🍝'),
  item('potatonoodle', '감자당면', 'noodle', '집게', 50, 75, 65, '🍜'),
  item('fuzhu', '푸주', 'tofu', '개', 20, 35, 45, '🥢'),
  item('gandubu', '건두부', 'tofu', '집게', 20, 30, 50, '🧈'),
  item('tofuskin', '두부피', 'tofu', '집게', 15, 25, 55, '🧈'),
  item('podubu', '포두부', 'tofu', '집게', 15, 25, 55, '🧈'),
  item('frozentofu', '얼린 두부', 'tofu', '집게', 25, 40, 70, '🧊'),
  item('yubu', '유부', 'tofu', '개', 5, 8, 30, '🟫'),
  item('tofuball', '두부볼', 'tofu', '개', 12, 16, 18, '⚪'),
  item('beef', '소고기', 'meat', '집게', 35, 50, 45, '🥩'),
  item('lamb', '양고기', 'meat', '집게', 35, 50, 45, '🐑'),
  item('chadol', '차돌박이', 'meat', '집게', 25, 40, 50, '🥓'),
  item('usamgyeop', '우삼겹', 'meat', '집게', 30, 45, 50, '🥓'),
  item('pork', '돼지고기', 'meat', '집게', 35, 55, 45, '🐷'),
  item('quail', '메추리알', 'topping', '개', 9, 11, 9, '🥚'),
  item('vienna', '비엔나소시지', 'topping', '개', 9, 12, 12, '🌭'),
  item('cheesetteok', '치즈떡', 'topping', '개', 13, 17, 15, '🧀'),
  item('tteok', '일반 떡', 'topping', '개', 8, 12, 10, '🍡'),
  item('fishball', '피쉬볼', 'topping', '개', 12, 16, 18, '🐟'),
  item('shrimpball', '새우볼', 'topping', '개', 12, 16, 18, '🍤'),
  item('cheeseball', '치즈볼', 'topping', '개', 14, 18, 20, '🟡'),
  item('crab', '게맛살', 'topping', '개', 15, 20, 20, '🦀'),
  item('eomuk', '어묵', 'topping', '개', 25, 35, 40, '🍥'),
  item('shrimp', '새우', 'topping', '개', 8, 14, 15, '🦐'),
  item('dumpling', '물만두', 'topping', '개', 12, 16, 18, '🥟'),
  item('spam', '스팸', 'topping', '개', 20, 28, 22, '🥫'),
];
export const MALATANG_BY_ID: ReadonlyMap<string, MalatangIngredient> = new Map(MALATANG_INGREDIENTS.map(entry => [entry.id, entry]));
export const ingredientOf = (id: string): MalatangIngredient | undefined => MALATANG_BY_ID.get(id);

// The day ---------------------------------------------------------------

export type MalatangMode = 'guess' | 'target';
export type MalatangEvent = 'none' | 'tare' | 'service' | 'wet' | 'soldout';
export const MALATANG_EVENT_TEXT: Record<MalatangEvent, { title: string; body: string; emoji: string }> = {
  none: { title: '평범한 날', body: '오늘은 특별한 일 없이 조용한 가게예요.', emoji: '🏮' },
  tare: { title: '사장님이 저울 영점을 깜빡했어요', body: `그릇 무게 ${MALATANG_RULES.tareGrams}g까지 같이 재요.`, emoji: '⚖️' },
  service: { title: '사장님 서비스 데이', body: `계량 직전에 꿔바로우 한 조각(${MALATANG_RULES.serviceGrams[0]}~${MALATANG_RULES.serviceGrams[1]}g)이 몰래 올라가요.`, emoji: '🎁' },
  wet: { title: '물기 듬뿍', body: '방금 씻은 채소라 채소류가 평소보다 15% 무거워요.', emoji: '💧' },
  soldout: { title: '재료 대란', body: `오늘은 재료 ${MALATANG_RULES.soldOutBusy}가지가 품절이에요.`, emoji: '🚫' },
};
export interface MalatangDay {
  date: string; mode: MalatangMode; event: MalatangEvent;
  /** Friday's target weight in grams; null on a guessing day. */
  target: number | null;
  soldOut: string[];
  /** Epoch ms: bowls close (guessing opens), and the weigh-in. */
  fillEndsAt: number; revealAt: number;
}
const at = (date: string, clock: string) => Date.parse(`${date}T${clock}+09:00`);
export const kstDateOf = (time: number): string => new Date(time + 9 * 3_600_000).toISOString().slice(0, 10);

/** A small seeded generator, so the day is the same on every device. */
function seeded(text: string): () => number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
const ORDER = new Map(MALATANG_INGREDIENTS.map((entry, index) => [entry.id, index]));
export const isFriday = (date: string): boolean => new Date(`${date}T00:00:00Z`).getUTCDay() === 5;

export function malatangDay(date: string): MalatangDay {
  const random = seeded(`malatang|${date}`);
  const friday = isFriday(date);
  let event: MalatangEvent = 'none';
  if (!friday) {
    const weights = Object.entries(MALATANG_RULES.events) as [MalatangEvent, number][];
    let roll = random() * weights.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [name, weight] of weights) { if (roll < weight) { event = name; break; } roll -= weight; }
  }
  const count = event === 'soldout' ? MALATANG_RULES.soldOutBusy : MALATANG_RULES.soldOut;
  const pool = MALATANG_INGREDIENTS.map(entry => entry.id);
  const soldOut: string[] = [];
  while (soldOut.length < count) soldOut.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
  const targets = MALATANG_RULES.targetGrams;
  return {
    date, mode: friday ? 'target' : 'guess', event,
    target: friday ? targets[Math.floor(random() * targets.length)]! : null,
    soldOut: soldOut.sort((a, b) => ORDER.get(a)! - ORDER.get(b)!),
    fillEndsAt: at(date, friday ? MALATANG_RULES.revealTime : MALATANG_RULES.fillEnd), revealAt: at(date, MALATANG_RULES.revealTime),
  };
}
export type MalatangPhase = 'fill' | 'guess' | 'weighed';
export const malatangPhase = (day: MalatangDay, now: number): MalatangPhase => (now < day.fillEndsAt ? 'fill' : now < day.revealAt ? 'guess' : 'weighed');

// Bowls -----------------------------------------------------------------

/** One layer of a bowl: consecutive taps of the same ingredient. The first layer is the bottom. */
export interface MalatangLayer { id: string; count: number }
/** One rolled tap: ingredient and grams (before the day's event). */
export interface MalatangUnitWeight { id: string; grams: number }

/** Taps in order to layers: the same ingredient twice in a row is one layer. */
export function layersOf(taps: readonly string[]): MalatangLayer[] {
  const layers: MalatangLayer[] = [];
  for (const id of taps) {
    const top = layers[layers.length - 1];
    if (top?.id === id) top.count++;
    else layers.push({ id, count: 1 });
  }
  return layers;
}
export const tapsOf = (layers: readonly MalatangLayer[]): string[] => layers.flatMap(layer => Array.from({ length: layer.count }, () => layer.id));
export const tapCount = (layers: readonly MalatangLayer[]): number => layers.reduce((sum, layer) => sum + layer.count, 0);
export const bowlVolume = (layers: readonly MalatangLayer[]): number =>
  layers.reduce((sum, layer) => sum + (ingredientOf(layer.id)?.volume ?? 0) * layer.count, 0);

/** Checks and tidies a bowl a player sent; returns the reason it is refused, or the layers. */
export function cleanBowl(input: unknown, day: MalatangDay): MalatangLayer[] | string {
  if (!Array.isArray(input) || !input.length) return '재료를 하나 이상 담아 주세요.';
  const taps: string[] = [];
  for (const entry of input as unknown[]) {
    const layer = entry as { id?: unknown; count?: unknown } | null;
    if (!layer || typeof layer.id !== 'string' || !Number.isInteger(layer.count) || (layer.count as number) < 1) return '담은 재료를 확인해 주세요.';
    if (!MALATANG_BY_ID.has(layer.id)) return '없는 재료가 있어요.';
    if (day.soldOut.includes(layer.id)) return `오늘 품절된 재료가 있어요: ${ingredientOf(layer.id)!.name}`;
    if (taps.length + (layer.count as number) > MALATANG_RULES.maxTaps) return `최대 ${MALATANG_RULES.maxTaps}번까지 담을 수 있어요.`;
    for (let index = 0; index < (layer.count as number); index++) taps.push(layer.id);
  }
  return layersOf(taps);
}

/** Rolls the grams of every tap, for a random number source in [0, 1). */
export function rollUnits(layers: readonly MalatangLayer[], random: () => number): MalatangUnitWeight[] {
  return tapsOf(layers).map(id => {
    const ingredient = ingredientOf(id)!;
    return { id, grams: ingredient.min + Math.floor(random() * (ingredient.max - ingredient.min + 1)) };
  });
}
/** What the day adds on top of the ingredients (the bowl, a free 꿔바로우), rolled once with the bowl. */
export function rollExtra(day: MalatangDay, random: () => number): number {
  if (day.event === 'tare') return MALATANG_RULES.tareGrams;
  if (day.event === 'service') { const [low, high] = MALATANG_RULES.serviceGrams; return low + Math.floor(random() * (high - low + 1)); }
  return 0;
}
/** The number the scale shows. */
export function bowlTotal(units: readonly MalatangUnitWeight[], extra: number, day: Pick<MalatangDay, 'event'>): number {
  const wet = day.event === 'wet';
  return extra + units.reduce((sum, unit) => sum + (wet && ingredientOf(unit.id)?.category === 'veg' ? Math.round(unit.grams * MALATANG_RULES.wetFactor) : unit.grams), 0);
}
/** The layers someone else sees before the weigh-in: the top few. */
export function visibleLayers(layers: readonly MalatangLayer[]): { shown: MalatangLayer[]; buried: number } {
  const shown = layers.slice(-MALATANG_RULES.visibleLayers);
  return { shown, buried: layers.length - shown.length };
}

// Scores ----------------------------------------------------------------

export type MalatangHint = 'side' | 'bottom';
export const MALATANG_HINTS: Record<MalatangHint, { label: string; body: string }> = {
  side: { label: '옆에서 보기', body: '그릇을 옆에서 봐요. 모두 몇 번 담았는지, 아래에 몇 층이 깔렸는지 알 수 있어요.' },
  bottom: { label: '바닥 들춰보기', body: '맨 아래에 깔린 재료 한 층을 봐요.' },
};
export const isMalatangHint = (value: unknown): value is MalatangHint => value === 'side' || value === 'bottom';

/** How far a guess is from the truth, in basis points of the truth (100 = 1%). */
export const errorBp = (guess: number, actual: number): number => (actual > 0 ? Math.round(Math.abs(guess - actual) / actual * 10_000) : guess === 0 ? 0 : 10_000);
export const sightPoints = (bp: number): number => MALATANG_RULES.sightTiers.find(tier => bp <= tier.maxBp)?.points ?? 0;
/** A guess's points after the hints the guesser bought for that bowl. */
export const guessPoints = (bp: number, hints: number): number => Math.floor(sightPoints(bp) * MALATANG_RULES.hintFactor ** hints + 1e-9);
export const bluffPoints = (bp: number): number => MALATANG_RULES.bluffTiers.find(tier => bp > tier.minBp)?.points ?? 0;
export const targetPoints = (bp: number): number => sightPoints(bp) * MALATANG_RULES.targetMultiplier;

export interface MalatangBowlFacts { owner: string; total: number; layers: MalatangLayer[] }
export interface MalatangGuessFacts { guesser: string; owner: string; grams: number; hints: number }
export interface MalatangResult {
  userId: string;
  /** Guessing points (or the target challenge's points), and the owner's bluff points. */
  sight: number; bluff: number; points: number;
  /** The best error this player made: a guess, or their own bowl against the target. */
  bestBp: number | null;
  /** How many guessed this player's bowl, and how many of them missed by more than 20%. */
  guessedBy: number; fooled: number;
  /** Gold moved by 꼴찌가 쏜다 (filled in once paid; the plan holds the intended amount). */
  bet: number;
}
export interface MalatangSettlement {
  status: 'settled' | 'void';
  results: MalatangResult[];
  /** 꼴찌가 쏜다: who pays whom how much (before the payer's balance caps it). */
  bet: { payer: string; winner: string; amount: number } | null;
  /** The guesses with their errors and points, for the weigh-in screen. */
  scored: (MalatangGuessFacts & { bp: number; points: number })[];
}

/** The day's ranking: more points first; on a tie, the closer best error first
 * (no error at all last). The Worker and the preview list results in this order. */
export function compareMalatangResults(a: { points: number; bestBp: number | null }, b: { points: number; bestBp: number | null }): number {
  return b.points - a.points || (a.bestBp ?? Infinity) - (b.bestBp ?? Infinity) || 0;
}

/** Scores a weighed day. Pure: the Worker writes what this returns, and the preview shows it. */
export function settleMalatang(day: Pick<MalatangDay, 'mode' | 'target'>, bowls: readonly MalatangBowlFacts[], guesses: readonly MalatangGuessFacts[]): MalatangSettlement {
  const byOwner = new Map(bowls.map(bowl => [bowl.owner, bowl]));
  const results = new Map<string, MalatangResult>();
  const result = (userId: string) => {
    let entry = results.get(userId);
    if (!entry) { entry = { userId, sight: 0, bluff: 0, points: 0, bestBp: null, guessedBy: 0, fooled: 0, bet: 0 }; results.set(userId, entry); }
    return entry;
  };
  const best = (entry: MalatangResult, bp: number) => { entry.bestBp = entry.bestBp === null ? bp : Math.min(entry.bestBp, bp); };
  const scored: MalatangSettlement['scored'] = [];
  if (day.mode === 'target') {
    for (const bowl of bowls) {
      const entry = result(bowl.owner), bp = errorBp(bowl.total, day.target!);
      entry.sight = targetPoints(bp); best(entry, bp);
    }
  } else {
    if (bowls.length < MALATANG_RULES.minBowls) return { status: 'void', results: bowls.map(bowl => result(bowl.owner)), bet: null, scored: [] };
    for (const bowl of bowls) result(bowl.owner);
    for (const guess of guesses) {
      const bowl = byOwner.get(guess.owner);
      if (!bowl || guess.guesser === guess.owner) continue;
      const bp = errorBp(guess.grams, bowl.total), points = guessPoints(bp, guess.hints);
      const guesser = result(guess.guesser), owner = result(guess.owner);
      guesser.sight += points; best(guesser, bp);
      owner.guessedBy++; owner.bluff += bluffPoints(bp);
      if (bp > MALATANG_RULES.bluffTiers[0].minBp) owner.fooled++;
      scored.push({ ...guess, bp, points });
    }
  }
  for (const entry of results.values()) entry.points = entry.sight + entry.bluff;
  const list = [...results.values()].sort((a, b) => (a.userId < b.userId ? -1 : 1));
  return { status: 'settled', results: list, bet: betOf(day, bowls, guesses, list), scored };
}

/** 꼴찌가 쏜다. On a guessing day it is between players who guessed every bowl
 * but their own, by their guessing points; on Friday between the bowls, by how
 * close they came. It needs a single best and a single worst. */
function betOf(day: Pick<MalatangDay, 'mode'>, bowls: readonly MalatangBowlFacts[], guesses: readonly MalatangGuessFacts[], results: readonly MalatangResult[]) {
  const owners = new Set(bowls.map(bowl => bowl.owner));
  let ranked: { userId: string; score: number }[];
  if (day.mode === 'target') ranked = results.filter(entry => owners.has(entry.userId)).map(entry => ({ userId: entry.userId, score: -(entry.bestBp ?? Infinity) }));
  else ranked = results.filter(entry => {
    const needed = bowls.length - (owners.has(entry.userId) ? 1 : 0);
    const done = new Set(guesses.filter(guess => guess.guesser === entry.userId && guess.owner !== entry.userId && owners.has(guess.owner)).map(guess => guess.owner)).size;
    return needed > 0 && done === needed;
  }).map(entry => ({ userId: entry.userId, score: entry.sight }));
  if (ranked.length < MALATANG_RULES.bet.minPlayers) return null;
  ranked.sort((a, b) => b.score - a.score);
  const top = ranked[0]!, bottom = ranked[ranked.length - 1]!;
  if (top.score === bottom.score || ranked[1]!.score === top.score || ranked[ranked.length - 2]!.score === bottom.score) return null;
  const grams = bowls.reduce((sum, bowl) => sum + bowl.total, 0);
  const amount = Math.round(grams * MALATANG_RULES.bet.pricePer100g / 100);
  return amount > 0 ? { payer: bottom.userId, winner: top.userId, amount } : null;
}

// 민두래곤 ----------------------------------------------------------------

/** How many 물만두 went into the day's bowls moves 민두래곤. */
export function dumplingCount(bowls: readonly { layers: readonly MalatangLayer[] }[]): number {
  return bowls.reduce((sum, bowl) => sum + bowl.layers.filter(layer => layer.id === 'dumpling').reduce((count, layer) => count + layer.count, 0), 0);
}
export function dumplingEffectBp(count: number): number {
  const rule = MALATANG_RULES.stock;
  return count === 0 ? rule.none : count <= 2 ? rule.few : count <= 5 ? rule.some : rule.many;
}
export function dumplingArticle(count: number, bowls: number, effectBp: number): { headline: string; body: string } {
  if (count === 0) return {
    headline: `[속보] 오늘 마라탕 ${bowls}그릇에 물만두 0개, 민두래곤 주춤`,
    body: '예굼방 마라탕집 저울 위에 민두가 단 한 알도 오르지 않았다. 민두래곤 측은 "만두가 아니라 민두라서 못 알아본 것"이라며 애써 웃었다.',
  };
  const mood = effectBp >= MALATANG_RULES.stock.many ? '폭등' : effectBp >= MALATANG_RULES.stock.some ? '들썩' : '소폭 상승';
  return {
    headline: `[속보] 오늘 마라탕 ${bowls}그릇에 물만두 ${count}개, 민두래곤 ${mood}`,
    body: count > 5 ? `물만두 ${count}개가 마라탕 국물에 몸을 던졌다. 민두래곤 공장은 입냄새 안 나는 민두 라인을 하나 더 돌리기로 했다.`
      : `저울 위에 물만두 ${count}개가 조용히 올라갔다. 민두래곤 주주들은 "마라에도 민두는 진리"라며 서로 하이파이브를 했다.`,
  };
}

/** Grams of one ingredient in a bowl's layers. */
export const ingredientTaps = (layers: readonly MalatangLayer[], id: string): number =>
  layers.filter(layer => layer.id === id).reduce((sum, layer) => sum + layer.count, 0);
/** A bowl whose bottom layer is 우동면 under so many layers that nobody can see it. */
export const udonHidden = (layers: readonly MalatangLayer[]): boolean => layers[0]?.id === 'udon' && visibleLayers(layers).buried > 0;
