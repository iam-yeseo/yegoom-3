import { expect, test, type Page } from '@playwright/test';
import { button, prologue, sign, visit } from './escape-steps';

test.use({ serviceWorkers: 'block', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

const clock = async (page: Page) => {
  const [m, s] = (await page.locator('.eg-time').textContent())!.split(':').map(Number);
  return m! * 60 + s!;
};
const hide = (page: Page, hidden: boolean) => page.evaluate(hidden => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('the clock runs only while the episode is on the screen, and that is what the server is told', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/escape/');
  await sign(page, '쉬는손님');
  await prologue(page);
  await visit(page, '현관문');
  await expect.poll(() => clock(page)).toBeGreaterThanOrEqual(2);

  // The front page is not the episode.
  let was = await clock(page);
  await button(page, '설정 및 나가기').tap();
  await expect(page.getByRole('dialog')).toContainText('나가 있는 동안에는 시간이 멈춰요.');
  await button(page, '첫 화면으로').tap();
  await expect(button(page, '이어하기')).toBeVisible();
  await page.waitForTimeout(6_000);
  await button(page, '이어하기').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  let is = await clock(page);
  expect(is).toBeGreaterThanOrEqual(was);
  expect(is - was).toBeLessThan(5);

  // Neither is another app, nor a page that is closed for a while.
  was = await clock(page);
  await hide(page, true);
  await page.waitForTimeout(5_000);
  await hide(page, false);
  is = await clock(page);
  expect(is - was).toBeLessThan(3);
  was = is;
  await page.goto('about:blank');
  await page.waitForTimeout(5_000);
  await page.goto('/escape/');
  await button(page, '이어하기').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  is = await clock(page);
  expect(is).toBeGreaterThanOrEqual(was - 1);
  expect(is - was).toBeLessThan(4);

  // The next thing found tells the server how long it was, and nothing about the time away.
  // Its own clock stands still in browser tests: tests/escape.test.ts covers how it adds up.
  const request = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/api/escape/'));
  await visit(page, '신발장');
  const { active } = (await request).postDataJSON() as { active: number };
  expect(active / 1000).toBeGreaterThanOrEqual(is);
  expect(active / 1000 - is).toBeLessThan(6);
});
