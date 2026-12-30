import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

// How screens, windows and games come and go (src/passage.ts, docs/design.md 모션).
test.use({ serviceWorkers: 'block', reducedMotion: 'no-preference' });
// Noon in Korea: from 17:30 the first visit to the lotto opens the day's draw over the screen.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-15T03:00:00Z')); });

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
      // Count distinct cards, not the columns that group them or multiple effects on one card.
      parts: new Set(running.map(animation => (animation.effect as KeyframeEffect).target)
        .filter(target => target?.matches('.page-body > :not(.game-panel), .game-panel > *, .tab-body > *'))).size,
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
  await page.locator('.shop-item', { hasText: '데일리 로또' }).click();
  await expect(page).toHaveURL(/#\/preview\/shop\/lotto$/);
  await expect(page.locator('.lotto')).toBeVisible();
  await expect(page.locator('.pc-header, .tabbar')).toBeHidden();
  const rising = await seen(page);
  expect(rising.some(frame => frame.passage === 'rise' && frame.pictures.includes('passage-rise'))).toBe(true);
  expect(Math.max(...rising.map(frame => frame.parts))).toBeGreaterThan(2);
  // The page itself is never moved: its fixed bar has one place from the first frame on.
  expect(new Set(rising.map(frame => frame.bar).filter(Boolean)).size).toBe(1);

  await watch(page);
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect(page.locator('.pc-header')).toBeHidden();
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

test('all five desktop tabs slide their cards while the menu and sidebar stay still', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto('/#/preview');
  await expect(page.locator('.pc-home')).toBeVisible();
  const header = page.locator('.pc-header');
  const position = await header.boundingBox();
  // Observe the actual keyframes at creation, even if a busy runner misses a short transition.
  const turns = await page.evaluateHandle(() => {
    const captured: string[] = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (this.matches('.pc-main-grid > * > *, .pc-rail, .pc-header')) {
        const effect = animation.effect as KeyframeEffect;
        const [from, to] = effect.getKeyframes();
        const area = this.closest('.pc-stack, .tab-body') ? 'body' : 'fixed';
        if (from?.translate) captured.push(`${area} ${from.translate} to ${to.translate} in ${effect.getTiming().duration}ms`);
      }
      return animation;
    };
    return captured;
  });
  for (const [name, body] of [['게임', '.pc-games'], ['랭킹', '.ranking'], ['상점', '.shop-main'], ['내 정보', '.profile'], ['홈', '.pc-home']]) {
    await header.getByRole('button', { name, exact: true }).click();
    await expect(page.locator(`.pc-main-grid${body}`)).toBeVisible();
    const motion = await turns.evaluate(list => list.splice(0));
    expect(new Set(motion), name).toEqual(new Set([`body ${name === '홈' ? -14 : 14}px to 0px in 300ms`]));
    expect(await header.boundingBox()).toEqual(position);
    await expect(page.locator('html')).not.toHaveAttribute('data-passage');
  }
});

/** Stops the moving picture part of the way; answers how far down it stands. */
const halfway = (page: Page, how: 'rise' | 'drop', time: number, column = false) => page.evaluate(async ([name, at]) => {
  for (;;) {
    const moving = document.getAnimations().find(animation => (animation as CSSAnimation).animationName === name);
    if (moving) {
      moving.pause();
      moving.currentTime = Number(at);
      const picture = String(name).startsWith('passage-rise') ? 'new' : 'old';
      return new DOMMatrix(getComputedStyle(document.documentElement, `::view-transition-${picture}(root)`).transform).f;
    }
    await new Promise(requestAnimationFrame);
  }
}, [`passage-${how}${column ? '-column' : ''}`, time] as const);

for (const how of ['rise', 'drop'] as const) {
  test(`the desktop menu stays in one place and accepts clicks during a ${how}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto('/#/preview/shop');
    const rank = (await page.locator('.pc-header nav button', { hasText: '랭킹' }).boundingBox())!;
    const header = (await page.locator('.pc-header').boundingBox())!;
    // A moving snapshot can duplicate the header even when its DOM box never moves.
    // Mark the empty left margin and sample a single vertical line through both pictures.
    await page.addStyleTag({ content: '.pc-header { box-shadow: inset 16px 0 black; }' });
    await page.locator('.shop-item', { hasText: '데일리 로또' }).click();
    await expect(page).toHaveURL(/#\/preview\/shop\/lotto$/);
    if (how === 'drop') {
      await expect(page.locator('.lotto')).toBeVisible();
      await expect(page.locator('html')).not.toHaveAttribute('data-passage');
      await page.getByRole('button', { name: '뒤로 가기' }).click();
    }
    expect(await halfway(page, how, how === 'rise' ? 90 : 140, true)).toBeGreaterThan(header.height);
    const image = await page.screenshot({ clip: { x: header.x + 8, y: 0, width: 1, height: 850 } });
    const line = await sharp(image).greyscale().raw().toBuffer();
    expect(line.subarray(0, header.height).every(pixel => pixel === 0)).toBe(true);
    expect.soft(line.indexOf(0, header.height)).toBe(-1);
    await page.mouse.click(rank.x + rank.width / 2, rank.y + rank.height / 2);
    await expect(page).toHaveURL(/#\/preview\/ranking$/);
    await expect(page.locator('.podium')).toBeVisible();
  });
}

test('a press while one screen covers another reaches what is on show under the finger', async ({ page }) => {
  const html = page.locator('html');
  await page.goto('/#/preview/shop');
  await expect(page.locator('.shop-item').first()).toBeVisible();
  const card = (await page.locator('.shop-item').first().boundingBox())!;
  await page.locator('.shop-item', { hasText: '슬롯머신' }).click();
  await expect(page).toHaveURL(/#\/preview\/shop\/slot$/);
  const lift = await halfway(page, 'rise', 90);
  expect(lift).toBeGreaterThan(80);
  // The old screen still shows above the new one, but it is on its way out.
  await page.mouse.click(card.x + 40, lift - 20);
  await expect(html).toHaveAttribute('data-passage', 'rise');
  await expect(page).toHaveURL(/#\/preview\/shop\/slot$/);
  const back = (await page.getByRole('button', { name: '뒤로 가기' }).boundingBox())!;
  const arrow = { x: back.x + back.width / 2, y: back.y + back.height / 2 + lift };
  // A finger that slides away presses nothing; the screen is simply there at once.
  await page.mouse.move(arrow.x, arrow.y);
  await page.mouse.down();
  await expect(html).not.toHaveAttribute('data-passage');
  await page.mouse.move(arrow.x + 40, arrow.y);
  await page.mouse.up();
  await expect(page).toHaveURL(/#\/preview\/shop\/slot$/);
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  // Going down, the old screen uncovers the list from the top.
  const edge = await halfway(page, 'drop', 200);
  expect(edge).toBeGreaterThan(card.y + 20);
  await page.mouse.click(card.x + 40, card.y + 10);
  await expect(page).toHaveURL(/#\/preview\/shop\/lotto$/);
  await halfway(page, 'rise', 90).then(async top => page.mouse.click(arrow.x, back.y + back.height / 2 + top));
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  await expect(page.locator('.shop-item').first()).toBeVisible();
  await expect(html).not.toHaveAttribute('data-passage');
});

test.describe('in a short desktop window that retains the compact column', () => {
  // Under the PC layout's 540px (src/desktop/viewport.ts).
  test.use({ viewport: { width: 1280, height: 520 } });
  /** The moving picture's own cut, and what the picture under it is cut to. */
  const cuts = (page: Page) => page.evaluate(() => {
    const root = document.documentElement, of = (picture: string) => getComputedStyle(root, `::view-transition-${picture}(root)`).clipPath;
    return { old: of('old'), new: of('new'), ground: getComputedStyle(root, '::view-transition-group(root)').backgroundImage };
  });
  const columnOf = (page: Page) => page.locator('.app-shell').evaluate(shell => {
    const { top, right, bottom, left } = shell.getBoundingClientRect();
    return { top, right, bottom, left };
  });
  const settled = (page: Page) => page.evaluate(() => document.getAnimations().forEach(animation => {
    if ((animation as CSSAnimation).animationName?.startsWith('passage-')) animation.finish();
  }));

  test('the window around the app column stands still and only the column moves', async ({ page }) => {
    const html = page.locator('html');
    await page.goto('/#/preview/shop');
    await expect(page.locator('.shop-item').first()).toBeVisible();
    await expect(page.locator('.desktop-brand')).toBeVisible();
    const column = await columnOf(page);
    expect(column.left).toBeGreaterThan(300);
    // Compare the logo and both margins up to the browser's scrollbar.
    // Its thumb changes size when the incoming page has a different height.
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    const frame = async () => [
      await page.screenshot({ clip: { x: 0, y: 0, width: column.left - 40, height: 520 } }),
      await page.screenshot({ clip: { x: column.right + 40, y: 0, width: clientWidth - column.right - 40, height: 520 } }),
    ];
    const still = await frame();
    await page.locator('.shop-item', { hasText: '데일리 로또' }).click();
    await expect(page).toHaveURL(/#\/preview\/shop\/lotto$/);
    const lift = await halfway(page, 'rise', 90, true);
    expect(lift).toBeGreaterThan(80);
    await expect(html).toHaveAttribute('data-passage-column', '');
    const rising = await cuts(page), next = await columnOf(page);
    expect([next.left, next.right]).toEqual([column.left, column.right]);
    // Cut to the column, from its top down to where the column's lower edge stands in the window.
    const [top, right, bottom, left] = rising.new.match(/-?[\d.]+(?=px)/g)!.map(Number);
    expect(rising.new).toMatch(/ round 28px\)$/);
    expect([top, right, left]).toEqual([next.top, next.right, next.left]);
    expect(bottom + lift).toBeCloseTo(next.bottom, 0);
    // Both columns have one shape here: nothing of the old picture is cut away.
    expect(rising.old).toBe('none');
    for (const [index, shot] of (await frame()).entries()) expect(shot.equals(still[index])).toBe(true);
    // The old screen still shows over the new one, up to the column's own top.
    await page.mouse.click(column.left + 60, next.top + lift - 12);
    await expect(html).toHaveAttribute('data-passage', 'rise');
    const back = (await page.getByRole('button', { name: '뒤로 가기' }).boundingBox())!;
    await page.mouse.click(back.x + back.width / 2, back.y + back.height / 2 + lift);
    await expect(page).toHaveURL(/#\/preview\/shop$/);
    await expect(page.locator('.shop-item').first()).toBeVisible();
    await expect(html).not.toHaveAttribute('data-passage');

    await page.locator('.shop-item', { hasText: '데일리 로또' }).click();
    await expect(page.locator('.lotto')).toBeVisible();
    await expect(html).not.toHaveAttribute('data-passage');
    expect(await html.evaluate(root => root.style.cssText)).not.toContain('--passage');
    const shown = await columnOf(page);
    await page.getByRole('button', { name: '뒤로 가기' }).click();
    const fall = await halfway(page, 'drop', 200, true);
    expect(fall).toBeGreaterThan(80);
    const falling = await cuts(page);
    const [, , edge] = falling.old.match(/-?[\d.]+(?=px)/g)!.map(Number);
    // Going down, it leaves behind the column's lower edge.
    expect(edge + fall).toBeCloseTo(shown.bottom, 0);
    for (const [index, shot] of (await frame()).entries()) expect(shot.equals(still[index])).toBe(true);
    await settled(page);
    await expect(html).not.toHaveAttribute('data-passage-column');
  });

  test('a scrolled page gives its place to the new column at once', async ({ page }) => {
    await page.goto('/#/preview');
    await expect(page.locator('.home-body')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 300));
    expect((await columnOf(page)).top).toBeLessThan(0);
    await page.evaluate(() => { location.hash = '#/preview/attendance'; });
    await halfway(page, 'rise', 90, true);
    const next = await columnOf(page), rising = await cuts(page);
    expect(next.top).toBe(32);
    // The old picture keeps the window away from the column and what the new column holds; the frame is drawn behind.
    expect(rising.old).toContain(`M ${next.left - 32} `);
    expect(rising.old).toContain(`M ${next.left + 28} ${next.top} H`);
    expect(rising.ground).toContain('data:image/svg+xml');
    await settled(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-passage');
    // Back down, the page comes back at its place; the old column goes whole.
    await page.goBack();
    await halfway(page, 'drop', 120, true);
    expect((await cuts(page)).new).toBe('none');
    await settled(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-passage');
    expect(await page.evaluate(() => scrollY)).toBe(300);
  });
});

test('after the draw the lotto opens its numbers over the risen screen, and the way back works once they close', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-15T09:00:00Z'));
  await page.goto('/#/preview/shop');
  await page.locator('.shop-item', { hasText: '데일리 로또' }).click();
  const draw = page.getByRole('dialog', { name: '데일리 로또 당첨 번호' });
  await expect(draw).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-passage');
  await draw.getByRole('button', { name: /건너뛰기|확인/ }).click();
  await expect(draw).toHaveCount(0);
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  await expect(page.locator('.shop-item').first()).toBeVisible();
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
  await page.locator('.shop-item', { hasText: '데일리 로또' }).click();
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
