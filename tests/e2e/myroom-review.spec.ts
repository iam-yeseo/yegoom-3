// Save as tests/e2e/myroom-review.spec.ts. These assertions describe the expected behavior.
// Use the repository's disposable local test server. Purchases and gallery responses are simulated.
import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const tap = (p: Page, name: string) => button(p, name).tap();
const appearance = (p: Page) => p.locator('[data-piece=girl] img').first();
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
async function localLogin(p: Page, baseURL: string, address: string) {
  const origin = new URL(baseURL);
  expect(['localhost', '127.0.0.1']).toContain(origin.hostname);
  const response = await p.request.post('/api/auth/login', {
    headers: { Origin: origin.origin, 'CF-Connecting-IP': address },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}
async function walk(p: Page) {
  await p.bringToFront();
  await p.keyboard.down('ArrowRight');
  await expect(p.locator('[data-walking=true]')).toBeVisible();
  await p.keyboard.up('ArrowRight');
  await expect(p.locator('[data-walking=true]')).toHaveCount(0);
}

test('walking in an older tab preserves the appearance saved by another tab', async ({ page, context }) => {
  await preview(page);
  const other = await context.newPage();
  await preview(other);
  await page.bringToFront();
  await tap(page, '꾸미기');
  await tap(page, '캐릭터');
  await tap(page, '개구리 우비');
  await expect(appearance(page)).toHaveAttribute('src', /frog-s/);
  await tap(page, '고르기 닫기');
  await tap(page, '완료');
  await ready(page);
  await walk(other);
  await other.reload();
  await ready(other);
  await expect(appearance(other)).toHaveAttribute('src', /frog-s/);
});

test('finishing during a slow wallpaper load does not silently save the previous wallpaper', async ({ page }) => {
  await preview(page);
  const network = latch();
  await page.route('**/myroom/walls-star-8*', async route => { await network.wait; await route.continue(); });
  await tap(page, '꾸미기');
  await tap(page, '방');
  await page.locator('[data-paper=star]').tap();
  await expect(page.locator('[data-paper=star]')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, '고르기 닫기');
  const done = button(page, '완료');
  const disabled = await done.isDisabled();
  if (!disabled) await done.tap();
  network.release();
  if (disabled) await done.tap();
  await ready(page);
  await page.reload();
  await ready(page);
  await expect(page.locator('.mr-room[src*="/walls-"]')).toHaveAttribute('src', /walls-star-8/);
});

test('leaving edit mode while dragging cannot persist a rejected overlap', async ({ page }) => {
  await preview(page);
  await tap(page, '꾸미기');
  const sofa = page.locator('img[data-piece=sofa]');
  await sofa.evaluate(img => (img as HTMLImageElement).decode());
  const box = (await sofa.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 180, y - 20, { steps: 8 });
  await expect(button(page, '완료')).toBeDisabled();
  await page.goBack();
  await ready(page);
  await page.mouse.up();
  await walk(page);
  await page.reload();
  await tap(page, '꾸미기');
  await expect(button(page, '완료')).toBeEnabled();
});

test('a failed frame restore can recover the same picture after the gallery loads', async ({ page, baseURL }) => {
  await localLogin(page, baseURL!, '192.0.2.185');
  const round = {
    id: 'frame-test-7', number: 7, answer: '파도', endReason: 'manual', winner: null,
    drawer: { id: 'e2e-min', username: 'min', displayName: '민', photoVersion: null, character: 'cat' },
    endedAt: '2026-10-29T02:00:00Z', image: '/api/catchmind/rounds/frame-test-7/image',
  };
  await page.addInitScript(() => localStorage.setItem('yegoom:myroom:user:e2e-min:frame', 'frame-test-7'));
  let restored = false;
  await page.route('**/api/catchmind/gallery*', route => {
    if (!restored && new URL(route.request().url()).searchParams.has('roundId')) {
      restored = true;
      return route.abort();
    }
    return route.fulfill({ json: { rounds: [round], nextBefore: null } });
  });
  await page.route('**' + round.image, r => r.fulfill({ contentType: 'image/webp', path: 'tests/fixtures/drawing-canvas-680.webp' }));
  await page.goto('/#/myroom');
  await button(page, '캐치마인드 액자 보기').press('Enter');
  await page.getByRole('button', { name: /^파도/ }).tap();
  const hang = button(page, '액자에 걸기');
  if (await hang.isVisible() && await hang.isEnabled()) await hang.tap();
  await expect(page.locator('svg.mr-picture image')).toHaveAttribute('href', round.image);
});

test('a late room read cannot silently retarget an open purchase confirmation', async ({ page, baseURL }) => {
  await localLogin(page, baseURL!, '192.0.2.186');
  const levels = [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: [0, 1500, 4000, null, null][i] }));
  const network = latch();
  let reads = 0;
  const purchases: unknown[] = [];
  await page.route('**/api/myroom', async route => {
    const first = ++reads === 1;
    if (!first) await network.wait;
    await route.fulfill({ json: { lab: false, level: first ? 1 : 2, levels } });
  });
  await page.route('**/api/myroom/expand', route => {
    purchases.push(route.request().postDataJSON());
    return route.abort();
  });
  await page.goto('/#/myroom');
  for (const name of ['꾸미기', '방', '크기', '방 넓히기 · 1,500골드', '넓히기']) await tap(page, name);
  await expect.poll(() => reads).toBeGreaterThan(1);
  const again = button(page, '방 넓히기 · 1,500골드');
  const ask = page.getByRole('alertdialog', { name: '방을 넓힐까요?' });
  if (!await ask.isVisible() && await again.isVisible() && await again.isEnabled()) {
    await again.tap();
    await expect(ask).toContainText('1,500골드');
  }
  network.release();
  await expect(page.locator('[data-room-stage]')).toHaveAttribute('data-size', '9');
  if (await ask.isVisible() && await button(page, '넓히기').isEnabled()) {
    await expect(ask).not.toContainText('4,000골드');
  }
  expect(purchases).toEqual([{level: 2, gold: 1500}]);
});
