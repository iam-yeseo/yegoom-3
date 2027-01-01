import type { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { EVENT_TARGETS, REWARD_SOURCES, eventEffect, eventPeriod, eventsProblem, type GameEvent } from '../shared/events';
import { changesProblem, readLive } from '../shared/console';
import { CONSOLE_FIELDS, publicValues } from '../shared/console-fields';
import { scoreGameDate, scoreSource } from '../shared/ranking-periods';
import { dailyFree, priceBefore, shopPrice } from '../shared/shop-rules';
import { setLiveRows } from '../shared/live';
import { readRanking, readRankingHistory } from '../worker/ranking';
import { attach, mendEnding } from '../shared/words';
import { clearSettings, setSettings } from './console-settings';
import { seedPushDatabase } from './push-database';

const at = (text: string) => Date.parse(`${text}:00+09:00`);
const event = (rest: Partial<GameEvent> = {}): GameEvent => ({ id: 'seollal-gold', name: '설날 골드 잔치', kind: 'gold', from: at('2027-02-06T00:00'), until: at('2027-02-10T00:00'),
  target: 'all', amount: 1.5, cap: 2000, notice: true, remind: false, ...rest });

describe('events in words', () => {
  it('puts the right endings after words and figures', () => {
    expect([attach('3점', '를'), attach('100G', '를'), attach('7', '로'), attach('10', '가'), attach('서울', '로'), attach('스피또', '는'), attach('‘컬링’', '와')]).toEqual(['3점을', '100G를', '7로', '10이', '서울로', '스피또는', '‘컬링’과']);
    expect([mendEnding('3점', '를 받아요'), mendEnding('100G', '이에요.'), mendEnding('150m', ' 안에'), mendEnding('10장', '가지고')]).toEqual(['을 받아요', '예요.', ' 안에', '가지고']);
  });
  it('says what an event does and when', () => {
    expect([eventPeriod(event()), eventEffect(event())]).toEqual(['2월 6일부터 2월 9일까지', '게임에서 골드를 1.5배로 받아요.']);
    expect(eventPeriod(event({ until: at('2027-02-07T00:00') }))).toBe('2월 6일 하루 동안');
    expect(eventPeriod(event({ from: at('2027-02-06T18:00'), until: at('2027-02-06T20:30') }))).toBe('2월 6일 18시부터 2월 6일 20시 30분까지');
    expect([eventEffect(event({ kind: 'sale', target: 'speetto', amount: 20 })), eventEffect(event({ kind: 'free', target: 'slot', amount: 2 }))]).toEqual(['스피또를 20% 할인해요.', '슬롯머신을 날마다 2번 더 무료로 즐겨요.']);
  });
  it('refuses what cannot be paid or would count twice', () => {
    expect(eventsProblem([event(), event({ id: 'attendance-gold', target: 'attendance' }), event({ id: 'seollal-score', kind: 'score', amount: 2, cap: 10 })])).toBeNull();
    expect(eventsProblem([event(), event({ id: 'only-vault', name: '금고의 날', target: 'vault' })])).toContain('겹쳐요');
    expect(eventsProblem([event({ amount: 1 })])).toContain('1.1~5배');
    expect(eventsProblem([event({ until: at('2027-02-06T00:00') })])).toContain('늦어야');
    expect(eventsProblem([event({ until: at('2027-05-10T00:00') })])).toContain('60일');
    expect(eventsProblem([event({ kind: 'free', amount: 2, cap: 0, from: at('2027-02-06T01:00') })])).toContain('하루 단위');
    expect(eventsProblem([event({ kind: 'sale', amount: 20, cap: 0, target: 'vault' })])).toContain('대상');
    expect(eventsProblem([event({ name: ' ' })])).toContain('이름');
  });
});

describe('events in the shop', () => {
  const now = Date.now(), today = Math.floor((now + 9 * 3_600_000) / 86_400_000) * 86_400_000 - 9 * 3_600_000;
  const list = (...events: GameEvent[]) => setLiveRows([{ key: 'event.list', at: 1, value: events }]);
  afterAll(() => setLiveRows([]));
  it('sells for less, never dearer than the product’s own discount, and gives more free uses', () => {
    list(event({ id: 'sale-event', kind: 'sale', amount: 20, cap: 0, from: today, until: today + 86_400_000 }), event({ id: 'free-event', kind: 'free', amount: 2, cap: 0, target: 'slot', from: today, until: today + 86_400_000 }));
    expect([shopPrice('speetto'), priceBefore('speetto')]).toEqual([240, 300]);
    expect([dailyFree(today).slot, dailyFree(today).lotto, dailyFree(today + 86_400_000).slot]).toEqual([5, 3, 3]);
    setLiveRows([{ key: 'speetto.salePercent', at: 1, value: 50 }, { key: 'event.list', at: 2, value: [event({ kind: 'sale', amount: 20, cap: 0, from: today, until: today + 86_400_000 })] }]);
    expect(shopPrice('speetto')).toBe(150);
  });
  it('refuses a sale that would pay back more than a ticket costs, from either side', () => {
    setLiveRows([]);
    const sale = event({ kind: 'sale', amount: 90, cap: 0, target: 'speetto', from: today + 86_400_000, until: today + 2 * 86_400_000 });
    expect(changesProblem(CONSOLE_FIELDS, { 'event.list': [sale] }, readLive(now))).toContain('스피또');
    expect(changesProblem(CONSOLE_FIELDS, { 'event.list': [{ ...sale, amount: 10 }] }, readLive(now))).toBeNull();
    list({ ...sale, amount: 20 });
    expect(changesProblem(CONSOLE_FIELDS, { 'speetto.prize': 2500, 'speetto.winPercent': 11 }, readLive(now))).toContain('할인 이벤트');
  });
  it('tells players only of events that are near', () => {
    list(event({ id: 'far-away-event', from: now + 9 * 86_400_000, until: now + 10 * 86_400_000 }), event({ id: 'running-event', from: now - 1000, until: now + 1000 }), event({ id: 'finished-event', from: now - 2000, until: now - 1000 }));
    expect(publicValues(now).map(row => (row.value as GameEvent[]).map(item => item.id))).toEqual([['running-event']]);
  });
});

describe('bonuses in D1', () => {
  let mf: Miniflare, db: D1Database, serial = 0;
  beforeAll(async () => { mf = createLocalD1(); db = await mf.getD1Database('DB') as unknown as D1Database; await seedPushDatabase(db); });
  afterAll(async () => { await clearSettings(db); await mf.dispose(); });
  const pay = (reference: string, amount: number, when = '2027-02-07T12:00', user = 'min', currency = 'gold') => db.prepare(
    'INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(`row-${++serial}`, user, currency, amount, '게임 보상', reference, new Date(at(when)).toISOString(), currency === 'score' ? '2027-02-01' : null).run();
  const bonuses = async () => (await db.prepare("SELECT user_id, currency, amount, reason, reference FROM ledger WHERE reference LIKE 'bonus:%' ORDER BY rowid").all<{ user_id: string; currency: string; amount: number; reason: string; reference: string }>()).results;
  const gold = (user = 'min') => db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(user).first<number>('gold');

  it('knows the same rewards as the rules', async () => {
    expect((await db.prepare('SELECT prefix, target FROM reward_sources ORDER BY prefix').all<{ prefix: string; target: string }>()).results.map(row => [row.prefix, row.target]))
      .toEqual([...REWARD_SOURCES].sort(([a], [b]) => a < b ? -1 : 1));
    expect(EVENT_TARGETS.score).not.toContain('attendance');
  });
  it('pays a second row for a reward, up to the day limit, and never for anything else', async () => {
    await setSettings(db, { 'event.list': [event({ cap: 200 }), event({ id: 'seollal-score', name: '두 배', kind: 'score', amount: 1.5, cap: 0, target: 'catchmind' })] });
    await pay('predict:wake:2027-02-07:min', 100);
    await pay('predict:wake:2027-02-07:min', 100); // the same reward again
    await pay('vault:round-1:win:min', 500);
    await pay('quiz:round-1:gold:min', 90);
    await pay('quiz:round-1:gold:siwon', 33, undefined, 'siwon');
    for (const [reference, amount] of [['lotto:prize:1', 5000], ['rank:week:1:min', 1000], ['stock:sell:min:1', 700], ['gift:1:min', 500], ['attendance:2027-02-07:min', 100], ['vault:round-1:fine:min', -300], ['predictable:1', 100]] as const) await pay(reference, amount);
    await pay('catchmind:score:r1', 3, undefined, 'min', 'score');
    await pay('bingo:r1:min:score', 5, undefined, 'min', 'score');
    expect((await bonuses()).map(row => [row.user_id, row.currency, row.amount, row.reference])).toEqual([
      ['min', 'gold', 50, 'bonus:seollal-gold:predict:wake:2027-02-07:min'], ['min', 'gold', 150, 'bonus:seollal-gold:vault:round-1:win:min'],
      ['siwon', 'gold', 16, 'bonus:seollal-gold:quiz:round-1:gold:siwon'], ['min', 'score', 1.5, 'bonus:seollal-score:catchmind:score:r1']]);
    expect((await bonuses())[0]!.reason).toBe('설날 골드 잔치 보너스');
    expect(await gold()).toBe(100 + 500 + 90 + 5000 + 1000 + 700 + 500 + 100 - 300 + 100 + 200);
    // The limit is for one day, and the event ends on its own.
    await pay('claw:prize:1:gold', 100, '2027-02-08T00:00'); await pay('claw:prize:2:gold', 100, '2027-02-10T00:00'); await pay('claw:prize:3:gold', 100, '2027-02-05T23:50');
    expect((await bonuses()).slice(4).map(row => row.reference)).toEqual(['bonus:seollal-gold:claw:prize:1:gold']);
  });
  it('counts a bonus on the day and for the game of its reward', async () => {
    expect(scoreSource('bonus:seollal-score:snack:2027-02-05:score:min', '두 배 보너스')).toEqual({ game: 'snack', label: '예기요 · 이벤트 보너스' });
    expect(scoreGameDate('bonus:seollal-score:score:luck:2027-02-07:min', '2027-02-08T00:30:00.000Z', null)).toBe('2027-02-07');
    await setSettings(db, { 'event.list': [event({ id: 'luck-score', name: '행운 두 배', kind: 'score', amount: 2, cap: 0, target: 'luck' })] });
    // Sunday's game, revealed on Monday morning.
    await pay('score:luck:2027-02-07:siwon', 4, '2027-02-08T00:30', 'siwon', 'score');
    const now = new Date(at('2027-02-07T23:00')), ranking = await readRanking(db, { id: 'siwon' }, 'day', null, now);
    expect(ranking.standings.find(player => player.userId === 'siwon')!.score).toBe(8);
    expect((await readRankingHistory(db, { id: 'siwon' }, 'day', `${new Date(at('2027-02-09T00:00')).toISOString()}|zzz`, now)).history.map(row => [row.label, row.amount, row.gameDate]))
      .toEqual(expect.arrayContaining([['행운 점수 맞히기', 4, '2027-02-07'], ['행운 점수 맞히기 · 이벤트 보너스', 4, '2027-02-07']]));
  });
  it('follows the newest list', async () => {
    await db.prepare("DELETE FROM event_bonus_days").run();
    const before = (await bonuses()).length;
    await setSettings(db, { 'event.list': [] });
    await pay('claw:prize:4:gold', 100, '2027-02-08T01:00');
    expect(await bonuses()).toHaveLength(before);
    await setSettings(db, { 'event.list': [event({ amount: 1.1, cap: 0, target: 'claw' })] });
    await pay('claw:prize:5:gold', 100, '2027-02-08T01:00'); await pay('vault:round-2:win:min', 100, '2027-02-08T01:00');
    expect((await bonuses()).slice(before).map(row => row.amount)).toEqual([10]);
  });
});
