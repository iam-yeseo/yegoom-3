import { expect, test, type Browser, type Page } from '@playwright/test';
import { FEATURES } from '../../shared/balance';
import type { MysteryState } from '../../shared/mystery/types';
import { begin, close, deduce, dialog, enter, face, hearEveryone, look, openDrawer, openSafe, target, tool, useFromBag } from './mystery-steps';

// 예굼탐정단 signed in: the Worker judges every action, keeps the run and the
// board. These run once the game is released (FEATURES.mystery); until then
// /api/mystery answers 404 and the route is closed to signed-in players.
test.skip(!FEATURES.mystery, '예굼탐정단 is not released yet (FEATURES.mystery is off)');
test.use({ serviceWorkers: 'block' });
test.setTimeout(120_000);
const ROUTE = '/#/play/mystery';

async function login(page: Page, username: string, ip: string) {
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': ip });
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: 'http://localhost:8788', 'CF-Connecting-IP': ip },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}
async function device(browser: Browser, username: string, ip: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, username, ip);
  return page;
}
const state = async (page: Page) => (await page.request.get('/api/mystery?episode=ep01')).json() as Promise<MysteryState>;
const gold = async (page: Page) => ((await (await page.request.get('/api/bootstrap')).json()) as { user: { gold: number } }).user.gold;
async function clear(page: Page) {
  await openSafe(page);
  await openDrawer(page);
  await look(page, '북쪽', '빈 전시함');
  await hearEveryone(page);
  await deduce(page, '보리', ['재고 카드', '이동표']);
  await close(page);
  await face(page, '북쪽');
  await useFromBag(page, '비상키');
  await target(page, '출입문').click();
  await enter(page, '3142');
}

test('예굼탐정단 signed in: the run is kept by the server and picked up on another device', async ({ browser }) => {
  const phone = await device(browser, 'siwon', '192.0.2.61');
  const errors: string[] = [];
  phone.on('pageerror', error => errors.push(error.message));
  await phone.goto('/#/games');
  await phone.locator('.solo-tile', { hasText: '예굼탐정단' }).click();
  await expect(phone).toHaveURL(/#\/play\/mystery$/);
  await expect(phone.locator('.mystery-episode')).toHaveCount(12);
  await begin(phone, ROUTE);
  // What the server sends holds nothing the run has not earned yet.
  const fresh = await state(phone);
  expect(fresh).toMatchObject({ status: 'ready', canPlay: true, view: { clues: {}, hints: {}, run: { status: 'playing' } } });
  expect(JSON.stringify(fresh)).not.toMatch(/3142|0915|suspect_bori/);

  await openDrawer(phone);
  await face(phone, '서쪽');
  await phone.getByRole('button', { name: '저장', exact: true }).click();
  await expect(phone.locator('.mystery-status')).toContainText('저장했어요');
  expect((await state(phone)).view!.run).toMatchObject({ sceneId: 'west', solvedPuzzleIds: ['p1'], readClueIds: ['clue_exit_order'] });

  // The game is closed and opened on another device: the same run, in the same place.
  const laptop = await device(browser, 'siwon', '192.0.2.62');
  await laptop.goto(ROUTE);
  await expect(laptop.locator('.mystery-episode').first()).toContainText('조사 중');
  await laptop.locator('.mystery-episode').first().click();
  await expect(laptop.locator('.mystery-lobby')).toContainText('마지막 저장');
  await laptop.getByRole('button', { name: '이어하기' }).click();
  await expect(laptop.locator('.mystery-nav strong')).toHaveText('서쪽');
  await expect(tool(laptop, '가방')).toContainText('1');
  await openSafe(laptop);
  // The first device has not seen that: it is told, and nothing is overwritten.
  await target(phone, '기호 책').click();
  await expect(phone.getByRole('dialog').filter({ hasText: '다른 곳에서 진행이 바뀌었어요' })).toBeVisible();
  await phone.getByRole('button', { name: '최신 상태 불러오기' }).click();
  await expect(tool(phone, '가방')).toContainText('3');
  expect((await state(phone)).view!.run.solvedPuzzleIds).toEqual(['p1', 'p2']);
  // A reload in the middle changes nothing either.
  await phone.reload();
  await phone.getByRole('button', { name: '이어하기' }).click();
  await expect(target(phone, '금고')).toContainText('열림');
  expect(errors).toEqual([]);
});

test('예굼탐정단 signed in: the first clear goes on everyone\'s board; a replay does not', async ({ browser }) => {
  const min = await device(browser, 'min', '192.0.2.63');
  const before = await gold(min);
  await begin(min, ROUTE);
  await clear(min);
  await expect(min.locator('.mystery-ending')).toContainText('일반 탈출');
  await expect(min.locator('.mystery-registered')).toContainText('리더보드에 등록됐어요');
  const first = (await state(min)).progress.firstClear!;
  expect(first).toMatchObject({ ending: 'normal', wrongAttempts: 0 });
  expect(await gold(min)).toBe(before + first.rewardGold);

  // Another player sees it without having played.
  const yeseo = await device(browser, 'yeseo', '192.0.2.64');
  await yeseo.goto(ROUTE);
  // The later episodes are listed, and stay shut until the one before them is cleared.
  await expect(yeseo.locator('.mystery-episode')).toHaveCount(12);
  await expect(yeseo.locator('.mystery-episode').nth(1)).toBeDisabled();
  await expect(yeseo.locator('.mystery-episode').nth(1)).toContainText('잠김');
  await yeseo.locator('.mystery-episode').first().click();
  await expect(yeseo.locator('.mystery-board li')).toHaveCount((await state(yeseo)).board.length);
  await expect(yeseo.locator('.mystery-board li').filter({ hasText: 'min' })).toBeVisible();
  await expect(yeseo.getByRole('button', { name: '조사 시작' })).toBeVisible();
  // Which ending someone reached is not on the board.
  expect(JSON.stringify((await state(yeseo)).board)).not.toMatch(/normal|ending/);

  // EP.02 is open to this player now; EP.03 is still locked, and cannot be forced open through the API.
  const forced = await min.request.post('/api/mystery/runs', { headers: { Origin: 'http://localhost:8788', 'X-Expected-User-Id': 'e2e-min' }, data: { episodeId: 'ep03', requestId: 'forced-start-0123456789abcdef' } });
  expect(forced.status()).toBe(403);
  expect(await forced.json()).toMatchObject({ error: { code: 'EPISODE_LOCKED' } });
  // Playing again is allowed and changes neither the record nor the gold.
  await min.getByRole('button', { name: '다시 조사하기' }).click();
  await dialog(min).getByRole('button', { name: '건너뛰기' }).click();
  await clear(min);
  await expect(min.locator('.mystery-registered')).toContainText('다시 플레이한 기록이에요');
  const after = await state(min);
  expect(after.progress.firstClear).toEqual(first);
  expect(after.board.filter(entry => entry.username === 'min')).toHaveLength(1);
  expect(await gold(min)).toBe(before + first.rewardGold);
  await min.getByRole('button', { name: '에피소드 로비로' }).click();
  await expect(min.locator('.mystery-lobby')).toContainText('리더보드와 보상에는 반영되지 않아요');
  await expect(min.locator('.mystery-board li.is-me')).toHaveCount(1);
});

test('예굼탐정단 signed in: administrators watch the board but do not play', async ({ browser }) => {
  const admin = await device(browser, 'admin', '192.0.2.65');
  await admin.goto(ROUTE);
  await expect(admin.locator('.mystery-page')).toContainText('운영자는 조사하지 않아요');
  await admin.locator('.mystery-episode').first().click();
  await expect(admin.locator('.mystery-lobby')).toContainText('운영자는 조사하지 않아요');
  await expect(admin.getByRole('button', { name: '조사 시작' })).toHaveCount(0);
  const refused = await admin.request.post('/api/mystery/runs', { headers: { Origin: 'http://localhost:8788', 'X-Expected-User-Id': 'e2e-admin' }, data: { episodeId: 'ep01', requestId: 'admin-start-0123456789abcdef' } });
  expect(refused.status()).toBe(403);
});
