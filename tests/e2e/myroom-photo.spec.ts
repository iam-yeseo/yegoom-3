import { expect, test, type Browser, type Page } from '@playwright/test';
import { initial, point } from '../../src/myroom/layout';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { keepRoom, savedRoom, signIn as enter } from './room-account';

// A photo in the frame, on a real Worker and D1: what a player does with it, and what others get to see.
const PORT = 8863;
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  server = await startClockServers('myroom-photo', PORT, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
test.use({ baseURL: `http://localhost:${PORT}`, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, ...names: string[]) => { for (const name of names) await button(page, name).tap(); };
const file = (name: string) => `tests/fixtures/${name}`;
const notice = (page: Page) => page.locator('.mr-notice');
const said = (page: Page, text: string) => expect(notice(page)).toContainText(text);
const pick = (page: Page, name: string) => page.getByLabel('액자에 걸 사진').setInputFiles(file(name));
let address = 40;
const enterAs = (page: Page, username: string) => enter(page, `http://localhost:${PORT}`, `192.0.2.${address++}`, { username });

async function openFrame(page: Page) {
  await expect(button(page, '꾸미기')).toBeVisible();
  await button(page, '캐치마인드 액자 보기').press('Enter');
  await expect(page.getByRole('heading', { name: '액자', exact: true })).toBeVisible();
}
async function choose(page: Page, name: string) {
  await openFrame(page);
  await press(page, '내 사진');
  await pick(page, name);
  await expect(page.getByRole('heading', { name: '액자에 맞추기' })).toBeVisible();
}
async function hang(page: Page, name: string) {
  await choose(page, name);
  await press(page, '방에서 보기', '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  return (await savedRoom(page, `http://localhost:${PORT}`))!.room.frame!;
}
/** Somebody else, in a browser of their own. */
async function other(browser: Browser, username: string) {
  const context = await browser.newContext({ baseURL: `http://localhost:${PORT}`, serviceWorkers: 'block' }), page = await context.newPage();
  await enter(page, `http://localhost:${PORT}`, `192.0.2.${address++}`, { username, room: null });
  const get = (path: string) => page.request.get('/api' + path, { headers: { 'X-Expected-User-Id': 'e2e-' + username } });
  const send = (path: string, data: object, method: 'post' | 'put' = 'post') => page.request[method]('/api' + path, { data, headers: { Origin: `http://localhost:${PORT}`, 'X-Expected-User-Id': 'e2e-' + username } });
  return { page, get, send, sees: async (id: string) => (await get('/myroom/photos/' + id)).status(), close: () => context.close() };
}

test('a photo is fitted, seen on the wall, and hung only when everything has worked', async ({ page, browser }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await choose(page, 'photo-square.jpg');
  // Everybody will see this, and that is said before the button that does it.
  await press(page, '방에서 보기');
  const check = page.getByRole('dialog', { name: '이렇게 걸려요' });
  await expect(check).toContainText('액자에 걸면 예굼방의 다른 플레이어도 이 사진을 볼 수 있어요.');
  await expect(check).toContainText('다른 사람의 얼굴이나 개인정보가 담긴 사진은 허락 없이 올리지 말아 주세요.');
  // Nothing has been sent yet, and going back keeps what was fitted.
  await press(page, '취소');
  await expect(page.getByRole('heading', { name: '액자에 맞추기' })).toBeVisible();
  await press(page, '방에서 보기', '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  await expect(page.getByRole('img', { name: '액자에 걸린 사진' })).toBeVisible();
  const first = (await savedRoom(page, `http://localhost:${PORT}`))!.room.frame!;
  expect(first).toMatch(/^photo-/);

  const siwon = await other(browser, 'siwon');
  expect(await siwon.sees(first)).toBe(200);
  // It is still there after coming back, and can be changed for another one: the old address is worth nothing then.
  await page.reload();
  await expect(page.getByRole('img', { name: '액자에 걸린 사진' })).toBeVisible();
  await openFrame(page);
  await expect(page.locator('.mr-mine')).toContainText('전시 중2026년 10월 30일에 걸었어요');
  await button(page, '사진 바꾸기').isEnabled();
  await pick(page, 'photo-wide.webp');
  await press(page, '방에서 보기', '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  const second = (await savedRoom(page, `http://localhost:${PORT}`))!.room.frame!;
  expect([await siwon.sees(first), await siwon.sees(second)]).toEqual([404, 200]);

  await openFrame(page);
  await press(page, '사진 내리기');
  const down = page.getByRole('dialog', { name: '사진을 내릴까요?' });
  await expect(down).toContainText('다른 플레이어가 이미 화면을 저장했다면 그 그림까지 지울 수는 없어요.');
  await press(page, '그대로 두기', '사진 내리기');
  await down.getByRole('button', { name: '사진 내리기' }).tap();
  await said(page, '사진을 내리고 기본 그림을 걸었어요.');
  expect(await siwon.sees(second)).toBe(404);
  await expect(page.locator('.mr-picture')).toHaveCount(0);
  await siwon.close();
});

test('a photo is turned the way it was taken, and is neither mirrored nor squeezed', async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  let sent = '';
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/myroom/photos') sent = req.postDataJSON().photo; });
  await choose(page, 'photo-turned.jpg');
  /** The colours along a line down the middle and at the left edge, in the picture that was sent. */
  const colours = () => page.evaluate(async url => {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0);
    const at = (x: number, y: number) => { const [r, g, b] = context.getImageData(x * image.width, y * image.height, 1, 1).data; return b! > r! + 60 ? 'blue' : r! > b! + 90 ? 'red' : 'paper'; };
    return { ratio: image.width / image.height, seen: [at(.5, .1), at(.5, .9), at(.02, .5)] };
  }, sent);
  // The whole of it: red above, blue below, and paper beside it.
  await press(page, '전체 맞춤');
  await expect(page.getByText('사진이 모두 보여요. 남는 자리는 크림색 종이로 채워요.')).toBeVisible();
  await press(page, '방에서 보기', '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  let found = await colours();
  expect(found.ratio).toBeCloseTo(95.6 / 79.8, 1);
  expect(found.seen).toEqual(['red', 'blue', 'paper']);
  // Filling the frame, and pushed down until its upper end is there.
  await openFrame(page);
  await pick(page, 'photo-turned.jpg');
  const canvas = page.locator('.mr-photo-fit'), box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 240, { steps: 6 });
  await page.mouse.up();
  await press(page, '방에서 보기', '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  found = await colours();
  expect(found.seen[0]).toBe('red');
  expect(found.seen[2]).not.toBe('paper');
});

test('while a photo is on its way the old picture stays, and it can be stopped or sent once more', async ({ page, browser, baseURL }) => {
  await enterAs(page, 'min');
  await keepRoom(page, baseURL!, { frame: 'drawing-1' });
  await page.goto('/#/myroom');
  let go: (() => void) | undefined;
  const requests: string[] = [];
  await page.route('**/api/myroom/photos', async route => {
    requests.push(route.request().postDataJSON().requestId);
    if (requests.length === 1) { await new Promise<void>(resolve => { go = resolve; }); await route.abort().catch(() => {}); }
    else if (requests.length === 2) await route.abort();
    else await route.continue();
  });
  await choose(page, 'photo-wide.webp');
  await press(page, '방에서 보기', '액자에 걸기');
  await expect(page.getByText('사진을 거는 중이에요')).toBeVisible();
  await expect(page.getByText('끝날 때까지 지금 걸린 그림이 그대로 보여요.')).toBeVisible();
  await press(page, '취소');
  await expect(button(page, '액자에 걸기')).toBeEnabled();
  go?.();
  // The line breaks the next time. What was fitted is still there, and it is sent as the same photo.
  await press(page, '액자에 걸기');
  const failed = page.getByRole('alertdialog', { name: '사진을 걸지 못했어요' });
  await expect(failed).toContainText('지금 걸린 그림은 그대로예요. 고른 사진과 맞춘 자리도 남아 있어요.');
  expect((await savedRoom(page, baseURL!))!.room.frame).toBe('drawing-1');
  // The photo is there by now, but whether the room has taken it nobody says. It does not hang.
  await page.route('**/api/myroom/save', route => route.abort());
  await press(page, '다시 걸기');
  await expect(page.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
  const siwon = await other(browser, 'siwon');
  expect(await siwon.sees('photo-' + requests[2])).toBe(404);
  await page.unroute('**/api/myroom/save');
  await press(page, '다시 확인');
  await expect(failed).toBeVisible();
  await press(page, '다시 걸기');
  await said(page, '사진을 걸었어요.');
  expect(new Set(requests).size).toBe(1);
  expect(requests).toHaveLength(3);
  expect((await savedRoom(page, baseURL!))!.room.frame).toBe('photo-' + requests[0]);
  await siwon.close();
});

test('when another device was first, the player chooses what hangs there', async ({ page, baseURL }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  // Only the furniture was moved: both changes fit into one room, and nobody is asked.
  await keepRoom(page, baseURL!, { layout: { ...initial, stool: { ...point(6, 3), turn: 0 } } });
  await press(page, '방에서 보기', '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ stool: { x: point(6, 3).x } });

  await openFrame(page);
  await pick(page, 'photo-square.jpg');
  await keepRoom(page, baseURL!, { frame: 'drawing-1' });
  await press(page, '방에서 보기', '액자에 걸기');
  const clash = page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
  await expect(clash).toContainText('다른 기기에서 우산 그림을 먼저 걸었어요.');
  await expect(clash.getByRole('button', { name: '고른 쪽 걸기' })).toBeDisabled();
  await clash.getByRole('button', { name: /우산 그림/ }).tap();
  await press(page, '고른 쪽 걸기');
  await said(page, '우산 그림을 그대로 두었어요.');
  await expect(page.getByRole('img', { name: '액자에 걸린 그림 우산' })).toBeVisible();

  await choose(page, 'photo-square.jpg');
  await keepRoom(page, baseURL!, { frame: 'drawing-2' });
  await press(page, '방에서 보기', '액자에 걸기');
  await expect(clash).toContainText('다른 기기에서 바다 그림을 먼저 걸었어요.');
  await clash.getByRole('button', { name: /고른 사진/ }).tap();
  await press(page, '고른 쪽 걸기');
  await said(page, '사진을 걸었어요.');
  expect((await savedRoom(page, baseURL!))!.room.frame).toMatch(/^photo-/);
});

test('what cannot be hung is not sent', async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  const sent: string[] = [];
  page.on('request', req => { if (req.url().includes('/myroom/photos')) sent.push(req.url()); });
  await openFrame(page);
  await press(page, '내 사진');
  const input = page.getByLabel('액자에 걸 사진'), refused = page.getByRole('dialog', { name: '이 사진은 열 수 없어요' });
  for (const what of [{ name: 'a.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') }, { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') },
    { name: 'a.heic', mimeType: 'image/heic', buffer: Buffer.from('ftypheic') }, { name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) }]) {
    await input.setInputFiles(what);
    await expect(refused).toContainText('아이폰 사진(HEIC)이 열리지 않는다면');
    await refused.getByText('닫기', { exact: true }).tap();
  }
  expect(sent).toEqual([]);
});

test('an operator takes a photo down, and its owner is told once', async ({ page, browser, baseURL }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  const id = await hang(page, 'photo-square.jpg');
  const siwon = await other(browser, 'siwon'), admin = await other(browser, 'admin');
  expect((await siwon.send(`/myroom/photos/${id}/report`, { reason: 'privacy' })).status()).toBe(200);
  expect(await siwon.sees(id)).toBe(404);
  await admin.page.setViewportSize({ width: 390, height: 844 });
  await admin.page.goto('/#/admin/photos');
  const card = admin.page.getByRole('region', { name: '신고', exact: true });
  await expect(card).toContainText('민트의 마이룸 사진');
  await expect(card).toContainText('1명이 알림');
  await expect(card).toContainText('개인정보');
  await expect(card.locator('img')).toBeVisible();
  await card.getByRole('button', { name: '사진 내리기' }).click();
  const sure = admin.page.getByRole('dialog', { name: '이 사진만 내릴까요?' });
  await expect(sure).toContainText('민트의 방은 계속 구경할 수 있고');
  await sure.getByRole('button', { name: '사진 내리기' }).click();
  await expect(card).toContainText('확인할 신고가 없어요');
  expect(await admin.sees(id)).toBe(404);

  await page.reload();
  const told = page.getByRole('alertdialog', { name: '운영자가 사진을 내렸어요' });
  await expect(told).toContainText('방과 다른 전시는 그대로 보여요.');
  await expect(page.locator('.mr-picture')).toHaveCount(0);
  await press(page, '액자 열기');
  await expect(page.getByRole('heading', { name: '액자', exact: true })).toBeVisible();
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  await expect(told).toHaveCount(0);
  expect((await savedRoom(page, baseURL!))!.room.frame).toBeNull();
  await siwon.close(); await admin.close();
});
