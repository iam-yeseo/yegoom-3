import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

const shelf = (page: Page) => page.getByRole('button', { name: '인형 진열장 보기' });
const collection = (page: Page) => page.getByRole('dialog', { name: '인형 진열장' });
const walking = (page: Page) => page.locator('[data-walking=true]');

async function preview(page: Page) {
  const requests: string[] = [];
  await page.route('**/api/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/#/preview/myroom');
  await expect(shelf(page)).toBeVisible();
  await page.locator('img[data-piece=shelf]').evaluate(img => (img as HTMLImageElement).decode());
  return requests;
}

async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('[data-room-stage]').boundingBox())!;
  await page.touchscreen.tap(box.x + x / 1254 * box.width, box.y + y / 1254 * box.height);
}

function feet(page: Page) {
  return page.locator('[data-shadow=girl]').evaluate(el => {
    const { x, y } = (el as HTMLElement).dataset;
    return { x: Number(x), y: Number(y) };
  });
}

test('walk to the cabinet before opening the empty preview collection without any API calls', async ({ page }) => {
  const requests = await preview(page);
  await tap(page, 510, 425);
  await expect(walking(page)).toBeVisible();
  const dialog = collection(page);
  await expect(dialog).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(walking(page)).toHaveCount(0);
  const end = await feet(page);
  expect(Math.abs(end.x - 575)).toBeLessThan(5);
  expect(Math.abs(end.y - 630)).toBeLessThan(5);
  await expect(dialog).toContainText('0 / 15종');
  await expect(dialog).toContainText('뽑은 인형은 진열장에 바로 놓여요.');
  await dialog.getByRole('button', { name: '닫기' }).tap();
  await expect(dialog).toBeHidden();
  // Focus is back on what the window was opened from.
  await expect(shelf(page)).toBeFocused();
  expect(requests).toEqual([]);
});

test('the keyboard opens the collection, cannot move behind it, and Escape releases the controls', async ({ page }) => {
  await preview(page);
  await shelf(page).press('Enter');
  const dialog = collection(page);
  await expect(dialog).toBeVisible();
  const stopped = await feet(page);
  await page.keyboard.down('ArrowRight');
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(walking(page)).toHaveCount(0);
  await page.keyboard.up('ArrowRight');
  expect(await feet(page)).toEqual(stopped);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await shelf(page).press('Space');
  await expect(dialog).toBeVisible();
  expect(await feet(page)).toEqual(stopped);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await feet(page)).x).toBeGreaterThan(stopped.x + 10);
  await page.keyboard.up('ArrowRight');
});

test('a new floor destination or entering edit mode cancels the pending collection', async ({ page }) => {
  await preview(page);
  await tap(page, 510, 425);
  await expect(walking(page)).toBeVisible();
  await tap(page, 686, 1019);
  await expect(walking(page)).toHaveCount(0);
  expect(Math.abs((await feet(page)).y - 1019)).toBeLessThan(5);
  await expect(collection(page)).toBeHidden();

  await tap(page, 510, 425);
  await expect(walking(page)).toBeVisible();
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(walking(page)).toHaveCount(0);
  await page.getByRole('button', { name: '완료' }).tap();
  await tap(page, 925, 910);
  await expect(walking(page)).toBeVisible();
  await expect(walking(page)).toHaveCount(0);
  await expect(collection(page)).toBeHidden();
});

test('visiting from the sofa stands up and walks to the shelf in one tap', async ({ page }) => {
  await preview(page);
  await tap(page, 335, 681);
  await expect(page.locator('[data-pose=seated]')).toHaveAttribute('data-seat', 'sofa');
  await tap(page, 510, 425);
  await expect(walking(page)).toBeVisible();
  await expect(page.locator('[data-pose]')).toHaveCount(0);
  await expect(collection(page)).toBeVisible();
  await expect(walking(page)).toHaveCount(0);
});

test('a signed-in player sees their collection counts by doll', async ({ page, baseURL }) => {
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL!).origin, 'CF-Connecting-IP': '192.0.2.93' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  await page.route('**/api/claw/collection*', route => route.fulfill({
    json: { counts: { 1: 3, 5: 4 } },
  }));
  await page.goto('/#/myroom');
  await shelf(page).press('Enter');
  const dialog = collection(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-doll="1"]')).toContainText('3개');
  await expect(dialog.locator('[data-doll="5"]')).toContainText('4개');
  await expect(dialog).toContainText('2 / 15종');
  await expect(dialog).toContainText('모두 7개');
  await expect(dialog.locator('[data-collected=true]')).toHaveCount(2);
});

test('a failed collection keeps its counts to itself, offers a retry and asks nothing before arrival', async ({ page, baseURL }) => {
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL!).origin, 'CF-Connecting-IP': '192.0.2.96' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const owners: (string | undefined)[] = [];
  await page.route('**/api/claw/collection*', route => {
    owners.push(route.request().headers()['x-expected-user-id']);
    return owners.length === 1 ? route.fulfill({ status: 503, json: { error: { message: '잠시 후 다시 시도해 주세요.' } } })
      : route.fulfill({ json: { counts: { 2: 1 } } });
  });
  await page.goto('/#/myroom');
  await shelf(page).press('Enter');
  await expect(walking(page)).toBeVisible();
  expect(owners).toEqual([]);
  const dialog = collection(page);
  await expect(dialog.getByRole('alert')).toContainText('인형을 불러오지 못했어요');
  await expect(dialog.locator('[data-doll]')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '예시 보기' })).toHaveCount(0);
  await dialog.getByRole('button', { name: '다시 불러오기' }).tap();
  await expect(dialog).toContainText('모두 1개');
  expect(owners).toEqual(['e2e-min', 'e2e-min']);
  // The cabinet in the room is filled from now on.
  await page.keyboard.press('Escape');
  await expect(page.locator('img[data-piece=shelf]')).toHaveAttribute('src', '/myroom/shelf-0.webp');
});

test('the doll display shortcut returns to this room and never mixes examples into preview catches', async ({ page }) => {
  const requests = await preview(page);
  const dialog = collection(page);
  await shelf(page).press('Enter');
  await dialog.getByRole('button', { name: '예시 보기' }).tap();
  await expect(dialog.getByText('예시 기록')).toBeVisible();
  await expect(dialog.locator('[data-doll="1"]')).toContainText('4개');
  await dialog.getByRole('button', { name: '인형 뽑으러 가기' }).tap();
  await expect(page.getByRole('button', { name: '뽑기 시작' })).toBeEnabled();
  await page.getByRole('button', { name: '뒤로 가기' }).tap();
  await shelf(page).press('Space');
  await expect(dialog).toContainText('모두 0개');
  await expect(dialog.locator('[data-collected=true]')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('idle breathing stays anchored, also while seated, and honors reduced motion', async ({ page }) => {
  await preview(page);
  const avatar = page.locator('[data-piece=girl]');
  const body = avatar.locator('.mr-cell');
  await expect(body).toHaveCSS('animation-name', 'mr-breath');
  const bounds = await body.evaluate(el => {
    const breath = el.getAnimations().find(anim => (anim as CSSAnimation).animationName === 'mr-breath')!;
    const pose = (ms: number) => {
      breath.pause();
      breath.currentTime = ms;
      const { top, bottom } = el.getBoundingClientRect();
      return { top, bottom };
    };
    return { start: pose(0), inhale: pose(1700) };
  });
  // Her feet stay where they are.
  expect(Math.abs(bounds.inhale.bottom - bounds.start.bottom)).toBeLessThan(.1);
  expect(bounds.start.top - bounds.inhale.top).toBeGreaterThan(.2);
  await tap(page, 335, 681);
  await expect(avatar).toHaveAttribute('data-pose', 'seated');
  await expect(body).toHaveCSS('animation-name', 'mr-breath');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(body).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  await expect(avatar).not.toHaveAttribute('data-pose', /.+/);
  await expect(body).toHaveCSS('animation-name', 'none');
});
