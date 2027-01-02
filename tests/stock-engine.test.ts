import { describe, expect, it } from 'vitest';
import { STOCKS, STOCK_RULES, tradeFee } from '../shared/stocks';
import { addTradingDays, holidayName, isTradingDay, kstTimeOf, kstTimestamp, marketStatus, tickTimes, tradesOn, TICKS_PER_DAY } from '../shared/market-calendar';
import { applyEffect, clampToLimit, effectSize, stepPrice } from '../shared/stock-engine';
import { advanceMarket, advanceStart, dayItems, initialRows, marketSteps, NEWS_SLOTS, nextTickAt, offMarket, pendingTicks, type StockRow } from '../shared/stock-market';
import { companyPhase, featureArticle, PHASES, type Phase } from '../shared/stock-lifecycle';
import { commuteEffectBp, gameArticle, gameEffectBp, usualScore, usualTime } from '../shared/stock-games';
import { HAPPENINGS, limitArticle, newsArticle, NEWS_TEMPLATES, rumorArticle, subjectParticle } from '../shared/stock-news-templates';
import { validArticle } from '../worker/stock-ai';
import { stockCronDue } from '../worker/stocks';

const none = new Map<string, string>();
const seedOf = (date: string) => `test|${date}`;
const at = (date: string, time: string) => kstTimestamp(date, time);

describe('market calendar', () => {
  it('opens 09:00–18:00 KST on weekdays, closed on weekends, holidays and admin holidays', () => {
    expect(tickTimes()).toHaveLength(55);
    expect(TICKS_PER_DAY).toBe(55);
    expect(marketStatus(at('2026-11-05', '09:00')).open).toBe(true);
    expect(marketStatus(at('2026-11-05', '08:59')).open).toBe(false);
    expect(marketStatus(at('2026-11-05', '18:00')).open).toBe(false);
    expect(marketStatus(at('2026-11-07', '12:00')).open).toBe(false); // Saturday
    expect(marketStatus(at('2026-12-25', '12:00'))).toMatchObject({ open: false, holiday: '성탄절' });
    expect(isTradingDay('2027-02-08')).toBe(false); // 설날 연휴
    expect(holidayName('2027-09-15')).toBe('추석');
    const extra = new Map([['2026-11-06', '임시 휴장']]);
    expect(marketStatus(at('2026-11-06', '12:00'), extra)).toMatchObject({ open: false, holiday: '임시 휴장' });
    expect(addTradingDays('2026-11-05', 2, extra)).toBe('2026-11-10');
  });
  it('runs the stock Cron only on weekdays from the open through the close tick', () => {
    expect(stockCronDue(at('2026-11-05', '08:40'))).toBe(false);
    expect(stockCronDue(at('2026-11-05', '08:50'))).toBe(true); // morning AI news
    expect(stockCronDue(at('2026-11-05', '09:00'))).toBe(true);
    expect(stockCronDue(at('2026-11-05', '18:00'))).toBe(true);
    expect(stockCronDue(at('2026-11-05', '18:10'))).toBe(false);
    expect(stockCronDue(at('2026-11-07', '12:00'))).toBe(false);
  });
  it('trades YEGM only on Wednesdays in December–February', () => {
    expect(tradesOn('YEGM', '2026-12-02')).toBe(true); // Wednesday
    expect(tradesOn('YEGM', '2026-12-03')).toBe(false);
    expect(tradesOn('YEGM', '2027-03-04')).toBe(true);
    expect(tradesOn('YKHX', '2026-12-03')).toBe(true);
  });
});

describe('price engine', () => {
  it.each([
    [500, 49, 502],
    [500, 50, 503],
    [500, 51, 503],
    [500, 150, 508],
    [1075, -600, 1011],
    [500, -50, 498],
  ])('rounds %iG with a %i bp event to %iG, including exact half-gold ties', (price, bp, expected) => {
    expect(applyEffect(price, price, bp / 10_000)).toBe(expected);
  });
  it('keeps every move within ±30% of the previous close, as whole gold of at least 1', () => {
    expect(clampToLimit(2000, 1000)).toBe(1300);
    expect(clampToLimit(10, 1000)).toBe(700);
    expect(clampToLimit(0, 1)).toBe(1);
    for (const z of [-50, -3, 0, 3, 50]) {
      const price = stepPrice(1000, 1000, 1000, 'wild', z, z > 0 ? 0.5 : -0.5);
      expect(price).toBeGreaterThanOrEqual(700);
      expect(price).toBeLessThanOrEqual(1300);
      expect(Number.isInteger(price)).toBe(true);
    }
  });
  it('charges a 1% fee, rounded up, at least 1G', () => {
    expect(tradeFee(1500)).toBe(15);
    expect(tradeFee(1501)).toBe(16);
    expect(tradeFee(50)).toBe(1);
  });
  it('is deterministic and a catch-up in pieces equals one pass', () => {
    const start = at('2026-11-04', '18:00');
    const until = at('2026-11-06', '18:00');
    const ticks = pendingTicks(start, until, none, 1000);
    expect(ticks).toHaveLength(146); // two days of 55 ticks + 18 news steps
    const once = advanceMarket(initialRows(start), ticks, seedOf, [], none);
    let rows: StockRow[] = initialRows(start);
    const pieces: number[] = [];
    for (let from = start; ;) {
      const part = pendingTicks(from, until, none, 7);
      if (!part.length) break;
      const result = advanceMarket(rows, part, seedOf, [], none);
      rows = result.rows; pieces.push(...result.ticks.map(tick => tick.price));
      from = part[part.length - 1]!.at;
    }
    expect(rows).toEqual(once.rows);
    expect(pieces).toEqual(once.ticks.map(tick => tick.price));
    expect(advanceMarket(initialRows(start), ticks, seedOf, [], none)).toEqual(once);
    expect(advanceMarket(initialRows(start), ticks, date => `other|${date}`, [], none).rows).not.toEqual(once.rows);
  });
  it('opens at the previous close, applies overnight events at 09:00 and writes a candle at 18:00', () => {
    const start = at('2026-11-04', '18:00');
    const events = [{ id: 'game:1', ticker: 'MINJ' as const, effectBp: 400, applyAt: at('2026-11-04', '20:00') }];
    const result = advanceMarket(initialRows(start), pendingTicks(start, at('2026-11-05', '09:00'), none), seedOf, events, none);
    const minj = result.rows.find(row => row.ticker === 'MINJ')!;
    expect(minj).toMatchObject({ prevClose: 1500, price: 1560, dayOpen: 1560 });
    expect(result.appliedEvents).toEqual([{ id: 'game:1', at: at('2026-11-05', '09:00') }]);
    const day = advanceMarket(result.rows, pendingTicks(at('2026-11-05', '09:00'), at('2026-11-05', '18:00'), none), seedOf, [], none);
    expect(day.daily).toHaveLength(15);
    const candle = day.daily.find(item => item.ticker === 'MINJ')!;
    expect(candle.open).toBe(1560);
    expect(candle.close).toBe(day.rows.find(row => row.ticker === 'MINJ')!.price);
  });
  it('does not move on weekends, holidays or YEGM winter days, and publishes news with the move', () => {
    const friday = at('2026-12-04', '18:00');
    expect(pendingTicks(friday, at('2026-12-06', '23:00'), none)).toHaveLength(0);
    const thursday = advanceMarket(initialRows(at('2026-12-02', '18:00')), pendingTicks(at('2026-12-02', '18:00'), at('2026-12-03', '18:00'), none), seedOf, [], none);
    expect(thursday.ticks.some(tick => tick.ticker === 'YEGM')).toBe(false);
    expect(thursday.rows.find(row => row.ticker === 'YEGM')!.price).toBe(500);
    for (const item of thursday.news) {
      expect(item.ticker).not.toBe('YEGM');
      // Price-moving articles move their stock as they publish (mood pieces at :15/:45 need no tick).
      if (item.effectBp || tickTimes().includes(kstTimeOf(item.publishAt))) {
        expect(thursday.ticks.some(tick => tick.ticker === item.ticker && tick.at === item.publishAt)).toBe(true);
      }
    }
    expect(nextTickAt(at('2026-12-04', '18:01'), none)).toBe(at('2026-12-07', '09:00'));
  });
  it('publishes :15 and :45 articles at their own instant, moving only that article\'s stock', () => {
    const date = '2026-11-05';
    expect(nextTickAt(at(date, '10:10'), none)).toBe(at(date, '10:15'));
    expect(nextTickAt(at(date, '10:15'), none)).toBe(at(date, '10:20'));
    const steps = pendingTicks(at(date, '10:10'), at(date, '10:20'), none);
    expect(steps).toEqual([{ at: at(date, '10:15'), date, index: -1, news: '10:15' }, { at: at(date, '10:20'), date, index: tickTimes().indexOf('10:20') }]);
    const before = advanceMarket(initialRows(at(date, '08:00')), pendingTicks(at(date, '08:00'), at(date, '17:44'), none, 1000), seedOf, [], none);
    const step = advanceMarket(before.rows, pendingTicks(at(date, '17:44'), at(date, '17:45'), none), seedOf, [], none);
    const item = dayItems(seedOf(date), date).find(candidate => candidate.time === '17:45')!;
    expect(step.news.map(news => news.id)).toEqual([item.id]);
    expect(step.news[0]!.publishAt).toBe(at(date, '17:45'));
    for (const row of step.rows) {
      const previous = before.rows.find(candidate => candidate.ticker === row.ticker)!;
      expect(row.lastTickAt).toBe(at(date, '17:45'));
      if (row.ticker !== item.ticker || !item.effectBp) expect(row.price).toBe(previous.price);
      else expect(row.price).toBe(applyEffect(previous.price, previous.prevClose, item.effectBp / 10_000));
    }
    expect(step.ticks).toHaveLength(item.effectBp ? 1 : 0);
    // A whole trading day (55 ticks + 18 news steps) fits in one advance.
    expect(pendingTicks(at(date, '08:00'), at(date, '18:00'), none)).toHaveLength(73);
  });
  it('restarts at today after a long gap instead of replaying days nobody saw', () => {
    expect(advanceStart(at('2026-10-01', '18:00'), at('2026-11-05', '10:00'))).toBe(at('2026-11-05', '00:00'));
    expect(advanceStart(at('2026-11-04', '18:00'), at('2026-11-05', '10:00'))).toBe(at('2026-11-04', '18:00'));
  });
});

describe('delisting', () => {
  const base = (price: number, status: StockRow['status'] = 'listed'): StockRow[] => initialRows(at('2026-11-05', '17:50'))
    .map(row => row.ticker === 'EEVA' ? { ...row, price, prevClose: price, dayOpen: price, dayHigh: price, dayLow: price, status, warningSince: status === 'warning' ? '2026-11-04' : null } : row);
  const close = (rows: StockRow[]) => advanceMarket(rows, pendingTicks(at('2026-11-05', '17:50'), at('2026-11-05', '18:00'), none), seedOf, [], none);
  it('warns on the first close below 50% of listing, delists on the next, then relists after 10 trading days', () => {
    const warned = close(base(200));
    expect(warned.rows.find(row => row.ticker === 'EEVA')).toMatchObject({ status: 'warning', warningSince: '2026-11-05' });
    expect(warned.news.map(item => item.headline)).toContain('[공시] 에바참치, 관리종목 지정');
    const delisted = close(base(200, 'warning'));
    const eeva = delisted.rows.find(row => row.ticker === 'EEVA')!;
    expect(eeva).toMatchObject({ status: 'delisted', delistedOn: '2026-11-05', relistOn: '2026-11-19' });
    expect(delisted.delisted).toEqual([{ ticker: 'EEVA', date: '2026-11-05' }]);
    // Delisted: no ticks until the relisting day's open, then the listing price.
    const quiet = advanceMarket(delisted.rows, pendingTicks(at('2026-11-05', '18:00'), at('2026-11-18', '18:00'), none, 1000), seedOf, [], none);
    expect(quiet.ticks.some(tick => tick.ticker === 'EEVA')).toBe(false);
    const relisted = advanceMarket(quiet.rows, pendingTicks(at('2026-11-18', '18:00'), at('2026-11-19', '09:00'), none), seedOf, [], none);
    expect(relisted.rows.find(row => row.ticker === 'EEVA')).toMatchObject({ status: 'listed', price: 500, prevClose: 500, relistOn: null });
    expect(relisted.news.map(item => item.headline)).toContain('[공시] 에바참치, 재상장');
  });
  it('gives the slots of a delisted stock to the others, the same all day long', () => {
    const rows = close(base(200, 'warning')).rows; // EEVA is delisted at this close, back on 2026-11-19
    expect([...offMarket(rows, '2026-11-05')]).toEqual([]); // it still traded that day
    expect([...offMarket(rows, '2026-11-06')]).toEqual(['EEVA']);
    expect([...offMarket(rows, '2026-11-19')]).toEqual([]);
    const slots = (news: readonly { id: string }[]) => news.filter(item => /:s\d+$/.test(item.id)).map(item => item.id);
    const day = (from: string) => pendingTicks(at('2026-11-05', '18:00'), at('2026-11-06', from), none);
    const whole = advanceMarket(rows, day('18:00'), seedOf, [], none);
    expect(slots(whole.news)).toHaveLength(NEWS_SLOTS.length);
    expect(whole.news.some(item => item.ticker === 'EEVA')).toBe(false);
    // Two calls, as the Cron makes them, publish the same articles.
    const first = advanceMarket(rows, day('12:00'), seedOf, [], none);
    const second = advanceMarket(first.rows, pendingTicks(at('2026-11-06', '12:00'), at('2026-11-06', '18:00'), none), seedOf, [], none);
    expect([...slots(first.news), ...slots(second.news)]).toEqual(slots(whole.news));
  });
  it('releases the warning when the close recovers', () => {
    const recovered = close(base(300, 'warning'));
    expect(recovered.rows.find(row => row.ticker === 'EEVA')).toMatchObject({ status: 'listed', warningSince: null });
  });
  it('is a mess but keeps a market: a few delistings a month, and prices that leave their listing price (1,000 simulated months)', () => {
    const counts: number[] = [];
    let warnings = 0;
    const ratios: number[] = [];
    for (let run = 0; run < 1000; run++) {
      let rows = initialRows(at('2026-11-01', '18:00'));
      let delisted = 0;
      let from = at('2026-11-01', '18:00');
      // 20 trading days.
      const until = at('2026-11-27', '18:00');
      while (true) {
        const ticks = pendingTicks(from, until, none, 1000);
        if (!ticks.length) break;
        const result = advanceMarket(rows, ticks, date => `sim${run}|${date}`, [], none);
        rows = result.rows; delisted += result.delisted.length;
        warnings += result.news.filter(item => item.id.startsWith('disclosure:warning')).length;
        from = ticks[ticks.length - 1]!.at;
      }
      counts.push(delisted);
      for (const row of rows) if (row.status !== 'delisted') ratios.push(row.price / STOCKS.find(stock => stock.ticker === row.ticker)!.listingPrice);
    }
    const histogram = [0, 1, 2, 3].map(n => counts.filter(count => (n === 3 ? count >= 3 : count === n)).length);
    const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    console.log(`Stock simulation (1,000 months × 15 stocks): delistings 0/1/2/3+ = ${histogram.join('/')}, mean ${mean.toFixed(2)}, warnings/month ${(warnings / 1000).toFixed(2)}`);
    expect(mean).toBeGreaterThan(1);
    expect(mean).toBeLessThan(5);
    // A month after listing, more than half of the market is over 20% away from its listing price.
    expect(ratios.filter(ratio => Math.abs(ratio - 1) > 0.2).length / ratios.length).toBeGreaterThan(0.5);
  }, 120_000);
});

describe('template news', () => {
  it('publishes exactly one article every 15 minutes from 09:00 to 17:45, with the usual number of price-moving items', () => {
    const quarters = Array.from({ length: 36 }, (_, n) => `${String(9 + Math.floor(n / 4)).padStart(2, '0')}:${String((n % 4) * 15).padStart(2, '0')}`);
    expect(NEWS_SLOTS).toEqual(quarters);
    expect(NEWS_SLOTS.at(-1)).toBe('17:45');
    for (let day = 1; day <= 60; day++) {
      const items = dayItems(`seed${day}`, '2026-11-05', `phase${day}`);
      expect(items.map(item => item.time)).toEqual(NEWS_SLOTS);
      const news = items.filter(item => item.kind === 'news');
      expect(news.length).toBeGreaterThanOrEqual(STOCK_RULES.newsPerDay[0]);
      expect(news.length).toBeLessThanOrEqual(STOCK_RULES.newsPerDay[1]);
      for (const item of items.filter(item => item.kind === 'feature')) expect(item.effectBp).toBe(0);
      for (const item of news) {
        const [low] = STOCK_RULES.newsEffect[STOCKS.find(stock => stock.ticker === item.ticker)!.volatility];
        expect(Math.abs(item.effectBp)).toBeGreaterThanOrEqual(Math.floor(low * 0.7 * 10_000));
        expect(Math.abs(item.effectBp)).toBeLessThanOrEqual(3000);
      }
      // A rumor's confirmation or denial comes 2–4 hours later.
      for (const outcome of items.filter(item => item.relatedId)) {
        const rumor = items.find(item => item.id === outcome.relatedId)!;
        const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
        expect(minutes(outcome.time) - minutes(rumor.time)).toBeGreaterThanOrEqual(120);
        expect(minutes(outcome.time) - minutes(rumor.time)).toBeLessThanOrEqual(240);
      }
      expect(items.every(item => item.headline.length <= 40 && item.body.length <= 200)).toBe(true);
    }
    // YEGM is never in the news on a winter Thursday.
    expect(dayItems('x', '2026-12-03').some(item => item.ticker === 'YEGM')).toBe(false);
  });
  it('lets any kind of event reach the daily limit, the wild ones more often', () => {
    expect(effectSize([0.02, 0.15], 4, 0)).toBe(0.02);
    expect(effectSize([0.02, 0.15], 4, 1)).toBeCloseTo(0.15, 10);
    expect(effectSize([0.02, 0.15], 1, 0.5)).toBeCloseTo(0.085, 10);
    const sizes: Record<string, number[]> = {};
    for (let day = 0; day < 2000; day++) {
      for (const item of dayItems(`e${day}`, '2026-11-05', `p${day}`)) {
        if (!item.effectBp) continue;
        const key = item.kind === 'news' ? STOCKS.find(stock => stock.ticker === item.ticker)!.volatility : item.kind;
        (sizes[key] ??= []).push(Math.abs(item.effectBp));
      }
    }
    const share = (key: string, bp: number) => sizes[key]!.filter(size => size >= bp).length / sizes[key]!.length;
    for (const key of ['stable', 'normal', 'wild', 'confirm', 'mosquito']) {
      expect(Math.max(...sizes[key]!)).toBeGreaterThan(2900);
      expect(Math.max(...sizes[key]!)).toBeLessThanOrEqual(3000);
      expect(share(key, 2000)).toBeGreaterThan(0.1);
      expect(share(key, 2000)).toBeLessThan(0.45);
    }
    // The calmer the class, the rarer a big move.
    expect(share('stable', 2000)).toBeLessThan(share('normal', 2000));
    expect(share('normal', 2000)).toBeLessThan(share('wild', 2000));
  });
  it('moves each company through hidden 5–15 day phases that shape its news', () => {
    for (const stock of STOCKS) {
      let previous: Phase | null = null, run = 0;
      const lengths: number[] = [];
      for (let d = 0; d < 365; d++) {
        const date = new Date(Date.parse('2026-01-01T00:00:00Z') + d * 86_400_000).toISOString().slice(0, 10);
        const phase = companyPhase('secret', stock.ticker, date);
        expect(companyPhase('secret', stock.ticker, date)).toBe(phase);
        if (phase === previous) run++;
        else { if (previous) lengths.push(run); previous = phase; run = 1; }
      }
      expect(lengths.length).toBeGreaterThan(15);
    }
    // Crisis news leans bad and growth news leans good across many days.
    const tally: Record<string, [number, number]> = {};
    for (let day = 0; day < 400; day++) {
      const date = new Date(Date.parse('2027-03-01T00:00:00Z') + day * 86_400_000).toISOString().slice(0, 10);
      for (const item of dayItems(`d${day}`, date, 'phases').filter(item => item.kind === 'news')) {
        const entry = tally[item.phase] ??= [0, 0];
        entry[item.effectBp > 0 ? 0 : 1]++;
      }
    }
    const upShare = (phase: Phase) => tally[phase]![0] / (tally[phase]![0] + tally[phase]![1]);
    expect(upShare('crisis')).toBeLessThan(upShare('growth'));
    for (const phase of Object.keys(PHASES) as Phase[]) {
      const told = Array.from({ length: 12 }, (_, variant) => featureArticle('YEDO', phase, variant));
      for (const article of told) expect(validArticle(article, ['YEDO']), article.headline).toBe(true);
      // Three pieces of the phase and the company's own two.
      expect(new Set(told.map(article => article.body)).size).toBe(5);
      expect(told.map(article => article.headline)).toContain(HAPPENINGS.YEDO[1][0]);
    }
  });
  it('has short articles for every stock and direction, never telling anyone to buy or sell', () => {
    for (const stock of STOCKS) {
      for (const direction of ['up', 'down'] as const) {
        const list = NEWS_TEMPLATES[stock.ticker][direction];
        expect(list.length).toBeGreaterThanOrEqual(2);
        for (const [headline, body] of list) {
          expect(headline.length).toBeLessThanOrEqual(40);
          expect(body.length).toBeLessThanOrEqual(200);
          expect(`${headline}${body}`).not.toMatch(/사세요|파세요|매수하|매도하/);
          expect(validArticle({ headline, body }, [stock.ticker]), headline).toBe(true);
        }
        for (let variant = 0; variant < 8; variant++) {
          const limit = limitArticle(stock.ticker, direction === 'up', variant);
          // The label is only on the newest screens: the headline has to say it too.
          expect(limit.headline).toContain(direction === 'up' ? '상한가' : '하한가');
          expect(limit.headline).toContain(stock.name);
          for (const article of [limit, ...(['rumor', 'confirm', 'denied'] as const).map(kind => rumorArticle(stock.ticker, kind, direction === 'up', variant))]) {
            expect(validArticle(article, [stock.ticker]), article.headline).toBe(true);
          }
        }
      }
    }
    expect(newsArticle('YEGM', true, 7).headline).toContain('예굼');
    expect(subjectParticle('예굼')).toBe('이');
    expect(subjectParticle('에바참치')).toBe('가');
  });
});

describe('상한가·하한가 속보', () => {
  const date = '2026-11-05';
  const limits = (news: { kind: string }[]) => news.filter(item => item.kind === 'limit_up' || item.kind === 'limit_down');
  it('is published once per stock, day and direction, at the moment of the first touch and right after its cause', () => {
    let rows = initialRows(at('2026-11-04', '18:00'));
    let from = at('2026-11-04', '18:00'), seen = 0;
    for (let day = date, n = 0; n < 40; day = addTradingDays(day, 1), n++) {
      const result = advanceMarket(rows, pendingTicks(from, at(day, '18:00'), none), seedOf, [], none);
      const news = limits(result.news) as typeof result.news;
      expect(new Set(news.map(item => item.id)).size).toBe(news.length);
      for (const item of news) {
        const up = item.kind === 'limit_up';
        const { prevClose } = result.daily.find(row => row.ticker === item.ticker && row.date === day)!;
        const touched = result.ticks.filter(tick => tick.ticker === item.ticker && tick.price === clampToLimit(up ? Infinity : 0, prevClose));
        expect(item).toMatchObject({ id: `x-${item.kind}:${item.ticker}:${day}`, publishAt: touched[0]!.at, effectBp: null });
        const cause = result.news.findIndex(other => other.ticker === item.ticker && other.publishAt === item.publishAt && other.effectBp);
        if (cause >= 0) expect(cause).toBeLessThan(result.news.indexOf(item));
      }
      // Every stock that reached a limit has its article.
      const reached = result.daily.flatMap(row => [...(row.high >= clampToLimit(Infinity, row.prevClose) ? [`limit_up:${row.ticker}`] : []), ...(row.low <= clampToLimit(0, row.prevClose) ? [`limit_down:${row.ticker}`] : [])]);
      expect(news.map(item => `${item.kind}:${item.ticker}`).sort()).toEqual(reached.sort());
      seen += news.length;
      rows = result.rows; from = at(day, '18:00');
    }
    expect(seen).toBeGreaterThan(40);
  });
  it('covers a game result at the open and one in the middle of the day, once each way', () => {
    const start = at(date, '08:00');
    const events = [
      { id: 'open', ticker: 'MINJ' as const, effectBp: 3000, applyAt: at(date, '08:30'), headline: '속보', body: '본문' },
      { id: 'again', ticker: 'MINJ' as const, effectBp: 3000, applyAt: at(date, '09:03'), headline: '속보', body: '본문' },
      { id: 'down', ticker: 'MINJ' as const, effectBp: -6000, applyAt: at(date, '09:06'), headline: '속보', body: '본문' },
      { id: 'back', ticker: 'MINJ' as const, effectBp: 9000, applyAt: at(date, '09:07'), headline: '속보', body: '본문' },
    ];
    const ticks = marketSteps(start, at(date, '09:09'), none, events);
    const news = advanceMarket(initialRows(start), ticks, seedOf, events, none).news.filter(item => item.ticker === 'MINJ');
    expect(news.map(item => item.id).filter(id => !/^(news|rumor|confirm|denied|feature)/.test(id)))
      .toEqual(['event:open', `x-limit_up:MINJ:${date}`, 'event:again', 'event:down', `x-limit_down:MINJ:${date}`, 'event:back']);
  });
  it('does not repeat a joke within a day while there is another one to tell', () => {
    let repeats = 0;
    for (let n = 0, day = date; n < 200; day = addTradingDays(day, 1), n++) {
      const bodies = dayItems(seedOf(day), day).map(item => item.body);
      repeats += bodies.length - new Set(bodies).size;
    }
    expect(repeats).toBeLessThan(20);
  });
});

describe('game linkage (PR 11)', () => {
  it('compares a result with the usual one: 30 minutes earlier is +8%, up to the ±30% limit; luck 100 is limit up, 10 points under the usual limit down', () => {
    expect(usualTime(['08:10:00', '07:50:00'], 'wake')).toBe('08:00:00'); // fewer than 3 → default
    expect(usualTime(['07:00:00', '07:30:00', '09:00:00', '07:20:00'], 'wake')).toBe('07:25:00');
    expect(usualTime(['18:00:00', '19:00:00', '18:30:00'], 'offwork')).toBe('18:30:00');
    expect(gameEffectBp('wake', '07:30:00', '08:00:00')).toBe(800);
    expect(gameEffectBp('wake', '08:15:00', '08:00:00')).toBe(-400);
    expect(gameEffectBp('offwork', '17:00:00', '18:00:00')).toBe(1600);
    expect(gameEffectBp('offwork', '15:00:00', '18:00:00')).toBe(3000);
    expect(gameEffectBp('offwork', '23:00:00', '18:00:00')).toBe(-3000);
    expect(usualScore(['100', '90'])).toBe('50'); // fewer than 3 → default
    expect(usualScore(['100', '90', '95'])).toBe('95');
    expect(usualScore(['100', '90', '95', '92'])).toBe('94');
    expect(gameEffectBp('luck', '100', '95')).toBe(3000);
    expect(gameEffectBp('luck', '97', '95')).toBe(1200);
    expect(gameEffectBp('luck', '95', '95')).toBe(0);
    expect(gameEffectBp('luck', '100', '100')).toBe(0);
    expect(gameEffectBp('luck', '90', '95')).toBe(-1500);
    expect(gameEffectBp('luck', '85', '95')).toBe(-3000);
    expect(gameEffectBp('luck', '0', '95')).toBe(-3000);
    const article = gameArticle('wake', '07:42:10', '민', '08:20:00', 507);
    expect(article.headline).toBe('[속보] 민님 07시 42분 기상, MJ일렉트로닉스 들썩');
    expect(article.body).toContain('평소(08시 20분)보다 38분 일찍');
    expect(gameArticle('wake', '05:00:00', '민', '08:20:00', 3000).headline).toContain('떡상');
    const luck = gameArticle('luck', '85', '예서', '95', -3000);
    expect(luck.headline).toBe('[속보] 행운 점수 85점, 예도어 떡락');
    expect(luck.body).toContain('평소(95점)보다 10점 낮다.');
  });
  it('compares commute times to the 08:30 fallback or published median in both SOAR and the result card', () => {
    expect(usualTime(['08:01:00', '08:15:00'], 'commute')).toBe('08:30:00');
    expect(usualTime(['08:42:02', '08:15:01', '08:09:00', '08:25:04'], 'commute')).toBe('08:20:03');
    for (const [answer, bp] of [['08:00:00', 800], ['08:30:00', 0], ['09:00:00', -800], ['06:00:00', 3000], ['11:00:00', -3000]] as const) {
      expect(gameEffectBp('commute', answer, '08:30:00')).toBe(bp);
      expect(commuteEffectBp(answer, 30600, '2026-12-01')).toBe(bp);
    }
    const article = gameArticle('commute', '08:00:00', '소은', '08:30:00', 800);
    expect(article.headline).toBe('[속보] 소은님 08시 00분 출근, 소니항공 들썩');
    expect(article.body).toContain('평소(08시 30분)보다 30분 일찍 출근했다');
    expect(gameArticle('commute', '08:30:10', '소은', '08:30:00', -4).body).toContain('10초 늦게 출근했다');
  });
  it('moves a stock the instant an event is published in market hours, and at the next open otherwise', () => {
    const start = at('2026-11-05', '10:00');
    const rows = advanceMarket(initialRows(at('2026-11-04', '18:00')), pendingTicks(at('2026-11-04', '18:00'), start, none), seedOf, [], none).rows;
    const event = { id: 'game:wake:2026-11-05', ticker: 'MINJ' as const, effectBp: 400, applyAt: at('2026-11-05', '10:04') + 17_000, kind: 'game', headline: '기상', body: '본문' };
    const steps = marketSteps(start, at('2026-11-05', '10:05'), none, [event]);
    expect(steps).toEqual([{ at: event.applyAt, date: '2026-11-05', index: -1, ticker: 'MINJ' }]);
    const before = rows.find(row => row.ticker === 'MINJ')!;
    const moved = advanceMarket(rows, steps, seedOf, [event], none);
    const after = moved.rows.find(row => row.ticker === 'MINJ')!;
    expect(after.price).toBe(applyEffect(before.price, before.prevClose, 0.04));
    expect(after.version).toBe(before.version + 1);
    expect(moved.rows.find(row => row.ticker === 'YKHX')!.version).toBe(rows.find(row => row.ticker === 'YKHX')!.version);
    expect(moved.news).toEqual([{ id: `event:${event.id}`, ticker: 'MINJ', kind: 'game', publishAt: event.applyAt, headline: '기상', body: '본문', effectBp: 400 }]);
    expect(moved.appliedEvents).toEqual([{ id: event.id, at: event.applyAt }]);
    // Published after the close: no step; the next open applies it.
    const evening = { ...event, applyAt: at('2026-11-05', '18:30') };
    expect(marketSteps(at('2026-11-05', '18:00'), at('2026-11-05', '23:00'), none, [evening])).toEqual([]);
    const open = advanceMarket(rows, pendingTicks(at('2026-11-05', '18:00'), at('2026-11-06', '09:00'), none), seedOf, [evening], none);
    expect(open.appliedEvents).toEqual([{ id: event.id, at: at('2026-11-06', '09:00') }]);
  });
  it('treats 18:00 as closed and 09:00 as open when catching up over a weekend and a holiday', () => {
    const from = at('2026-11-06', '17:50'), close = at('2026-11-06', '18:00');
    const holidays = new Map([['2026-11-09', '임시 휴장']]);
    const open = at('2026-11-10', '09:00');
    const run = (applyAt: number) => {
      const event = { id: 'game:luck:2026-11-06', ticker: 'YEDO' as const, effectBp: -800, applyAt, headline: '행운', body: '0점' };
      const steps = marketSteps(from, open, holidays, [event]);
      const result = advanceMarket(initialRows(from), steps, seedOf, [event], holidays);
      const expectedAt = applyAt < close ? applyAt : open;
      expect(result.appliedEvents).toEqual([{ id: event.id, at: expectedAt }]);
      expect(result.news.filter(item => item.id === `event:${event.id}`)).toMatchObject([{ publishAt: expectedAt }]);
      return { close: result.daily.find(row => row.ticker === 'YEDO')!.close,
        open: result.rows.find(row => row.ticker === 'YEDO')!.dayOpen };
    };
    const before = run(close - 1000), exact = run(close);
    expect(before.close).toBeLessThan(exact.close);
    expect(exact).toEqual(run(close + 1000));
    expect(exact).toEqual(run(open));
  });
  it('hunts mosquitoes 0–2 times on YEGM trading days, succeeding about 55% of the time', () => {
    let hunts = 0, wins = 0;
    for (let day = 0; day < 2000; day++) {
      const items = dayItems(`m${day}`, '2026-11-05').filter(item => item.kind === 'mosquito');
      expect(items.length).toBeLessThanOrEqual(2);
      for (const item of items) {
        hunts++; if (item.effectBp > 0) wins++;
        expect(Math.abs(item.effectBp)).toBeGreaterThanOrEqual(1000);
        expect(Math.abs(item.effectBp)).toBeLessThanOrEqual(3000);
      }
    }
    expect(wins / hunts).toBeGreaterThan(0.5);
    expect(wins / hunts).toBeLessThan(0.6);
    expect(dayItems('x', '2026-12-03').filter(item => item.kind === 'mosquito')).toEqual([]); // winter Thursday: YEGM is halted
  });
});
