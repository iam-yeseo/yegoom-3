import { expect, request, test, type APIRequestContext, type Page, type Request } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BINGO_RULES, CATCHMIND_RULES, TOILET_RULES } from '../../shared/balance';
import type { BingoResponse, BootstrapResponse, CatchmindResponse, CatchmindRound, ToiletResponse } from '../../shared/types';
import { releaseClock, startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';

/** A phone that slept or changed networks can leave a request without an
 * answer or an error. The home screen, the ranking, Catchmind, Bingo and Toilet
 * must give it up and keep refreshing. */
const origin = 'http://localhost:8873';
const now = '2026-10-30T00:00:00Z';
const LIMIT = 12_000;
/** How often the home screen and the ranking read again. */
const HOME_POLL = 30_000;
let servers: ClockServers;
let friend: APIRequestContext;
test.use({ baseURL: origin, serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  servers = await startClockServers('stalled-refresh', 8873, [now]);
  friend = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin, 'CF-Connecting-IP': '192.0.2.243' } });
  await login(friend, 'siwon');
});
/** Reads and writes still waiting for the server, without the ones a test swallowed. */
const waiting = new Set<Request>();
test.beforeEach(async ({ page }) => {
  waiting.clear();
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) waiting.add(request); });
  page.on('requestfinished', request => { waiting.delete(request); });
  page.on('requestfailed', request => { waiting.delete(request); });
  await page.clock.install({ time: new Date(now) });
});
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
/** From now on the server's answers say that min has a new nickname. */
const NEW_NAME = '새별명';
async function renamed(page: Page) {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch(), body = await response.json() as BootstrapResponse;
    await route.fulfill({ response, json: { ...body, user: { ...body.user, displayName: NEW_NAME },
      players: body.players.map(player => player.username === 'min' ? { ...player, displayName: NEW_NAME } : player) } });
  });
}
/** From now on the server's answers show this draft, whatever the real board is. */
async function drafted(page: Page, by: string, number: number) {
  const { players } = await read<BootstrapResponse>(friend, '/api/bootstrap');
  const player = (username: string) => { const found = players.find(player => player.username === username)!; return { ...found, character: found.character ?? 'cat' as const }; };
  const mine = by === 'min', drawer = player(by);
  const round: CatchmindRound = { id: `draft-${number}`, number, status: 'draft', drawer, word: null, image: null, wrongCount: 0, hint: null,
    winner: null, winnerScored: false, endReason: null, publishedAt: null, endedAt: null, guesses: [] };
  const board = async (): Promise<CatchmindResponse> => ({ version: 1000 + number, viewerId: 'e2e-min', serverTime: now, catchmind: {
    round, turn: drawer, nextDrawer: player(mine ? 'siwon' : 'min'), previousRound: null, canClaim: false, canPublish: mine, canGuess: false,
    canEnd: false, canNext: false, canSkip: false, skipAvailableAt: null } });
  await page.route(/\/api\/catchmind(\?.*)?$/, async route => route.fulfill({ json: await board() }));
  return board;
}
/** A real round, published by the friend, for others to guess. */
async function friendPublishes(): Promise<CatchmindRound> {
  const drawing = `data:image/webp;base64,${readFileSync('tests/fixtures/drawing-canvas-680.webp').toString('base64')}`;
  const board = async () => (await read<CatchmindResponse>(friend, '/api/catchmind')).catchmind;
  if (!(await board()).round) await write(friend, '/api/catchmind/claim', { requestId: crypto.randomUUID(), roundId: null });
  const { id, status } = (await board()).round!;
  if (status === 'draft') await write(friend, '/api/catchmind/publish', { requestId: crypto.randomUUID(), roundId: id, word: '선인장', image: drawing });
  return (await board()).round!;
}
async function guess(page: Page, answer: string) {
  await page.getByRole('textbox', { name: '캐치마인드 정답', exact: true }).fill(answer);
  await page.getByRole('button', { name: '정답', exact: true }).click();
  await expect(page.getByRole('button', { name: '확인 중…', exact: true })).toBeDisabled();
}
/** The phone slept for an hour: its clock moved, but no timer ran. */
async function wake(page: Page) {
  await page.clock.setSystemTime(new Date(Date.parse(now) + 60 * 60_000));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}
/** Takes the next matching request and never answers it. With `reachServer`
 * the server does the work and only its answer is lost. */
async function swallow(page: Page, url: string | RegExp, method: 'GET' | 'POST', reachServer = false) {
  const taken: Request[] = [];
  await page.route(url, async route => {
    if (taken.length || route.request().method() !== method) return route.fallback();
    if (reachServer) await route.fetch();
    taken.push(route.request());
    waiting.delete(route.request());
  });
  return taken;
}
/** Time passes on the device in steps, so real answers can arrive on the way.
 * The clock stops first: a slow test machine must not add its own time. It also
 * stands still while the server answers, or a quarter of a second there would be
 * the twelve seconds after which the app gives up. */
async function pass(page: Page, ms: number) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  for (let left = ms - 1000; left > 0; left -= 1000) {
    await page.clock.runFor(Math.min(left, 1000));
    await new Promise(resolve => setTimeout(resolve, 20));
    await expect.poll(() => waiting.size, { intervals: [10], timeout: 5000 }).toBe(0);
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
  await expect(page.getByText('게임 방법과 점수')).toBeVisible({ timeout: 3000 });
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
  await expect(page.getByText(/^수위 0 \//)).toBeVisible();
  await friendPushed(page);
  const stalled = await swallow(page, '**/api/toilet?**', 'GET');
  await pass(page, TOILET_RULES.pollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  await expect(page.getByText(/^수위 0 \//)).toBeVisible();
  await pass(page, LIMIT + TOILET_RULES.pollIntervalMs);
  await expect(page.getByText(/^수위 1 \//)).toBeVisible({ timeout: 3000 });
});

test('toilet: a phone that wakes up reads at once instead of waiting for the read it slept through', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/play/toilet');
  await expect(page.getByText(/^수위 0 \//)).toBeVisible();
  await friendPushed(page);
  const stalled = await swallow(page, '**/api/toilet?**', 'GET');
  await pass(page, TOILET_RULES.pollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  await wake(page);
  await expect(page.getByText(/^수위 1 \//)).toBeVisible({ timeout: 3000 });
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
  await expect(page.locator('.toilet-stage')).toContainText(after.status === 'burst' ? '차례에 변기가 터졌어요!' : '수위 1 /');
  await expect(push).toHaveCount(0);
});

for (const screen of [
  { name: 'home', path: '/#/', person: '.room-name' },
  { name: 'ranking', path: '/#/ranking', person: '.podium-name' },
]) {
  test(`${screen.name}: a read that is never answered is given up, and the next one shows what changed`, async ({ page }) => {
    await login(page.request, 'min');
    await page.goto(screen.path);
    await expect(page.locator(screen.person).filter({ hasText: 'min' })).toBeVisible();
    await renamed(page);
    const stalled = await swallow(page, '**/api/bootstrap', 'GET');
    await pass(page, HOME_POLL + 1000);
    expect(stalled).toHaveLength(1);
    await pass(page, LIMIT + HOME_POLL);
    await expect(page.locator(screen.person).filter({ hasText: NEW_NAME })).toBeVisible({ timeout: 3000 });
    await expect(page.locator('.connection-banner')).toHaveCount(0);
  });
}

test('home: a phone that wakes up reads at once instead of waiting for the read it slept through', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/');
  await expect(page.locator('.room-name')).toContainText('min');
  await renamed(page);
  const stalled = await swallow(page, '**/api/bootstrap', 'GET');
  await pass(page, HOME_POLL + 1000);
  expect(stalled).toHaveLength(1);
  await wake(page);
  await expect(page.locator('.room-name')).toContainText(NEW_NAME, { timeout: 3000 });
});

test('catchmind: a read that is never answered is given up, and the next one shows that a friend is drawing', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/play/catchmind');
  await expect(page.getByText('게임 방법과 보상', { exact: true })).toBeVisible();
  await expect(page.getByText('그림을 불러오는 중…')).toHaveCount(0);
  await drafted(page, 'siwon', 77);
  const stalled = await swallow(page, '**/api/catchmind?**', 'GET');
  await pass(page, CATCHMIND_RULES.idlePollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  await pass(page, LIMIT + CATCHMIND_RULES.idlePollIntervalMs);
  await expect(page.getByText('제 77판')).toBeVisible({ timeout: 3000 });
  await expect(page.locator('.cm-error')).toHaveCount(0);
});

test('catchmind: a phone that wakes up reads at once instead of waiting for the read it slept through', async ({ page }) => {
  await login(page.request, 'min');
  await page.goto('/#/play/catchmind');
  await expect(page.getByText('게임 방법과 보상', { exact: true })).toBeVisible();
  await expect(page.getByText('그림을 불러오는 중…')).toHaveCount(0);
  await drafted(page, 'siwon', 78);
  const stalled = await swallow(page, '**/api/catchmind?**', 'GET');
  await pass(page, CATCHMIND_RULES.idlePollIntervalMs + 1000);
  expect(stalled).toHaveLength(1);
  await wake(page);
  await expect(page.getByText('제 78판')).toBeVisible({ timeout: 3000 });
});

test('catchmind: the drawer, who does not poll, still reads again after a read that is never answered', async ({ page }) => {
  await login(page.request, 'min');
  await drafted(page, 'min', 79);
  await page.goto('/#/play/catchmind');
  await expect(page.getByLabel('그림 그리는 캔버스', { exact: true })).toBeVisible();
  let reads = 0;
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/catchmind') reads++; });
  const stalled = await swallow(page, '**/api/catchmind?**', 'GET');
  // Coming back to the screen is the only thing that reads here.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => stalled.length).toBe(1);
  await pass(page, LIMIT + 1000);
  await expect(page.locator('.cm-error')).toContainText('연결이 늦어지고 있어요. 다시 불러올게요.', { timeout: 3000 });
  await pass(page, CATCHMIND_RULES.idlePollIntervalMs + 1000);
  await expect(page.locator('.cm-error')).toHaveCount(0, { timeout: 3000 });
  expect(reads).toBe(2);
  await pass(page, CATCHMIND_RULES.idlePollIntervalMs * 2);
  expect(reads).toBe(2);
});

test('catchmind: when the answer to a guess is lost, the board goes on and the same guess can be confirmed after a reload', async ({ page }) => {
  const before = await friendPublishes();
  await login(page.request, 'min');
  await page.goto('/#/play/catchmind');
  const lost = await swallow(page, '**/api/catchmind/guess', 'POST', true);
  const answer = `오답 ${before.wrongCount + 1}`;
  await guess(page, answer);
  await expect.poll(() => lost.length).toBe(1);
  await expect(page.locator('.cm-pending')).toHaveCount(0);
  await pass(page, LIMIT + CATCHMIND_RULES.pollIntervalMs);
  // The server did the work: the refresh shows it, and the receipt still waits.
  await expect(page.getByRole('list', { name: '모두의 답', exact: true })).toContainText(answer, { timeout: 3000 });
  const confirm = page.getByRole('button', { name: '처리 결과 다시 확인', exact: true });
  await expect(confirm).toBeEnabled();
  await page.clock.resume();
  await page.reload();
  const again = page.waitForRequest('**/api/catchmind/guess');
  await confirm.click();
  expect((await again).postDataJSON()).toEqual(lost[0]!.postDataJSON());
  await expect(confirm).toHaveCount(0);
  const after = (await read<CatchmindResponse>(friend, '/api/catchmind')).catchmind.round!;
  expect(after.wrongCount).toBe(before.wrongCount + 1);
});

test('catchmind: a guess that is never answered does not stop the refresh of the home screen', async ({ page }) => {
  await friendPublishes();
  await login(page.request, 'min');
  await page.goto('/#/play/catchmind');
  const stalled = await swallow(page, '**/api/catchmind/guess', 'POST');
  await guess(page, '답 없는 답');
  await expect.poll(() => stalled.length).toBe(1);
  await page.evaluate(() => { location.hash = '/'; });
  await expect(page.locator('.room-name')).toContainText('min');
  await renamed(page);
  await pass(page, LIMIT + HOME_POLL);
  await expect(page.locator('.room-name')).toContainText(NEW_NAME, { timeout: 3000 });
});

test('catchmind: a drawing has a minute to go up, and one that is never answered is sent again as it was', async ({ page }) => {
  await login(page.request, 'min');
  const board = await drafted(page, 'min', 80);
  await page.goto('/#/play/catchmind');
  await page.getByLabel('친구들이 맞힐 정답', { exact: true }).fill('선인장');
  const canvas = page.getByLabel('그림 그리는 캔버스', { exact: true });
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * .25, box.y + box.height * .5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .75, box.y + box.height * .5, { steps: 4 });
  await page.mouse.up();
  await page.route('**/api/catchmind/publish', async route => {
    const draft = await board(), { word } = route.request().postDataJSON() as { word: string };
    await route.fulfill({ json: { ...draft, version: 2000, catchmind: { ...draft.catchmind, canPublish: false, canEnd: true,
      round: { ...draft.catchmind.round!, status: 'open', word, publishedAt: now } } } });
  });
  const stalled = await swallow(page, '**/api/catchmind/publish', 'POST');
  await page.getByRole('button', { name: '그림 올리기', exact: true }).click();
  await expect.poll(() => stalled.length).toBe(1);
  // A slow line can need longer than an ordinary answer to carry the picture.
  await pass(page, 50_000);
  await expect(page.getByRole('button', { name: '그림 올리는 중…', exact: true })).toBeDisabled();
  const confirm = page.getByRole('button', { name: '처리 결과 다시 확인', exact: true });
  await expect(confirm).toHaveCount(0);
  await pass(page, 11_000);
  await expect(confirm).toBeEnabled({ timeout: 3000 });
  await expect(canvas).toBeVisible();
  const again = page.waitForRequest('**/api/catchmind/publish');
  await confirm.click();
  expect((await again).postDataJSON()).toEqual(stalled[0]!.postDataJSON());
  await expect(page.locator('.pg-prompt')).toContainText('선인장');
  await expect(confirm).toHaveCount(0);
});
