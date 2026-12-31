import { expect, test, type Page } from '@playwright/test';
import type { BootstrapResponse, KujiResponse, ShopState } from '../../shared/types';

const NOW = '2026-10-30T00:00:00Z';
const card = (page: Page) => page.locator('.shop-item').filter({ hasText: '예굼쿠지' });
const state = (page: Page) => card(page).locator('.tab-chip.lavender');
const homeTile = (page: Page) => page.locator('.home-tile').filter({ hasText: '예굼쿠지' });
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.16' });
  await page.clock.setFixedTime(new Date(NOW));
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('아이디', { exact: true }).fill('min');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await page.getByRole('button', { name: '예굼방 들어가기' }).click();
  await expect(page.locator('.home')).toBeVisible();
  await expect(homeTile(page)).toHaveCount(0);
}

for (const failRefresh of [false, true]) {
  test(`buying one kuji updates its card in the 상점 tab${failRefresh ? ' even when follow-up bootstrap fails' : ''}`, async ({ page }) => {
    await login(page);
    const beforeResponse = await page.request.get('/api/bootstrap');
    expect(beforeResponse.ok()).toBe(true);
    const before = await beforeResponse.json() as BootstrapResponse;
    const remaining = before.kuji.remaining;
    expect(remaining).toBeGreaterThan(1);
    await tab(page, '상점').click();
    await expect(state(page)).toHaveText(`${remaining}칸 남음`);
    await expect(card(page).locator('.tab-chip.mint')).toHaveText('뽑기 가능');
    expect(before.kuji.nextPrice).toBe(500);
    await expect(card(page).locator('.shop-item-meta b')).toHaveText('1장 500G');

    await expect(page.locator('.shop-item').last()).toContainText('예굼쿠지');
    const loaded = page.waitForResponse(response => response.url().endsWith('/api/shop/kuji') && response.request().method() === 'GET');
    await card(page).click();
    const board = await (await loaded).json() as KujiResponse;
    const position = board.kuji.cells.find(cell => cell.grade === null)!.position;
    await page.getByRole('button', { name: `${position + 1}번 쿠지`, exact: true }).click();
    if (failRefresh) await page.route('**/api/bootstrap', route => route.fulfill({
      status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'TEST_UNAVAILABLE', message: '새로고침을 잠시 사용할 수 없어요.' } }),
    }));
    const purchased = page.waitForResponse(response => response.url().endsWith('/api/shop/kuji') && response.request().method() === 'POST');
    await page.getByRole('button', { name: '1장 뽑기 · 500G', exact: true }).click();
    const response = await purchased;
    expect(response.ok()).toBe(true);
    const receipt = await response.json() as KujiResponse;
    expect(response.request().postDataJSON()).toMatchObject({ positions: [position], expectedCost: 500 });
    expect(receipt.purchase?.cells).toHaveLength(1);
    expect(receipt.purchase?.cost).toBe(500);
    expect(receipt.kuji.nextPrice).toBe(500);
    expect(receipt.kuji.remaining).toBe(remaining - 1);
    await page.getByRole('dialog', { name: '뽑은 쿠지', exact: true }).getByRole('button', { name: '닫기', exact: true }).click();
    await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
    await expect(page).toHaveURL(/#\/shop$/);
    await expect(state(page)).toHaveText(`${remaining - 1}칸 남음`);
    if (failRefresh) await page.unroute('**/api/bootstrap');
    const after = await (await page.request.get('/api/bootstrap')).json() as BootstrapResponse;
    expect(after.kuji).toEqual({ boardId: board.kuji.boardId, remaining: remaining - 1, nextPrice: 500 });
    await page.reload();
    await expect(state(page)).toHaveText(`${remaining - 1}칸 남음`);
    // Real counts also survive the evening presentation branch.
    await page.clock.setFixedTime(new Date('2026-10-30T10:00:00Z'));
    await tab(page, '홈').click();
    await expect(page.locator('.home')).toBeVisible();
    await expect(homeTile(page)).toHaveCount(0);
    await tab(page, '상점').click();
    await expect(state(page)).toHaveText(`${remaining - 1}칸 남음`);
  });
}

test('visiting opens the first board or the one after a sold-out board', async ({ page }) => {
  await login(page);
  for (const kuji of [{ boardId: null, remaining: 100, nextPrice: 500 }, { boardId: 42, remaining: 0, nextPrice: 500 }]) {
    await page.route('**/api/bootstrap', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), kuji } });
    });
    await page.reload();
    await expect(page.locator('.home')).toBeVisible();
    await expect(homeTile(page)).toHaveCount(0);
    await tab(page, '상점').click();
    await expect(state(page)).toHaveText(kuji.remaining === 0 ? '새 판 열기' : '100칸 남음');
    await tab(page, '홈').click();
    await page.unroute('**/api/bootstrap');
  }
});

test('serverless previews retain their daytime and evening example cards', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url()); });
  for (const [time, label] of [[NOW, '63'], ['2026-10-30T10:00:00Z', '41']]) {
    await page.clock.setFixedTime(new Date(time));
    await page.goto('/#/preview');
    await expect(page.locator('.home')).toBeVisible();
    await expect(homeTile(page)).toHaveCount(0);
    await page.goto('/#/preview/shop');
    await expect(state(page)).toHaveText(`${label}칸 남음`);
    await expect(card(page).locator('.shop-item-meta b')).toHaveText('1장 500G');
  }
  expect(requests).toEqual([]);
});

test('the last shop card is 예굼쿠지 and its price stays above the floating tabs', async ({ page }) => {
  await page.goto('/#/preview/shop');
  await expect(page.locator('.shop-item-text strong')).toHaveText(['데일리 로또', '스피또', '슬롯머신', '별명 태그', '예굼쿠지']);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 640], [390, 844], [900, 800]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(card(page)).toBeInViewport({ ratio: 1 });
    const last = (await card(page).boundingBox())!;
    expect(last.y + last.height, `${width}px`).toBeLessThanOrEqual((await page.locator('.tabbar').boundingBox())!.y);
    expect(await card(page).evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
});

test('예굼쿠지 is ready but optional, and a preview draw changes the remaining count and keeps the price at 500G', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T00:20:00Z'));
  await page.goto('/#/preview');
  await expect(page.locator('.home')).toBeVisible();
  await expect(homeTile(page)).toHaveCount(0);
  await tab(page, '게임').click();
  await expect(page.getByRole('heading', { name: '지금 할 수 있어요' })).toBeVisible();
  await expect(page.locator('.game-row', { hasText: '예굼쿠지' })).toHaveCount(0);
  await tab(page, '상점').click();
  await expect(page.locator('.shop-item').last()).toContainText('예굼쿠지');
  await expect(card(page)).toContainText('뽑기 가능');
  await expect(state(page)).toHaveText('63칸 남음');
  await expect(card(page).locator('.shop-item-meta b')).toHaveText('1장 500G');
  await card(page).click();
  await expect(page).toHaveURL(/#\/preview\/shop\/kuji$/);
  await page.locator('.kuji-board button:enabled').first().click();
  await page.getByRole('button', { name: '1장 뽑기 · 500G', exact: true }).click();
  await page.getByRole('dialog', { name: '뽑은 쿠지' }).getByRole('button', { name: '닫기' }).click();
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  await expect(state(page)).toHaveText('62칸 남음');
  await expect(card(page).locator('.shop-item-meta b')).toHaveText('1장 500G');
  await page.clock.setFixedTime(new Date('2026-12-24T14:55:00Z'));
  await page.reload();
  await expect(card(page)).not.toContainText('뽑기 가능');
  await expect(card(page)).toContainText('자정 오픈');
  await tab(page, '홈').click();
  await expect(page.locator('.home')).toBeVisible();
  await expect(homeTile(page)).toHaveCount(0);
});

test('kuji becomes available at exactly 500G', async ({ page }) => {
  await login(page);
  const initial = await (await page.request.get('/api/bootstrap')).json() as BootstrapResponse;
  const shop = await (await page.request.get('/api/shop')).json() as ShopState;
  // The shelf refreshes the wallet on entry. Both reads must see the same account.
  for (const gold of [499, 500]) {
    await page.route('**/api/shop', route => route.fulfill({ json: { ...shop, gold } }));
    await page.route('**/api/bootstrap', route => route.fulfill({
      json: { ...initial, user: { ...initial.user, gold } },
    }));
    await page.reload();
    await expect(page.locator('.home')).toBeVisible();
    await tab(page, '상점').click();
    await expect(card(page).locator('.shop-item-meta b')).toHaveText('1장 500G');
    await expect(card(page)).toContainText(gold === 500 ? '뽑기 가능' : '골드 부족 · 500G 필요');
    await page.unroute('**/api/shop');
    await tab(page, '홈').click();
    await page.unroute('**/api/bootstrap');
  }
});

test('the old Kuji link still opens the board and its arrow now leads to the shop', async ({ page }) => {
  await page.goto('/#/preview/play/kuji');
  await expect(page.locator('.kuji-board')).toBeVisible();
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  await expect(card(page)).toBeVisible();
});
