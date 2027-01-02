import type { Miniflare } from 'miniflare';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { KUJI_RULES, lottoDrawAt, lottoPrize, lottoRank } from '../shared/balance';
import { changesProblem } from '../shared/console';
import { CONSOLE_FIELDS, consoleSubject } from '../shared/console-fields';
import { drawNicknameTag } from '../shared/nickname-tags';
import { liveValue, setLiveRows } from '../shared/live';
import { discounted, kujiEvent, limitText, outsideHours, priceBefore, shopPrice } from '../shared/shop-rules';
import { slotResult } from '../shared/slot';
import type { KujiResponse, LottoResponse, SlotResponse, SpeettoResponse } from '../shared/types';
import { readKujiSummary, settleDueLotto, ShopError, shopRoute, type ShopUser } from '../worker/shop';
import { tagShopRoute } from '../worker/nickname-tags';
import { clearSettings, setSettings } from './console-settings';
import { seedPushDatabase } from './push-database';

const since = (values: Record<string, unknown>) => setLiveRows(Object.entries(values).map(([key, value]) => ({ key, at: 1, value })));
const at = (day: string, time: string) => new Date(`${day}T${time}:00+09:00`);
const DAY = '2027-01-06', NEXT = '2027-01-07';
afterEach(() => setLiveRows([]));

describe('prices, hours and odds', () => {
  const problem = (changes: Record<string, unknown>) => changesProblem(CONSOLE_FIELDS, changes, key => liveValue(key, Date.now()));
  it('takes a discount off in steps of 10G and says what it cost before', () => {
    expect([discounted(500, 30), discounted(300, 15), discounted(10, 90), discounted(500, 0)]).toEqual([350, 260, 10, 500]);
    expect([shopPrice('lotto'), priceBefore('lotto')]).toEqual([500, null]);
    since({ 'lotto.salePercent': 20 });
    expect([shopPrice('lotto'), priceBefore('lotto')]).toEqual([400, 500]);
  });
  it('sells all day by default, and only within the hours the operator chose', () => {
    expect(outsideHours('slot', at(DAY, '23:59').getTime())).toBeNull();
    since({ 'slot.sellFrom': '12:00', 'slot.sellUntil': '18:30' });
    expect(['11:59', '12:00', '18:29', '18:30'].map(time => outsideHours('slot', at(DAY, time).getTime()))).toEqual(['12시부터 18시 30분까지 팔아요.', null, null, '12시부터 18시 30분까지 팔아요.']);
    expect(problem({ 'slot.sellUntil': '12:00' })).toBe('닫는 시각이 여는 시각보다 늦어야 해요.');
  });
  it('puts the limits into words', () => {
    expect(limitText('kuji')).toBeNull();
    since({ 'kuji.orderMax': 5, 'kuji.dailyMax': 20, 'speetto.totalMax': 300 });
    expect(limitText('kuji')).toBe('한 번에 5장까지 살 수 있어요. 하루에 한 사람이 20장까지 살 수 있어요.');
    expect(limitText('speetto')).toBe('골드로는 하루에 모두 합쳐 300장까지 살 수 있어요.');
  });
  it('refuses tickets that pay back more than they cost, from whichever card the change comes', () => {
    expect(problem({ 'speetto.prize': 3000 })).toBeNull();
    expect(problem({ 'speetto.prize': 3050 })).toContain('평균 당첨금 305G가 파는 가격 300G보다 커요');
    expect(problem({ 'speetto.salePercent': 60 })).toContain('파는 가격 120G');
    expect(problem({ 'slot.fruitPercent': 50, 'slot.fruitPrize': 1000 })).toContain('평균 당첨금 640G');
    expect(problem({ 'slot.fruitPercent': 94, 'slot.fruitPrize': 10 })).toBe('두 확률을 더하면 100%가 넘어요.');
    expect(problem({ 'lotto.prizes.2': 2200 })).toContain('평균 당첨금 514G');
    expect(problem({ 'tag.odds.S': 10 })).toContain('지금은 105%');
    expect(problem({ 'tag.odds.S': 10, 'tag.odds.C': 40 })).toBeNull();
    const told = consoleSubject('slot')!.cards.find(card => card.title === '당첨')!.tell!(key => liveValue(key));
    expect(told).toBe('평균으로 500G에 140G를 돌려줘요(28%)');
  });
  it('draws by the odds that are set', () => {
    const roll = (...values: number[]) => (max: number) => { const value = values.shift()!; expect(value).toBeLessThan(max); return value; };
    since({ 'slot.jackpotPercent': 1, 'slot.fruitPercent': 20, 'slot.fruitPrize': 700, 'tag.odds.S': 0, 'tag.odds.A': 25 });
    expect(slotResult(roll(0))).toEqual({ reels: ['seven', 'seven', 'seven'], prize: 2000 });
    expect(slotResult(roll(1, 2))).toEqual({ reels: ['strawberry', 'strawberry', 'strawberry'], prize: 700 });
    expect(slotResult(roll(20, 5))).toMatchObject({ prize: 700 });
    expect(drawNicknameTag(roll(0, 0)).grade).toBe('A');
  });
  it('keeps a lotto ticket on the prizes of the day it was bought, and each day on its own draw time', () => {
    setLiveRows([{ key: 'lotto.prizes.5', at: at(NEXT, '00:00').getTime(), value: 9000 }, { key: 'lotto.prizes.2', at: at(NEXT, '00:00').getTime(), value: 0 }, { key: 'lotto.drawTime', at: at(NEXT, '00:00').getTime(), value: '20:00:00' }]);
    expect([lottoPrize(5, at(DAY, '23:00').toISOString()), lottoPrize(5, at(NEXT, '00:10').toISOString()), lottoRank(2, at(NEXT, '00:10').toISOString())]).toEqual([5000, 9000, null]);
    expect([DAY, NEXT].map(day => new Date(lottoDrawAt(day)).toISOString())).toEqual([`${DAY}T08:30:00.000Z`, `${NEXT}T11:00:00.000Z`]);
  });
  it('opens event boards only between their days', () => {
    since({ 'kujiEvent.on': true, 'kujiEvent.from': DAY, 'kujiEvent.until': NEXT });
    expect([at('2027-01-05', '23:50'), at(DAY, '00:00'), at(NEXT, '23:40'), at('2027-01-08', '00:00')].map(time => kujiEvent(time.getTime())?.id ?? null)).toEqual([null, DAY, DAY, null]);
    expect(problem({ 'kujiEvent.until': '2027-01-01' })).toBe('끝나는 날이 시작하는 날보다 빨라요.');
    expect(problem({ 'kujiEvent.name': ' ' })).toBe('이름: 글을 적어 주세요.');
  });
});

describe('in D1', () => {
  let mf: Miniflare, raw: D1Database, clock = at(DAY, '10:00'), serial = 0;
  beforeAll(async () => { mf = createLocalD1(); raw = await mf.getD1Database('DB') as unknown as D1Database; await seedPushDatabase(raw); await give('min', 200_000); await give('siwon', 200_000); });
  afterEach(() => clearSettings(raw));
  afterAll(() => mf.dispose());
  const db = () => ({ prepare: (sql: string) => raw.prepare(sql.replaceAll("unixepoch('now') * 1000", String(clock.getTime()))), batch: (list: D1PreparedStatement[]) => raw.batch(list) }) as D1Database;
  const give = (user: string, amount: number) => raw.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES (?, ?, 'gold', ?, 'test', ?, ?)").bind(crypto.randomUUID(), user, amount, crypto.randomUUID(), clock.toISOString()).run();
  const user = (id: string) => ({ id, role: 'player' }) as ShopUser;
  const shop = <T>(id: string, kind: string, input?: Record<string, unknown>) =>
    (kind === 'tag' ? tagShopRoute(db(), user(id), input ? 'POST' : 'GET', input && { requestId: `r${++serial}`, ...input }, clock)
      : shopRoute(db(), user(id), `/api/shop/${kind}`, input ? 'POST' : 'GET', input && { requestId: `r${++serial}`, ...input }, clock)) as unknown as Promise<T>;
  const refused = (work: Promise<unknown>) => work.then(() => 'sold', error => error instanceof ShopError ? [error.code, error.message] : Promise.reject(error));
  const NUMBERS = [1, 2, 3, 4, 5];

  it('charges the discounted price, and never more than the button said', async () => {
    await setSettings(raw, { 'lotto.salePercent': 20, 'slot.price': 600, 'speetto.price': 100, 'speetto.prize': 900, 'tag.salePercent': 50 });
    expect((await shop<LottoResponse>('min', 'lotto', { numbers: NUMBERS, payment: 'gold', maxGold: 400 })).purchase).toMatchObject({ cost: 400 });
    expect(await refused(shop('min', 'lotto', { numbers: NUMBERS, payment: 'gold', maxGold: 390 }))).toMatchObject(['PRICE_CHANGED', expect.any(String)]);
    // A page from before prices could change sends no limit.
    expect((await shop<SpeettoResponse>('min', 'speetto', { payment: 'gold' })).purchase).toMatchObject({ cost: 100 });
    for (let i = 0; i < 3; i++) await shop('min', 'slot', { free: true });
    expect((await shop<SlotResponse>('min', 'slot', { maxGold: 600 })).spin).toMatchObject({ cost: 600 });
    expect(await refused(shop('min', 'slot', { maxGold: 500 }))).toMatchObject(['NO_FREE_LEFT', expect.any(String)]);
    await setSettings(raw, { 'free.tag': 0 });
    await shop('min', 'tag', { maxGold: 150 });
    expect((await raw.prepare("SELECT amount FROM ledger WHERE reason = '별명 태그 뽑기'").all()).results).toEqual([{ amount: -150 }]);
  });

  it('stops at each person\'s limit and at the day\'s stock, without counting tickets', async () => {
    clock = at('2027-01-07', '10:00');
    await setSettings(raw, { 'speetto.dailyMax': 2, 'speetto.totalMax': 3, 'kuji.orderMax': 4, 'kuji.dailyMax': 6, 'slot.totalMax': 1, 'free.slot': 0 });
    const scratch = (id: string, payment = 'gold') => refused(shop(id, 'speetto', { payment }));
    await scratch('min', 'ticket');
    await scratch('min'); await scratch('min');
    expect(await scratch('min')).toEqual(['DAILY_LIMIT', '오늘 살 수 있는 2장을 모두 샀어요.']);
    await scratch('siwon');
    expect(await scratch('siwon')).toEqual(['SOLD_OUT', '오늘 준비한 수량이 모두 나갔어요.']);
    expect(await refused(shop('siwon', 'speetto', { payment: 'ticket' }))).toBe('sold');
    await shop('min', 'slot', {});
    expect(await refused(shop('siwon', 'slot', {}))).toEqual(['SOLD_OUT', '오늘 준비한 수량이 모두 나갔어요.']);
    const { kuji } = await shop<KujiResponse>('min', 'kuji');
    const draw = (positions: number[]) => refused(shop('min', 'kuji', { boardId: kuji.boardId, positions, expectedCost: positions.length * 500 }));
    expect(await draw([0, 1, 2, 3, 4])).toEqual(['ORDER_LIMIT', '한 번에 4장까지 뽑을 수 있어요.']);
    await draw([0, 1, 2, 3]);
    expect(await draw([4, 5, 6])).toEqual(['DAILY_LIMIT', '오늘은 2장 더 살 수 있어요.']);
    expect(await draw([4, 5])).toBe('sold');
    clock = at('2027-01-08', '10:00');
    expect(await scratch('min')).toBe('sold');
  });

  it('sells only within its hours, but always shows an old receipt again', async () => {
    clock = at('2027-01-09', '11:50');
    await setSettings(raw, { 'lotto.sellFrom': '12:00', 'lotto.sellUntil': '13:00', 'tag.sellFrom': '12:00' });
    const buy = (requestId: string) => refused(shop('min', 'lotto', { requestId, numbers: NUMBERS, payment: 'gold' }));
    expect(await buy('early')).toEqual(['NOT_ON_SALE', '12시부터 13시까지 팔아요.']);
    expect(await refused(shop('min', 'tag', {}))).toEqual(['NOT_ON_SALE', '12시부터 자정까지 팔아요.']);
    clock = at('2027-01-09', '12:30');
    expect(await buy('noon')).toBe('sold');
    clock = at('2027-01-09', '13:00');
    expect(await buy('noon')).toBe('sold');
    expect(await buy('late')).toEqual(['NOT_ON_SALE', '12시부터 13시까지 팔아요.']);
  });

  it('pays a pair of characters, and shows three different ones on a losing ticket', async () => {
    clock = at('2027-01-10', '10:00');
    await setSettings(raw, { 'speetto.winPercent': 0, 'speetto.pairPercent': 40, 'speetto.pairPrize': 200, 'free.speetto': 30 });
    const { purchases } = await shop<SpeettoResponse>('siwon', 'speetto', { payment: 'ticket', quantity: 30 });
    for (const ticket of purchases!) expect([new Set(ticket.cells).size, ticket.prize, ticket.won]).toEqual(ticket.won ? [2, 200, true] : [3, 0, false]);
    const wins = purchases!.filter(ticket => ticket.won).length;
    expect(await raw.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS gold FROM ledger WHERE user_id = 'siwon' AND reason = '스피또 당첨' AND created_at >= ?").bind(clock.toISOString()).first()).toEqual({ n: wins, gold: wins * 200 });
  });

  it('settles lotto by the prizes of the purchase and the draw time of that day', async () => {
    clock = at('2027-01-11', '10:00');
    await setSettings(raw, { 'lotto.drawTime': '20:00:00', 'lotto.prizes.5': 7000 }, '2027-01-12');
    const day = async (time: string, date: string) => { clock = at(date, time); return (await shop<LottoResponse>('min', 'lotto', { numbers: NUMBERS, payment: 'gold' })).purchase!.drawDate; };
    // 17:40 is after the first day's draw, but before the next day's.
    expect([await day('10:00', '2027-01-11'), await day('17:40', '2027-01-11'), await day('17:40', '2027-01-12'), await day('20:00', '2027-01-12')]).toEqual(['2027-01-11', '2027-01-12', '2027-01-12', '2027-01-13']);
    await raw.prepare("UPDATE lotto_draws SET numbers = '[1,2,3,4,5]' WHERE date >= '2027-01-11'").run();
    await raw.prepare("UPDATE lotto_tickets SET settled_at = NULL, prize = NULL, rank = NULL, matches = NULL WHERE draw_date = '2027-01-12'").run();
    await raw.prepare("INSERT OR REPLACE INTO lotto_draws (date, numbers, created_at) VALUES ('2027-01-12', '[1,2,3,4,5]', ?)").bind(clock.toISOString()).run();
    await settleDueLotto(db(), clock);
    expect((await raw.prepare("SELECT prize FROM lotto_tickets WHERE draw_date = '2027-01-12' ORDER BY id").all<{ prize: number }>()).results.map(row => row.prize).sort()).toEqual([5000, 7000]);
  });

  it('sells event boards for their days, pays their prizes and then goes on with the ordinary board', async () => {
    clock = at('2027-01-20', '10:00');
    const before = (await shop<KujiResponse>('min', 'kuji')).kuji;
    const grades = KUJI_RULES.grades.map(grade => ({ ...grade, count: grade.grade === 'A' ? 50 : 0, score: 0.5, gold: 0, tagTickets: grade.grade === 'A' ? 2 : 0 }));
    await setSettings(raw, { 'kujiEvent.on': true, 'kujiEvent.name': '새해 쿠지', 'kujiEvent.from': '2027-01-20', 'kujiEvent.until': '2027-01-21', 'kujiEvent.price': 100, 'kujiEvent.boards': 1,
      'kujiEvent.grades': grades, 'kujiEvent.lastOneScore': 3, 'kujiEvent.lastOneGold': 70, 'kuji.salePercent': 50 });
    expect(await readKujiSummary(db(), clock)).toEqual({ boardId: null, remaining: 50, nextPrice: 100, name: '새해 쿠지' });
    const event = (await shop<KujiResponse>('siwon', 'kuji')).kuji;
    expect(event).toMatchObject({ remaining: 50, nextPrice: 100, rewards: { name: '새해 쿠지' } });
    expect(event.boardId).toBeGreaterThan(before.boardId);
    const wallet = () => raw.prepare("SELECT gold, tag_tickets AS tags, (SELECT COALESCE(SUM(amount), 0) FROM ledger WHERE user_id = 'siwon' AND currency = 'score') AS score FROM user_balances WHERE user_id = 'siwon'").first<{ gold: number; score: number; tags: number }>();
    const held = (await wallet())!;
    const won = await shop<KujiResponse>('siwon', 'kuji', { boardId: event.boardId, positions: Array.from({ length: 50 }, (_, i) => i), expectedCost: 5000 });
    expect(won.purchase).toMatchObject({ cost: 5000, lastOne: true, lastOneGold: 70, lastOneScore: 3, reward: { gold: 70, score: 28, tagTickets: 100 } });
    expect(await wallet()).toEqual({ gold: held.gold - 5000 + 70, score: held.score + 28, tags: held.tags + 100 });
    // Its one board is sold out: the board from before is back, at today's price.
    const after = (await shop<KujiResponse>('min', 'kuji')).kuji;
    expect(after).toMatchObject({ boardId: before.boardId, remaining: before.remaining, nextPrice: 250 });
    expect(await readKujiSummary(db(), clock)).toEqual({ boardId: before.boardId, remaining: before.remaining, nextPrice: 250 });
  });
});
