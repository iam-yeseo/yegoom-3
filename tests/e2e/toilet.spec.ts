import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test('toilet keeps the current turn while controls move between the sidebar and the mobile footer', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-10T02:00:00Z'));
  await page.goto('/#/preview/play/toilet');
  const level = page.getByRole('progressbar', { name: '변기 수위' });
  await expect(level).toHaveAttribute('aria-valuenow', '0');
  // Let both preview friends play without ending the round.
  await page.evaluate(() => { Math.random = () => .5; });
  await page.clock.setFixedTime(new Date('2026-12-10T02:00:05Z'));
  const push = page.getByRole('button', { name: '볼일 보고 물 내리기' });
  await expect(push).toBeEnabled();

  for (const [width, height] of [[1024, 640], [390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    const desktop = width >= 1024;
    const bar = page.locator(desktop ? '.pc-game-actions' : 'body > .bottom-bar');
    await expect(bar).toBeInViewport({ ratio: 1 });
    const controls = (await bar.boundingBox())!, stage = (await page.locator('.toilet-stage').boundingBox())!;
    if (desktop) {
      expect(stage.x + stage.width).toBeLessThan(controls.x);
      expect(controls.y).toBeCloseTo(stage.y, 0);
      await expect(page.locator('.toilet-stage')).toBeInViewport({ ratio: 1 });
    } else expect(controls.y).toBeGreaterThan(stage.y + stage.height);
    await expect(level).toHaveAttribute('aria-valuenow', '2');
  }
  await push.click();
  await expect(level).toHaveAttribute('aria-valuenow', '3');
});
