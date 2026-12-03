import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  // An evening preview always includes a published draw, with no real purchases.
  await page.clock.setFixedTime(new Date('2026-12-03T10:00:00Z'));
});

async function choosePuppy(page: Page) {
  await page.goto('/#/preview/profile');
  const picker = page.getByRole('region', { name: '상점 캐릭터', exact: true });
  const puppy = picker.getByRole('button', { name: '졸린 강아지', exact: true });
  await puppy.click();
  await expect(puppy).toHaveAttribute('aria-pressed', 'true');
  await expect(picker).toHaveAttribute('aria-busy', 'false');
  return puppy;
}

async function confirmPurchase(page: Page) {
  const sheet = page.getByRole('dialog', { name: '구매 확인', exact: true });
  await sheet.getByRole('button', { name: /^(구매하기|뽑기)$/ }).click();
  await expect(sheet).toHaveCount(0);
}

async function expectPuppyMotion(scope: Locator, game: string) {
  const art = scope.locator('.game-motion');
  const poster = art.locator('img');
  await expect(poster).toHaveAttribute('src', `/motions/stills/${game}-puppy.svg`);
  await art.scrollIntoViewIfNeeded();
  await expect(art.locator('svg')).toBeVisible();
  await expect(art.locator('svg path').first()).toBeAttached();
}

test('the mobile draw can switch between the poster and the animated SVG', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await choosePuppy(page);
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/motions/lotto-puppy.json') requests.push(request.url());
  });
  await page.goto('/#/preview/shop/lotto');
  const dialog = page.getByRole('dialog', { name: '데일리 로또 당첨 번호' });
  const art = dialog.locator('.game-motion');
  const poster = art.locator('img');
  await expect(dialog.getByRole('button', { name: '확인' })).toBeVisible();
  await expect.poll(() => poster.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(poster).toHaveCSS('opacity', '1');
  await expect(art.locator('svg')).toHaveCount(0);
  expect(requests).toEqual([]);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(art.locator('svg')).toBeVisible();
  await expect(art.locator('svg path').first()).toBeAttached();
  await expect(poster).toHaveCSS('opacity', '0');
  expect(requests).toHaveLength(1);
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(844);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(art.locator('svg')).toHaveCount(0);
  await expect(poster).toHaveCSS('opacity', '1');
  await dialog.getByRole('button', { name: '확인' }).click();
  await expect(dialog).toHaveCount(0);
});

test('a failed animation request still lets the player read and close the result', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await choosePuppy(page);
  await page.route('**/motions/lotto-puppy.json', route => route.fulfill({ status: 404, body: '' }));
  const failed = page.waitForResponse(response => new URL(response.url()).pathname === '/motions/lotto-puppy.json');
  await page.goto('/#/preview/shop/lotto');
  expect((await failed).status()).toBe(404);
  const dialog = page.getByRole('dialog', { name: '데일리 로또 당첨 번호' });
  const art = dialog.locator('.game-motion');
  await expect(art.locator('img')).toHaveCSS('opacity', '1');
  await expect(art.locator('svg')).toHaveCount(0);
  await expect(dialog.getByRole('status')).toBeVisible({ timeout: 10000 });
  await expect(dialog.getByRole('status')).toHaveText(/\S/);
  await dialog.getByRole('button', { name: '확인' }).click();
  await expect(dialog).toHaveCount(0);
});

test('the saved mascot performs each shop action after a profile reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const puppy = await choosePuppy(page);
  await page.reload();
  await expect(puppy).toHaveAttribute('aria-pressed', 'true');
  const requests: string[] = [];
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith('/motions/') && pathname.endsWith('.json')) requests.push(pathname);
  });

  await page.goto('/#/preview/shop/lotto');
  const draw = page.getByRole('dialog', { name: '데일리 로또 당첨 번호' });
  await expectPuppyMotion(draw, 'lotto');
  await draw.getByRole('button', { name: /^(건너뛰기|확인)$/ }).click();

  await page.goto('/#/preview/shop/speetto');
  await page.getByRole('button', { name: /^이용권으로 사기/ }).click();
  await confirmPurchase(page);
  await page.getByRole('button', { name: '한 번에 긁기', exact: true }).click();
  const ticket = page.getByRole('dialog', { name: '스피또 결과' });
  await expectPuppyMotion(ticket, 'speetto');
  await ticket.getByRole('button', { name: '확인', exact: true }).click();

  await page.goto('/#/preview/shop/slot');
  await page.getByRole('button', { name: /^돌리기 · 이용권/ }).click();
  await expectPuppyMotion(page.locator('.slot-machine'), 'slot');

  await page.goto('/#/preview/shop/tag');
  await page.getByRole('button', { name: /^뽑기 · 뽑기권/ }).click();
  await confirmPurchase(page);
  const tag = page.getByRole('dialog', { name: '새 별명 태그를 뽑았어요' });
  await expectPuppyMotion(tag, 'nickname-tag');
  await tag.getByRole('button', { name: '보관하기', exact: true }).click();

  await page.goto('/#/preview/play/kuji');
  await page.getByRole('group', { name: '쿠지판 100장' }).getByRole('button', { disabled: false }).first().click();
  await page.getByRole('button', { name: /^1장 뽑기/ }).click();
  const kuji = page.getByRole('dialog', { name: '뽑은 쿠지', exact: true });
  await expectPuppyMotion(kuji, 'kuji-ticket');
  expect([...new Set(requests)]).toEqual([
    '/motions/lotto-puppy.json',
    '/motions/speetto-puppy.json',
    '/motions/slot-puppy.json',
    '/motions/nickname-tag-puppy.json',
    '/motions/kuji-ticket-puppy.json',
  ]);
});
