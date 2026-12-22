import type { Page } from '@playwright/test';

export async function travel(page: Page, x: number, y: number, touch: boolean) {
  const hero = page.locator('.eg-courier');
  // A key pressed while the room's picture is still arriving would be lost.
  await hero.waitFor();
  await page.locator('.eg-loading').waitFor({ state: 'detached' });
  for (const axis of ['left', 'top'] as const) {
    const target = axis === 'left' ? x : y;
    const value = await hero.evaluate((node, axis) => parseFloat((node as HTMLElement).style[axis]), axis);
    if (Math.abs(value - target) < 3) continue;
    const sign = Math.sign(target - value);
    const key = axis === 'left' ? sign > 0 ? 'd' : 'a' : sign > 0 ? 's' : 'w';
    if (touch) {
      const rect = (await page.locator('.eg-stick').boundingBox())!;
      const a = rect.x + rect.width / 2, b = rect.y + rect.height / 2;
      await page.mouse.move(a, b); await page.mouse.down();
      await page.mouse.move(a + (axis === 'left' ? sign * 50 : 0), b + (axis === 'top' ? sign * 50 : 0));
    } else await page.keyboard.down(key);
    await page.waitForFunction(({ axis, target, sign }) =>
      (parseFloat(document.querySelector<HTMLElement>('.eg-courier')!.style[axis]) - target) * sign >= -1,
    { axis, target, sign }, { timeout: 5000 });
    if (touch) await page.mouse.up(); else await page.keyboard.up(key);
  }
}
