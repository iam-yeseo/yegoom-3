import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTENDANCE_RULES, CATCHMIND_RULES, LOTTO_RULES, MAX_TICKET_BATCH, NICKNAME_TAG_RULES, SPEETTO_RULES } from '../shared/balance';
import { createShopPreview } from '../src/shop-preview';
import { advanceNoticeOffset, hasSeenLotto, lottoSeenKey, markLottoSeen, markViewedLottoDraw, nextKstMidnight, noticeDate } from '../src/lotto-notice';

const numbers = [2, 3, 4, 5, 6];
const at = (clock: string) => vi.setSystemTime(new Date(clock));
const setupClock = () => { vi.useFakeTimers(); at('2026-11-04T09:00:00+09:00'); };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('shop preview draw and recent purchase rules', () => {
  beforeEach(setupClock);
  it('keeps 17:00–17:29:59 purchases in today and moves 17:30:00 purchases to tomorrow', () => {
    const preview = createShopPreview(10000);
    at('2026-11-04T17:15:00+09:00');
    expect(preview.buyLotto({ requestId: 'before-half-past', numbers, payment: 'gold' }).purchase)
      .toMatchObject({ purchaseDate: '2026-11-04', drawDate: '2026-11-04', createdAt: '2026-11-04T08:15:00.000Z' });
    at('2026-11-04T17:29:59+09:00');
    expect(preview.buyLotto({ requestId: 'last-second', numbers, payment: 'gold' }).purchase?.drawDate).toBe('2026-11-04');
    at('2026-11-04T17:30:00+09:00');
    expect(preview.buyLotto({ requestId: 'next-draw', numbers, payment: 'gold' }).purchase)
      .toMatchObject({ purchaseDate: '2026-11-04', drawDate: '2026-11-05' });
    expect(preview.read('lotto').lotto.targetDrawDate).toBe('2026-11-05');
  });

  it('reports only the current drawn round and clears yesterday’s notice on the next day', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const preview = createShopPreview(10000);
    expect(preview.lottoNotice()).toBeNull();
    preview.buyLotto({ requestId: 'notice-ticket', numbers, payment: 'gold' });
    at('2026-11-04T17:29:59+09:00');
    expect(preview.lottoNotice()).toBeNull();
    at('2026-11-04T17:30:00+09:00');
    expect(preview.lottoNotice()).toEqual({ drawDate: '2026-11-04', tickets: 1, winners: 1, prize: LOTTO_RULES.prizes[5] });
    at('2026-11-05T00:00:00+09:00');
    expect(preview.lottoNotice()).toBeNull();
    at('2026-11-05T18:00:00+09:00');
    expect(preview.lottoNotice()).toBeNull();
  });

  it('limits both histories by purchase day but still settles and replays an older receipt once', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    at('2026-11-01T09:00:00+09:00');
    const preview = createShopPreview(10000);
    const lotto = { requestId: 'old-lotto', numbers, payment: 'gold' as const };
    const speetto = { requestId: 'old-speetto', payment: 'gold' as const };
    const id = preview.buyLotto(lotto).purchase!.id;
    preview.buySpeetto(speetto);
    const balanceBeforeSettlement = preview.read().gold;
    const inclusiveBoundary = createShopPreview(10000);
    inclusiveBoundary.buyLotto(lotto);
    inclusiveBoundary.buySpeetto(speetto);
    at('2026-11-07T09:00:00+09:00');
    expect(inclusiveBoundary.read('lotto').lotto.tickets[0]).toMatchObject({ purchaseDate: '2026-11-01' });
    // Speetto lists only the day's own tickets.
    expect(inclusiveBoundary.read('speetto').speetto.tickets).toEqual([]);
    at('2026-11-08T09:00:00+09:00');
    expect(preview.read('lotto').lotto.tickets).toEqual([]);
    expect(preview.read('speetto').speetto.tickets).toEqual([]);
    expect(preview.read().gold).toBe(balanceBeforeSettlement + LOTTO_RULES.prizes[5]);
    const retried = preview.buyLotto(lotto);
    expect(retried.purchase).toMatchObject({ id, purchaseDate: '2026-11-01', prize: LOTTO_RULES.prizes[5] });
    expect(retried.lotto.tickets).toEqual([]);
    expect(preview.buySpeetto(speetto).purchase).toMatchObject({ purchaseDate: '2026-11-01', prize: SPEETTO_RULES.prize });
    expect(preview.read().gold).toBe(balanceBeforeSettlement + LOTTO_RULES.prizes[5]);
    expect(preview.ledger.filter(entry => entry.reason.startsWith('데일리 로또 ') && entry.amount > 0)).toHaveLength(1);
  });

  it('provides an evening notice example without crediting its historical prize again', () => {
    at('2026-11-04T18:00:00+09:00');
    const preview = createShopPreview(10000);
    expect(preview.lottoNotice()).toMatchObject({ drawDate: '2026-11-04', tickets: 1 });
    expect(preview.read('lotto').lotto.tickets.map(ticket => ticket.purchaseDate)).toEqual(['2026-11-04', '2026-11-03']);
    expect(preview.read().gold).toBe(10000);
    expect(preview.ledger).toEqual([]);
  });
});

describe('preview ticket batches', () => {
  beforeEach(setupClock);

  it('keeps the first lotto line, adds distinct automatic lines and replays the whole draw', () => {
    const preview = createShopPreview(0);
    // Exercise a repeated candidate including a collision with the supplied line.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const input = { requestId: 'lotto-batch', payment: 'ticket' as const, quantity: 5, numbers: [5, 4, 3, 2, 1] };
    const result = preview.buyLotto(input);
    expect(result.purchase).toEqual(result.purchases![0]);
    expect(result.purchase?.numbers).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(result.purchases!.map(ticket => ticket.numbers.join(','))).size).toBe(input.quantity);
    expect(result.purchases!.map(ticket => ticket.payment)).toEqual(['free', 'free', 'free', 'ticket', 'ticket']);
    expect(result).toMatchObject({ gold: 0, free: { lotto: 0 }, inventory: { lottoTickets: 0 } });
    expect(preview.buyLotto(input)).toEqual(result);
    expect(() => preview.buyLotto({ ...input, quantity: 4 })).toThrow('다른 구매');
    at('2026-11-04T17:30:00+09:00');
    const settled = preview.buyLotto(input);
    expect(settled.purchases!.every(ticket => ticket.drawDate === '2026-11-04' && ticket.prize !== null)).toBe(true);
    expect(preview.lottoNotice()).toMatchObject({ tickets: input.quantity, prize: settled.gold });
  });

  it('rejects stale Kuji prices and unaffordable orders without selling a ticket', () => {
    const preview = createShopPreview(999);
    const { boardId, cells } = preview.read('kuji').kuji;
    const positions = cells.filter(cell => !cell.buyerId).slice(0, 2).map(cell => cell.position);
    const input = { requestId: 'kuji-pair', boardId, positions, expectedCost: 1000 };
    expect(() => preview.buyKuji({ ...input, expectedCost: 600 })).toThrow('가격');
    expect(() => preview.buyKuji(input)).toThrow('골드');
    expect(preview.read('kuji')).toMatchObject({ gold: 999, kuji: { cells, nextPrice: 500 } });
  });

  it('spends kuji rewards after daily tickets, immediately scratching just the new batch and paying each win once', () => {
    const preview = createShopPreview(100000);
    const { boardId, cells } = preview.read('kuji').kuji;
    const positions = cells.filter(cell => !cell.buyerId).map(cell => cell.position);
    const kuji = preview.buyKuji({ requestId: 'kuji-board', boardId, positions, expectedCost: positions.length * 500 });
    expect(kuji.purchase!.cost).toBe(positions.length * 500);
    expect(kuji.purchase!.reward.speettoTickets).toBeGreaterThan(0);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const earlier = preview.buySpeetto({ requestId: 'earlier', payment: 'ticket' });
    const input = { requestId: 'open-now', payment: 'ticket' as const, quantity: 5, reveal: true };
    const result = preview.buySpeetto(input);
    expect(result.inventory.speettoTickets).toBe(kuji.inventory.speettoTickets - 3);
    expect(result.free?.speetto).toBe(0);
    expect(result.purchases).toHaveLength(input.quantity);
    expect(result.purchases!.every(ticket => ticket.revealed && ticket.cost === 0)).toBe(true);
    expect(result.speetto.tickets.filter(ticket => !ticket.revealed)).toEqual([earlier.purchase]);
    expect(result.gold).toBe(earlier.gold + input.quantity * SPEETTO_RULES.prize);
    expect(() => preview.buySpeetto({ ...input, reveal: false })).toThrow('다른 구매');
    at('2026-11-05T00:00:00+09:00');
    expect(preview.buySpeetto(input)).toMatchObject({ purchases: result.purchases, gold: result.gold, speetto: { tickets: [] } });
  });

  it('scratches a selection atomically without paying again', () => {
    const preview = createShopPreview(0);
    const result = preview.buySpeetto({ requestId: 'scratch-later', payment: 'ticket', quantity: 3 });
    const ids = result.purchases!.map(ticket => ticket.id);
    expect(() => preview.revealSpeetto([ids[0], 'unknown'])).toThrow();
    expect(preview.read('speetto').speetto.tickets.every(ticket => !ticket.revealed)).toBe(true);
    preview.revealSpeetto(ids[0]);
    preview.revealSpeetto(ids);
    expect(preview.read('speetto').speetto.tickets.every(ticket => ticket.revealed)).toBe(true);
    expect(preview.read().gold).toBe(result.gold);
  });

  it('rejects unfunded or invalid batches without consuming any tickets or falling back to gold', () => {
    const preview = createShopPreview(100000);
    const before = preview.read();
    for (const quantity of [0, 1.5, 6, MAX_TICKET_BATCH + 1]) {
      expect(() => preview.buyLotto({ requestId: 'invalid', payment: 'ticket', numbers, quantity })).toThrow();
      expect(() => preview.buySpeetto({ requestId: 'invalid', payment: 'ticket', quantity, reveal: true })).toThrow();
    }
    expect(() => preview.buySpeetto({ requestId: 'gold', payment: 'gold', quantity: 2 })).toThrow();
    expect(() => preview.buyLotto({ requestId: 'free', payment: 'free', numbers, quantity: 2 })).toThrow();
    expect(preview.read()).toEqual(before);
    expect(preview.read('speetto').speetto.tickets).toHaveLength(0);
    expect(preview.read('lotto').lotto.tickets).toHaveLength(1); // Only the sample from yesterday.
  });
});

describe('preview nickname tag batches', () => {
  beforeEach(setupClock);

  it('returns each draw in order, spends daily tickets first and replays without charging again', () => {
    const preview = createShopPreview(0);
    const first = preview.drawTag({ requestId: 'first-tag', free: true });
    expect(first.draw?.payment).toBe('free');
    expect(first.draws).toBeUndefined();
    const input = { requestId: 'remaining-tags', quantity: 4 };
    const result = preview.drawTag(input);
    expect(result.draw).toEqual(result.draws![0]);
    expect(result.draws!.map(tag => tag.payment)).toEqual(['free', 'free', 'ticket', 'ticket']);
    expect(new Set(result.draws!.map(tag => tag.id)).size).toBe(4);
    expect(result).toMatchObject({ gold: 0, free: { tag: 0 }, inventory: { tagTickets: NICKNAME_TAG_RULES.welcomeTickets - 2 }, tags: { drawsToday: 5 } });
    expect(preview.drawTag(input)).toEqual(result);
    expect(() => preview.drawTag({ ...input, quantity: 3 })).toThrow('다른 구매');
    preview.discardTag(result.draw!.id);
    expect(() => preview.drawTag({ requestId: 'sixth-tag' })).toThrow('하루');
    at('2026-11-05T00:00:00+09:00');
    const replay = preview.drawTag(input);
    expect(replay.draws).toEqual(result.draws);
    expect(replay.tags.tags).toHaveLength(4);
    expect(replay.tags.drawsToday).toBe(0);
  });

  it('rejects invalid and over-limit batches without partially drawing', () => {
    const preview = createShopPreview(1000);
    preview.drawTag({ requestId: 'tag-pair', quantity: 2 });
    const before = preview.read('tag');
    for (const quantity of [0, -1, 1.5, 4, 6]) {
      expect(() => preview.drawTag({ requestId: 'invalid', quantity })).toThrow();
    }
    expect(() => preview.drawTag({ requestId: 'invalid', free: true, quantity: 2 })).toThrow();
    expect(preview.read('tag')).toEqual(before);
  });

  it('never falls back to gold for a specified quantity, including one ticket', () => {
    const preview = createShopPreview(NICKNAME_TAG_RULES.price);
    preview.drawTag({ requestId: 'day-one', quantity: 5 });
    at('2026-11-05T09:00:00+09:00');
    preview.drawTag({ requestId: 'day-two', quantity: 5 });
    at('2026-11-06T09:00:00+09:00');
    const before = preview.read('tag');
    expect(() => preview.drawTag({ requestId: 'short', quantity: 5 })).toThrow('부족');
    expect(preview.read('tag')).toEqual(before);
    const spent = preview.drawTag({ requestId: 'day-three', quantity: 4 });
    expect(spent.inventory.tagTickets).toBe(0);
    expect(() => preview.drawTag({ requestId: 'last', quantity: 1 })).toThrow('부족');
    expect(preview.ledger).toEqual([]);
    const paid = preview.drawTag({ requestId: 'last' });
    expect(paid).toMatchObject({ gold: 0, draw: { payment: 'gold' }, tags: { drawsToday: 5 } });
    expect(() => preview.drawTag({ requestId: 'last', quantity: 1 })).toThrow('다른 구매');
    expect(preview.drawTag({ requestId: 'last' })).toEqual(paid);
    expect(preview.ledger).toHaveLength(1);
  });
});

describe('lotto notice account and date memory', () => {
  beforeEach(setupClock);
  it('remembers an actually viewed draw before bootstrap catches up, without hiding an early or background visit', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
    const draw = { date: '2026-11-04', numbers };
    markViewedLottoDraw('min', '/shop/lotto', draw, '2026-11-04T17:29:59+09:00');
    expect(hasSeenLotto('min', draw.date)).toBe(false);
    markViewedLottoDraw('min', '/', draw, '2026-11-04T17:30:00+09:00');
    expect(hasSeenLotto('min', draw.date)).toBe(false);
    markViewedLottoDraw('min', '/shop/lotto', { ...draw, numbers: null }, '2026-11-04T17:30:00+09:00');
    expect(hasSeenLotto('min', draw.date)).toBe(false);
    markViewedLottoDraw('min', '/shop/lotto', draw, '2026-11-04T17:30:00+09:00');
    expect(hasSeenLotto('min', draw.date)).toBe(true);
  });

  it('keeps seen flags separate for each account and draw', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
    markLottoSeen('min', '2026-11-04');
    expect(values.get(lottoSeenKey('min', '2026-11-04'))).toBe('1');
    expect(hasSeenLotto('min', '2026-11-04')).toBe(true);
    expect(hasSeenLotto('siwon', '2026-11-04')).toBe(false);
    expect(hasSeenLotto('min', '2026-11-05')).toBe(false);
  });

  it('survives blocked storage and expires at KST midnight', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
    expect(() => markLottoSeen('min', '2026-11-04')).not.toThrow();
    // Kept for this visit only: a reload starts from nothing.
    expect(hasSeenLotto('min', '2026-11-04')).toBe(true);
    expect(hasSeenLotto('yeseo', '2026-11-04')).toBe(false);
    const time = Date.parse('2026-11-04T23:59:59+09:00');
    expect(noticeDate(time)).toBe('2026-11-04');
    expect(nextKstMidnight(time)).toBe(Date.parse('2026-11-05T00:00:00+09:00'));
    expect(noticeDate(nextKstMidnight(time))).toBe('2026-11-05');
    // The device and server can start on different dates. Accept that first
    // correction, then keep a late pre-midnight snapshot from reviving a card.
    const localBeforeMidnight = Date.parse('2026-11-20T23:59:58+09:00');
    const firstSample = '2026-11-04T23:59:58+09:00';
    const offset = advanceNoticeOffset(null, firstSample, localBeforeMidnight);
    expect(localBeforeMidnight + offset).toBe(Date.parse(firstSample));
    expect(noticeDate(localBeforeMidnight + 2000 + offset)).toBe('2026-11-05');
    const arrival = localBeforeMidnight + 21000; // Estimated server time 00:00:19.
    const delayed = advanceNoticeOffset(offset, '2026-11-04T23:59:59+09:00', arrival);
    expect(delayed).toBe(offset);
    expect(noticeDate(arrival + delayed)).toBe('2026-11-05');
    expect(advanceNoticeOffset(delayed, '2026-11-05T00:00:22+09:00', arrival)).toBe(offset + 3000);
  });
});

describe('combined attendance and shop preview cash', () => {
  it('adds attendance coupons from November 3 once without replacing purchases or launch gifts', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T00:00:00Z'));
    const engine = createShopPreview(0, 100, '2026-11-02');
    expect(engine.read().inventory).toEqual({ lottoTickets: 2, speettoTickets: 2, tagTickets: NICKNAME_TAG_RULES.welcomeTickets });
    engine.claimLaunchGift();
    expect(engine.read().inventory).toEqual({ lottoTickets: 7, speettoTickets: 7, tagTickets: NICKNAME_TAG_RULES.welcomeTickets });
    vi.setSystemTime(new Date('2026-11-02T15:00:00Z'));
    engine.setAttendanceBonus(0, '2026-11-03');
    expect(engine.read().inventory).toEqual({ lottoTickets: 7, speettoTickets: 7, tagTickets: NICKNAME_TAG_RULES.welcomeTickets });
    engine.setAttendanceBonus(500, '2026-11-03');
    engine.buyLotto({ requestId: 'use-attendance-ticket', numbers: [1, 2, 3, 4, 5], payment: 'ticket' });
    engine.setAttendanceBonus(500, '2026-11-03');
    // The 이용권 purchase spent one of today's free ones, so owned tickets stay.
    expect(engine.read().inventory).toEqual({ lottoTickets: 8, speettoTickets: 8, tagTickets: NICKNAME_TAG_RULES.welcomeTickets });
    expect(createShopPreview(0, 100, '2026-11-03').read().inventory).toEqual({ lottoTickets: 3, speettoTickets: 3, tagTickets: NICKNAME_TAG_RULES.welcomeTickets });
  });
  it('makes a Catchmind award spendable without replaying it or undoing prior purchases', () => {
    const engine = createShopPreview(LOTTO_RULES.price * 2 - CATCHMIND_RULES.gold);
    const buy = (requestId: string) => engine.buyLotto({ requestId, numbers: [1, 2, 3, 4, 5], payment: 'gold' });
    buy('before-catchmind');
    expect(() => buy('after-catchmind')).toThrow('골드가 부족해요.');
    engine.setGameGoldBonus(CATCHMIND_RULES.gold);
    engine.setGameGoldBonus(CATCHMIND_RULES.gold);
    expect(buy('after-catchmind').gold).toBe(0);
    engine.setGameGoldBonus(CATCHMIND_RULES.gold);
    expect(engine.read().gold).toBe(0);
    expect(engine.ledger.map(row => row.amount)).toEqual([-LOTTO_RULES.price, -LOTTO_RULES.price]);
  });
  it('keeps earlier spending and makes a new attendance award spendable exactly once', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
    const engine = createShopPreview(LOTTO_RULES.price * 2 - ATTENDANCE_RULES.dailyGold);
    const first = { requestId: 'before-attendance', numbers: [1, 2, 3, 4, 5], payment: 'gold' as const };
    const second = { requestId: 'after-attendance', numbers: [6, 7, 8, 9, 10], payment: 'gold' as const };

    engine.buyLotto(first);
    expect(() => engine.buyLotto(second)).toThrow('골드가 부족해요.');
    engine.setAttendanceBonus(ATTENDANCE_RULES.dailyGold, '2026-11-01');
    engine.setAttendanceBonus(ATTENDANCE_RULES.dailyGold, '2026-11-01');
    expect(engine.read().gold).toBe(LOTTO_RULES.price);
    const purchased = engine.buyLotto(second);
    expect(purchased.gold).toBe(0);
    expect(engine.buyLotto(second).purchase).toEqual(purchased.purchase);
    engine.setAttendanceBonus(ATTENDANCE_RULES.dailyGold, '2026-11-01');
    expect(engine.read().gold).toBe(0);
    expect(engine.read('lotto').lotto.tickets.filter(ticket => ticket.requestId === first.requestId || ticket.requestId === second.requestId)).toHaveLength(2);
    // Attendance owns its own preview history; the engine records shop debits only.
    expect(engine.ledger.map(row => row.amount)).toEqual([-LOTTO_RULES.price, -LOTTO_RULES.price]);
  });

  it('does not revoke a spent attendance award at KST midnight and credits the next day once', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T14:59:59Z'));
    const engine = createShopPreview(0, ATTENDANCE_RULES.cycleGold);
    const input = { requestId: 'before-midnight', numbers: [1, 2, 3, 4, 5], payment: 'gold' as const };
    const purchased = engine.buyLotto(input).purchase;
    expect(engine.read().gold).toBe(ATTENDANCE_RULES.cycleGold - LOTTO_RULES.price);

    vi.setSystemTime(new Date('2026-11-01T15:00:00Z'));
    engine.setAttendanceBonus(0, '2026-11-02');
    engine.setAttendanceBonus(0, '2026-11-02');
    expect(engine.read().gold).toBe(0);
    expect(engine.read('lotto').lotto.tickets.find(ticket => ticket.requestId === input.requestId)).toEqual(purchased);
    engine.setAttendanceBonus(ATTENDANCE_RULES.dailyGold, '2026-11-02');
    engine.setAttendanceBonus(ATTENDANCE_RULES.dailyGold, '2026-11-02');
    expect(engine.read().gold).toBe(ATTENDANCE_RULES.dailyGold);
    expect(engine.buyLotto(input).purchase).toEqual(purchased);
    expect(engine.read().gold).toBe(ATTENDANCE_RULES.dailyGold);
    expect(engine.ledger.map(row => row.amount)).toEqual([-LOTTO_RULES.price]);
  });
});
