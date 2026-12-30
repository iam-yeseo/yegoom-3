import { expect, test, type Browser, type Page } from '@playwright/test';
import { initial, point, type Layout } from '../../src/myroom/layout';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { keepRoom, savedRoom, signIn } from './room-account';

// Two players in browsers of their own on a real Worker and D1: one keeps a room, the other one looks at it.
const PORT = 8864, base = `http://localhost:${PORT}`;
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  server = await startClockServers('myroom-visit', PORT, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
const phone = { baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' } as const;
test.use(phone);

let address = 80;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const said = (page: Page, text: string) => expect(page.locator('.mr-notice')).toContainText(text);
const title = (page: Page, text: string) => expect(page.locator('.mr-top h1')).toHaveText(text);
const enter = (page: Page, username: string, options: Parameters<typeof signIn>[3] = {}) => signIn(page, base, `192.0.2.${address++}`, { username, ...options });
async function other(browser: Browser, username: string, options: Parameters<typeof signIn>[3] = { room: null }) {
  const context = await browser.newContext(phone), page = await context.newPage();
  await enter(page, username, options);
  return page;
}
const photo = { name: 'photo-square.jpg' };
/** The address of the room of whoever is signed in there. */
async function roomOf(page: Page, username: string): Promise<string> {
  const answer = await page.request.get('/api/myroom', { headers: { 'X-Expected-User-Id': 'e2e-' + username } });
  return (await answer.json()).roomId;
}
/** Everything this page asks of the server that could change something. */
function writes(page: Page) {
  const list: string[] = [];
  page.on('request', req => { if (req.method() !== 'GET' && new URL(req.url()).pathname.startsWith('/api/')) list.push(req.method() + ' ' + new URL(req.url()).pathname); });
  return list;
}
const furnished: Layout = { ...initial, size: 10, look: { ...initial.look, who: 'cat', paper: 'star', floor: 'mint' }, sofa: { ...point(7, 4), turn: 1 } };

test('a room is found in the list, looked at, and left as it was', async ({ page, browser }) => {
  await enter(page, 'min', { room: { layout: furnished, dolls: { dolls: [1, null, 5, null, null, null], chosen: true }, frame: 'drawing-1' } });
  const before = await savedRoom(page, base);
  const siwon = await other(browser, 'siwon');
  await siwon.goto('/#/myroom');
  await expect(button(siwon, '꾸미기')).toBeVisible();
  const kept = () => siwon.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith('yegoom:myroom')));
  const sent = writes(siwon), stored = await kept();
  await button(siwon, '방 구경').tap();
  await title(siwon, '방 구경');
  const card = siwon.getByRole('button', { name: /민트/ });
  await expect(card).toContainText('10×10칸 · ');
  await expect(card).toContainText('바꿨어요');
  await card.tap();
  await title(siwon, '민트의 방');
  const stage = siwon.locator('[data-room-stage]');
  await expect(stage).toHaveAttribute('data-size', '10');
  await expect(stage.locator('[data-piece=sofa]')).toHaveAttribute('data-turn', '1');
  await expect(siwon.getByRole('img', { name: '별밤 벽지와 민트 바닥이 있는 민트의 방' })).toBeVisible();
  // There is nothing here to decorate, to sit on or to walk with.
  await expect(button(siwon, '꾸미기')).toHaveCount(0);
  await expect(siwon.getByRole('button', { name: /앉기$/ })).toHaveCount(0);

  await button(siwon, '민트 님에게 인사하기').press('Enter');
  await said(siwon, '민트 님이 손을 흔들어요!');
  await expect(siwon.locator('[data-piece=girl]')).toHaveAttribute('data-greeting', 'true');

  await button(siwon, '진열한 인형 보기').tap();
  const dolls = siwon.getByRole('dialog', { name: '진열한 인형' });
  await expect(dolls.getByRole('button', { name: '위 칸 왼쪽 자리, 간호사 치이카와', exact: true })).toBeVisible();
  await expect(dolls.getByRole('img', { name: '위 칸 가운데 자리, 비어 있음' })).toBeVisible();
  await button(siwon, '방으로 돌아가기').tap();
  await expect(dolls).toHaveCount(0);

  // The phone's own way back closes the picture first, and only then leaves the room.
  await button(siwon, '캐치마인드 액자 보기').press('Enter');
  const picture = siwon.getByRole('dialog', { name: '걸어 둔 그림' });
  await expect(picture).toContainText('우산');
  await expect(picture).toContainText('캐치마인드에서 그린 그림이에요.');
  await expect(picture.getByRole('button', { name: /알리기/ })).toHaveCount(0);
  await siwon.goBack();
  await expect(picture).toHaveCount(0);
  await title(siwon, '민트의 방');

  await button(siwon, '확대').tap();
  await expect(button(siwon, '기본 크기')).toHaveText('125%');
  await button(siwon, '내 방으로 돌아가기').tap();
  await title(siwon, '내 방');
  await expect(button(siwon, '꾸미기')).toBeVisible();
  expect(sent).toEqual([]);
  expect(await kept()).toEqual(stored);
  expect(await savedRoom(page, base)).toEqual(before);
  await siwon.context().close();
});

test('an invitation leads through the login to the room it was for', async ({ page, browser }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await enter(page, 'min', { room: { layout: furnished, dolls: null, frame: null } });
  await page.goto('/#/myroom');
  await button(page, '초대 링크 복사').tap();
  await said(page, '초대 링크를 복사했어요.');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`${base}/#/myroom/visit/${await roomOf(page, 'min')}`);

  // The clipboard may be refused. Then the address can be taken from the window.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
  await button(page, '초대 링크 복사').tap();
  const window = page.getByRole('dialog', { name: '링크를 직접 복사해 주세요' });
  await expect(window).toContainText(link);
  await expect(window).toContainText('로그인한 예굼방 플레이어만 들어올 수 있어요.');
  await button(page, '다시 복사').tap();
  await expect(window.getByRole('alert')).toContainText('아직 복사하지 못했어요.');
  await window.getByText('닫기', { exact: true }).tap();
  await expect(window).toHaveCount(0);

  const guest = await (await browser.newContext(phone)).newPage();
  await guest.goto(link);
  await expect(guest.getByRole('heading', { name: '초대받은 방이 있어요' })).toBeVisible();
  await button(guest, '로그인하기').tap();
  await guest.getByLabel('아이디').fill('siwon');
  await guest.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await button(guest, '예굼방 들어가기').tap();
  await title(guest, '민트의 방');
  await expect(guest.locator('[data-room-stage]')).toHaveAttribute('data-size', '10');
  await expect(guest.getByText('방 안을 눌러 구경해 보세요.')).toBeVisible();
  await button(guest, '방 목록으로').tap();
  await title(guest, '방 구경');
  await guest.context().close();

  // One's own address is one's own room, and going back does not lead into a circle.
  await page.goto('/#/');
  await page.goto(link);
  await title(page, '내 방');
  expect(new URL(page.url()).hash).toBe('#/myroom');
});

test('addresses that lead nowhere, and a server that does not answer', async ({ page }) => {
  await enter(page, 'siwon');
  await page.goto('/#/myroom/visit/r_nobody');
  await expect(page.getByRole('heading', { name: '지금은 들어갈 수 없는 방이에요' })).toBeVisible();
  await page.route('**/api/myroom/visits', route => route.abort());
  await button(page, '다른 방 구경하기').tap();
  await expect(page.getByRole('heading', { name: '방 목록을 불러오지 못했어요' })).toBeVisible();
  await page.unroute('**/api/myroom/visits');
  await button(page, '다시 불러오기').tap();
  await expect(page.getByText(/구경할 수 있는 방 \d+곳/)).toBeVisible();
  await page.route('**/api/myroom/visits/*', route => route.abort());
  await page.locator('.mr-visit').first().tap();
  await expect(page.getByRole('heading', { name: '방을 불러오지 못했어요' })).toBeVisible();
  await page.unroute('**/api/myroom/visits/*');
  await button(page, '다시 들어가기').tap();
  await expect(button(page, '내 방으로 돌아가기')).toBeVisible();
  await expect(page.locator('[data-room-stage]')).toBeVisible();
  await page.route('**/api/myroom/visits', route => route.fulfill({ json: { rooms: [] } }));
  await page.goto('/#/myroom');
  await button(page, '방 구경').tap();
  await expect(page.getByRole('heading', { name: '아직 구경할 다른 방이 없어요' })).toBeVisible();
  await expect(button(page, '초대 링크 복사')).toBeVisible();
});

test('the list is where it was left', async ({ page }) => {
  await enter(page, 'siwon');
  const real = await (await page.request.get('/api/myroom/visits', { headers: { 'X-Expected-User-Id': 'e2e-siwon' } })).json();
  const rooms = Array.from({ length: 30 }, (_, i) => ({ ...real.rooms[0], ...(i === 20 ? {} : { roomId: 'r_' + i, name: `${i}번 방` }) }));
  await page.route('**/api/myroom/visits', route => route.fulfill({ json: { rooms } }));
  await page.goto('/#/myroom/visits');
  const list = page.locator('.mr-page-scroll'), there = page.getByRole('button', { name: new RegExp(real.rooms[0].name) });
  await there.scrollIntoViewIfNeeded();
  const top = await list.evaluate(el => el.scrollTop);
  expect(top).toBeGreaterThan(600);
  await there.tap();
  await expect(button(page, '내 방으로 돌아가기')).toBeVisible();
  await button(page, '방 목록으로').tap();
  await title(page, '방 구경');
  expect(await list.evaluate(el => el.scrollTop)).toBe(top);
  await there.tap();
  await expect(button(page, '내 방으로 돌아가기')).toBeVisible();
  await page.goBack();
  await title(page, '방 구경');
  expect(await list.evaluate(el => el.scrollTop)).toBe(top);
  // Opened anew it begins at its beginning.
  await button(page, '내 방으로').tap();
  await button(page, '방 구경').tap();
  await expect(page.getByRole('button', { name: /^0번 방/ })).toBeInViewport();
});

test('a photo is seen, told about, and gone for whoever told; nothing of the room before stays behind', async ({ page, browser }) => {
  await enter(page, 'min', { room: { layout: furnished, dolls: null, frame: null } });
  await page.goto('/#/myroom');
  await expect(button(page, '꾸미기')).toBeVisible();
  await button(page, '캐치마인드 액자 보기').press('Enter');
  await button(page, '내 사진').tap();
  await page.getByLabel('액자에 걸 사진').setInputFiles('tests/fixtures/' + photo.name);
  await button(page, '방에서 보기').tap();
  await button(page, '액자에 걸기').tap();
  await said(page, '사진을 걸었어요.');
  const siwon = await other(browser, 'siwon'), room = await roomOf(page, 'min');
  await siwon.goto('/#/myroom/visit/' + room);
  await button(siwon, '걸어 둔 사진 보기').tap();
  const seen = siwon.getByRole('dialog', { name: '걸어 둔 사진' });
  await expect(seen).toContainText('민트 님이 건 사진이에요.');
  await expect.poll(() => seen.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
  const blob = await seen.locator('img').getAttribute('src');
  await siwon.setViewportSize({ width: 844, height: 390 });
  await expect(button(siwon, '방으로 돌아가기')).toBeInViewport();
  await siwon.setViewportSize({ width: 390, height: 844 });
  await button(siwon, '이 사진을 운영자에게 알리기').tap();
  const report = siwon.getByRole('dialog', { name: '어떤 점이 걱정되나요?' });
  await report.getByText('보기 불편한 사진이에요').tap();
  // An answer that is lost can be asked for again.
  await siwon.route('**/api/myroom/photos/*/report', route => route.abort());
  await button(siwon, '알리기').tap();
  await expect(report.getByRole('alert')).toContainText('알리지 못했어요.');
  await siwon.unroute('**/api/myroom/photos/*/report');
  await button(siwon, '알리기').tap();
  await said(siwon, '알렸어요. 이 사진은 나에게 보이지 않게 했어요.');
  await expect(button(siwon, '걸어 둔 사진 보기')).toHaveCount(0);
  await expect(siwon.locator('.mr-picture')).toHaveCount(0);
  await expect.poll(() => siwon.evaluate(src => fetch(src!).then(() => 'here', () => 'gone'), blob)).toBe('gone');
  // For everybody else it hangs there until an operator has looked at it.
  const yeseo = await other(browser, 'yeseo');
  await yeseo.goto('/#/myroom/visit/' + room);
  await expect(button(yeseo, '걸어 둔 사진 보기')).toBeVisible();
  // While somebody is looking at it the owner puts the frame into the cabinet.
  await keepRoom(page, base, { layout: { ...furnished, drawing: { ...furnished.drawing, stored: true } } });
  await yeseo.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(button(yeseo, '걸어 둔 사진 보기')).toHaveCount(0);
  await expect(yeseo.locator('[data-piece=drawing]')).toHaveCount(0);
  await siwon.context().close(); await yeseo.context().close();
});

test('the copy of the app that opens without a connection keeps nothing of another player', async ({ page, browser }) => {
  await enter(page, 'min', { room: { layout: furnished, dolls: null, frame: null } });
  await page.goto('/#/myroom');
  await expect(button(page, '꾸미기')).toBeVisible();
  await button(page, '캐치마인드 액자 보기').press('Enter');
  await button(page, '내 사진').tap();
  await page.getByLabel('액자에 걸 사진').setInputFiles('tests/fixtures/' + photo.name);
  await button(page, '방에서 보기').tap();
  await button(page, '액자에 걸기').tap();
  await said(page, '사진을 걸었어요.');
  const id = (await savedRoom(page, base))!.room.frame!, room = '/#/myroom/visit/' + await roomOf(page, 'min');

  const context = await browser.newContext({ ...phone, serviceWorkers: 'allow' }), first = await context.newPage();
  await enter(first, 'siwon', { room: null });
  await first.goto('/');
  await first.evaluate(async () => { await navigator.serviceWorker.ready; });
  await first.goto(room);
  await first.reload();
  expect(await first.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(button(first, '걸어 둔 사진 보기')).toBeVisible();
  const ask = (from: Page) => from.evaluate(async id => (await fetch('/api/myroom/photos/' + id, { headers: { 'X-Expected-User-Id': 'e2e-siwon' } })).status, id);
  expect(await ask(first)).toBe(200);
  await keepRoom(page, base, { frame: null });
  await first.close();

  const again = await context.newPage();
  await again.goto(room);
  await title(again, '민트의 방');
  await expect(button(again, '걸어 둔 사진 보기')).toHaveCount(0);
  expect(await again.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect(await ask(again)).toBe(404);
  const kept = await again.evaluate(async () => (await Promise.all((await caches.keys()).map(async name =>
    (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname)))).flat());
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.filter(path => path.startsWith('/api'))).toEqual([]);
  await context.close();
});

test('of two rooms opened one after the other only the later one is shown, and another account begins anew', async ({ page, browser }) => {
  await enter(page, 'min', { room: { layout: furnished, dolls: { dolls: [1, null, 5, null, null, null], chosen: true }, frame: 'drawing-1' } });
  const yeseo = await other(browser, 'yeseo', { room: { layout: { ...initial, size: 9 }, dolls: null, frame: null } });
  const first = await roomOf(page, 'min'), second = await roomOf(yeseo, 'yeseo');
  await yeseo.context().close();
  const siwon = await other(browser, 'siwon');
  let arrive = () => {};
  const late = new Promise<void>(resolve => { arrive = resolve; });
  await siwon.route('**/api/myroom/visits/' + first, async route => { const answer = await route.fetch(); await late; await route.fulfill({ response: answer }).catch(() => {}); });
  await siwon.goto('/#/myroom/visit/' + first);
  await expect(siwon.locator('main.myroom')).toHaveAttribute('data-phase', 'loading');
  await siwon.evaluate(room => { location.hash = '#/myroom/visit/' + room; }, second);
  await title(siwon, '구름의 방');
  await expect(siwon.locator('[data-room-stage]')).toHaveAttribute('data-size', '9');
  arrive();
  await siwon.waitForTimeout(500);
  await title(siwon, '구름의 방');
  await expect(siwon.locator('[data-room-stage]')).toHaveAttribute('data-size', '9');
  await expect(siwon.locator('[data-shelf-doll], .mr-picture')).toHaveCount(0);

  // The board of another player says nothing about stocks. One's own does again at home.
  const asked: string[] = [];
  siwon.on('request', req => { const { pathname } = new URL(req.url()); if (pathname.startsWith('/api/stock')) asked.push(pathname); });
  await expect(siwon.getByRole('button', { name: '주식 전광판 보기' })).toHaveCount(0);
  const { x, y, width, height } = (await siwon.locator('img[data-piece=stocks]').boundingBox())!;
  await siwon.touchscreen.tap(x + width / 2, y + height / 2);
  await siwon.waitForTimeout(300);
  await expect(siwon.getByRole('dialog')).toHaveCount(0);
  expect(asked).toEqual([]);
  await button(siwon, '내 방으로 돌아가기').tap();
  await button(siwon, '주식 전광판 보기').press('Enter');
  await expect(siwon.getByRole('dialog', { name: '주식 전광판' })).toBeVisible();
  expect(asked.length).toBeGreaterThan(0);

  // Somebody else signs in here in the meantime. The room is opened once more for them, and theirs is their own.
  await siwon.goto('/#/myroom/visit/' + second);
  await title(siwon, '구름의 방');
  await enter(siwon, 'min', { room: null });
  const again = siwon.waitForResponse(answer => answer.ok() && answer.url().endsWith('/api/myroom/visits/' + second) && answer.request().headers()['x-expected-user-id'] === 'e2e-min');
  await siwon.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await again;
  await button(siwon, '내 방으로 돌아가기').tap();
  await title(siwon, '내 방');
  await expect(siwon.locator('[data-room-stage]')).toHaveAttribute('data-size', '10');
  await expect(siwon.locator('[data-shelf-doll="5"]')).toHaveCount(1);
  await siwon.context().close();
});

test('everyone is told once that the others can see their room', async ({ page }) => {
  await enter(page, 'min', { told: false });
  await page.goto('/#/myroom');
  const told = page.getByRole('dialog', { name: '이제 서로의 방을 구경할 수 있어요' });
  await expect(told).toContainText('전에 저장한 방도 이제 다른 플레이어가 구경할 수 있어요.');
  await expect(told).toContainText('보여 주고 싶지 않은 전시는 내리거나 가구함에 넣어 주세요.');
  await button(page, '알겠어요').tap();
  await expect(told).toHaveCount(0);
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(told).toHaveCount(0);
});

test('a character made of parts looks the same to its owner, on another device, on the card and in the room', async ({ page, browser }) => {
  const parts = { hair: 'braids', wear: 'dungaree', acc: 'glasses' } as const, mine: Layout = { ...initial, look: { ...initial.look, who: 'cat', parts } };
  // Both pictures of whoever stands or is shown there: the clothes first, and over them the head.
  const dressed = async (place: ReturnType<Page['locator']>, heading = 's') => {
    const layers = place.locator('img:not(.mr-blink)');
    await expect(layers).toHaveCount(2);
    await expect(layers.first()).toHaveAttribute('src', new RegExp(`/wear-dungaree-${heading}(@2x)?\\.webp`));
    await expect(layers.last()).toHaveAttribute('src', new RegExp(`/head-braids-glasses-${heading}(@2x)?\\.webp`));
  };
  // The character that the other games show is another matter.
  const profile = async () => (await (await page.request.get('/api/auth/me')).json()).user;
  await enter(page, 'min', { room: null });
  const before = await profile();
  await keepRoom(page, base, { layout: mine, dolls: null, frame: null });
  await page.goto('/#/myroom');
  await expect(button(page, '꾸미기')).toBeVisible();
  await dressed(page.locator('[data-piece=girl]'));

  const siwon = await other(browser, 'siwon');
  await siwon.goto('/#/myroom/visits');
  const card = siwon.getByRole('button', { name: /민트/ });
  await dressed(card);
  await card.tap();
  await title(siwon, '민트의 방');
  await dressed(siwon.locator('[data-piece=girl]'));

  // Another device with a room of its own: both rooms on the cards, each with its own character.
  const tablet = await (await browser.newContext(phone)).newPage();
  await enter(tablet, 'min', { room: null });
  await tablet.addInitScript(room => localStorage.setItem('yegoom:myroom:user:e2e-min', room), JSON.stringify({ ...initial, size: 9, look: { ...initial.look, who: 'frog' } }));
  await tablet.goto('/#/myroom');
  const cards = tablet.locator('.mr-rooms button');
  await expect(cards).toHaveCount(2);
  await dressed(cards.first().locator('[data-piece=girl]'));
  await expect(cards.last().locator('[data-piece=girl] img:not(.mr-blink)')).toHaveAttribute('src', /\/frog-s/);
  await cards.first().tap();
  await button(tablet, '이 방 남기기').tap();
  await dressed(tablet.locator('[data-piece=girl]'));
  expect(await profile()).toEqual(before);
});

// The stick takes every touch around it, and the news of the day can lie over the room for a moment.
const screens = [[568, 320], [844, 300], [667, 375], [844, 390], [375, 667], [667, 280], [932, 360]] as const;
for (const notice of [false, true]) test(`방 구경 버튼은 어느 화면에서나 한가운데를 눌러 열 수 있다(${notice ? '확인 못 한 사진 알림이 있을 때' : '평소'})`, async ({ page }) => {
  await enter(page, 'min');
  if (notice) await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ layout: null, dolls: null, frame: null, revision: 0, doubt: ['photo-lost'] })), 'yegoom:myroom:user:e2e-min:account');
  if (notice) await page.route('**/api/myroom', route => route.abort('connectionreset'));
  const visits = button(page, '방 구경'), copy = button(page, '초대 링크 복사'), stick = page.locator('.mr-stick');
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    await page.goto('/#/myroom');
    await expect(visits).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    if (notice) await expect(page.locator('.mr-kept')).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
    const close = page.locator('.announcement-close');
    while (await close.isVisible()) await close.click({ timeout: 1200 }).catch(() => {});
    const at = `${width}x${height}`, boxes = { visits: (await visits.boundingBox())!, copy: (await copy.boundingBox())!, stick: (await stick.boundingBox())!,
      zoom: (await page.locator('.mr-zoom').boundingBox())!, sheet: (await page.locator('.mr-sheet').boundingBox())!, gold: (await page.locator('.mr-gold').boundingBox())! };
    // Without an address (the failed room read above) the guestbook stays unavailable.
    const book = button(page, '방명록');
    if (notice) await expect(book).toHaveCount(0);
    else await expect(book).toBeVisible();
    const all = Object.entries(notice ? boxes : { ...boxes, book: (await book.boundingBox())! });
    all.forEach(([name, a], i) => {
      expect(a.y, `${name} ${at}`).toBeGreaterThanOrEqual(0);
      expect(a.y + a.height, `${name} ${at}`).toBeLessThanOrEqual(height + .5);
      for (const [other, b] of all.slice(i + 1)) expect(Math.min(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)), `${name} on ${other} ${at}`).toBeLessThanOrEqual(.5);
    });
    expect(boxes.visits.height, at).toBeGreaterThanOrEqual(44);
    // A real touch, in the very middle of it.
    await page.touchscreen.tap(boxes.visits.x + boxes.visits.width / 2, boxes.visits.y + boxes.visits.height / 2);
    await title(page, '방 구경');
    await page.goto('/#/');
  }
});

test('방명록 · 휴대폰으로 남긴 한글을 새로고침 후 확인하고 PC에서 답방한다', async ({ page, browser }) => {
  await enter(page, 'min', { room: null });
  const pc = await other(browser, 'siwon');
  await pc.setViewportSize({ width: 1440, height: 900 });
  const target = await roomOf(pc, 'siwon');
  const note = '달빛아, 분위기가 정말 좋다 ♡';
  const dialog = page.getByRole('dialog');
  const write = button(page, '글 남기기');
  await page.goto('/#/myroom/visit/' + target);
  await button(page, '방명록').tap();
  await expect(dialog).toContainText('아직 남긴 글이 없어요');
  await write.tap();
  const input = page.getByRole('textbox', { name: '방명록 내용' });
  const submit = button(page, '등록하기');
  await expect(submit).toBeDisabled();
  await button(page, '안녕!').tap();
  await button(page, '또 올게').tap();
  await expect(input).toHaveValue('안녕! 또 올게');
  await button(page, '되돌리기').tap();
  await expect(input).toHaveValue('안녕!');
  await page.goBack();
  await expect(write).toBeVisible();
  await write.tap();
  await input.fill('가'.repeat(41));
  await expect(submit).toBeDisabled();
  await input.fill(note);
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(input).toBeVisible();
  await submit.tap();
  await expect(dialog).toContainText('방명록에 글을 남겼어요');
  await button(page, '방명록 보기').tap();
  await expect(dialog.getByRole('article')).toContainText(note);
  await page.reload();
  await page.setViewportSize({ width: 320, height: 568 });
  await button(page, '방명록').tap();
  await expect(dialog.getByRole('article')).toHaveCount(1);
  await expect(dialog.getByRole('article')).toContainText(note);

  await pc.goto('/#/myroom');
  await expect(pc.getByRole('img', { name: '새 글', exact: true })).toBeVisible();
  await button(pc, '방명록').click();
  await expect(pc.getByRole('dialog', { name: '내 방명록' })).toContainText(note);
  await pc.getByRole('article').getByRole('button', { name: '방 구경' }).click();
  await title(pc, '민트의 방');
  await button(pc, '방명록').click();
  await button(pc, '글 남기기').click();
  await pc.getByRole('textbox', { name: '방명록 내용' }).fill('민트야 고마워!');
  await pc.keyboard.press('Enter');
  await expect(pc.getByRole('dialog')).toContainText('방명록에 글을 남겼어요');
  await pc.keyboard.press('Escape');
  await expect(pc.getByRole('dialog')).toHaveCount(0);

  await button(page, '닫기').tap();
  await button(page, '내 방으로 돌아가기').tap();
  await button(page, '방명록').tap();
  await expect(dialog.getByRole('article')).toContainText('민트야 고마워!');
  await button(page, '삭제').tap();
  await button(page, '삭제하기').tap();
  await expect(dialog).toContainText('아직 남긴 글이 없어요');
  await button(page, '닫기').tap();
  await expect(page.getByRole('img', { name: '새 글', exact: true })).toHaveCount(0);
  await pc.context().close();
});
