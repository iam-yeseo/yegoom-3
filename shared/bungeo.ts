import { playCloseAt } from './balance';
import type { SoloHours } from './operation-settings';

// All times are milliseconds. Slot boundaries use KST wall time, while baking,
// cooling and patience share the saved, pauseable clock of one session.
export const DURATION = 300_000;
export const SLOT_MS = 7_200_000;
export const KST = 9 * 3_600_000;
export const dayAt = (now: number) => new Date(now + KST).toISOString().slice(0, 10);
export const slotAt = (now: number) => Math.floor((now + KST) / SLOT_MS) * SLOT_MS - KST;
export const closedAt = (now: number) => now >= playCloseAt(dayAt(now));
export const waveEnd = (slot: number, hours?: SoloHours) =>
  Math.min(slot + (hours ? hours.intervalHours * 3_600_000 : SLOT_MS), playCloseAt(dayAt(slot)));
export const FLAVORS = [
  { name: '팥', cost: 8 }, { name: '슈크림', cost: 10 }, { name: '피자치즈', cost: 15 },
  { name: '초코', cost: 11 }, { name: '고구마', cost: 10 }, { name: '감자', cost: 9 },
  { name: '마라', cost: 14 }, { name: '고수', cost: 12 }, { name: '피스타치오', cost: 18 },
  { name: '사과', cost: 13 },
] as const;
export const MIXES = [
  { name: '기본 반죽', cost: 10 }, { name: '고급 반죽', cost: 16 },
  { name: '붕어빵마스터에게 전수 받은 특급 반죽', cost: 24 },
] as const;
export const HEATS = [
  { name: '부루스타급 화력', seconds: 30, cost: 20 },
  { name: '그냥저냥한 화력', seconds: 25, cost: 35 },
  { name: '적당한 화력', seconds: 20, cost: 60 },
  { name: '괜찮은 화력', seconds: 15, cost: 90 },
  { name: '좋은 화력', seconds: 10, cost: 140 },
  { name: '우수한 화력', seconds: 5, cost: 230 },
] as const;
export const GRACE = 2000;
export const AFFINITY_MAX = 5;
export const INVITE_AT = 13;
export const REGULARS = [
  { name: '민준이', gift: '학원 가는 별 간판', symbol: '★', flavor: 1, level: 5, description: '학원 가기 전엔 슈크림이 최고래요.' },
  { name: '김대리', gift: '퇴근길 커피 간판', symbol: '☕', flavor: 0, level: 7, description: '퇴근길에 꼭 팥 한 마리를 사 가요.' },
  { name: '강관장', gift: '튼튼 하트 간판', symbol: '♥', flavor: 4, level: 10, description: '운동 뒤에는 고구마로 든든하게!' },
  { name: '마라영', gift: '얼얼한 꽃 간판', symbol: '✿', flavor: 6, level: 13, description: '마라의 얼얼한 맛에 푹 빠졌어요.' },
  { name: '고수옹', gift: '행운의 고수 간판', symbol: '☘', flavor: 7, level: 17, description: '고수 향을 따라 멀리서도 찾아와요.' },
] as const;
export type Item = {
  id: string; name: string; cost: number; level: number; category: 'mold' | 'rack' | 'warmer' | 'awning' | 'counter' | 'sign';
  description: string; value: number;
};
export const ITEMS: readonly Item[] = [
  { id: 'mold7', name: '7구 틀', category: 'mold', level: 3, cost: 200, value: 7, description: '한 번에 일곱 마리를 구워요.' },
  { id: 'mold8', name: '8구 틀', category: 'mold', level: 7, cost: 400, value: 8, description: '한 번에 여덟 마리를 구워요.' },
  { id: 'mold9', name: '9구 틀', category: 'mold', level: 12, cost: 650, value: 9, description: '한 번에 아홉 마리를 구워요.' },
  { id: 'mold10', name: '10구 틀', category: 'mold', level: 16, cost: 900, value: 10, description: '한 번에 열 마리를 구워요.' },
  { id: 'rack5', name: '2단 진열대', category: 'rack', level: 4, cost: 150, value: 5, description: '완성한 붕어빵을 다섯 마리까지 올려요.' },
  { id: 'rack6', name: '확장 진열대', category: 'rack', level: 11, cost: 250, value: 6, description: '완성한 붕어빵을 여섯 마리까지 올려요.' },
  { id: 'warmer', name: '온장기', category: 'warmer', level: 8, cost: 350, value: 15, description: '진열대의 붕어빵이 15초 더 따뜻해요.' },
  { id: 'mint', name: '민트 천막', category: 'awning', level: 2, cost: 350, value: 1, description: '산뜻한 민트색 포장마차예요.' },
  { id: 'wood', name: '월넛 조리대', category: 'counter', level: 5, cost: 650, value: 1, description: '진한 나뭇결의 따뜻한 조리대예요.' },
  { id: 'star', name: '별빛 간판', category: 'sign', level: 7, cost: 850, value: 1, description: '반짝이는 별로 가게 이름을 장식해요.' },
  ...REGULARS.map((r, index) => ({
    id: 'gift' + index, name: r.gift, category: 'sign' as const, level: r.level, cost: 0, value: index + 2,
    description: r.name + ' 친밀도 ' + AFFINITY_MAX + ' 달성 선물',
  })),
];
export type Grade = 'S' | 'A' | 'B' | 'C';
export type Mold = { flavor: number; started: number; side: 1 | 2; first: number };
export type Fish = { id: number; flavor: number; baked: number; grade: Grade };
export type Customer = { id: number; flavor: number; arrived: number; patience: number; regular: number; extra: boolean };
export type Profile = {
  gold: number; xp: number; heat: number; mix: number; invite: number; plays: number;
  name: string; day: string; opened: string; invited: string; funded: string; owned: string[]; equipped: string[]; regulars: number[];
};
export type Stats = {
  sold: number; served: number; lost: number; extra: number; baked: number; burnt: number; cold: number;
  discarded: number; revenue: number; materials: number; gas: number; profit: number; score: number; xp: number;
  outOfFunds: boolean; overcooked: number; lateMs: number; sides: number; extraLost: number; waitMs: number;
  grades: Record<Grade, number>; flavors: number[]; regulars: number[];
};
export type Run = {
  /** Frozen at opening, absent on legacy two-hour saves. */
  endsAt?: number;
  slot: number; seed: number; elapsed: number; finished: boolean; stats: Stats; heat: number; mix: number;
  molds: (Mold | null)[]; rack: Fish[]; rackSize: number; customers: Customer[]; total: number;
  queue: Customer[]; warmer: boolean; budget: number; first: boolean; menu: number;
};
export type Action =
  | { type: 'bake'; mold: number; flavor: number }
  | { type: 'flip'; mold: number }
  | { type: 'take'; mold: number; customer?: number }
  | { type: 'serve'; customer: number; fish: number }
  | { type: 'discard'; fish: number };
export type SetupAction =
  | { type: 'name'; name: string }
  | { type: 'heat' | 'mix' | 'invite'; index: number }
  | { type: 'buy' | 'equip'; id: string };

const XP = [0, 60, 150, 250, 350, 500, 700, 900, 1100, 1300, 1600, 1900, 2200, 2500, 2800, 3200, 3600, 4000, 4500, 5000];
export const MAX_LEVEL = XP.length;
export const xpAt = (level: number) => XP[Math.max(1, Math.min(MAX_LEVEL, level)) - 1];
export const levelAt = (xp: number) => XP.filter(threshold => xp >= threshold).length || 1;
export const titleAt = (level: number) => level >= 20 ? '붕어빵의 신' : level >= 15 ? '전국구 붕어빵집'
  : level >= 10 ? '지역 대표 맛집' : level >= 5 ? '동네 명물' : level >= 3 ? '골목 맛집' : '새내기 사장님';

const INITIAL_GOLD = 500;
const zeros = (list: readonly unknown[]): number[] => list.map(() => 0);
export function newProfile(): Profile {
  return {
    gold: INITIAL_GOLD, xp: 0, heat: 3, mix: 0, invite: -1, plays: 0,
    name: '', day: '', opened: '', invited: '', funded: '', owned: [], equipped: [], regulars: zeros(REGULARS),
  };
}

export const moldCount = (profile: Profile) => Math.max(6, ...ITEMS
  .filter(item => item.category === 'mold' && profile.equipped.includes(item.id)).map(item => item.value));
export const rackSize = (profile: Profile) => Math.max(4, ...ITEMS
  .filter(item => item.category === 'rack' && profile.equipped.includes(item.id)).map(item => item.value));

export const materialCost = (mix: number, flavor: number) => MIXES[mix].cost + FLAVORS[flavor].cost;
export const dailyMenu = (now: number) => Math.floor((now + KST) / 86_400_000) % FLAVORS.length;
export function salePrice(flavor: number, grade: Grade, slot?: number): number {
  const price = FLAVORS[flavor].cost + { S: 42, A: 31, B: 20, C: 7 }[grade];
  return slot !== undefined && dailyMenu(slot) === flavor ? Math.round(price * 1.2) : price;
}

// Bankruptcy lasts until the next shop day. The allowance and all transactions
// here exist solely in the simulation and never touch the account balance.
export const shopGold = (profile: Profile, now: number) =>
  profile.funded !== dayAt(now) ? Math.max(INITIAL_GOLD, profile.gold) : profile.gold;
// Require enough working capital for any first order, including the most
// expensive filling. It is charged only when a mold is actually filled.
const maxFillingCost = Math.max(...FLAVORS.map(flavor => flavor.cost));
export const canStart = (profile: Profile, now: number) =>
  !closedAt(now) && shopGold(profile, now) >= HEATS[profile.heat].cost + MIXES[profile.mix].cost + maxFillingCost;

export function openShop(profile: Profile, slot: number): Profile {
  const day = dayAt(slot);
  return {
    ...profile, gold: shopGold(profile, slot), day, opened: day, funded: day, name: profile.day === day ? profile.name : '',
    invited: profile.invite >= 0 ? day : profile.invited, invite: -1,
  };
}

function validIndex(n: unknown, limit = Number.MAX_SAFE_INTEGER): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n < limit;
}
export function isAction(value: unknown): value is Action {
  if (!value || typeof value !== 'object') return false;
  const a = value as Record<string, unknown>;
  switch (a.type) {
    case 'bake': return validIndex(a.mold, 10) && validIndex(a.flavor, FLAVORS.length);
    case 'flip': return validIndex(a.mold, 10);
    case 'take': return validIndex(a.mold, 10) && (a.customer === undefined || validIndex(a.customer));
    case 'serve': return validIndex(a.customer) && validIndex(a.fish);
    case 'discard': return validIndex(a.fish);
    default: return false;
  }
}

export function isSetupAction(value: unknown): value is SetupAction {
  if (!value || typeof value !== 'object') return false;
  const a = value as Record<string, unknown>;
  switch (a.type) {
    case 'name': return typeof a.name === 'string' && a.name.length <= 32
      && !/[\p{Cc}\p{Cf}]/u.test(a.name) && Array.from(a.name.trim().normalize('NFC')).length <= 8;
    case 'mix': return validIndex(a.index, MIXES.length);
    case 'heat': return validIndex(a.index, HEATS.length);
    case 'invite': return a.index === -1 || validIndex(a.index, REGULARS.length);
    case 'buy': case 'equip': return ITEMS.some(item => item.id === a.id);
    default: return false;
  }
}

export function configure(profile: Profile, action: SetupAction, now: number): Profile {
  if (closedAt(now) || !isSetupAction(action)) return profile;
  const day = dayAt(now);
  const level = levelAt(profile.xp);
  switch (action.type) {
    case 'name':
      if (profile.opened === day) return profile;
      return { ...profile, day, name: action.name.trim().normalize('NFC') };
    case 'mix': case 'heat':
      return { ...profile, [action.type]: action.index };
    case 'invite':
      if (action.index !== -1 && (level < INVITE_AT || profile.invited === day
        || REGULARS[action.index].level > level)) return profile;
      return { ...profile, invite: action.index };
    case 'buy': case 'equip': {
      const item = ITEMS.find(candidate => candidate.id === action.id)!;
      const buying = action.type === 'buy';
      if (profile.owned.includes(item.id) === buying || item.level > level) return profile;
      if (buying && (item.cost === 0 || shopGold(profile, now) < item.cost)) return profile;
      const equipped = profile.equipped.filter(id => !ITEMS.some(i => i.id === id && i.category === item.category));
      if (!profile.equipped.includes(item.id)) equipped.push(item.id);
      return buying ? { ...profile, gold: shopGold(profile, now) - item.cost, funded: day, owned: [...profile.owned, item.id], equipped }
        : { ...profile, equipped };
    }
  }
}

// A roll is keyed by customer and purpose. Frame rate, saving, or serving out
// of order cannot advance a shared random stream and change later orders.
function roll(seed: number, key: number, count: number) {
  let x = seed + Math.imul(key + 1, 0x9e3779b9);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) % count;
}

const COUNTER_SIZE = 6;
export function startRun(profile: Profile, slot: number, seed: number): Run {
  const first = profile.plays === 0;
  const total = first ? 20 : 20 + roll(seed, 0, 21);
  const level = levelAt(profile.xp);
  const menu = dailyMenu(slot);
  const available = REGULARS.flatMap((r, i) => level >= r.level ? [i] : []);
  const invited = profile.invited !== dayAt(slot) && level >= INVITE_AT && available.includes(profile.invite)
    ? profile.invite : -1;
  const regularPool = available.filter(i => i !== invited);
  const seconds = HEATS[profile.heat].seconds;
  const visitors = Array.from({ length: total }, (_, id): Customer => {
    // One visit per regular, including the invited first customer.
    let regular = id === 0 ? invited : -1;
    if (id % 8 === 2 && regularPool.length) {
      regular = regularPool.splice(roll(seed, 100 + id, regularPool.length), 1)[0];
    }
    const flavor = regular >= 0 ? REGULARS[regular].flavor : roll(seed, 200 + id, 4) === 0
      ? menu : (menu + 1 + roll(seed, 500 + id, FLAVORS.length - 1)) % FLAVORS.length;
    // Every customer can wait for both sides, even at the lowest setting.
    const patience = (2 * seconds + (first ? 45 : 24) + roll(seed, 300 + id, 16)) * 1000;
    return { id, regular, flavor, patience, arrived: 0, extra: false };
  });
  const gas = HEATS[profile.heat].cost;
  return {
    slot, seed, total, menu, elapsed: 0, finished: false, budget: shopGold(profile, slot),
    heat: profile.heat, mix: profile.mix, molds: Array(moldCount(profile)).fill(null),
    rack: [], rackSize: rackSize(profile), warmer: profile.equipped.includes('warmer'),
    customers: visitors.slice(0, COUNTER_SIZE), queue: visitors.slice(COUNTER_SIZE), first,
    stats: {
      sold: 0, served: 0, lost: 0, extra: 0, baked: 0, burnt: 0, cold: 0,
      discarded: 0, revenue: 0, materials: 0, gas, profit: -gas, score: 0, xp: 0,
      outOfFunds: false, overcooked: 0, lateMs: 0, sides: 0, extraLost: 0, waitMs: 0,
      grades: { S: 0, A: 0, B: 0, C: 0 }, flavors: zeros(FLAVORS), regulars: zeros(REGULARS),
    },
  };
}

const sideMs = (run: Run) => HEATS[run.heat].seconds * 1000;
export const progress = (run: Run, mold: Mold) => (run.elapsed - mold.started) / sideMs(run);
export function freshness(run: Run, fish: Fish): number {
  const age = run.elapsed - fish.baked - (run.warmer ? 15_000 : 0);
  return age < 30_000 ? 100 : age < 60_000 ? 90 : age < 90_000 ? 70 : 50;
}

// Only the two front-of-house arrays change when an order leaves. Patience
// starts on admission, not when the wave's deterministic line is generated.
function replaceCustomer(run: Run, index: number): Run {
  const customers = run.customers.slice();
  if (run.queue.length) customers[index] = { ...run.queue[0], arrived: run.elapsed };
  else customers.splice(index, 1);
  return checkFunds({ ...run, customers, queue: run.queue.slice(1), finished: customers.length === 0 });
}

function abandon(run: Run, index: number): Run {
  const field = run.customers[index].extra ? 'extraLost' : 'lost';
  return replaceCustomer({ ...run, stats: { ...run.stats, [field]: run.stats[field] + 1 } }, index);
}

export function advance(run: Run, elapsedMs: number): Run {
  if (run.finished || !Number.isFinite(elapsedMs)) return run;
  const target = Math.min(DURATION, Math.floor(elapsedMs));
  if (target <= run.elapsed) return run;
  // Process every deadline at its exact timestamp. A single sync after a long
  // frame must produce the same queue as any number of smaller advances.
  while (!run.finished) {
    const next = Math.min(...run.customers.map(c => c.arrived + c.patience));
    if (next > target) break;
    const index = run.customers.findIndex(c => c.arrived + c.patience === next);
    run = abandon({ ...run, elapsed: next }, index);
  }
  if (run.finished) return run;
  const next = { ...run, elapsed: target };
  return target < DURATION ? next : closeRun(next, false);
}

// Don't make players wait for the timer if no remaining order can be filled.
// Include customers waiting in line so a prepared item can still be sold.
function checkFunds(run: Run): Run {
  const cash = run.budget + run.stats.profit;
  if (run.finished || run.molds.some(Boolean) || cash >= MIXES[run.mix].cost + maxFillingCost) return run;
  const possible = (c: Customer) => cash >= materialCost(run.mix, c.flavor) || run.rack.some(f => f.flavor === c.flavor);
  return run.customers.some(possible) || run.queue.some(possible) ? run : closeRun(run, true);
}

function closeRun(run: Run, outOfFunds: boolean): Run {
  const extras = run.customers.filter(c => c.extra).length;
  const stats = {
    ...run.stats, outOfFunds, lost: run.stats.lost + run.customers.length - extras + run.queue.length,
    extraLost: run.stats.extraLost + extras,
  };
  return { ...run, finished: true, stats, customers: [], queue: [] };
}

const gradeXP: Record<Grade, number> = { S: 5, A: 4, B: 3, C: 2 };
const gradePoints: Record<Grade, number> = { S: 120, A: 95, B: 75, C: 40 };
const lateMs = (run: Run, mold: Mold) => Math.max(0, run.elapsed - mold.started - sideMs(run) - GRACE);
const sideQuality = (late: number) => Math.max(0, 100 - Math.ceil(late / 100));
export function bakedGrade(mix: number, first: number, second: number): Grade {
  // One scorched side can't be hidden by getting the other side perfect.
  const quality = Math.min(first, second) - (2 - mix) * 15;
  return quality >= 95 ? 'S' : quality >= 80 ? 'A' : quality >= 65 ? 'B' : 'C';
}

function changeMold(run: Run, index: number, mold: Mold | null, stats: Stats): Run {
  const molds = run.molds.slice();
  molds[index] = mold;
  return { ...run, molds, stats };
}

function serve(run: Run, customerId: number, fish: Fish): Run {
  const index = run.customers.findIndex(c => c.id === customerId);
  const customer = run.customers[index];
  if (!customer || customer.flavor !== fish.flavor) return run;
  const { grade } = fish;
  const fresh = freshness(run, fish);
  const revenue = Math.round(salePrice(fish.flavor, grade, run.slot) * fresh / 100);
  const stats = { ...run.stats };
  stats.sold++;
  if (customer.extra) stats.extra++;
  else stats.served++;
  if (fresh < 100) stats.cold++;
  stats.waitMs += run.elapsed - customer.arrived;
  stats.revenue += revenue;
  stats.profit += revenue;
  stats.score += Math.round(gradePoints[grade] * fresh / 100 * (fish.flavor === run.menu ? 1.2 : 1));
  stats.xp = Math.min(100, stats.xp + gradeXP[grade]);
  stats.grades = { ...stats.grades, [grade]: stats.grades[grade] + 1 };
  stats.flavors = stats.flavors.slice();
  stats.flavors[fish.flavor]++;
  if (customer.regular >= 0 && !customer.extra && grade !== 'C') {
    stats.regulars = stats.regulars.slice();
    stats.regulars[customer.regular]++;
  }
  run = { ...run, rack: run.rack.filter(f => f.id !== fish.id), stats };
  // One optional follow-up at most, and only while there's time to cook it.
  if (!run.first && !customer.extra && grade !== 'C' && fresh >= 90
    && run.elapsed + 2 * sideMs(run) + GRACE < DURATION && roll(run.seed, 400 + customer.id, 5) === 0) {
    const customers = run.customers.slice();
    customers[index] = { ...customer, arrived: run.elapsed, extra: true };
    // The follow-up may be an order the shop can no longer afford.
    return checkFunds({ ...run, customers });
  }
  return replaceCustomer(run, index);
}

export function act(run: Run, action: Action): Run {
  if (run.finished || !isAction(action)) return run;
  if (action.type === 'serve' || action.type === 'discard') {
    const fish = run.rack.find(f => f.id === action.fish);
    if (!fish) return run;
    if (action.type === 'serve') return serve(run, action.customer, fish);
    return checkFunds({
      ...run, rack: run.rack.filter(f => f.id !== fish.id),
      stats: { ...run.stats, discarded: run.stats.discarded + 1 },
    });
  }

  if (action.mold >= run.molds.length) return run;
  const mold = run.molds[action.mold];
  const stats = { ...run.stats };
  if (action.type === 'bake') {
    const cost = materialCost(run.mix, action.flavor);
    if (mold || run.budget + stats.profit < cost) return run;
    stats.materials += cost;
    stats.profit -= cost;
    return changeMold(run, action.mold, { flavor: action.flavor, started: run.elapsed, side: 1, first: 0 }, stats);
  }
  if (!mold || progress(run, mold) < 1) return run;
  const late = lateMs(run, mold);
  stats.sides++;
  stats.lateMs += late;
  if (late > 0) stats.overcooked++;
  if (action.type === 'flip') {
    if (mold.side !== 1) return run;
    return changeMold(run, action.mold, { ...mold, started: run.elapsed, side: 2, first: sideQuality(late) }, stats);
  }
  if (mold.side !== 2) return run;
  if (action.customer === undefined && run.rack.length >= run.rackSize) return run;
  if (action.customer !== undefined && !run.customers.some(c => c.id === action.customer && c.flavor === mold.flavor)) return run;
  const grade = bakedGrade(run.mix, mold.first, sideQuality(late));
  stats.baked++;
  if (late || mold.first < 100) stats.burnt++;
  const fish = { id: stats.baked, flavor: mold.flavor, baked: run.elapsed, grade };
  const baked = changeMold(run, action.mold, null, stats);
  return action.customer === undefined
    ? checkFunds({ ...baked, rack: [...run.rack, fish] })
    : serve(baked, action.customer, fish);
}

export function settle(profile: Profile, run: Run): Profile {
  if (!run.finished) return profile;
  const regulars = profile.regulars.map((n, i) => Math.min(AFFINITY_MAX, n + run.stats.regulars[i]));
  const gifts = regulars.flatMap((value, i) => value === AFFINITY_MAX && !profile.owned.includes('gift' + i) ? ['gift' + i] : []);
  return {
    ...profile, gold: run.budget + run.stats.profit, plays: profile.plays + 1,
    xp: Math.min(xpAt(MAX_LEVEL), profile.xp + run.stats.xp),
    regulars, owned: [...profile.owned, ...gifts],
  };
}
