import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { DAILY_FREE } from '../../shared/balance';
import type { BootstrapResponse, LottoResponse, SpeettoPurchaseInput } from '../../shared/types';

// 2026-11-07: today's free uses and owned tickets are one 이용권 count, and a
// ticket can be used again on the same screen without leaving it.
const ORIGIN = 'http://localhost:8788';
const IP = '192.0.2.73';
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': IP });
});

async function signIn(page: Page, username: string): Promise<BootstrapResponse> {
  const login = await page.request.post('/api/auth/login', { headers: { Origin: ORIGIN, 'CF-Connecting-IP': IP }, data: { username, password: 'e2e-only-password-2026' } });
  expect(login.status()).toBe(200);
  return (await page.request.get('/api/bootstrap')).json();
}
async function confirmPurchase(page: Page) {
  const dialog = page.getByRole('dialog', { name: '구매 확인', exact: true });
  await dialog.getByRole('button', { name: /^(구매하기|뽑기)$/ }).click();
  await expect(dialog).toHaveCount(0);
}
async function pick(page: Page, numbers: number[]) {
  for (const number of numbers) await page.getByRole('button', { name: `번호 ${number}`, exact: true }).click();
  await expect(page.locator('.balls button[aria-pressed="true"]')).toHaveCount(5);
}

test('lotto 이용권 can be used again and again on the same screen, today\'s first', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const before = await signIn(page, 'siwon');
  const held = before.inventory.lottoTickets + before.dailyFree.lotto;
  expect(before.dailyFree.lotto).toBe(DAILY_FREE.lotto);
  await page.goto('/#/shop');
  await expect(page.locator('.shop-item').filter({ hasText: '데일리 로또' })).toContainText(`보유 ${held}장`);
  await page.goto('/#/shop/lotto');
  // One payment button, pinned to the bottom of the screen: 이용권 while any is held.
  const actions = page.locator('body > .bottom-bar .bottom-bar-actions');
  const pay = actions.getByRole('button');
  await expect(pay).toHaveCount(1);
  await expect(pay).toHaveAccessibleName('번호 5개를 골라 주세요');
  await expect(pay).toHaveAccessibleDescription(`이용권 보유 ${held}장`);
  await mkdir('docs/screenshots', { recursive: true });
  for (let used = 0; used < 3; used++) {
    await pick(page, [1 + used, 6, 7, 8, 9]);
    // Without leaving the screen, the button stays usable after every purchase.
    await expect(pay).toHaveAccessibleName('이용권 1장 쓰기');
    await expect(pay).toHaveAccessibleDescription(`이용권 보유 ${held - used}장`);
    await expect(pay).toBeEnabled();
    await pay.click();
    await confirmPurchase(page);
    await expect(pay).toHaveAccessibleDescription(`이용권 보유 ${held - used - 1}장`);
    if (used === 0) await page.screenshot({ path: 'docs/screenshots/shop-merged-tickets-lotto-390.png', fullPage: true });
  }
  const after = (await (await page.request.get('/api/bootstrap')).json()) as BootstrapResponse;
  // Today's three went first; owned tickets and gold are untouched.
  expect(after.dailyFree.lotto).toBe(0);
  expect(after.inventory.lottoTickets).toBe(before.inventory.lottoTickets);
  expect(after.user.gold).toBe(before.user.gold);
  // The owned tickets go next, still without gold; the gold button only takes
  // the 이용권 button's place once none is left.
  for (let left = held - 3; left > 0; left--) {
    await pick(page, [10 + left, 6, 7, 8, 9]);
    await expect(pay).toHaveAccessibleName('이용권 1장 쓰기');
    await expect(pay).toHaveAccessibleDescription(`이용권 보유 ${left}장`);
    await pay.click();
    await confirmPurchase(page);
    await expect(page.locator('.balls button[aria-pressed="true"]')).toHaveCount(0);
  }
  await expect(pay).toHaveCount(1);
  await expect(pay).toHaveAccessibleDescription('결제 금액 500G');
  await pick(page, [1, 2, 3, 4, 5]);
  await expect(pay).toHaveAccessibleName('500G로 1장 사기');
  await expect(pay).toBeEnabled();
  const spent = (await (await page.request.get('/api/bootstrap')).json()) as BootstrapResponse;
  expect(spent.inventory.lottoTickets).toBe(0);
  expect(spent.dailyFree.lotto).toBe(0);
  expect(spent.user.gold).toBe(before.user.gold);
  // Lose a gold receipt after the server commits. The same visible button
  // must announce its changing action and recover without a second charge.
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/shop/lotto', async route => {
    expect((await route.fetch()).status()).toBe(200);
    await gate;
    await route.abort('failed');
  }, { times: 1 });
  try {
    await pay.click();
    await confirmPurchase(page);
    await expect(pay).toHaveText('구매 확인 중…');
    await expect(pay).toHaveAccessibleName('구매 확인 중…');
    await expect(pay).toHaveAccessibleDescription('결제 금액 500G');
    await expect(pay).toBeDisabled();
  } finally { release(); }
  await expect(pay).toHaveText('골드 구매 다시 확인');
  await expect(pay).toHaveAccessibleName('골드 구매 다시 확인');
  await expect(pay).toHaveAccessibleDescription('결제 금액 500G');
  await pay.click();
  await expect(pay).toHaveAccessibleName('번호 5개를 골라 주세요');
  const paid = (await (await page.request.get('/api/bootstrap')).json()) as BootstrapResponse;
  expect(paid.user.gold).toBe(before.user.gold - 500);
  expect(paid.inventory.lottoTickets).toBe(0);
});

test('bulk lotto keeps chosen numbers on the first line and can fill every line automatically', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const before = await signIn(page, 'min');
  const held = before.inventory.lottoTickets + before.dailyFree.lotto;
  await page.goto('/#/shop/lotto');
  const bar = page.getByRole('group', { name: '데일리 로또 구매' });
  await bar.getByRole('button', { name: '전부' }).click();
  const pay = bar.getByRole('button', { name: `이용권 ${held}장 쓰기`, exact: true });
  await expect(pay).toBeEnabled();
  await expect(bar).toContainText('모두 자동');
  await pay.click();
  const dialog = page.getByRole('dialog', { name: '구매 확인' });
  await dialog.getByRole('button', { name: '취소' }).click();
  await pick(page, [2, 3, 5, 7, 11]);
  await expect(bar.getByRole('button', { name: '수량 늘리기' })).toBeDisabled();
  await page.screenshot({ path: info.outputPath('lotto-batch.png') });
  await pay.click();
  await expect(dialog).toContainText('첫 장 2 · 3 · 5 · 7 · 11');
  await expect(dialog).toContainText(`나머지 ${held - 1}장`);
  // Earlier orders can share the same purchase day and even the same timestamp.
  const receipt = page.waitForResponse(response => new URL(response.url()).pathname === '/api/shop/lotto' && response.request().method() === 'POST');
  await confirmPurchase(page);
  const { purchases }: LottoResponse = await (await receipt).json();
  expect(purchases).toHaveLength(held);
  const tickets = page.locator(purchases!.map(({ id }) => `.lotto-ticket[data-ticket-id="${id}"]`).join(', '));
  await expect(tickets).toHaveCount(held);
  await expect(tickets.first().locator('i')).toHaveText(['2', '3', '5', '7', '11']);
  const waiting = bar.getByRole('button', { name: '번호 5개를 골라 주세요', exact: true });
  await expect(waiting).toBeDisabled();
  await expect(waiting).toHaveAccessibleDescription('결제 금액 500G');
  const after: BootstrapResponse = await (await page.request.get('/api/bootstrap')).json();
  expect(after.user.gold).toBe(before.user.gold);
  expect(after.dailyFree.lotto + after.inventory.lottoTickets).toBe(0);
});

test('bulk speetto can be scratched on purchase or later with no additional payment', async ({ page }, info) => {
  const before = await signIn(page, 'min');
  const held = before.inventory.speettoTickets + before.dailyFree.speetto;
  await page.goto('/#/shop/speetto');
  const bar = page.getByRole('group', { name: '스피또 구매' });
  const pay = bar.getByRole('button', { name: /^이용권 \d+장 쓰기$/ });
  const confirm = page.getByRole('dialog', { name: '구매 확인' });
  const results = page.getByRole('dialog', { name: '스피또 결과' });
  const rows = page.locator('.speetto-ticket-row');
  await bar.getByRole('button', { name: '수량 늘리기' }).click();
  await pay.click();
  await confirm.getByRole('checkbox', { name: '구매한 2장 바로 긁기' }).uncheck();
  await confirmPurchase(page);
  await expect(rows.filter({ hasText: '긁기 전' })).toHaveCount(2);
  await bar.getByRole('button', { name: '전부' }).click();
  await expect(page.locator('.fx-toast')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('speetto-batch.png') });
  await pay.click();
  await expect(confirm.getByRole('checkbox')).toBeChecked();
  await page.screenshot({ path: info.outputPath('speetto-confirm.png'), animations: 'disabled' });
  // The purchase succeeds, but its response is lost. The entire order must
  // still be available after a reload, even with no 이용권 left.
  const attempts: SpeettoPurchaseInput[] = [];
  await page.route('**/api/shop/speetto', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push(route.request().postDataJSON());
    if (attempts.length > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(200);
    await route.abort('failed');
  });
  await confirmPurchase(page);
  await expect(page.getByText('아직 확인하지 못한 구매가 있어요.', { exact: false })).toBeVisible();
  await page.reload();
  const retry = bar.getByRole('button', { name: `이용권 ${held - 2}장 구매 다시 확인`, exact: true });
  await expect(retry).toHaveText(`이용권 ${held - 2}장 구매 다시 확인`);
  await retry.click();
  await expect(results.locator('li')).toHaveCount(held - 2);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toMatchObject({ quantity: held - 2, payment: 'ticket', reveal: true });
  expect(attempts[1]).toEqual(attempts[0]);
  await expect(results).toContainText(`${held - 2}장 중`);
  await page.screenshot({ path: info.outputPath('speetto-results.png'), animations: 'disabled' });
  await results.getByRole('button', { name: '확인' }).click();
  // Four rows show at first; the rest unfold.
  const more = page.getByRole('button', { name: `${held - 4}장 더 보기`, exact: true });
  await more.click();
  await expect(rows).toHaveCount(held);
  await expect(rows.filter({ hasText: '긁기 전' })).toHaveCount(2);
  const wallet = async (): Promise<BootstrapResponse> => (await page.request.get('/api/bootstrap')).json();
  const paid = await wallet();
  expect(paid.dailyFree.speetto + paid.inventory.speettoTickets).toBe(0);
  await page.getByRole('button', { name: '남은 2장 모두 긁기' }).click();
  await expect(results.locator('li')).toHaveCount(2);
  await results.getByRole('button', { name: '확인' }).click();
  await page.reload();
  await more.click();
  await expect(rows).toHaveCount(held);
  await expect(rows.filter({ hasText: '긁기 전' })).toHaveCount(0);
  expect((await wallet()).user.gold).toBe(paid.user.gold);
});
