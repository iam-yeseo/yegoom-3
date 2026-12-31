import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountChanged, api, ApiFailure, refusedByServer } from '../src/api';
import type { ClawResponse } from '../shared/types';

const input = { requestId: 'coin-request-owner-a', quantity: 3 } as const;
const purchase = { ...input, cost: 1000 };
const state: ClawResponse = {
  board: [], generation: 1, version: 0, nextPlayAt: 0, coins: 6, serverNow: 300, isAdmin: false,
};

describe('requests scoped to the account that opened the screen', () => {
  const send = vi.fn<typeof fetch>();
  beforeEach(() => {
    send.mockReset();
    vi.stubGlobal('fetch', send);
    vi.stubGlobal('navigator', { onLine: true });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps coordinates out of URLs, leave, and manual confirmations and pins each request to the original viewer', async () => {
    send.mockImplementation(async () => Response.json({ error: { code: 'ACCOUNT_CHANGED' } }, { status: 409 }));
    const point = { latitude: -1.25, longitude: 0 };
    const reading = { ...point, accuracy: 20 };
    const roundDate = '2026-12-31';
    const attempts = [
      api.commuteLocation('admin'), api.saveCommuteLocation('admin', point),
      api.checkLocation(roundDate, reading, 'soeun'),
      api.commute(roundDate, { ...reading, method: 'gps' }, 'soeun'),
      api.commute(roundDate, { ...reading, method: 'manual' }, 'soeun'),
      api.leave('commute', roundDate, 'soeun'),
    ];
    await Promise.all(attempts.map(attempt => expect(attempt).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' })));
    expect(send.mock.calls.map(([path, init]) => [
      path, init?.method ?? 'GET', new Headers(init?.headers).get('X-Expected-User-Id'), init?.body ? JSON.parse(String(init.body)) : null,
    ])).toEqual([
      ['/api/admin/commute-location', 'GET', 'admin', null],
      ['/api/admin/commute-location', 'PUT', 'admin', point],
      ['/api/games/commute/location', 'POST', 'soeun', { roundDate, ...point }],
      ['/api/games/commute/arrive', 'POST', 'soeun', { roundDate, ...point, method: 'gps' }],
      ['/api/games/commute/arrive', 'POST', 'soeun', { roundDate, method: 'manual' }],
      ['/api/games/commute/leave', 'POST', 'soeun', { roundDate }],
    ]);
  });

  it('binds the machine, shop, and tag requests to the original account, including reads', async () => {
    send.mockImplementation(async () => Response.json({ error: { code: 'ACCOUNT_CHANGED' } }, { status: 409 }));
    const attempts = [
      api.claw('min'), api.buyClawCoins(input, 'min'), api.playClaw({ requestId: 'play', version: 0, x: .5 }, 'min'),
      api.subway('min'), api.startSubwayRun({ requestId: 'run' }, 'min'), api.finishSubwayRun({ runId: 'run', inputs: [] }, 'min'),
      api.stock('min'), api.stockDetail('min', 'TEST'), api.stockNews('min'),
      api.shop('min'), api.slot('min'), api.spinSlot({ requestId: 'spin', maxGold: 0 }, 'min'),
      api.claimAttendance('min'), api.launchGift('min'), api.achievements('min'), api.rankResultsSeen([], 'min'),
      api.notifications('min'), api.readNotices('min', ['update']), api.ranking('week', 'min'),
      api.predict('luck', '55', '2026-10-30', 'min'), api.wake('2026-10-30', 'min'),
      api.equipTag(null, 'min'), api.revealSpeetto({ ticketId: 'ticket' }, 'min'),
    ];
    for (const result of await Promise.allSettled(attempts)) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') {
        expect(accountChanged(result.reason)).toBe(true);
        expect(refusedByServer(result.reason)).toBe(false);
      }
    }
    expect(send).toHaveBeenCalledTimes(attempts.length);
    for (const [, init] of send.mock.calls) expect(new Headers(init?.headers).get('X-Expected-User-Id')).toBe('min');
  });

  it('keeps truncated and mismatched coin receipts unresolved until the matching receipt arrives', async () => {
    for (const body of [
      '{"purchase":', 'null', '[]', JSON.stringify(state),
      JSON.stringify({ ...state, purchase: { ...purchase, requestId: 'other' } }),
      JSON.stringify({ ...state, purchase: { ...purchase, quantity: 5 } }),
      JSON.stringify({ ...state, purchase: { ...purchase, cost: 0 } }),
      JSON.stringify({ ...state, purchase, coins: null }),
      JSON.stringify({ ...state, purchase: input }),
    ]) {
      send.mockResolvedValueOnce(new Response(body));
      await expect(api.buyClawCoins(input, 'min')).rejects.toMatchObject({ status: 0, code: 'INVALID_RESPONSE' });
    }
    send.mockResolvedValueOnce(Response.json({ ...state, purchase, replayed: true }));
    await expect(api.buyClawCoins(input, 'min')).resolves.toMatchObject({ purchase, replayed: true });
    for (const [path, init] of send.mock.calls) {
      expect(path).toBe('/api/claw/coins');
      expect(init?.body).toBe(JSON.stringify(input));
    }
  });

  it('requires a receipt for the same play and a readable success body for other writes', async () => {
    send.mockResolvedValueOnce(Response.json({ ...state, result: { requestId: 'other', prizes: [] } }));
    await expect(api.playClaw({ requestId: 'play', version: 0, x: .5 }, 'min')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    send.mockResolvedValueOnce(new Response('{"gold":'));
    await expect(api.drawTag({ requestId: 'tag', maxGold: 0 }, 'min')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('keeps pending ids on temporary failures and drops them after an explicit refusal', async () => {
    const paused = new ApiFailure(409, 'paused', 'GAME_PAUSED');
    expect(refusedByServer(paused)).toBe(true);
    expect(refusedByServer(paused, true)).toBe(false);
    expect(refusedByServer(new ApiFailure(409, 'rejected', 'INSUFFICIENT_GOLD'), true)).toBe(true);
    for (const status of [0, 401, 408, 429, 503]) expect(refusedByServer(new ApiFailure(status, 'retry'))).toBe(false);
    send.mockResolvedValueOnce(new Response('', { status: 409 }));
    const broken = await api.buyClawCoins(input, 'min').catch(error => error);
    expect(refusedByServer(broken)).toBe(false);
    expect(refusedByServer(new ApiFailure(409, 'insufficient gold', 'INSUFFICIENT_GOLD'))).toBe(true);
  });
});
