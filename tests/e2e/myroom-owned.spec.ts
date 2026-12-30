import { expect, test, type Page } from '@playwright/test';
import { initial } from '../../src/myroom/layout';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { savedRoom, signIn as enter } from './room-account';

// The Worker only keeps dolls and drawings that a player really has, so these rooms are kept in a
// Worker and D1 of their own, where they have some (E2E_PROFILE 'myroom' in scripts/e2e-server.mjs).
const PORT = 8861;
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  server = await startClockServers('myroom-owned', PORT, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
test.use({ baseURL: `http://localhost:${PORT}`, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const OWN = 'yegoom:myroom:user:e2e-min';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, ...names: string[]) => { for (const name of names) await button(page, name).tap(); };
const stage = (page: Page) => page.locator('[data-room-stage]').first();
const ready = (page: Page) => expect(button(page, '꾸미기')).toBeVisible();
/** Local storage that has no room left for one record. */
const fill = (page: Page, key: string) => page.evaluate(name => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (item, value) {
    if (item === name) throw new DOMException('full', 'QuotaExceededError');
    set.call(this, item, value);
  };
}, key);

test('what another window has changed is only sent from here when that window never did', async ({ page, baseURL, context }) => {
  await enter(page, baseURL!, '192.0.2.194');
  await page.goto('/#/myroom');
  await ready(page);
  const saves: string[] = [];
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/myroom/save') saves.push(req.postData()!); });
  // The other window writes the parts of a room one after the other, and what the account has last.
  // Here it stops halfway, which is what this window sees when it looks in between.
  const other = await context.newPage();
  await other.goto('/#/');
  const write = (key: string, text: string) => other.evaluate(([name, value]) => localStorage.setItem(name!, value!), [key, text]);
  await write(OWN, JSON.stringify({ ...initial, size: 12 }));
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  const dolls = [null, 5, null, null, null, null];
  await write(OWN + ':dolls', JSON.stringify({ dolls, chosen: true }));
  await expect(page.locator('[data-shelf-doll="5"]')).toHaveCount(1);
  const asked = page.waitForRequest(req => req.url().includes('drawing-1'));
  await write(OWN + ':frame', 'drawing-1');
  await asked;
  // That window was closed before it could send anything. Nothing of it is lost.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(async () => (await savedRoom(page, baseURL!))?.room).toMatchObject({ layout: { size: 12 }, dolls: { dolls }, frame: 'drawing-1' });
  expect(saves.map(text => JSON.parse(text).room.frame)).toEqual(['drawing-1']);
});

test('the places of the dolls are kept with the account, even when this browser has no room for them', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.190');
  await page.goto('/#/myroom');
  await button(page, '인형 진열장 보기').press('Enter');
  const dialog = page.getByRole('dialog', { name: '인형 진열장' }), places = dialog.locator('.mr-places button');
  await expect(places.first()).toHaveAttribute('aria-label', /자리, 간호사 치이카와$/);
  await fill(page, OWN + ':dolls');
  await places.first().tap();
  await dialog.getByRole('button', { name: '비우기' }).tap();
  await expect(places.first()).toHaveAttribute('aria-label', /비어 있음/);
  await expect(dialog.getByText('저장 공간이 부족해')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const dolls = [null, 5, null, null, null, null];
  await expect.poll(async () => (await savedRoom(page, baseURL!))?.room.dolls).toEqual({ dolls, chosen: true });
  await page.reload();
  await expect(page.locator('[data-shelf-doll="5"]')).toHaveCount(1);
  await expect(page.locator('[data-shelf-doll="1"]')).toHaveCount(0);
});

test('the dolls are sent while the cabinet is still open, and once more when they could not be', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.233');
  await page.goto('/#/myroom');
  await button(page, '인형 진열장 보기').press('Enter');
  const dialog = page.getByRole('dialog', { name: '인형 진열장' }), places = dialog.locator('.mr-places button'), note = dialog.locator('.mr-kept');
  await expect(places.first()).toHaveAttribute('aria-label', /자리, 간호사 치이카와$/);
  await expect(note).toHaveCount(0);
  await places.first().tap();
  await dialog.getByRole('button', { name: '비우기' }).tap();
  await expect(note).toContainText('저장했어요. 방문한 사람도 이 진열장을 봐요.');
  const first = [null, 5, null, null, null, null];
  expect((await savedRoom(page, baseURL!))!.room.dolls).toEqual({ dolls: first, chosen: true });

  await page.route('**/api/myroom/save', route => route.abort());
  await places.nth(1).tap();
  await dialog.getByRole('button', { name: '비우기' }).tap();
  await expect(note).toContainText('아직 저장하지 못했어요. 창을 닫아도 다시 시도해요.');
  expect((await savedRoom(page, baseURL!))!.room.dolls).toEqual({ dolls: first, chosen: true });
  await page.keyboard.press('Escape');
  await expect(page.locator('.mr-sheet')).toContainText('바꾼 내용을 아직 저장하지 못했어요.');
  await page.unroute('**/api/myroom/save');
  await press(page, '다시 저장');
  await expect(page.locator('.mr-sheet')).not.toContainText('저장하지 못했어요');
  const none = Array(6).fill(null);
  await expect.poll(async () => (await savedRoom(page, baseURL!))!.room.dolls).toEqual({ dolls: none, chosen: true });
});
