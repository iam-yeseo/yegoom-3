import { mkdir } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

/** Shop purchases ask "정말 살까요?" first (2026-11-07 update); answer yes. */
async function confirmPurchase(page: Page) {
  const dialog = page.getByRole('dialog', { name: '구매 확인', exact: true });
  await dialog.getByRole('button', { name: /^(구매하기|뽑기)$/ }).click();
  await expect(dialog).toHaveCount(0);
}

const MORNING = '2026-10-30T00:00:00Z';
const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 8788}`;
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(MORNING));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.29' });
});

async function navigate(page: Page, path: string) {
  await page.evaluate(value => { location.hash = value; }, path);
}
async function login(page: Page, username: string) {
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.29' },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status(), 'isolated fixture login').toBe(200);
}
/** 나올 확률: what each grade's chance is, and how often I drew today. */
const odds = (page: Page) => page.getByRole('region', { name: '등급별 확률', exact: true });
async function capture(page: Page, name: string, info: TestInfo, fullPage = true) {
  await mkdir('docs/screenshots', { recursive: true });
  for (const width of [390, 560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    const path = `docs/screenshots/update-pr9-${name}-${width}.png`;
    await page.screenshot({ path, fullPage, animations: 'disabled' });
    await info.attach(`${name}-${width}`, { path, contentType: 'image/png' });
  }
}

test('preview draws a tag, wears it and shows it before the nickname without APIs', async ({ page }, info) => {
  const apiCalls: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) apiCalls.push(request.url()); });
  await page.goto('/#/preview/shop');
  const tile = page.locator('.shop-item').filter({ hasText: '별명 태그' });
  await expect(tile).toContainText('나를 가장 잘 나타내는 그 한 단어');
  // Every player was granted five draw tickets, plus today's three: one 뽑기권 count,
  // so the price is what a draw costs once they are used up.
  await expect(tile).toContainText('보유 8장');
  await expect(tile).toContainText('다 쓰면 300G');
  await tile.click();
  await expect(page.locator('h1').first()).toHaveText('별명 태그');
  await expect(page.locator('.tag-shop-odds')).toContainText('S등급');
  await capture(page, 'preview-shop', info);
  await page.setViewportSize({ width: 390, height: 900 });
  // Today's free draws and owned tickets are one 뽑기권 count; today's are spent first.
  await page.getByRole('button', { name: '뽑기 · 뽑기권 1장 (보유 8장)' }).click();
  await confirmPurchase(page);
  const sheet = page.locator('dialog.tag-draw-dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.tag-draw-meta')).toContainText('뽑기권 1장');
  await expect(sheet.locator('.nick-tag')).toHaveCount(1);
  await expect(sheet.locator('small')).toHaveText(/^[SABC]등급 · (홀로그램|금빛|은빛|테두리)$/);
  const text = (await sheet.locator('.nick-tag').textContent())!;
  await capture(page, 'preview-draw', info, false);
  await page.setViewportSize({ width: 390, height: 900 });
  await sheet.getByRole('button', { name: '지금 달기' }).click();
  await expect(sheet).toContainText('지금 달고 있어요.');
  await sheet.getByRole('button', { name: '닫기' }).click();
  await expect(odds(page)).toContainText('오늘 1 / 5번');
  await expect(page.locator('.bottom-bar-note')).toContainText('보유 7장');

  await navigate(page, '/preview');
  await expect(page.locator('.room-name .nick-tag')).toHaveText(text);
  await expect(page.locator('.room-name .tagged-name__text')).toHaveText('yeseo님');
  await expect(page.locator('.ranking-preview-row').filter({ hasText: 'yeseo' }).locator('.nick-tag')).toHaveText(text);
  await capture(page, 'preview-home', info);
  await navigate(page, '/preview/profile');
  // 내 정보 shows the worn tag by the name; wearing and removing live in the inventory.
  const worn = page.locator('.profile-summary h1 .nick-tag');
  await expect(worn).toHaveText(text);
  const inventoryRow = page.locator('section[aria-label="내 별명 태그"]').getByRole('button', { name: '별명 태그 인벤토리 1개', exact: true });
  await inventoryRow.scrollIntoViewIfNeeded();
  await capture(page, 'preview-profile', info);
  await page.setViewportSize({ width: 390, height: 900 });
  await inventoryRow.click();
  await expect(page).toHaveURL(/#\/preview\/shop\/tag\/inventory$/);
  await expect(page.getByRole('tab', { name: '인벤토리 1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: '뽑기', exact: true })).toHaveAttribute('aria-selected', 'false');
  // The draw button belongs to the 뽑기 tab only.
  await expect(page.locator('.bottom-bar')).toHaveCount(0);
  const now = page.locator('section[aria-label="지금 내 이름"]');
  await expect(now.locator('.nick-tag')).toHaveText(text);
  const grade = (await page.locator('.tag-item[aria-pressed="true"]').getAttribute('aria-label'))!.slice(0, 1);
  expect(grade).toMatch(/^[SABC]$/);
  // One line per phrase and grade; the worn one is pressed.
  const owned = page.getByRole('region', { name: '모은 태그', exact: true }).getByRole('button', { name: new RegExp(`^${grade}등급.* 1개`) });
  const more = page.locator('.tag-more');
  await expect(owned).toHaveCount(1);
  await expect(owned).toHaveAttribute('aria-pressed', 'true');
  await expect(owned.locator('.nick-tag')).toHaveText(text);
  const tagSheet = page.locator('dialog.tag-draw-dialog');
  await more.click();
  await expect(tagSheet.locator('.nick-tag')).toHaveText(text);
  // One tag has no twin to evolve with, and a worn tag cannot be thrown away.
  await expect(tagSheet.getByRole('button', { name: '진화 도전', exact: true })).toBeDisabled();
  await expect(tagSheet.getByRole('button', { name: '버리기', exact: true })).toBeDisabled();
  await tagSheet.getByRole('button', { name: '별명 떼기', exact: true }).click();
  await expect(tagSheet).toHaveCount(0);
  await expect(owned).toHaveAttribute('aria-pressed', 'false');
  await expect(now).toContainText('별명 없음');
  await expect(now.getByRole('button', { name: '별명 떼기', exact: true })).toBeDisabled();
  await more.click();
  await expect(tagSheet.getByRole('button', { name: '버리기', exact: true })).toBeEnabled();
  await tagSheet.getByRole('button', { name: '이 별명 달기', exact: true }).click();
  await expect(tagSheet).toHaveCount(0);
  await expect(owned).toHaveAttribute('aria-pressed', 'true');
  // Pressing the line itself takes the tag off and puts it on, with no sheet between.
  await owned.click();
  await expect(owned).toHaveAttribute('aria-pressed', 'false');
  await expect(now).toContainText('별명 없음');
  await owned.click();
  await expect(tagSheet).toHaveCount(0);
  await expect(owned).toHaveAttribute('aria-pressed', 'true');
  await expect(now.locator('.nick-tag')).toHaveText(text);
  await navigate(page, '/preview');
  await expect(page.locator('.room-name .nick-tag')).toHaveText(text);
  await navigate(page, '/preview/shop/tag/inventory');
  await now.getByRole('button', { name: '별명 떼기', exact: true }).click();
  await expect(page.locator('.tag-item[aria-pressed="true"]')).toHaveCount(0);
  await expect(owned).toHaveCount(1);
  await navigate(page, '/preview');
  await expect(page.locator('.room-name .nick-tag')).toHaveCount(0);
  await navigate(page, '/preview/profile');
  await expect(worn).toHaveCount(0);
  // A tag that is not worn can be thrown away from its sheet.
  await navigate(page, '/preview/shop/tag/inventory');
  await more.click();
  await tagSheet.getByRole('button', { name: '버리기', exact: true }).click();
  await page.getByRole('dialog', { name: '별명 태그 버리기' }).getByRole('button', { name: '태그 버리기' }).click();
  await expect(tagSheet).toHaveCount(0);
  await expect(page.locator('.tag-item')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '인벤토리 0', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.tag-shop')).toContainText('아직 모은 별명 태그가 없어요');
  expect(apiCalls).toEqual([]);
});

test('today\'s draws are spent first, then an owned ticket, then gold, as one 뽑기권 count', async ({ page }) => {
  await login(page, 'min');
  const before = await (await page.request.get('/api/bootstrap')).json() as { user: { gold: number }; inventory: { tagTickets: number }; dailyFree: { tag: number } };
  expect(before.inventory.tagTickets).toBe(2);
  expect(before.dailyFree.tag).toBe(3);
  await page.goto('/#/shop/tag');
  await expect(odds(page)).toContainText('오늘 0 / 5번');
  await expect(page.locator('.bottom-bar-note')).toContainText('보유 5장 · 오늘 무료 3장');
  const sheet = page.locator('dialog.tag-draw-dialog');
  for (const held of [5, 4, 3, 2]) {
    await page.getByRole('button', { name: new RegExp(`^뽑기 · 뽑기권 1장 \\(보유 ${held}장\\)$|^뽑기 결과 다시 확인$`) }).click();
    await confirmPurchase(page);
    await expect(sheet.locator('.tag-draw-meta')).toContainText('뽑기권 1장');
    await sheet.getByRole('button', { name: '보관하기' }).click();
    await expect(sheet).toHaveCount(0);
  }
  await expect(odds(page)).toContainText('오늘 4 / 5번');
  await expect(page.locator('.bottom-bar-note')).toHaveText('보유 1장');
  const after = await (await page.request.get('/api/bootstrap')).json() as { user: { gold: number }; inventory: { tagTickets: number }; dailyFree: { tag: number } };
  // Three of today's and one owned ticket; no gold.
  expect(after.dailyFree.tag).toBe(0);
  expect(after.inventory.tagTickets).toBe(1);
  expect(after.user.gold).toBe(before.user.gold);
});

test('a signed-in player draws and wears a tag that other players then see', async ({ page, browser }, info) => {
  await login(page, 'yeseo');
  await page.goto('/#/shop/tag');
  await page.getByRole('button', { name: /^뽑기 · 뽑기권 1장 \(보유 \d+장\)$|^뽑기 결과 다시 확인$/ }).click();
  await confirmPurchase(page);
  const sheet = page.locator('dialog.tag-draw-dialog');
  await expect(sheet.locator('.nick-tag')).toHaveCount(1);
  const text = (await sheet.locator('.nick-tag').textContent())!;
  await sheet.getByRole('button', { name: '지금 달기' }).click();
  await expect(sheet).toContainText('지금 달고 있어요.');
  await sheet.getByRole('button', { name: '닫기' }).click();
  await navigate(page, '/');
  await expect(page.locator('.room-name .nick-tag')).toHaveText(text);
  await navigate(page, '/profile');
  await expect(page.locator('.profile-summary h1 .nick-tag')).toHaveText(text);
  // 내 정보 links to the inventory, where the worn tag is the pressed one.
  await page.getByRole('button', { name: /^별명 태그 인벤토리 \d+개$/ }).click();
  await expect(page).toHaveURL(/#\/shop\/tag\/inventory$/);
  await expect(page.getByRole('tab', { name: /^인벤토리 \d+$/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('section[aria-label="지금 내 이름"] .nick-tag')).toHaveText(text);
  await expect(page.locator('.tag-item[aria-pressed="true"] .nick-tag')).toHaveText(text);

  const other = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
  try {
    const viewer = await other.newPage();
    await viewer.clock.setFixedTime(new Date(MORNING));
    await login(viewer, 'siwon');
    await viewer.goto('/');
    await expect(viewer.locator('.ranking-preview-row').filter({ hasText: text }).locator('.nick-tag')).toHaveText(text);
    await navigate(viewer, '/ranking');
    await expect(viewer.locator('.podium .nick-tag').filter({ hasText: text })).toHaveCount(1);
    // The podium shows the tag too above the nickname.
    const place = viewer.locator('.podium-place').filter({ hasText: 'yeseo' });
    await expect(place.locator('.podium-name .nick-tag')).toHaveText(text);
    await expect(place.locator('.podium-name')).toContainText('yeseo');
    await capture(viewer, 'authenticated-ranking', info);
  } finally { await other.close(); }

  // Take it off again in the inventory, so later suites see the untagged fixture names.
  const removed = page.waitForResponse(response => new URL(response.url()).pathname === '/api/me/nickname-tag' && response.request().method() === 'PUT');
  await page.locator('section[aria-label="지금 내 이름"]').getByRole('button', { name: '별명 떼기', exact: true }).click();
  expect((await removed).status()).toBe(200);
  await expect(page.locator('.tag-item[aria-pressed="true"]')).toHaveCount(0);
  await navigate(page, '/');
  await expect(page.locator('.room-name .nick-tag')).toHaveCount(0);
  const off = await page.request.put('/api/me/nickname-tag', { headers: { Origin: ORIGIN, 'X-Expected-User-Id': 'e2e-yeseo' }, data: { tagId: null } });
  expect(off.status()).toBe(200);
});

test('bulk tag draws cap the quantity at today’s limit and let me wear one while keeping the rest', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/preview/shop/tag');
  const bar = page.getByRole('group', { name: '별명 태그 뽑기' });
  const pay = bar.getByRole('button', { name: /^뽑기 · / });
  await bar.getByRole('button', { name: '수량 늘리기' }).click();
  await expect(pay).toHaveAccessibleName('뽑기 · 뽑기권 2장 (보유 8장)');
  await pay.click();
  const confirm = page.getByRole('dialog', { name: '구매 확인' });
  await expect(confirm).toContainText('오늘 3회 더');
  await confirm.getByRole('button', { name: '취소' }).click();
  await bar.getByRole('button', { name: '최대 5장' }).click();
  await expect(bar.getByRole('button', { name: '수량 늘리기' })).toBeDisabled();
  await expect(pay).toHaveAccessibleName('뽑기 · 뽑기권 5장 (보유 8장)');
  await page.screenshot({ path: info.outputPath('tag-quantity.png'), animations: 'disabled' });
  await pay.click();
  await expect(confirm).toContainText('뽑기권 5장');
  await confirmPurchase(page);
  const result = page.getByRole('dialog', { name: '별명 태그 뽑기 결과' });
  await expect(result.locator('.nick-tag')).toHaveCount(5);
  await expect(result).toContainText('오늘 5/5회');
  await page.screenshot({ path: info.outputPath('tag-results.png'), animations: 'disabled' });
  const chosen = result.getByRole('listitem').nth(2);
  const text = await chosen.locator('.nick-tag').innerText();
  await chosen.getByRole('button').click();
  await expect(chosen).toContainText('사용 중');
  await result.getByRole('button', { name: '확인' }).click();
  await expect(pay).toBeDisabled();
  await expect(bar).toContainText('오늘은 모두 뽑았어요');
  await expect(odds(page)).toContainText('오늘 5 / 5번');
  await page.getByRole('tab', { name: '인벤토리 5' }).click();
  // The same phrase twice is one line that counts 2.
  expect(await page.locator('.tag-collection li').evaluateAll(lines => lines.reduce((sum, line) => sum + Number(line.getAttribute('data-count')), 0))).toBe(5);
  await expect(page.locator('.tag-inventory-preview .nick-tag')).toHaveText(text);
});

test('bulk tag receipt survives a lost response and reload with no tickets left', async ({ page }) => {
  await login(page, 'siwon');
  const attempts: { requestId: string; quantity: number }[] = [];
  await page.route('**/api/shop/tag', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push(route.request().postDataJSON());
    if (attempts.length > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(200);
    await route.abort('failed');
  });
  await page.goto('/#/shop/tag');
  await page.getByRole('button', { name: '전부', exact: true }).click();
  await page.getByRole('button', { name: '뽑기 · 뽑기권 3장 (보유 3장)' }).click();
  await confirmPurchase(page);
  const retry = page.getByRole('button', { name: '뽑기 결과 다시 확인' });
  await expect(retry).toBeEnabled();
  await page.reload();
  await retry.click();
  const result = page.getByRole('dialog', { name: '별명 태그 뽑기 결과' });
  await expect(result.locator('.nick-tag')).toHaveCount(3);
  expect(attempts).toHaveLength(2);
  expect(attempts[0].quantity).toBe(3);
  expect(attempts[1]).toEqual(attempts[0]);
  await result.getByRole('button', { name: '확인' }).click();
  await expect(odds(page)).toContainText('오늘 3 / 5번');
  await expect(page.locator('.bottom-bar-note')).toHaveText('뽑기권을 다 써서 골드로 뽑아요');
  await expect(page.getByRole('tab', { name: '인벤토리 3', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '뽑기 · 300G' })).toBeEnabled();
});
