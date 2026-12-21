import { test, expect } from '@playwright/test';

test('missing bundles cannot cache the login document as JavaScript', async ({ request }) => {
  const missing = await request.get('/assets/index-no-such-version.js', { headers: { Accept: '*/*' } });
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).toContain('no-store');
  expect(missing.headers()['content-type'] ?? '').not.toContain('text/html');
  const document = await request.get('/old-bookmark', { headers: { Accept: 'text/html' } });
  expect(document.status()).toBe(200);
  expect(await document.text()).toContain('id="root"');
});

test('an installed app repairs an HTML response cached under its entry script', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const path = await page.evaluate(async () => {
    const url = document.querySelector<HTMLScriptElement>('script[type=module]')!.src;
    const name = (await caches.keys()).find(key => key.startsWith('yegoom3-'))!;
    await (await caches.open(name)).put(url, new Response('<html>stale</html>', { headers: { 'Content-Type': 'text/html' } }));
    return url;
  });
  await page.reload();
  await expect(page.locator('.login-form')).toBeVisible();
  await expect.poll(() => page.evaluate(async url =>
    (await caches.match(url))?.headers.get('Content-Type'), path)).toContain('javascript');
  expect(page.url()).not.toContain('app-retry');
});

test.describe('home screen launch', () => {
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    });
  });

  test('a blocked optional module never reloads a healthy entry', async ({ page }) => {
    const documents: string[] = [];
    page.on('request', request => {
      if (request.isNavigationRequest()) documents.push(request.url());
    });
    // The deployed document can include a cross-origin module added at the edge.
    // Keep the real script policy and exercise the resulting error during startup.
    await page.route('https://metrics.invalid/**', route => route.abort());
    await page.route(url => url.pathname === '/', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('<script type="module"',
        '<script type="module" src="https://metrics.invalid/optional.js"></script><script type="module"');
      await route.fulfill({ response, body });
    });
    await page.goto('/#/play/escape', { waitUntil: 'commit' });
    await expect(page.locator('.login-form')).toBeVisible();
    await expect(page.locator('#splash')).toHaveCount(0);
    await expect(page).toHaveURL(/#\/play\/escape$/);
    expect(documents).toHaveLength(1);
  });

  test('retries a stale module only once, preserves the deep link and offers a manual retry', async ({ page }) => {
    let broken = true;
    let attempts = 0;
    await page.route(/\/assets\/index-[^/]+\.js$/, async route => {
      attempts++;
      if (broken) await route.fulfill({ contentType: 'text/html', body: '<html>stale</html>' });
      else await route.continue();
    });
    await page.goto('/?source=test#/play/escape', { waitUntil: 'commit' });
    const retry = page.getByRole('link', { name: '다시 열기' });
    await expect(retry).toBeVisible({ timeout: 15000 });
    expect(attempts).toBe(2);
    broken = false;
    await retry.click();
    await expect(page.locator('.login-form')).toBeVisible();
    await expect(page).toHaveURL(/\/\?source=test#\/play\/escape$/);
    await expect(page.locator('#splash')).toHaveCount(0);
    expect(attempts).toBe(3);
  });

  test('a previous installation retains preferences and clears only invalid startup assets', async ({ page }) => {
    // Keep the previous tab and its cache alive. Ephemeral WebKit contexts can
    // evict the last tab's in-memory cache on navigation, even without a failure.
    const previous = await page.context().newPage();
    await previous.goto('/');
    const installed = await previous.evaluateHandle(() => caches.open('yegoom3-previous'));
    const script = await installed.evaluate(async cache => {
      const src = document.querySelector<HTMLScriptElement>('script[type=module]')!.src;
      localStorage.setItem('yegoom3:font-size', 'small');
      await cache.put(src, new Response('<html/>', { headers: { 'Content-Type': 'text/html' } }));
      await cache.put('/icons/icon.svg', new Response('retained'));
      return src;
    });
    await page.route(script, route => route.fulfill({ contentType: 'text/html', body: '<html/>' }), { times: 1 });
    await page.goto('/?from=home#/play/escape', { waitUntil: 'commit' });
    await expect(page.locator('.login-form')).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/\?from=home#\/play\/escape$/);
    const retained = await installed.evaluate(async (cache, src) => [
      Boolean(await cache.match(src)), await (await cache.match('/icons/icon.svg'))?.text(),
    ], script);
    expect(retained).toEqual([false, 'retained']);
    expect(await page.evaluate(() => localStorage.getItem('yegoom3:font-size'))).toBe('small');
    await previous.close();
  });

  test('opens the app when WebKit suspends animation frames', async ({ page }) => {
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => !document.getElementById('splash') &&
      !!document.querySelector('.login-form') && !document.getElementById('launch-recovery'))).toBe(true);
  });

  test('a stalled account read exposes a working reconnect button', async ({ page }) => {
    let release!: () => void;
    const stall = new Promise<void>(resolve => { release = resolve; });
    let calls = 0;
    await page.route('**/api/bootstrap', async route => {
      if (++calls === 1) {
        await stall;
        await route.abort().catch(() => {});
      } else await route.continue();
    });
    try {
      await page.goto('/');
      const reconnect = page.getByRole('button', { name: '다시 연결하기' });
      await expect(reconnect).toBeVisible({ timeout: 16000 });
      await expect(reconnect).toBeInViewport();
      await reconnect.click();
      await expect(reconnect).toHaveCount(0);
      expect(calls).toBe(2);
      await expect(page.locator('.login-form')).toBeVisible();
    } finally { release(); }
  });
});
