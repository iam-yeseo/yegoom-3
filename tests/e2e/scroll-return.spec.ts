import { expect, test, type Page } from '@playwright/test';

const top = (page: Page) => page.evaluate(() => Math.round(scrollY));
const row = (page: Page, name: string) => page.locator('.screen').getByRole('button').filter({ hasText: name }).first();
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name, exact: true });
/** Text drawn before its font has arrived wraps differently, which moves everything below it. */
const lettered = (page: Page) => page.evaluate(async () => {
  // Two frames: the first one lays out the new text, which is when its fonts are asked for.
  const frame = () => new Promise(requestAnimationFrame);
  do { await frame(); await frame(); await document.fonts.ready; } while (document.fonts.status === 'loading');
});
/** Brings a row to the middle of the screen and says where the page then is. */
async function scrollTo(page: Page, name: string) {
  await lettered(page);
  await settled(page);
  await row(page, name).evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const y = await top(page);
  expect(y).toBeGreaterThan(0);
  return y;
}
/** Waits out the screen transition: a click during it makes Playwright scroll. */
const settled = (page: Page) => page.evaluate(async () => {
  do await new Promise(resolve => requestAnimationFrame(resolve)); while (document.documentElement.dataset.passage);
  // The cards come in one by one; what a character does all day long is no part of it.
  await Promise.all(document.querySelector('.screen')!.getAnimations({ subtree: true })
    .filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {})));
});

test.beforeEach(async ({ page }) => {
  await page.goto('/#/preview');
  await expect(page.locator('.home')).toBeVisible();
});

/** Opens the rest of a home section. */
const expand = (page: Page, section: string) => page.getByRole('region', { name: section, exact: true }).getByRole('button', { name: /더 펼치기/ }).click();

for (const names of ['by the browser', 'by the app']) test(`the back arrow and the browser back button both return to where the list was left (entries named ${names})`, async ({ page }) => {
  // Older browsers do not name their history entries.
  if (names === 'by the app') { await page.addInitScript(() => { delete (window as { navigation?: unknown }).navigation; }); await page.reload(); }
  expect(await page.evaluate(() => 'navigation' in window)).toBe(names === 'by the browser');
  for (const back of ['arrow', 'browser'] as const) {
    // The section stays open between visits, so its extra games are still there.
    if (back === 'arrow') await expand(page, '혼자 하기');
    const left = await scrollTo(page, '승부차기');
    await row(page, '승부차기').click();
    await expect(page.locator('.game-toolbar h1')).toHaveText('승부차기');
    expect(await top(page)).toBe(0);
    if (back === 'arrow') await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
    else await page.goBack();
    await expect(page.locator('.home')).toBeVisible();
    await settled(page);
    expect(await top(page), back).toBe(left);
  }
});

test('a tab opens at its top, and the open tab goes back to its top', async ({ page }) => {
  await scrollTo(page, '방탈출');
  await tab(page, '게임').click();
  await expect(page.getByRole('heading', { name: '지금 할 수 있어요' })).toBeVisible();
  await settled(page);
  expect(await top(page)).toBe(0);
  // The arrow of a game opened from this tab leads back to it, not to home.
  const left = await scrollTo(page, '승부차기');
  await row(page, '승부차기').click();
  await expect(page.locator('.game-toolbar h1')).toHaveText('승부차기');
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  // The address changes a moment before the screen does.
  await expect(page.getByRole('heading', { name: '지금 할 수 있어요' })).toBeVisible();
  await settled(page);
  expect(await top(page)).toBe(left);
  await tab(page, '게임').click();
  await expect.poll(() => top(page)).toBe(0);
  await tab(page, '홈').click();
  await expect(page.locator('.home')).toBeVisible();
  await settled(page);
  expect(await top(page)).toBe(0);
});

test('a list that is still loading is followed until it is tall enough', async ({ page }) => {
  // Short enough that the shop has somewhere to scroll to.
  await page.setViewportSize({ width: 390, height: 620 });
  await page.goto('/#/preview/shop');
  await expect(page.locator('.shop-item').first()).toBeVisible();
  await lettered(page);
  await settled(page);
  const item = page.getByRole('button', { name: /슬롯머신/ }).first();
  await item.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const left = await top(page);
  expect(left).toBeGreaterThan(0);
  await item.click();
  await expect(page.locator('.game-toolbar h1')).toHaveText('슬롯머신');
  // Hold the shop back by a moment: it starts shorter than the place to return to.
  await page.addStyleTag({ content: '.shop-item-list { display: none !important; }' });
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await settled(page);
  expect(await top(page)).toBeLessThan(left);
  await page.locator('style').last().evaluate(node => node.remove());
  await expect.poll(() => top(page)).toBe(left);
});

test('the kuji buy button stays on screen while cells are picked', async ({ page }) => {
  await expand(page, '같이 하기');
  await row(page, '예굼쿠지').click();
  const bar = page.locator('body > .bottom-bar');
  await expect(bar.getByRole('button', { name: '쿠지를 골라 주세요' })).toBeDisabled();
  await page.locator('.kuji-board button:not(:disabled)').first().click();
  const buy = bar.getByRole('button', { name: /^1장 뽑기 ·/ });
  await expect(buy).toBeEnabled();
  await expect(buy).toBeInViewport({ ratio: 1 });
  // Nothing on the page ends up behind the bar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = (await page.locator('.kuji-page .page-body > :last-child').boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
  await buy.click();
  await expect(page.getByRole('dialog', { name: '뽑은 쿠지', exact: true })).toBeVisible();
});
