import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const tap = (p: Page, name: string) => button(p, name).tap();
const ready = async (p: Page) => expect(button(p, '꾸미기')).toBeVisible();

function latch() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}
async function preview(p: Page) {
  await p.route('**/api/**', route => route.abort());
  await p.goto('/#/preview/myroom');
  await ready(p);
}

test('a pending resize and a wallpaper change are both saved, even after closing the picker', async ({ page }) => {
  await preview(page);
  const network = latch();
  await page.route('**/myroom/floor-wood-12*', async route => { await network.wait; await route.continue(); });
  for (const name of ['꾸미기', '방', '크기']) await tap(page, name);
  await page.locator('.mr-sizes button').last().tap();
  await expect(page.locator('.mr-expand')).toBeDisabled();
  await tap(page, '벽지');
  await page.locator('[data-paper=sky]').tap();
  await tap(page, '고르기 닫기');
  await expect(button(page, '완료')).toBeDisabled();
  network.release();
  await tap(page, '완료');
  await ready(page);
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-room-stage]')).toHaveAttribute('data-size', '12');
  await expect(page.locator('.mr-room[src*="/walls-"]')).toHaveAttribute('src', /walls-sky-12/);
});

test('comparing sizes preserves outer furniture across a wallpaper change in the picker', async ({ page }) => {
  await page.addInitScript(() => {
    // The plant stands on the far corner tile (11, 11).
    localStorage.setItem('yegoom:myroom:preview:1', JSON.stringify({ size: 12, plant: { x: 625, y: 1419, turn: 0 } }));
  });
  await preview(page);
  const plant = page.locator('img[data-piece=plant]');
  await expect(plant).toHaveCount(1);
  for (const name of ['꾸미기', '방', '크기']) await tap(page, name);
  await page.locator('.mr-sizes button').first().tap();
  await expect(plant).toHaveCount(0);
  await tap(page, '벽지');
  await page.locator('[data-paper=sky]').tap();
  const wall = page.locator('.mr-room[src*="/walls-"]');
  await expect(wall).toHaveAttribute('src', /walls-sky-8/);
  await tap(page, '크기');
  await page.locator('.mr-sizes button').nth(1).tap();
  await expect(wall).toHaveAttribute('src', /walls-sky-9/);
  await tap(page, '실행 취소');
  await expect(wall).toHaveAttribute('src', /walls-sky-8/);
  await page.locator('.mr-sizes button').last().tap();
  await expect(wall).toHaveAttribute('src', /walls-sky-12/);
  await expect(plant).toHaveCount(1);
  await expect(page.locator('[data-shadow=plant]')).toHaveAttribute('data-y', '1419');
});

test('the lab message, directions, balance and size controls fit on small screens', async ({ page }) => {
  await preview(page);
  const screens = [[320, 568], [568, 320], [667, 280], [874, 292]] as const;
  async function check(parts: string[]) {
    const boxes = await Promise.all(parts.map(part => page.locator(part).boundingBox()));
    for (const [i, a] of boxes.entries()) {
      if (!a) throw new Error('Missing ' + parts[i]);
      expect(a.y, parts[i]).toBeGreaterThanOrEqual(0);
      expect(a.y + a.height, parts[i]).toBeLessThanOrEqual(page.viewportSize()!.height);
      for (let j = 0; j < i; j++) {
        const b = boxes[j]!;
        const x = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const y = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(Math.min(x, y), parts[i] + ' over ' + parts[j]).toBeLessThanOrEqual(0);
      }
    }
  }
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    await check(['.mr-top h1', '.mr-gold', '.mr-stick', '.mr-zoom', '.mr-lab', '.mr-button']);
  }
  for (const name of ['꾸미기', '방', '크기']) await tap(page, name);
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    await check(['.mr-top h1', '.mr-history', '.mr-dress header', '.mr-sizes', '.mr-dress > p', '.mr-expand']);
  }
});

test('a late resize cancels a held piece before its drag can land on a different grid', async ({ page }) => {
  await preview(page);
  const network = latch();
  await page.route('**/myroom/floor-wood-12*', async route => { await network.wait; await route.continue(); });
  for (const name of ['꾸미기', '방', '크기']) await tap(page, name);
  await page.locator('.mr-sizes button').last().tap();
  await tap(page, '고르기 닫기');
  const sofa = page.locator('img[data-piece=sofa]'), shadow = page.locator('[data-shadow=sofa]');
  const before = await shadow.getAttribute('data-x');
  const box = (await sofa.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 140, y - 24, { steps: 8 });
  await expect(sofa).toHaveAttribute('data-valid', 'false');
  network.release();
  await expect(page.locator('[data-room-stage]')).toHaveAttribute('data-size', '12');
  await page.mouse.up();
  await expect(shadow).toHaveAttribute('data-x', before!);
  await expect(button(page, '완료')).toBeEnabled();
});
