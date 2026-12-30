import { expect, test, type Page } from '@playwright/test';
import { openEditor } from './profile-steps';

// Small things that were cut, covered or hard to press.
test.use({ serviceWorkers: 'block' });
const SIZES = [[320, 640], [390, 844], [1280, 850]] as const;
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('yegoom3:launch-gift-seen', '1'));
  await page.route('**/api/**', route => route.abort());
});
const text = (page: Page, size: 'small' | 'normal' | 'large') => page.addInitScript(size => localStorage.setItem('yegoom3:font-size', size), size);

for (const size of ['small', 'normal', 'large'] as const) test(`the photo buttons take a thumb at ${size} text`, async ({ page }) => {
  await text(page, size);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/preview/profile');
  const sheet = await openEditor(page);
  const boxes = await sheet.locator('.profile-photo-controls button, .profile-nickname-row button').evaluateAll(nodes => nodes.map(node => {
    const { left, right, top, bottom } = node.getBoundingClientRect(); return { left, right, top, bottom };
  }));
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  for (const [i, box] of boxes.entries()) {
    expect(box.bottom - box.top).toBeGreaterThanOrEqual(44);
    for (const other of boxes.slice(i + 1)) expect(box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top).toBe(true);
  }
});

for (const [width, height] of SIZES) for (const size of ['small', 'large'] as const) test(`a name of ten letters is whole under its character at ${width}px, ${size} text`, async ({ page }) => {
  await text(page, size);
  await page.setViewportSize({ width, height });
  await page.goto('/#/preview/profile');
  const owner = page.locator('.character-grid .owner').first();
  await expect(owner).toBeVisible();
  for (const name of ['가나다라마바사아자차', 'WWWWWWWWWW', 'MoruMoru12']) {
    const look = await owner.evaluate(async (node, name) => {
      node.textContent = name;
      await document.fonts.ready;
      const range = document.createRange(); range.selectNodeContents(node);
      const words = range.getBoundingClientRect(), box = node.getBoundingClientRect(), face = node.parentElement!.querySelector('.face')!.getBoundingClientRect(), cell = node.parentElement!.getBoundingClientRect();
      const style = getComputedStyle(node);
      return { size: parseFloat(style.fontSize), lines: Math.round(box.height / parseFloat(style.lineHeight)), inside: words.left >= cell.left - .5 && words.right <= cell.right + .5,
        below: words.top >= face.bottom, overflow: style.textOverflow, wide: document.documentElement.scrollWidth <= innerWidth };
    }, name);
    expect(look, name).toMatchObject({ inside: true, below: true, wide: true });
    expect(look.size).toBeGreaterThanOrEqual(12);
    expect(look.lines, name).toBeLessThanOrEqual(2);
  }
});

test('the light on a nickname tag passes under the letters, and stands still when asked to', async ({ page }) => {
  await page.goto('/#/preview/shop/tag');
  await expect(page.locator('.page').first()).toBeVisible();
  const looks = () => page.evaluate(() => ['nick-tag--s', 'nick-tag--a'].map(grade => {
    const tag = document.createElement('span');
    tag.className = `nick-tag ${grade}`; tag.textContent = '별명'; document.querySelector('.page')!.appendChild(tag);
    const light = getComputedStyle(tag, '::after'), look = [getComputedStyle(tag).isolation, light.zIndex, light.animationName];
    tag.remove(); return look;
  }));
  expect(await looks()).toEqual([['isolate', '-1', 'none'], ['isolate', '-1', 'none']]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await looks()).toEqual([['isolate', '-1', 'nick-sheen'], ['isolate', '-1', 'nick-sheen']]);
});

for (const [width, height] of SIZES) test(`free throw at ${width}x${height}: nothing lies on the ball, and it stays whole while it is pulled`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto('/#/preview/play/freethrow');
  await page.getByRole('button', { name: /연습/ }).first().click();
  const canvas = page.locator('.freethrow-court canvas'), status = page.locator('.freethrow-status');
  await expect(status).toContainText('공을 잡고 아래로 살짝 당긴 뒤');
  await expect(page.locator('.freethrow-court')).not.toContainText(/슉|당겼다가/);
  const box = (await canvas.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height * 500 / 560;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [x, y])).toBe('CANVAS');
  await expect(status).toBeInViewport({ ratio: 1 });
  const hint = (await status.boundingBox())!;
  if (width >= 1024 && height >= 640) {
    expect(hint.x).toBeGreaterThanOrEqual(box.x + box.width);
    expect(hint.y).toBeGreaterThanOrEqual(box.y);
    expect(hint.y + hint.height).toBeLessThanOrEqual(box.y + box.height);
  } else {
    expect(hint.y).toBeGreaterThanOrEqual(box.y + box.height);
  }
  /** The lowest row the ball's orange reaches, as a share of the court. The floor under it is paler. */
  const lowest = () => canvas.evaluate(node => {
    const { width, height } = node as HTMLCanvasElement, { data } = (node as HTMLCanvasElement).getContext('2d')!.getImageData(Math.floor(width / 2) - 12, 0, 24, height);
    for (let row = height - 1; row > height / 2; row--) for (let col = 0; col < 24; col++) {
      const at = (row * 24 + col) * 4;
      if (data[at]! > 150 && data[at]! - data[at + 2]! > 110) return (row + 1) / height * 560;
    }
    return 0;
  });
  await expect.poll(lowest).toBeGreaterThan(530);
  const resting = await lowest();
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x, y + box.height * .15, { steps: 6 });
  await expect.poll(lowest).toBeGreaterThan(resting);
  expect(await lowest()).toBeLessThanOrEqual(553);
  // Let go without a flick: it comes back to where it was.
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect.poll(lowest).toBeCloseTo(resting, 0);
});

for (const [width, height] of SIZES) test(`claw at ${width}x${height}: it starts over the exit and says which way to go`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto('/#/preview/play/claw');
  await expect(page.locator('.claw-glass')).not.toContainText('PRIZE');
  await page.getByRole('button', { name: '뽑기 시작' }).click();
  await expect(page.locator('.claw-status')).toHaveText('10초 안에 오른쪽으로 옮겨 친구를 골라요!');
  expect(await page.locator('.claw-status').evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); return range.getClientRects().length; })).toBe(1);
  await page.getByRole('button', { name: /집게 내리기/ }).click();
  await expect(page.getByRole('dialog', { name: '여기는 배출구 위예요!' })).toContainText('인형 위까지 옮긴 다음', { timeout: 20_000 });
  await expect(page.getByRole('dialog')).not.toContainText('옆 인형');
});
