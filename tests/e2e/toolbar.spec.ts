import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'no-preference' });

async function ready(page: Page) {
  await expect(page.locator('.game-toolbar h1')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.querySelector('.screen')!.getAnimations().map(a => a.finished));
  });
}

test('Bingo keeps back, title and gold in place on every frame of scroll and return', async ({ page, browserName }) => {
  await page.goto('/#/preview/games');
  await page.locator('.game-row', { hasText: '빙고 플러스' }).click();
  await ready(page);
  await page.locator('details.bingo-rules', { hasText: '게임 방법' }).evaluate(el => { (el as HTMLDetailsElement).open = true; });
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  for (const width of [320, 430, 580]) {
    const top = cdp && width === 430 ? 60 : 0;
    await page.setViewportSize({ width, height: 620 });
    await cdp?.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, left: 0, right: 0, bottom: 0 } });
    const bar = page.locator('.game-toolbar');
    await expect(bar).toHaveCSS('position', 'fixed');
    expect((await bar.boundingBox())!.width).toBe((await page.locator('.app-shell').boundingBox())!.width);
    const back = bar.getByRole('button', { name: '뒤로 가기' });
    expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(top + (top ? 20 : 10));
    // Comparing only the settled states misses the old 200ms padding transition.
    const samples = await bar.evaluate(async element => {
      const positions = () => Array.from(element.children, child => {
        const { x, y } = child.getBoundingClientRect();
        return [x, y];
      });
      const original = positions(), frames = new Set<string>();
      for (const y of [96, 0]) {
        window.scrollTo(0, y);
        const until = performance.now() + 280;
        do {
          await new Promise(requestAnimationFrame);
          frames.add(JSON.stringify(positions()));
        } while (performance.now() < until);
        if (window.scrollY !== y) throw new Error('Expected the page to scroll to ' + y);
      }
      return { original, frames: Array.from(frames) };
    });
    expect(samples.original).toHaveLength(3);
    expect(samples.frames, width + 'px').toEqual([JSON.stringify(samples.original)]);
  }
  // Opened from the 게임 tab, so the arrow leads back there.
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.game-row', { hasText: '빙고 플러스' })).toBeVisible();
});

test('the toolbar stays over content past a short hero and respects the desktop column', async ({ page }) => {
  await page.goto('/#/preview/profile');
  await ready(page);
  const bar = page.locator('.game-toolbar');
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 550 });
    await page.evaluate(() => window.scrollTo(0, 460));
    await expect(bar).toHaveClass(/is-stuck/);
    expect((await page.locator('.profile-hero').boundingBox())!.y).toBeLessThan(-300);
    const box = (await bar.boundingBox())!, shell = (await page.locator('.app-shell').boundingBox())!;
    expect([box.x, box.width, box.y]).toEqual([shell.x, shell.width, 0]);
    await expect(bar).toHaveCSS('background-color', await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--top-color').trim()));
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).not.toHaveClass(/is-stuck/);
    expect((await bar.boundingBox())!.y).toBe((await page.locator('.app-shell').boundingBox())!.y);
  }
});
