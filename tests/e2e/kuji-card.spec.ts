import { expect, test, type Page } from '@playwright/test';
import type { BootstrapResponse, KujiResponse } from '../../shared/types';

const NOW = '2026-10-30T00:00:00Z';
const card = (page: Page) => page.locator('.game-row').filter({ hasText: '예굼쿠지' });
const state = (page: Page) => card(page).locator('.game-row-text small');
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
  await expect(homeTile(page)).toHaveAccessibleName('예굼쿠지 지금 할 수 있음');
}

for (const failRefresh of [false, true]) {
  test(`buying one kuji updates its card in the 게임 tab${failRefresh ? ' even when follow-up bootstrap fails' : ''}`, async ({ page }) => {
    await login(page);
    const beforeResponse = await page.request.get('/api/bootstrap');
    expect(beforeResponse.ok()).toBe(true);
    const before = await beforeResponse.json() as BootstrapResponse;
    const remaining = before.kuji.remaining;
    expect(remaining).toBeGreaterThan(1);
    await tab(page, '게임').click();
    await expect(state(page)).toHaveText(`${remaining}칸 남음`);
    await expect(card(page).locator('.chip')).toHaveText('뽑기 가능');
    await expect(card(page).locator('.game-row-side b')).toHaveText(`1장 ${before.kuji.nextPrice}G`);

    const loaded = page.waitForResponse(response => response.url().endsWith('/api/shop/kuji') && response.request().method() === 'GET');
    await card(page).click();
    const board = await (await loaded).json() as KujiResponse;
    const position = board.kuji.cells.find(cell => cell.grade === null)!.position;
    await page.getByRole('button', { name: `${position + 1}번 쿠지`, exact: true }).click();
    if (failRefresh) await page.route('**/api/bootstrap', route => route.fulfill({
      status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'TEST_UNAVAILABLE', message: '새로고침을 잠시 사용할 수 없어요.' } }),
    }));
    const purchased = page.waitForResponse(response => response.url().endsWith('/api/shop/kuji') && response.request().method() === 'POST');
    await page.getByRole('button', { name: /^1장 뽑기 ·/ }).click();
    const response = await purchased;
    expect(response.ok()).toBe(true);
    const receipt = await response.json() as KujiResponse;
    expect(receipt.purchase?.cells).toHaveLength(1);
    expect(receipt.kuji.remaining).toBe(remaining - 1);
    await page.getByRole('dialog', { name: '뽑은 쿠지', exact: true }).getByRole('button', { name: '닫기', exact: true }).click();
    await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
    // The kuji was opened from the 게임 tab, so the arrow leads back there.
    await expect(state(page)).toHaveText(`${remaining - 1}칸 남음`);
    if (failRefresh) await page.unroute('**/api/bootstrap');
    const after = await (await page.request.get('/api/bootstrap')).json() as BootstrapResponse;
    expect(after.kuji).toEqual({ boardId: board.kuji.boardId, remaining: remaining - 1, nextPrice: receipt.kuji.nextPrice });
    await page.reload();
    await expect(state(page)).toHaveText(`${remaining - 1}칸 남음`);
    // Real counts also survive the evening presentation branch.
    await page.clock.setFixedTime(new Date('2026-10-30T10:00:00Z'));
    await tab(page, '홈').click();
    await expect(homeTile(page)).toBeVisible();
    await tab(page, '게임').click();
    await expect(state(page)).toHaveText(`${remaining - 1}칸 남음`);
  });
}

test('visiting opens the first board or the one after a sold-out board', async ({ page }) => {
  await login(page);
  for (const kuji of [{ boardId: null, remaining: 100, nextPrice: 300 }, { boardId: 42, remaining: 0, nextPrice: 400 }]) {
    await page.route('**/api/bootstrap', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), kuji } });
    });
    await page.reload();
    await expect(homeTile(page)).toBeVisible();
    await tab(page, '게임').click();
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
    await expect(homeTile(page)).toBeVisible();
    await page.goto('/#/preview/games');
    await expect(state(page)).toHaveText(`${label}칸 남음`);
  }
  expect(requests).toEqual([]);
});

test('예굼쿠지 is ready but optional, and a preview draw changes the number and price together', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T00:20:00Z'));
  await page.goto('/#/preview');
  await expect(homeTile(page)).toHaveAccessibleName('예굼쿠지 지금 할 수 있음');
  await tab(page, '게임').click();
  const ready = page.getByRole('region', { name: '지금 할 수 있어요' });
  await expect(ready.locator('.game-row').last()).toContainText('예굼쿠지');
  await expect(state(page)).toHaveText('63칸 남음');
  await expect(card(page).locator('.game-row-side b')).toHaveText('1장 300G');
  await card(page).click();
  await page.locator('.kuji-board button:enabled').first().click();
  await page.getByRole('button', { name: /^1장 뽑기 ·/ }).click();
  await page.getByRole('dialog', { name: '뽑은 쿠지' }).getByRole('button', { name: '닫기' }).click();
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(state(page)).toHaveText('62칸 남음');
  await expect(card(page).locator('.game-row-side b')).toHaveText('1장 400G');
  await page.clock.setFixedTime(new Date('2026-12-24T14:55:00Z'));
  await page.reload();
  await expect(ready).not.toContainText('예굼쿠지');
  await expect(card(page)).toContainText('자정 오픈');
  await tab(page, '홈').click();
  await expect(homeTile(page)).not.toHaveClass(/todo/);
});

test('the same balance is enough for the fifth draw but not the sixth', async ({ page }) => {
  await login(page);
  for (const nextPrice of [300, 400]) {
    await page.route('**/api/bootstrap', async route => {
      const response = await route.fetch();
      const body = await response.json() as BootstrapResponse;
      await route.fulfill({ response, json: { ...body, user: { ...body.user, gold: 300 }, kuji: { ...body.kuji, nextPrice } } });
    });
    await page.reload();
    await expect(homeTile(page)).toHaveAccessibleName(nextPrice === 300 ? '예굼쿠지 지금 할 수 있음' : '예굼쿠지');
    await tab(page, '게임').click();
    const group = page.getByRole('region', { name: nextPrice === 300 ? '지금 할 수 있어요' : '기다리는 중' });
    await expect(group.locator('.game-row', { hasText: '예굼쿠지' })).toContainText(nextPrice === 300 ? '뽑기 가능' : '골드 부족 · 400G 필요');
    await tab(page, '홈').click();
    await page.unroute('**/api/bootstrap');
  }
});
