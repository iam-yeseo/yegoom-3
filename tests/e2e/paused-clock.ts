import { expect, type Locator, type Page } from '@playwright/test';

/** React may schedule the reveal of a downloaded route on the browser clock. */
export async function revealPausedScreen(page: Page, ready: Locator) {
  await expect.poll(async () => {
    if (!await ready.isVisible()) await page.clock.runFor(50);
    return ready.isVisible();
  }, { intervals: [25] }).toBe(true);
}
