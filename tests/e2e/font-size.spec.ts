import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-30T00:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
});
const px = (page: Page, selector: string) => page.locator(selector).first().evaluate(node => parseFloat(getComputedStyle(node).fontSize));
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate(node => node.getBoundingClientRect().width);

test('내 정보 글자 크기: 크게 is the original size, smaller choices shrink only text and persist per device', async ({ page }, info) => {
  await page.goto('/#/preview/profile');
  const row = page.getByRole('button', { name: /^글자 크기/ });
  await expect(row).toContainText('크게');
  await row.click();
  const control = page.getByRole('tablist', { name: '글자 크기' });
  await expect(control.getByRole('tab', { name: '크게' })).toHaveAttribute('aria-selected', 'true');
  const titleLarge = await px(page, '.setting-sheet h2');
  expect(titleLarge).toBe(18); // the original design value
  const cardWidth = await box(page, '.setting-sheet');

  await control.getByRole('tab', { name: '보통' }).click();
  expect(await px(page, '.setting-sheet h2')).toBeCloseTo(18 * 0.93, 1);
  await control.getByRole('tab', { name: '작게' }).click();
  expect(await px(page, '.setting-sheet h2')).toBeCloseTo(18 * 0.86, 1);
  // Layout width is unchanged; only text scales.
  expect(await box(page, '.setting-sheet')).toBe(cardWidth);

  await page.reload();
  await expect(row).toContainText('작게');
  await row.click();
  await expect(page.getByRole('tablist', { name: '글자 크기' }).getByRole('tab', { name: '작게' })).toHaveAttribute('aria-selected', 'true');
  expect(await px(page, '.setting-sheet h2')).toBeCloseTo(18 * 0.86, 1);
  await page.goto('/#/preview');
  expect(await page.evaluate(() => document.documentElement.dataset.fontSize)).toBe('small');
  expect(await px(page, '.home h1')).toBeLessThan(18);
  await mkdir('docs/screenshots', { recursive: true });
  for (const width of [390, 560]) {
    await page.setViewportSize({ width, height: 900 });
    const path = `docs/screenshots/update-font-size-small-home-${width}.png`;
    await page.screenshot({ path, fullPage: true, animations: 'disabled' });
    await info.attach(`small-home-${width}`, { path, contentType: 'image/png' });
  }
});

test('작게 stops where text is still readable: 12px anywhere, 11px on the tabs, 16px in a field', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('yegoom3:font-size', 'small'));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview');
  await expect(page.locator('.home-tile').first()).toBeVisible();
  expect(await px(page, '.home h1')).toBe(12); // 13px at 크게, 11.2px without the stop
  expect(await px(page, '.tabbar button')).toBe(11);
  expect(await px(page, '.home-tile strong')).toBe(12);
  expect(await px(page, '.home-tile small')).toBe(12);
  // An iPhone zooms into a field under 16px.
  for (const [path, field] of [['/play/bingo', '.bingo-field input'], ['/play/catchmind', '.pg-answer input'], ['/game/luck', '.hint-input textarea']]) {
    await page.goto(`/#/preview${path}`);
    await expect(page.locator(field!)).toBeVisible();
    expect(await px(page, field!), path).toBe(16);
  }
});
