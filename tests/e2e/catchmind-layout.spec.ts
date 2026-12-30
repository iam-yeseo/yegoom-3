import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

async function draft(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-24T03:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('yegoom3:launch-gift-seen', '1'));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/catchmind');
  await page.getByLabel('캐치마인드 정답', { exact: true }).fill('선인장');
  await button(page, '정답').click();
  await button(page, '다음 그림 그리기').click();
  await expect(page.getByLabel('그림 그리는 캔버스')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
/** Every control of the canvas, and whether a finger on its middle or its corners would reach it. */
const reach = (page: Page) => page.evaluate(() => {
  const bar = document.querySelector('.bottom-bar[aria-label="그림 올리기"]')!.getBoundingClientRect().top;
  const canvas = document.querySelector<HTMLElement>('.drawing-layers > canvas')!, controls = [...document.querySelectorAll<HTMLElement>('.drawing-tools button')];
  const missed = [canvas, ...controls].flatMap(node => {
    const { left, right, top, bottom, width, height } = node.getBoundingClientRect(), inset = 8;
    const hits = [[left + width / 2, top + height / 2], [left + inset, top + inset], [right - inset, top + inset], [left + inset, bottom - inset], [right - inset, bottom - inset]]
      .filter(([x, y]) => !node.contains(document.elementFromPoint(x!, y!)));
    return hits.length ? [`${node.getAttribute('aria-label') ?? node.textContent}: ${hits.length}`] : [];
  });
  const side = canvas.getBoundingClientRect(), tools = document.querySelector('.drawing-tools')!.getBoundingClientRect();
  return { missed, beside: side.right <= tools.left, skew: Math.abs(side.width - side.height), side: side.width, room: bar - tools.bottom,
    small: controls.filter(node => node.offsetWidth < 44 || node.offsetHeight < 44).length, wide: document.documentElement.scrollWidth - innerWidth, scroll: scrollY };
});
const ink = (page: Page, x: number, y: number) => page.locator('.drawing-layers > canvas').first()
  .evaluate((node, [x, y]) => Array.from((node as HTMLCanvasElement).getContext('2d')!.getImageData(x!, y!, 1, 1).data).slice(0, 3), [x, y]);
const PAPER = [255, 253, 248], PEN = [94, 106, 138];

for (const [width, height] of [[320, 568], [320, 640], [390, 700], [390, 844], [1024, 640], [1280, 850]] as const) {
  test(`once the answer is written, the whole canvas and every tool are in reach at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await draft(page);
    const input = page.getByLabel('친구들이 맞힐 정답', { exact: true });
    await input.fill('고양이');
    await input.press('Enter');
    await expect(input).toHaveCount(0);
    await expect(page.locator('.cm-word')).toContainText('고양이');
    await expect(button(page, '정답 바꾸기')).toBeFocused();
    const look = await reach(page);
    expect(look).toMatchObject({ missed: [], small: 0, scroll: 0, beside: width >= 1024 });
    expect(look.skew).toBeLessThanOrEqual(0.1);
    expect(look.room).toBeGreaterThanOrEqual(8);
    expect(look.wide).toBeLessThanOrEqual(0);
    expect(look.side).toBeGreaterThanOrEqual(width >= 1024 ? 380 : height === 844 ? 320 : height === 700 ? 300 : height === 640 ? 240 : 160);

    // Corner to corner, on the picture's own 680 pixels.
    const canvas = page.getByLabel('그림 그리는 캔버스'), box = (await canvas.boundingBox())!, side = await canvas.evaluate(node => (node as HTMLCanvasElement).width);
    await page.mouse.move(box.x + 6, box.y + 6);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 20, box.y + box.height + 20, { steps: 12 });
    await page.mouse.up();
    const scale = side / box.width;
    await expect.poll(() => ink(page, Math.round(6 * scale), Math.round(6 * scale))).toEqual(PEN);
    expect(await ink(page, side / 2, side / 2)).toEqual(PEN);
    expect(await ink(page, side - 2, side - 2)).toEqual(PEN);
    await button(page, '한 획 되돌리기').click();
    await expect.poll(() => ink(page, side / 2, side / 2)).toEqual(PAPER);
    await button(page, '색상 고르기').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(button(page, '그림 올리기')).toBeEnabled();
    await button(page, '전체 지우기').click();
    await expect(button(page, '그림 올리기')).toBeDisabled();
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await button(page, '그림 올리기').click();
    await expect(canvas).toHaveCount(0);
  });
}

test('the answer folds after the press that leaves it, and opens again with the drawing untouched', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await draft(page);
  const input = page.getByLabel('친구들이 맞힐 정답', { exact: true }), canvas = page.getByLabel('그림 그리는 캔버스');
  // Nothing written: the card stays, and the button says what is missing.
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + 40);
  await expect(page.locator('.drawing-blocked')).toHaveText('정답을 적어 주세요.');
  await expect(input).toBeVisible();
  await input.fill('강아지');
  await button(page, '다른 제시어').click();
  await expect(input).toHaveValue('강아지');
  await page.waitForTimeout(500);
  await expect(input).toBeVisible();
  // A tool gets its whole press although the page moves under it.
  await button(page, '지우개').click();
  await expect(button(page, '지우개')).toHaveAttribute('aria-pressed', 'true');
  await expect(input).toHaveCount(0);
  await button(page, '정답 바꾸기').click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('강아지');
  await expect(button(page, '한 획 되돌리기')).toBeEnabled();
  // A stroke ends where the pointer let go, not where the canvas went.
  await button(page, '펜').click();
  await button(page, '정답 바꾸기').click();
  const from = (await canvas.boundingBox())!, side = await canvas.evaluate(node => (node as HTMLCanvasElement).width);
  await page.mouse.move(from.x + 20, from.y + 60);
  await page.mouse.down();
  await page.mouse.move(from.x + 180, from.y + 60, { steps: 10 });
  await page.waitForTimeout(450);
  await expect(input).toBeVisible();
  await page.mouse.up();
  await expect(input).toHaveCount(0);
  await expect.poll(() => ink(page, Math.round(170 / from.width * side), Math.round(60 / from.height * side))).toEqual(PEN);
  // A suggestion is written with one press.
  await button(page, '정답 바꾸기').click();
  const suggestion = page.locator('.cm-suggestion-word'), word = await suggestion.innerText();
  await suggestion.click();
  await expect(page.locator('.cm-word.is-set strong')).toHaveText(word);
});

test('on desktop the answer sits beside the drawing and the gallery has five columns', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.clock.setFixedTime(new Date('2026-12-24T03:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('yegoom3:launch-gift-seen', '1'));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/catchmind');
  const answer = page.getByLabel('캐치마인드 정답', { exact: true });
  await expect(answer).toBeInViewport({ ratio: 1 });
  const picture = (await page.locator('.pg-picture').boundingBox())!;
  expect((await answer.boundingBox())!.x).toBeGreaterThan(picture.x + picture.width);
  await page.getByRole('link', { name: '갤러리 보기' }).click();
  const tiles = page.locator('.cm-gallery-tile');
  await expect(tiles).toHaveCount(9);
  const firstRow = () => tiles.evaluateAll(items => items.filter(item => item.getBoundingClientRect().top === items[0].getBoundingClientRect().top).length);
  expect(await firstRow()).toBe(5);
  await button(page, '그림 더 펼치기').click();
  await expect(tiles).toHaveCount(12);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(firstRow).toBe(3);
  await expect(tiles).toHaveCount(12);
});
