import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  // Keep the demo clear of the real hour boundary, even on slow runners.
  await page.clock.setFixedTime(new Date('2026-12-14T02:15:22Z'));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/games');
  await page.locator('.game-row', { hasText: '금고 털기' }).click();
  await expect(page.locator('.vault-time')).toHaveText('44:38 남음');
  await expect(page.locator('.vault-stage img')).toHaveJSProperty('complete', true);
  expect(await page.locator('.vault-stage img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThanOrEqual(880);
});

test('preview: looking, an explicit zero, cancellation, immutable choice, reports and titles', async ({ page }) => {
  const dialog = page.getByRole('dialog', { name: '금액 확정' });
  await expect(button(page, '금액을 골라 주세요')).toBeDisabled();
  await button(page, '냄새만 맡기').click();
  await expect(page.locator('#vault-hint')).toContainText('정산할 때 가진 골드의 10%');
  await button(page, '0G 챙기기').click();
  await expect(dialog).toContainText('정산할 때 가진 골드의 10%');
  await dialog.getByText('다시 고르기').click();
  await expect(page.locator('.vault-form')).toBeVisible();
  await button(page, '0G 챙기기').click();
  await dialog.getByText('확정하기').click();
  await expect(page.locator('.vault-sealed')).toContainText('돈 냄새');
  await button(page, '뒤로 가기').click();
  const tile = page.locator('.game-row', { hasText: '금고 털기' });
  await expect(tile).toContainText('참여 완료');
  await tile.click();
  await expect(page.locator('.vault-form')).toHaveCount(0);
  await button(page, '미리보기 · 지금 마감하기').click();
  await expect(page.locator('.vault-secret').first()).toBeVisible();
  await button(page, '건너뛰기').click();
  await expect(page.locator('.vault-entries .is-mine')).toContainText('획득 0G');
  await expect(page.locator('.vault-failure-fine')).toHaveCount(0);
  await button(page, '확인').click();
  await expect(page.locator('.vault-page .gold')).toContainText('12,480');
  await button(page, /^내 기록/).click();
  await expect(page.locator('.vault-titles li.is-earned')).toContainText('통한의 1G');
  await expect(page.locator('.vault-record')).toContainText('냄새만 맡은 횟수1회');
});

test('preview: a group failure costs 10% once, separately from the next overbid fine on a narrow viewport', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  const wallet = page.locator('.vault-page .gold');
  const penalty = page.locator('.vault-entries .is-mine .vault-failure-fine');
  const confirmation = page.getByRole('dialog', { name: '금액 확정' });
  for (const text of ['-1', '4.5', '1234567890', '1,1']) {
    await page.locator('#vault-input').fill(text);
    await expect(page.locator('.bottom-bar .primary-button')).toBeDisabled();
  }
  await button(page, '전부 가져가기').click();
  await expect(page.locator('.vault-last')).toContainText('3번째 이월');
  await expect(page.locator('#vault-hint')).toContainText('정산할 때 가진 골드의 10%');
  await button(page, '28,750G 챙기기').click();
  await expect(confirmation).toContainText('정산할 때 가진 골드의 10%');
  await button(page, '확정하기').click();
  await expect(wallet).toContainText('12,480');
  await button(page, '미리보기 · 지금 마감하기').click();
  await expect(page.locator('.vault-report')).toContainText('금고 털기 실패!');
  await expect(page.locator('.vault-report .vault-secret')).toHaveCount(0);
  await expect(penalty).toHaveText('실패 벌금 −1,248G');
  await expect(page.locator('.vault-entries li:not(.is-mine) .vault-failure-fine')).toHaveCount(0);
  expect(await page.locator('.vault-report').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator('.vault-carry')).toContainText('0G');
  await expect(page.locator('.vault-expired')).toContainText('28,750G');
  await button(page, '확인').click();
  await expect(wallet).toContainText('11,232');
  await button(page, '최근 사건 보고서 보기').click();
  await expect(penalty).toHaveText('실패 벌금 −1,248G');
  await button(page, '확인').click();
  await expect(wallet).toContainText('11,232');
  await expect(page.locator('.vault-stage')).toContainText('28,750G는 사라졌어요');
  await button(page, '미리보기 · 다음 금고 열기').click();
  await expect(page.locator('.vault-breakdown')).toContainText('이월 0G');
  await page.locator('#vault-input').fill('999999');
  await expect(page.locator('.bottom-bar')).toContainText('벌금 500G');
  await expect(page.locator('#vault-hint')).toContainText('정산할 때 가진 골드의 10%');
  await button(page, '999,999G 챙기기').click();
  await expect(confirmation).toContainText('정산할 때 가진 골드의 10%');
  await button(page, '벌금 내고 확정').click();
  await expect(page.locator('.vault-sealed')).toContainText('체포');
  await expect(wallet).toContainText('10,732');
  await button(page, '미리보기 · 지금 마감하기').click();
  await expect(page.locator('.vault-entries .is-mine')).toContainText('체포 −500G');
  await expect(penalty).toHaveCount(0);
  expect(await page.locator('.vault-report').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, '확인').click();
  await expect(wallet).toContainText('10,732');
  await button(page, /^내 기록/).click();
  await expect(page.locator('.vault-record > div', { hasText: '총 벌금' })).toContainText('1,748G');
  await expect(page.locator('.vault-record > div', { hasText: '순수익' })).toContainText('-1,748G');
});

test('the amount being typed stays clear of the bar when the fine makes it taller', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const input = page.locator('#vault-input'), problem = page.locator('#vault-problem');
  /** From the outline of the field to the bar, once the page has come to rest. */
  const gap = async () => {
    let before = NaN;
    await expect.poll(async () => {
      const now = await page.evaluate(() => document.querySelector('body > .bottom-bar')!.getBoundingClientRect().top - document.querySelector('.vault-input')!.getBoundingClientRect().bottom);
      const still = now === before; before = now; return still;
    }).toBe(true);
    return before;
  };
  for (const [width, height] of [[320, 640], [360, 640], [390, 664]] as const) {
    const size = `${width}×${height}`;
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await input.click();
    for (const digit of '50000') {
      await page.keyboard.type(digit);
      expect(await gap(), `${size}: ${await input.inputValue()}`).toBeGreaterThanOrEqual(8);
    }
    await expect(problem).toContainText('벌금 500G');
    await expect(problem).toBeInViewport({ ratio: 1 });
    await expect(button(page, '50,000G 챙기기')).toBeInViewport({ ratio: 1 });
    // The next key changes no height, so it moves nothing.
    const at = await page.evaluate(() => scrollY);
    await page.keyboard.type('0');
    await gap();
    expect(await page.evaluate(() => scrollY)).toBe(at);
    for (const text of ['100', '50000', '-1', '100', '99999999999']) {
      await input.fill(text);
      expect(await gap(), `${size}: ${text}`).toBeGreaterThanOrEqual(8);
    }
    await button(page, '지우기').click();
    await expect(problem).toHaveCount(0);
    // A button types too: all of it, and a little more than there is.
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); scrollTo(0, 0); });
    await button(page, '전부 가져가기').click();
    await button(page, '+100').click();
    await expect(problem).toBeVisible();
    expect(await gap(), `${size}: +100`).toBeGreaterThanOrEqual(8);
    await button(page, '지우기').click();
  }
});

test('a short laptop shows the vault and the overbid warning alongside each other', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await expect(page.locator('.vault-form .pc-game-actions')).toBeVisible();
  await page.locator('#vault-input').fill('99999');
  const vault = (await page.locator('.vault-stage').boundingBox())!;
  const form = (await page.locator('.vault-form').boundingBox())!;
  expect(vault.x + vault.width).toBeLessThan(form.x);
  expect(vault.y).toBeCloseTo(form.y, 0);
  await expect(page.locator('#vault-problem')).toContainText('벌금');
  await expect(page.locator('.vault-form')).toBeInViewport({ ratio: 1 });
  await expect(button(page, '99,999G 챙기기')).toBeEnabled();
});
