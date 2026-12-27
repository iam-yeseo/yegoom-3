import { expect, test, type Page } from '@playwright/test';
import type { CatchmindGalleryRound } from '../../shared/types';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

const frame = (page: Page) => page.getByRole('button', { name: '캐치마인드 액자 보기' });
const gallery = (page: Page) => page.getByRole('dialog', { name: '캐치마인드 액자' });
// The first tile is the picture that comes with the room.
const thumbnails = (page: Page) => gallery(page).locator('button[aria-pressed]:not([data-first=true])');
const picture = (page: Page) => page.locator('[data-room-stage] svg.mr-picture image');
const walking = (page: Page) => page.locator('[data-walking=true]');

async function preview(page: Page) {
  const requests: string[] = [];
  await page.route('**/api/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/#/preview/myroom');
  await expect(frame(page)).toBeVisible();
  await page.locator('img[data-piece=drawing]').evaluate(img => (img as HTMLImageElement).decode());
  return requests;
}

async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('[data-room-stage]').boundingBox())!;
  await page.touchscreen.tap(box.x + x / 1254 * box.width, box.y + y / 1254 * box.height);
}

async function hang(page: Page) {
  await gallery(page).getByRole('button', { name: '액자에 걸기' }).tap();
  await expect(gallery(page)).toBeHidden();
  await expect(picture(page)).toHaveAttribute('href', /.+/);
}

test('tapping the frame walks to it before opening, and closing discards an unconfirmed choice', async ({ page }) => {
  const requests = await preview(page);
  await tap(page, 761, 320);
  await expect(walking(page)).toBeVisible();
  await expect(page.getByText('액자로 가는 중')).toBeVisible();
  await expect(gallery(page)).toBeHidden();
  await expect(gallery(page)).toBeVisible();
  await expect(walking(page)).toHaveCount(0);
  const choice = thumbnails(page).first();
  await choice.tap();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await gallery(page).getByRole('button', { name: '닫기' }).tap();
  await expect(gallery(page)).toBeHidden();
  await expect(picture(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('a floor tap or entering edit mode cancels the pending visit to the frame', async ({ page }) => {
  await preview(page);
  await frame(page).press('Enter');
  await expect(page.getByText('액자로 가는 중')).toBeVisible();
  await tap(page, 686, 1019);
  await expect(page.getByText('액자로 가는 중')).toHaveCount(0);
  await expect(walking(page)).toHaveCount(0);
  await expect(gallery(page)).toBeHidden();
  await frame(page).press('Space');
  await expect(walking(page)).toBeVisible();
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(walking(page)).toHaveCount(0);
  await page.getByRole('button', { name: '완료' }).tap();
  await tap(page, 925, 910);
  await expect(walking(page)).toBeVisible();
  await expect(walking(page)).toHaveCount(0);
  await expect(gallery(page)).toBeHidden();
});

test('preview saves the chosen picture across reload, discards a canceled replacement and persists a reset', async ({ page }) => {
  const requests = await preview(page);
  await frame(page).press('Enter');
  const first = thumbnails(page).first(), second = thumbnails(page).nth(1);
  await second.tap();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  const title = await second.getAttribute('aria-label');
  await hang(page);
  const saved = await picture(page).getAttribute('href');
  await page.reload();
  await expect(picture(page)).toHaveAttribute('href', saved!);
  await frame(page).press('Space');
  await expect(gallery(page).getByRole('button', { name: title + ', 전시 중' })).toBeVisible();
  const other = first;
  const replacement = await other.getAttribute('aria-label');
  await other.tap();
  await expect(gallery(page).locator('button[aria-pressed=true]')).toHaveAttribute('aria-label', replacement!);
  await page.keyboard.press('Escape');
  await expect(gallery(page)).toBeHidden();
  await expect(picture(page)).toHaveAttribute('href', saved!);
  await frame(page).press('Enter');
  await gallery(page).getByRole('button', { name: /^기본 그림/ }).tap();
  await gallery(page).getByRole('button', { name: '기본 그림으로 되돌리기' }).tap();
  await expect(page.getByRole('status')).toContainText('기본 그림으로 바꿨어요.');
  await expect(picture(page)).toHaveCount(0);
  await page.reload();
  await expect(frame(page)).toBeVisible();
  await expect(picture(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('the signed-in frame requests only the player’s own gallery and restores the saved round by ID', async ({ page, baseURL }) => {
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL!).origin, 'CF-Connecting-IP': '192.0.2.94' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const round: CatchmindGalleryRound = {
    id: 'frame-test-7', number: 7, answer: '파도', endReason: 'manual', winner: null,
    drawer: { id: 'e2e-min', username: 'min', displayName: '민', photoVersion: null, character: 'cat' },
    endedAt: '2026-10-29T02:00:00Z', image: '/api/catchmind/rounds/frame-test-7/image',
  };
  const queries: URLSearchParams[] = [], owners: (string | undefined)[] = [];
  await page.route('**/api/catchmind/gallery*', route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    owners.push(route.request().headers()['x-expected-user-id']);
    const requested = query.get('roundId');
    return route.fulfill({ json: { rounds: requested && requested !== round.id ? [] : [round], nextBefore: null } });
  });
  await page.route('**' + round.image, route => route.fulfill({
    contentType: 'image/webp', path: 'tests/fixtures/drawing-canvas-680.webp',
  }));
  await page.goto('/#/myroom');
  await frame(page).press('Enter');
  await expect(walking(page)).toBeVisible();
  expect(queries).toEqual([]);
  await gallery(page).getByRole('button', { name: '파도, 7판 · 못 맞힘', exact: true }).tap();
  await hang(page);
  await expect(picture(page)).toHaveAttribute('href', round.image);
  expect(queries.some(query => !query.has('roundId'))).toBe(true);
  const beforeReload = queries.length;
  await page.reload();
  await expect(picture(page)).toHaveAttribute('href', round.image);
  expect(queries.slice(beforeReload).some(query => query.get('roundId') === round.id)).toBe(true);
  for (const query of queries) expect(query.get('mine')).toBe('1');
  expect(new Set(owners)).toEqual(new Set([round.drawer.id]));
});

test('a local drawing can be saved, hung and moved to the opposite wall without mirroring its content', async ({ page }) => {
  const requests = await preview(page);
  await frame(page).press('Enter');
  const dialog = gallery(page);
  await dialog.getByRole('button', { name: '직접 그리기' }).tap();
  const sketch = page.getByRole('dialog', { name: '그림 그리기' });
  await sketch.getByLabel('그림 제목').fill('내 그림');
  const canvas = sketch.getByLabel('그림 그리는 캔버스');
  // Its styles come with it: nobody has been to 캐치마인드 yet. Without them a stroke scrolls the window.
  await expect(canvas).toHaveCSS('touch-action', 'none');
  await expect(sketch.getByRole('button', { name: '펜', exact: true })).toHaveCSS('height', '44px');
  expect(await sketch.locator('.mr-window-body').evaluate(body => body.scrollHeight - body.clientHeight)).toBe(0);
  await canvas.tap({ position: { x: 68, y: 75 } });
  await sketch.getByRole('button', { name: '내 그림에 저장' }).tap();
  await expect(dialog.getByRole('button', { name: '내 그림', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await hang(page);
  await expect(picture(page)).toHaveAttribute('href', /^data:image\/(png|webp);base64,/);
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await tap(page, 761, 320);
  await page.getByRole('button', { name: '회전' }).tap();
  await expect(page.locator('img[data-piece=drawing]')).toHaveAttribute('data-turn', '1');
  // Slanted along the left wall, and still the right way round.
  await expect(picture(page)).toHaveAttribute('transform', /^matrix\(1 -0\.57/);
  await page.getByRole('button', { name: '완료' }).tap();
  await page.reload();
  await frame(page).press('Enter');
  await expect(dialog.getByRole('button', { name: '내 그림, 전시 중', exact: true })).toBeVisible();
  await expect(page.locator('[data-viewing=drawing]')).toHaveAttribute('data-heading', 'nw');
  expect(requests).toEqual([]);
});
