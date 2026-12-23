import { expect, test, type Page } from '@playwright/test';
import { BINGO_RULES, NICKNAME_TAG_RULES, SLOT_RULES } from '../../shared/balance';
import type { ArcadeState, BingoResponse, BootstrapResponse } from '../../shared/types';
import { releaseClock, startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';

const origin = 'http://localhost:8871';
const now = '2026-10-30T00:00:00Z';
const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.242' };
let servers: ClockServers;
test.use({ baseURL: origin, serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  servers = await startClockServers('review-transactions', 8871, [now]);
});
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(now)); });
test.afterEach(async ({ page }) => { await releaseClock(page); });
test.afterAll(async () => { await servers?.stop(); });

// The API context shares the browser's cookie jar. A second login here
// changes the session while leaving the original tab's screen untouched.
async function login(page: Page, username: string) {
  const response = await page.request.post('/api/auth/login', {
    headers, data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

async function get<T>(page: Page, url: string) {
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  return await response.json() as T;
}

const bootstrap = (page: Page) => get<BootstrapResponse>(page, '/api/bootstrap');

test('a stale claw screen cannot spend the new account’s gold or discard the original request', async ({ page }) => {
  await login(page, 'min');
  await page.goto('/#/play/claw');
  const buy = page.getByRole('button', { name: '코인 1개 사기 · 100G' });
  await expect(buy).toBeEnabled();
  const original = await bootstrap(page);
  await login(page, 'siwon');
  const other = await bootstrap(page);
  expect(other.user.id).not.toBe(original.user.id);

  const sent = page.waitForResponse('**/api/claw/coins');
  await buy.click();
  const result = await sent;
  expect(result.request().headers()['x-expected-user-id']).toBe(original.user.id);
  expect(result.status()).toBe(409);
  expect((await result.json()).error.code).toBe('ACCOUNT_CHANGED');
  await expect(page.locator('.home')).toBeVisible();
  const saved = await page.evaluate(id => sessionStorage.getItem(`yegoom3:claw:pending:${id}`), original.user.id);
  expect(JSON.parse(saved!).purchase.input).toEqual(result.request().postDataJSON());
  const after = await bootstrap(page);
  expect(after.user.gold).toBe(other.user.gold);
  expect(after.claw.purchasedCoins).toBe(other.claw.purchasedCoins);
  await login(page, 'min');
  expect((await bootstrap(page)).user.gold).toBe(original.user.gold);
});

test('a bingo board prepared by the old viewer cannot seat the new account', async ({ page }) => {
  await login(page, 'min');
  const created = await page.request.post('/api/bingo/create', {
    headers: { ...headers, 'X-Expected-User-Id': 'e2e-min' },
    data: { topic: '숫자', lines: 3, requestId: 'review-bingo-first1', words: Array.from({ length: BINGO_RULES.words }, (_, i) => String(i + 1)) },
  });
  expect(created.status()).toBe(200);
  await page.goto('/#/play/bingo');
  await page.getByRole('button', { name: '랜덤 채우기' }).click();
  await expect(page.getByRole('gridcell').filter({ hasText: /./ })).toHaveCount(25);
  await page.getByRole('button', { name: /자리 바꾸기/ }).click();
  await page.getByRole('button', { name: /얼음 땡/ }).click();
  const submit = page.getByRole('button', { name: '이 판으로 내기' });
  await expect(submit).toBeEnabled();
  // Keep the tab stale until the submit, even if a poll would detect the switch.
  await page.route('**/api/bingo?**', route => route.abort());
  await login(page, 'siwon');
  const sent = page.waitForResponse('**/api/bingo/board');
  await submit.click();
  const result = await sent;
  expect(result.request().headers()['x-expected-user-id']).toBe('e2e-min');
  expect(result.request().postDataJSON()).toMatchObject({
    expectedUserId: 'e2e-min', shuffleId: expect.any(String), items: ['swap', 'freeze'],
  });
  expect(result.status()).toBe(409);
  expect((await result.json()).error.code).toBe('ACCOUNT_CHANGED');
  await expect(page.locator('.home')).toBeVisible();
  const state = await get<BingoResponse>(page, '/api/bingo');
  expect(state.viewerId).toBe('e2e-siwon');
  expect(state.bingo.game?.seats).toHaveLength(0);
});

for (const kind of ['slot', 'tag'] as const) {
  test(`${kind} asks again before charging gold when another tab spends the last ticket`, async ({ page }) => {
    await login(page, 'siwon');
    const url = `/api/shop/${kind}`;
    const useTicket = async (i: number) => {
      const result = await page.request.post(url, {
        headers: { ...headers, 'X-Expected-User-Id': 'e2e-siwon' },
        data: { requestId: `other-tab-${kind}-${i}`, maxGold: 0 },
      });
      expect(result.status()).toBe(200);
      const receipt = await result.json();
      if (kind === 'slot') expect(receipt.spin.free).toBe(true);
      else expect(receipt.draw.payment).toBe('free');
    };
    await useTicket(1);
    await useTicket(2);
    await page.goto(`/#/shop/${kind}`);
    const button = page.getByRole('button', { name: kind === 'slot' ? '돌리기 · 이용권 1장 (보유 1장)' : '뽑기 · 뽑기권 1장 (보유 1장)' });
    await expect(button).toBeEnabled();
    const confirm = page.getByRole('dialog', { name: '구매 확인' });
    if (kind === 'tag') {
      await button.click();
      await expect(confirm).toContainText('뽑기권 1장');
    }
    await useTicket(3);
    const before = await bootstrap(page);
    const sent = page.waitForResponse(r => r.url().endsWith(url) && r.request().method() === 'POST');
    if (kind === 'tag') await confirm.getByRole('button', { name: '뽑기', exact: true }).click();
    else await button.click();
    const result = await sent;
    expect(result.request().headers()['x-expected-user-id']).toBe('e2e-siwon');
    expect(result.request().postDataJSON().maxGold).toBe(0);
    expect(result.status()).toBe(409);
    expect((await result.json()).error.code).toBe('NO_FREE_LEFT');
    const price = kind === 'slot' ? `돌리기 · ${SLOT_RULES.price}G` : `뽑기 · ${NICKNAME_TAG_RULES.price}G`;
    await expect(page.getByRole('button', { name: price })).toBeEnabled();
    const after = await bootstrap(page);
    expect(after.user.gold).toBe(before.user.gold);
    const reason = kind === 'slot' ? '슬롯머신' : '별명 태그 뽑기';
    expect(after.ledger.filter(row => row.reason === reason && row.amount < 0)).toHaveLength(0);
  });
}

test('a lost curling start and automatic retry can still be confirmed after reload', async ({ page }) => {
  await login(page, 'yeseo');
  await page.goto('/#/play/curling');
  const accepted: ArcadeState[] = [];
  await page.route('**/api/arcade/curling/sets', async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    accepted.push(await response.json());
    await route.abort('failed');
  }, { times: 2 });
  await page.getByRole('button', { name: '엔드 시작하기' }).click();
  const confirm = page.getByRole('button', { name: '시작 다시 확인' });
  await expect(confirm).toBeEnabled();
  expect(accepted).toHaveLength(2);
  const first = accepted[0].current!;
  expect(accepted[1].current).toEqual(first);
  await page.reload();
  const sent = page.waitForResponse('**/api/arcade/curling/sets');
  await confirm.click();
  const result = await sent;
  expect(result.request().postDataJSON().requestId).toBe(first.requestId);
  expect((await result.json()).current.id).toBe(first.id);
  await expect(page.locator('.play-shell')).toBeVisible();
  const state = await get<ArcadeState>(page, '/api/arcade/curling');
  expect(state).toMatchObject({ current: first, played: true, available: false, completed: false });
  // Once the start was confirmed, leaving mid-game cannot grant a restart.
  await page.reload();
  await expect(page.locator('.arcade-official')).toContainText('미완료로 끝났어요');
  await expect(confirm).toHaveCount(0);
});

test('a truncated 200 receipt can be recovered after reload without another coin purchase', async ({ page }) => {
  await login(page, 'yeseo');
  await page.goto('/#/play/claw');
  const buy = page.getByRole('button', { name: '코인 1개 사기 · 100G' });
  await expect(buy).toBeEnabled();
  const before = await bootstrap(page);
  await page.route('**/api/claw/coins', async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"purchase":' });
  }, { times: 1 });
  const first = page.waitForResponse('**/api/claw/coins');
  await buy.click();
  const input = (await first).request().postDataJSON();
  const confirm = page.getByRole('button', { name: '구매 결과 확인', exact: true });
  await expect(confirm).toBeEnabled();
  const paid = await bootstrap(page);
  expect(paid.user.gold).toBe(before.user.gold - 100);
  expect(paid.claw.purchasedCoins).toBe(before.claw.purchasedCoins + 1);
  await page.reload();
  const second = page.waitForResponse('**/api/claw/coins');
  await confirm.click();
  const result = await second;
  expect(result.request().postDataJSON()).toEqual(input);
  expect(await result.json()).toMatchObject({ replayed: true, purchase: { ...input, cost: 100 } });
  await expect(buy).toBeEnabled();
  const after = await bootstrap(page);
  expect(after.user.gold).toBe(paid.user.gold);
  expect(after.claw.purchasedCoins).toBe(paid.claw.purchasedCoins);
  expect(after.ledger.filter(row => row.reason === '뽑기 코인 구매')).toHaveLength(1);
});
