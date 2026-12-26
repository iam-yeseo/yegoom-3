import { expect, test } from '@playwright/test';
import type { SnackResponse } from '../../shared/snack';
import { releaseClock, ServerClock, startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';

const origin = 'http://localhost:8896';
const times = ['2026-10-30T11:55:00Z', '2026-10-30T12:00:01Z'];
const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.134' };
let servers: ClockServers;
test.use({ baseURL: origin, serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  servers = await startClockServers('snack', 8896, times);
});
test.afterEach(async ({ page }) => { await releaseClock(page); });
test.afterAll(async () => { await servers?.stop(); });

test('예기요 · a saved order survives reload and reveals a friend’s cards only after the server cutoff', async ({ page, request }) => {
  const clock = await ServerClock.attach(page, servers, times);
  const login = (username: string) => ({ headers, data: { username, password: 'e2e-only-password-2026' } });
  expect((await request.post('/api/auth/login', login('siwon'))).ok()).toBe(true);
  expect((await request.post('/api/snack/order', {
    headers: { ...headers, 'X-Expected-User-Id': 'e2e-siwon' },
    data: { roundDate: '2026-10-30', cards: [1, 2, 3, 4, 5], request: 4 },
  })).ok()).toBe(true);
  expect((await page.request.post('/api/auth/login', login('min'))).ok()).toBe(true);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/#/play/snack');
  await button('한 번에 담기').click();
  await button('주문서 확인하기').click();
  const saved = page.waitForResponse(response => response.url().endsWith('/api/snack/order'));
  await button('주문하기 · 무료').click();
  const response = await saved;
  expect(response.status()).toBe(200);
  expect(response.request().headers()['x-expected-user-id']).toBe('e2e-min');
  const receipt = await response.json() as SnackResponse;
  expect(receipt.summary).toMatchObject({ players: 2, ordered: true, status: 'open' });
  expect(receipt.history).toHaveLength(0);
  await expect(button('주문 수정')).toBeVisible();
  await page.reload();
  await expect(page.locator('.snack-menu-row .snack-number')).toHaveText(receipt.mine!.cards.map(String));
  await expect(button('밤 9시로 건너뛰기')).toHaveCount(0);
  await clock.moveTo(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await button('결과 한 번에 보기').click();
  await expect(page.locator('.snack-table-wrap')).toContainText('siwon');
  await button('야식 증시 보기').click();
  await expect(page.locator('.snack-market-row')).toHaveCount(4);
  await expect(page.locator('.snack-title')).toContainText('11월 2일');
});
