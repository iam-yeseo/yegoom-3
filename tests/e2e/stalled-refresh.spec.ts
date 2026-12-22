import { expect, request, test, type APIRequestContext, type Page, type Request } from '@playwright/test';
import { BINGO_RULES, TOILET_RULES } from '../../shared/balance';
import type { BingoResponse, ToiletResponse } from '../../shared/types';
import { releaseClock, startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';

/** A phone that slept or changed networks can leave a request without an
 * answer or an error. Bingo and Toilet must give it up and keep refreshing. */
const origin = 'http://localhost:8873';
const now = '2026-10-30T00:00:00Z';
const LIMIT = 12_000;
let servers: ClockServers;
let friend: APIRequestContext;
test.use({ baseURL: origin, serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  servers = await startClockServers('stalled-refresh', 8873, [now]);
  friend = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin, 'CF-Connecting-IP': '192.0.2.243' } });
  await login(friend, 'siwon');
});
test.beforeEach(async ({ page }) => { await page.clock.install({ time: new Date(now) }); });
test.afterEach(async ({ page }) => { await releaseClock(page); });
test.afterAll(async () => { await friend?.dispose(); await servers?.stop(); });

async function login(context: APIRequestContext, username: string) {
  const response = await context.post('/api/auth/login', {
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.243' }, data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}
const read = async <T>(context: APIRequestContext, path: string) => await (await context.get(path)).json() as T;
async function write(context: APIRequestContext, path: string, data: object) {
  const response = await context.post(path, { data });
  expect(response.status(), await response.text()).toBe(200);
}
/** A game waiting for boards, opened by the friend with words of their own. */
async function friendOpensBingo() {
  await write(friend, '/api/bingo/create', { topic: '숫자', lines: 3, requestId: `stalled-${crypto.randomUUID()}`, expectedUserId: 'e2e-siwon',
    words: Array.from({ length: BINGO_RULES.words }, (_, i) => String(i + 1)) });
}
async function friendCancelsBingo() {
  const { bingo } = await read<BingoResponse>(friend, '/api/bingo');
  await write(friend, '/api/bingo/cancel', { gameId: bingo.game!.id, expectedUserId: 'e2e-siwon' });
}
/** From now on the server's answers say that a friend has pushed safely. */
async function friendPushed(page: Page) {
  await page.route('**/api/toilet?**', async route => {
    const response = await route.fetch({ url: `${origin}/api/toilet` }), body = await response.json() as ToiletResponse;
    const round = body.toilet.current!, friend = round.order[1]!.id;
    await route.fulfill({ response, json: { ...body, stamp: 'friend-pushed', toilet: { ...body.toilet, current: { ...round, pushes: [{ by: friend, for: friend }] } } } });
  });
}
/** Takes the next matching request and never answers it. With `reachServer`
 * the server does the work and only its answer is lost. */
async function swallow(page: Page, url: string, method: 'GET' | 'POST', reachServer = false) {
  const taken: Request[] = [];
  await page.route(url, async route => {
    if (taken.length || route.request().method() !== method) return route.fallback();
    if (reachServer) await route.fetch();
    taken.push(route.request());
  });
  return taken;
}
/** Time passes on the device in steps, so real answers can arrive on the way.
 * The clock stops first: a slow test machine must not add its own time. */
async function pass(page: Page, ms: number) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  for (let left = ms - 1000; left > 0; left -= 1000) {
    await page.clock.runFor(Math.min(left, 1000));
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

test('bingo: when the first read is never answered, the screen says so and then opens by itself', async ({ page }) => {
  await login(page.request, 'min');
  const stalled = await swallow(page, '**/api/bingo', 'GET');
  await page.goto('/#/play/bingo');
  await expect.poll(() => stalled.length).toBe(1);
  await pass(page, LIMIT + 1000);
  await expect(page.locator('.bingo-page')).toContainText('연결이 늦어지고 있어요. 다시 불러올게요.', { timeout: 3000 });
  await pass(page, BINGO_RULES.idlePollIntervalMs);
  await expect(page.getByText('게임 방법 & 점수')).toBeVisible({ timeout: 3000 });
  await expect(page.getByText('연결이 늦어지고 있어요')).toHaveCount(0);
});

test('bingo: a read that is never answered is given up, and the next one shows the game a friend opened', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/play/bingo');
  await expect(page.getByPlaceholder(/분식집/)).toBeVisible();
  const stalled = await swallow(page, '**/api/bingo?**', 'GET');
  await pass(page, BINGO_RULES.idlePollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  await friendOpensBingo();
  await pass(page, LIMIT + BINGO_RULES.idlePollIntervalMs);
  await expect(page.getByRole('button', { name: '랜덤 채우기' })).toBeVisible({ timeout: 3000 });
});

test('bingo: an automatic repair that is never answered does not stop the refresh', async ({ page }) => {
  if ((await read<BingoResponse>(friend, '/api/bingo')).bingo.game?.status !== 'filling') await friendOpensBingo();
  await login(page.request, 'min');
  const repair = await swallow(page, '**/api/bingo/recover', 'POST');
  // The first read says that the turn is stuck, so this screen asks for the repair.
  await page.route('**/api/bingo', async route => {
    const response = await route.fetch(), body = await response.json() as BingoResponse;
    await route.fulfill({ response, json: { ...body, bingo: { ...body.bingo, needsRecovery: true } } });
  }, { times: 1 });
  await page.goto('/#/play/bingo');
  await expect.poll(() => repair.length).toBe(1);
  await friendCancelsBingo();
  await pass(page, LIMIT + BINGO_RULES.idlePollIntervalMs);
  await expect(page.getByText('리더가 취소했어요.')).toBeVisible({ timeout: 3000 });
});

test('bingo: opening a game waits for the AI, then lets the leader ask again for the same game', async ({ page }) => {
  const { bingo } = await read<BingoResponse>(friend, '/api/bingo');
  await login(page.request, bingo.leader?.username ?? 'min');
  await page.goto('/#/play/bingo');
  await page.getByPlaceholder(/분식집/).fill('과일');
  const make = page.getByRole('button', { name: /AI로 단어/ });
  const first = await swallow(page, '**/api/bingo/create?stream=1', 'POST');
  await make.click();
  await expect.poll(() => first.length).toBe(1);
  // The server itself may take this long, when the request joins one already running.
  await pass(page, BINGO_RULES.ai.timeoutMs * 2);
  await expect(page.getByRole('progressbar', { name: '단어 만들기 진행' })).toBeVisible();
  await pass(page, 15_000);
  await expect(page.locator('.bingo-error')).toContainText('응답이 늦어 결과를 받지 못했어요', { timeout: 3000 });
  await expect(make).toBeEnabled();
  const again = page.waitForRequest('**/api/bingo/create?stream=1');
  await make.click();
  expect((await again).postDataJSON().requestId).toBe(first[0]!.postDataJSON().requestId);
});

test('toilet: a read that is never answered is given up, and the next one shows the new water level', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/play/toilet');
  await expect(page.getByText(/^수위 0\//)).toBeVisible();
  await friendPushed(page);
  const stalled = await swallow(page, '**/api/toilet?**', 'GET');
  await pass(page, TOILET_RULES.pollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  await expect(page.getByText(/^수위 0\//)).toBeVisible();
  await pass(page, LIMIT + TOILET_RULES.pollIntervalMs);
  await expect(page.getByText(/^수위 1\//)).toBeVisible({ timeout: 3000 });
});

test('toilet: a phone that wakes up reads at once instead of waiting for the read it slept through', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/play/toilet');
  await expect(page.getByText(/^수위 0\//)).toBeVisible();
  await friendPushed(page);
  const stalled = await swallow(page, '**/api/toilet?**', 'GET');
  await pass(page, TOILET_RULES.pollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  // Asleep: the clock moved, but no timer ran.
  await page.clock.setSystemTime(new Date(Date.parse(now) + 60 * 60_000));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText(/^수위 1\//)).toBeVisible({ timeout: 3000 });
});

test('toilet: when the answer to a push is lost, the screen shows what the server did', async ({ page }) => {
  const before = (await read<ToiletResponse>(friend, '/api/toilet')).toilet.current!;
  expect(before.pushes).toHaveLength(0);
  await login(page.request, before.turn!.username);
  await page.goto('/#/play/toilet');
  const push = page.getByRole('button', { name: /물 내리기/ });
  await expect(push).toBeEnabled();
  const lost = await swallow(page, '**/api/toilet/push', 'POST', true);
  await push.click();
  await expect.poll(() => lost.length).toBe(1);
  await expect(page.getByRole('button', { name: '볼일 보는 중…' })).toBeDisabled();
  await pass(page, LIMIT + 1000);
  await expect(page.locator('.toilet-error')).toContainText('응답이 늦어 결과를 받지 못했어요', { timeout: 3000 });
  // One push in thirty bursts at once: either way the screen follows the server.
  const after = (await read<ToiletResponse>(friend, '/api/toilet')).toilet.current!;
  expect(after.pushes).toHaveLength(1);
  await expect(page.locator('.toilet-stage')).toContainText(after.status === 'burst' ? '차례에 변기가 터졌어요!' : '수위 1/');
  await expect(push).toHaveCount(0);
});
