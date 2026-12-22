import type { Page } from '@playwright/test';

/** Where the walker's feet are, in percent of the room. */
export const walker = (page: Page) => page.locator('.eg-courier').evaluate(node => {
  const hero = node.getBoundingClientRect(), room = node.parentElement!.getBoundingClientRect();
  return { x: (hero.x + hero.width / 2 - room.x) / room.width * 100, y: (hero.y + hero.height * .98 - room.y) / room.height * 100 };
});

export async function travel(page: Page, x: number, y: number, touch: boolean) {
  const hero = page.locator('.eg-courier');
  // A key pressed while the room's picture is still arriving would be lost.
  await hero.waitFor();
  await page.locator('.eg-loading').waitFor({ state: 'detached' });
  for (const axis of ['x', 'y'] as const) {
    const target = axis === 'x' ? x : y;
    const value = (await walker(page))[axis];
    if (Math.abs(value - target) < 3) continue;
    const sign = Math.sign(target - value);
    const key = axis === 'x' ? sign > 0 ? 'd' : 'a' : sign > 0 ? 's' : 'w';
    if (touch) {
      const rect = (await page.locator('.eg-stick').boundingBox())!;
      const a = rect.x + rect.width / 2, b = rect.y + rect.height / 2;
      await page.mouse.move(a, b); await page.mouse.down();
      await page.mouse.move(a + (axis === 'x' ? sign * 50 : 0), b + (axis === 'y' ? sign * 50 : 0));
    } else await page.keyboard.down(key);
    await page.waitForFunction(({ axis, target, sign }) => {
      const node = document.querySelector('.eg-courier')!;
      const hero = node.getBoundingClientRect(), room = node.parentElement!.getBoundingClientRect();
      const at = axis === 'x' ? (hero.x + hero.width / 2 - room.x) / room.width : (hero.y + hero.height * .98 - room.y) / room.height;
      return (at * 100 - target) * sign >= -1;
    }, { axis, target, sign }, { timeout: 5000 });
    if (touch) await page.mouse.up(); else await page.keyboard.up(key);
  }
}
