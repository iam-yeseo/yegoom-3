import { expect, test, type Page } from '@playwright/test';

// How screens, windows and games come and go (src/passage.ts, docs/design.md 모션).
test.use({ serviceWorkers: 'block', reducedMotion: 'no-preference' });

interface Frame { passage?: string; pictures: string[]; parts: number; bar: string }
/** Notes, on every frame for a while, which screen pictures move and where the top bar stands. */
const watch = (page: Page) => page.evaluate(() => {
  const frames: Frame[] = [];
  (window as unknown as { frames: Frame[] }).frames = frames;
  const until = performance.now() + 1_500;
  const note = () => {
    const running = document.getAnimations();
    const bar = document.querySelector('.game-toolbar')?.getBoundingClientRect();
    frames.push({
      passage: document.documentElement.dataset.passage,
      pictures: running.flatMap(animation => {
        const { pseudoElement } = animation.effect as KeyframeEffect;
        return 'animationName' in animation && pseudoElement?.includes('(root)') ? [`${animation.animationName}`] : [];
      }),
      parts: running.filter(animation => (animation.effect as KeyframeEffect).target?.parentElement?.matches('.page-body, .tab-body')).length,
      bar: bar ? `${bar.x},${bar.y}` : '',
    });
    if (performance.now() < until) requestAnimationFrame(note);
  };
  note();
});
const seen = async (page: Page) => {
  await page.waitForFunction(() => {
    const { frames } = window as unknown as { frames: Frame[] };
    return frames.length > 3 && !frames.at(-1)!.passage && !frames.at(-1)!.parts;
  });
  return page.evaluate(() => (window as unknown as { frames: Frame[] }).frames);
};

test('a deeper screen rises over the old one and goes back down, with its bars standing still', async ({ page }) => {
  await page.goto('/#/preview/shop');
  await expect(page.locator('.shop-item').first()).toBeVisible();
  await watch(page);
  await page.locator('.shop-item').first().click();
  await expect(page).toHaveURL(/#\/preview\/shop\/lotto$/);
  await expect(page.locator('.lotto')).toBeVisible();
  const rising = await seen(page);
  expect(rising.some(frame => frame.passage === 'rise' && frame.pictures.includes('passage-rise'))).toBe(true);
  expect(Math.max(...rising.map(frame => frame.parts))).toBeGreaterThan(2);
  // The page itself is never moved: its fixed bar has one place from the first frame on.
  expect(new Set(rising.map(frame => frame.bar).filter(Boolean)).size).toBe(1);

  await watch(page);
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page.locator('.tabbar')).toBeVisible();
  const falling = await seen(page);
  expect(falling.some(frame => frame.passage === 'drop' && frame.pictures.includes('passage-drop'))).toBe(true);
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  // Between tabs nothing covers anything: the cards come in from the side.
  await watch(page);
  await page.locator('.tabbar button', { hasText: '랭킹' }).click();
  await expect(page.locator('.podium')).toBeVisible();
  const turning = await seen(page);
  expect(turning.every(frame => !frame.passage && !frame.pictures.length)).toBe(true);
  expect(Math.max(...turning.map(frame => frame.parts))).toBeGreaterThan(2);
});

test('two moves at once end on the last screen, each at its own place', async ({ page }) => {
  await page.goto('/#/preview/ranking');
  await expect(page.locator('.podium')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 200));
  await page.evaluate(() => { location.hash = '#/preview/attendance'; location.hash = '#/preview/shop'; location.hash = '#/preview/shop/lotto'; });
  await expect(page.locator('.lotto')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-passage');
  await expect(page.locator('.screen > *')).toHaveCount(1);
  await page.goBack();
  await expect(page.locator('.shop-item').first()).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('a browser that keeps no picture of the old screen still brings the parts up', async ({ page }) => {
  await page.addInitScript(() => { delete (Document.prototype as Partial<Document>).startViewTransition; });
  await page.goto('/#/preview/shop');
  await expect(page.locator('.shop-item').first()).toBeVisible();
  await watch(page);
  await page.locator('.shop-item').first().click();
  await expect(page.locator('.lotto')).toBeVisible();
  const frames = await seen(page);
  expect(frames.every(frame => !frame.passage)).toBe(true);
  expect(Math.max(...frames.map(frame => frame.parts))).toBeGreaterThan(2);
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page.locator('.shop-item').first()).toBeVisible();
});

test('the lights come up on a game without getting in the way of the first tap', async ({ page }) => {
  await page.goto('/#/preview/play/penalty');
  await page.getByRole('button', { name: '연습', exact: true }).click();
  const veil = page.locator('.fx-lights');
  await expect(veil).toHaveCount(1);
  expect(await veil.evaluate(node => document.elementFromPoint(195, 400) !== node)).toBe(true);
  await expect(veil).toHaveCount(0);
  await expect(page.locator('.play-shell')).toBeVisible();
});
