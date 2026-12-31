import { expect, test, type Page } from '@playwright/test';
import type { OlympicsState } from '../../shared/olympics/types';
import { ServerClock, releaseClock, startClockServers, type ClockServers } from './clock-servers';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
const MORNING = ['2027-01-01T00:05:00Z'];
const MODEL = '**/olympics/shooting.glb';
let servers: ClockServers;

test.beforeAll(async ({}, info) => {
  info.setTimeout(240_000);
  servers = await startClockServers('olympics-shooting', 8947, MORNING);
});
test.afterAll(async () => { await servers?.stop(); });
test.afterEach(async ({ page }) => { await releaseClock(page); });

async function lobby(page: Page, username: string) {
  const clock = await ServerClock.attach(page, servers, MORNING);
  const login = await page.request.post(`${clock.origin}/api/auth/login`, {
    headers: { Origin: clock.origin, 'CF-Connecting-IP': '192.0.2.141' },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const starts: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/api/olympics/start')) starts.push(request.postDataJSON().requestId);
  });
  await page.goto(`${clock.origin}/#/olympics/shooting`);
  const start = page.getByRole('button', { name: '오전 경기 시작하기' });
  const attempts = async () => (await clock.get<OlympicsState>('/api/olympics')).mine.filter(row => row.sport === 'shooting');
  await expect(start).toBeEnabled();
  return { start, starts, attempts };
}

test('a missing range costs no turn and a retry plays on the canvas that was already loaded', async ({ page }) => {
  const { start, starts, attempts } = await lobby(page, 'min');
  let models = 0;
  await page.route(MODEL, route => ++models === 1 ? route.abort() : route.continue());
  await start.click();
  await expect(page.getByRole('alert')).toContainText('아직 기회가 남아 있어요', { timeout: 15_000 });
  await expect(page.locator('.play-frame')).toHaveCount(0);
  expect(starts).toHaveLength(0);
  expect(await attempts()).toHaveLength(0);

  await page.getByRole('button', { name: '오전 경기 다시 시도' }).click();
  const fire = page.getByRole('button', { name: '쏘기!' });
  await expect(fire).toBeVisible({ timeout: 20_000 });
  expect(models).toBe(2);
  expect(starts).toHaveLength(1);
  expect(await attempts()).toMatchObject([{ requestId: starts[0], finished: false }]);
  await fire.click();
  await expect(page.locator('.shooting-shots li:is([data-state="done"], [data-state="ten"])')).toHaveCount(1);
});

test('a device without WebGL can leave or retry without creating a game', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply: (fn, target, args) => args[0] === 'webgl2' ? null : Reflect.apply(fn, target, args),
    });
  });
  const { start, starts, attempts } = await lobby(page, 'siwon');
  await start.click();
  await expect(page.getByRole('alert')).toContainText('아직 기회가 남아 있어요');
  await expect(page.getByRole('button', { name: '오전 경기 다시 시도' })).toBeEnabled();
  expect(starts).toHaveLength(0);
  expect(await attempts()).toHaveLength(0);
});

test('leaving the lobby cancels a pending model download before any start request', async ({ page }) => {
  const { start, starts, attempts } = await lobby(page, 'yeseo');
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route(MODEL, async route => { await blocked; await route.continue(); });
  const request = page.waitForRequest(MODEL);
  const cancelled = page.waitForEvent('requestfailed', req => req.url().endsWith('/olympics/shooting.glb'));
  await start.click();
  await request;
  await expect(page.getByText('3D 사격장을 준비하고 있어요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '준비 중…' })).toBeDisabled();
  await page.evaluate(() => { location.hash = '/olympics'; });
  await expect(page.locator('.olympic-hero')).toBeVisible();
  release();
  await cancelled;
  await page.evaluate(() => { location.hash = '/olympics/shooting'; });
  await expect(start).toBeEnabled();
  await expect(page.locator('.play-frame')).toHaveCount(0);
  expect(starts).toHaveLength(0);
  expect(await attempts()).toHaveLength(0);
});

test('losing the graphics context during the server response reopens the same attempt', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(fn, target, args) {
        const context = Reflect.apply(fn, target, args);
        if (args[0] === 'webgl2' && context) {
          window.addEventListener('drop-range', () => context.getExtension('WEBGL_lose_context').loseContext(), { once: true });
        }
        return context;
      },
    });
  });
  const { start, starts, attempts } = await lobby(page, 'siwon');
  await page.route('**/api/olympics/start', async route => {
    const response = await route.fetch();
    await page.evaluate(() => { window.dispatchEvent(new Event('drop-range')); });
    await route.fulfill({ response });
  }, { times: 1 });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('같은 경기를 다시 열 수 있어요', { timeout: 20_000 });
  const [first] = await attempts();
  expect(first.requestId).toBe(starts[0]);

  await page.getByRole('button', { name: '오전 경기 다시 시도' }).click();
  await expect(page.getByRole('button', { name: '쏘기!' })).toBeVisible({ timeout: 20_000 });
  expect(starts).toEqual([first.requestId, first.requestId]);
  expect(await attempts()).toMatchObject([{ id: first.id, finished: false }]);
});
