import { expect, test, type Page } from '@playwright/test';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { effects, heard, listen } from './heard';
import { signIn } from './room-account';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const soundButton = (page: Page) => page.getByRole('button', { name: /^소리와 음악/ });
const sheet = (page: Page) => page.getByRole('dialog', { name: '소리와 음악' });
const plays = (page: Page, ...list: string[]) => expect.poll(() => effects(page)).toEqual(list);
/** Long enough for a sound that should not come. */
const quiet = (page: Page) => page.waitForTimeout(500);

async function open(page: Page) {
  await listen(page);
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/myroom');
  await arrived(page);
}
/** Furniture shows as its picture comes, but the room can only be touched once all of it is there. */
async function arrived(page: Page) {
  await expect(button(page, '꾸미기')).toBeVisible();
  await expect(page.locator('[data-shadow=girl]')).toBeVisible();
}
/** Where the board is touched for this place, as the layout measures it. */
async function spot(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await page.locator('[data-room-stage]').boundingBox())!;
  return [box.x + x / 1254 * box.width, box.y + y / 1254 * box.height];
}
async function middle(page: Page, id: string): Promise<[number, number]> {
  const box = (await page.locator(`[data-room-stage] [data-piece="${id}"]`).first().boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height * .45];
}
const tap = async (page: Page, x: number, y: number) => page.touchscreen.tap(...await spot(page, x, y));
const press = async (page: Page, id: string) => page.touchscreen.tap(...await middle(page, id));
const still = (page: Page) => expect(page.locator('[data-walking=true]')).toHaveCount(0);
/** Drags a piece this far, in pixels on the screen. */
async function drag(page: Page, id: string, dx: number, dy: number) {
  const [x, y] = await middle(page, id);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2);
  await page.mouse.move(x + dx, y + dy);
  await page.mouse.up();
}

test('one step as a walk begins, a cushion as she has sat down, one greeting at a time and the window on arrival', async ({ page }) => {
  await open(page);
  await expect.poll(() => heard(page)).toMatchObject({ tracks: 1, running: 1, effects: [] });
  await tap(page, 925, 910);
  await expect(page.locator('.mr-waypoint')).toHaveCount(1);
  await plays(page, 'step');
  // Somewhere else on the way is still the same walk.
  await tap(page, 686, 1019);
  await expect(page.locator('.mr-waypoint')).toHaveCount(1);
  await still(page);
  await expect(page.locator('.mr-waypoint')).toHaveCount(0);
  await plays(page, 'step');
  await press(page, 'girl');
  await expect(page.locator('.mr-rays')).toHaveCount(1);
  await plays(page, 'step', 'wave');
  await press(page, 'girl');
  await quiet(page);
  await plays(page, 'step', 'wave');
  await expect(page.locator('[data-greeting=true]')).toHaveCount(0);
  await expect(page.locator('.mr-rays')).toHaveCount(0);
  await press(page, 'sofa');
  await expect(button(page, '일어나기')).toBeVisible();
  await plays(page, 'step', 'wave', 'step', 'sit');
  // A visit that is called off opens nothing, and nothing is heard of it.
  await press(page, 'shelf');
  await expect.poll(async () => (await effects(page)).length).toBe(5);
  await tap(page, 686, 1019);
  await still(page);
  await quiet(page);
  await plays(page, 'step', 'wave', 'step', 'sit', 'step');
  await press(page, 'shelf');
  await expect(page.getByRole('dialog', { name: '인형 진열장' })).toBeVisible();
  await plays(page, 'step', 'wave', 'step', 'sit', 'step', 'step', 'inspect');
  expect(await heard(page)).toMatchObject({ tracks: 1, running: 1 });
  // As the room opens again she is already there.
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  await quiet(page);
  await plays(page);
});

test('decorating is heard only when something has changed: put down, turned, dressed and saved', async ({ page }) => {
  await open(page);
  await button(page, '꾸미기').tap();
  await expect(page.locator('main.myroom')).toHaveAttribute('data-edit', 'true');
  // Put back where it was, or where something else stands.
  await press(page, 'stool');
  await quiet(page);
  await plays(page);
  await drag(page, 'stool', 14, 70);
  await expect(page.locator('[data-piece=stool]')).not.toHaveAttribute('data-valid', 'false');
  await plays(page, 'place');
  // It is round.
  await button(page, '회전').tap();
  await expect(page.locator('.mr-notice')).toContainText('돌려도 모습이 같아요');
  const [x, y] = await middle(page, 'stool'), [tx, ty] = await middle(page, 'table');
  await drag(page, 'stool', tx - x, ty - y);
  await expect(page.locator('[data-piece=stool]')).toHaveAttribute('data-valid', 'false');
  await quiet(page);
  await button(page, '실행 취소').tap();
  await quiet(page);
  await plays(page, 'place');
  await page.locator('[data-piece=sofa]').press('Enter');
  await button(page, '회전').tap();
  await plays(page, 'place', 'turn');
  await button(page, '보관').tap();
  await expect(page.locator('[data-piece=sofa]')).toHaveCount(0);
  await expect(page.locator('.mr-fading')).toHaveCount(0);
  await quiet(page);
  await plays(page, 'place', 'turn');
  await button(page, '방').tap();
  const panel = page.getByRole('region', { name: '방 꾸미기' });
  await panel.getByRole('button', { name: '별밤' }).tap();
  await plays(page, 'place', 'turn', 'style');
  // The one that is on the walls already.
  await panel.getByRole('button', { name: '별밤' }).tap();
  await quiet(page);
  await plays(page, 'place', 'turn', 'style');
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await button(page, '완료').tap();
  const note = page.locator('.mr-notice');
  await expect(note).toContainText('저장했어요');
  await expect(note.locator('.mr-tick')).toBeVisible();
  await plays(page, 'place', 'turn', 'style', 'saved');
  // Leaving without a change keeps nothing.
  await button(page, '꾸미기').tap();
  await button(page, '취소').tap();
  await quiet(page);
  expect((await effects(page)).filter(cue => cue === 'saved')).toHaveLength(1);
});

test('two switches that stay as they are left, and no file is asked for while both are off', async ({ page }) => {
  await open(page);
  await expect(soundButton(page)).toHaveAccessibleName('소리와 음악, 켜짐');
  await soundButton(page).tap();
  const music = sheet(page).getByRole('switch', { name: '배경음악' }), cues = sheet(page).getByRole('switch', { name: '효과음' });
  await music.tap();
  await expect.poll(async () => (await heard(page)).running).toBe(0);
  await cues.tap();
  await cues.tap();
  await plays(page, 'place');
  await cues.tap();
  // The phone's own way back closes the sheet and stays in the room.
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(soundButton(page)).toHaveAccessibleName('소리와 음악, 꺼짐');
  await tap(page, 925, 910);
  await still(page);
  await plays(page, 'place');
  await page.reload();
  await expect(soundButton(page)).toHaveAccessibleName('소리와 음악, 꺼짐');
  await tap(page, 686, 1019);
  await still(page);
  expect(await heard(page)).toEqual({ effects: [], asked: [], tracks: 0, running: 0 });
  await soundButton(page).tap();
  await music.tap();
  await expect.poll(() => heard(page)).toMatchObject({ tracks: 1, running: 1, effects: [], asked: ['/myroom/audio/music'] });
  await sheet(page).getByRole('button', { name: '닫기' }).tap();
  await expect(soundButton(page)).toHaveAccessibleName('소리와 음악, 음악만 켜짐');
});

test('the room is the same without its sounds: files that fail, a browser that has no audio, storage that is full', async ({ page, browser, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.route('**/myroom/audio/**', route => route.request().url().includes('music') ? route.fulfill({ body: 'not a sound', contentType: 'audio/mpeg' }) : route.fulfill({ status: 404 }));
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); }; });
  await open(page);
  await soundButton(page).tap();
  await sheet(page).getByRole('switch', { name: '배경음악' }).tap();
  await expect(sheet(page).getByRole('switch', { name: '배경음악' })).not.toBeChecked();
  await sheet(page).getByRole('button', { name: '닫기' }).tap();
  await press(page, 'sofa');
  await expect(button(page, '일어나기')).toBeVisible();
  expect(await heard(page)).toMatchObject({ effects: [], tracks: 0 });

  const without = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
  without.on('pageerror', error => errors.push(String(error)));
  await without.addInitScript(() => { for (const name of ['AudioContext', 'webkitAudioContext']) Object.defineProperty(window, name, { value: undefined }); });
  await without.route('**/api/**', route => route.abort());
  await without.goto('/#/preview/myroom');
  await arrived(without);
  await press(without, 'sofa');
  await expect(button(without, '일어나기')).toBeVisible();
  await without.close();
  expect(errors).toEqual([]);
});

test('with less motion everything is in its place at once, and is heard as before', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const moved: string[] = [], { animate } = Element.prototype;
    Element.prototype.animate = function (frames, options) {
      const list = Array.isArray(frames) ? frames : [frames ?? {}];
      const ms = typeof options === 'number' ? options : Number(options?.duration);
      if (list.some(frame => ['scale', 'translate', 'rotate', 'transform', 'left'].some(key => key in frame)) || ms > 200) moved.push(this.className?.toString() + JSON.stringify(list));
      return animate.call(this, frames, options);
    };
    Object.assign(window, { moved });
  });
  await open(page);
  await press(page, 'girl');
  await expect(page.locator('[data-greeting=true]')).toHaveCount(1);
  await plays(page, 'wave');
  await tap(page, 925, 910);
  await still(page);
  await press(page, 'sofa');
  await expect(button(page, '일어나기')).toBeVisible();
  await expect.poll(async () => (await effects(page)).at(-1)).toBe('sit');
  await button(page, '일어나기').tap();
  await button(page, '꾸미기').tap();
  await drag(page, 'stool', 14, 70);
  await expect.poll(async () => (await effects(page)).at(-1)).toBe('place');
  await button(page, '방').tap();
  await page.getByRole('region', { name: '방 꾸미기' }).getByRole('button', { name: '별밤' }).tap();
  await expect.poll(async () => (await effects(page)).at(-1)).toBe('style');
  await page.goBack();
  await button(page, '완료').tap();
  await expect.poll(async () => (await effects(page)).at(-1)).toBe('saved');
  expect(await page.evaluate(() => (window as Window & { moved?: string[] }).moved)).toEqual([]);
});

test.describe('signed in', () => {
  const PORT = 8865, base = `http://localhost:${PORT}`;
  let server: ClockServers;
  test.use({ baseURL: base });
  test.beforeAll(async ({}, info) => {
    info.setTimeout(workerStartupTimeout + 30_000);
    server = await startClockServers('myroom-sound', PORT, ['2026-10-30T00:00:00Z'], 'myroom');
  });
  test.afterAll(() => server?.stop());

  test('one track goes on from my room through the list into another room, and ends as they are left', async ({ page, browser }) => {
    const owner = await browser.newPage({ baseURL: base, serviceWorkers: 'block' });
    await signIn(owner, base, '192.0.2.91', { username: 'min' });
    await owner.close();
    await listen(page);
    await signIn(page, base, '192.0.2.92', { username: 'siwon', room: null });
    await page.goto('/#/');
    await expect(page.getByRole('tab', { name: '홈' }).or(button(page, '홈')).first()).toBeVisible();
    await quiet(page);
    expect((await heard(page)).asked).toEqual([]);
    await page.evaluate(() => { location.hash = '#/myroom'; });
    await expect(button(page, '꾸미기')).toBeVisible();
    await expect.poll(() => heard(page)).toMatchObject({ tracks: 1, running: 1 });
    await button(page, '방 구경').tap();
    await expect(soundButton(page)).toBeVisible();
    await page.getByRole('button', { name: /민트/ }).tap();
    const name = page.locator('.mr-name');
    await expect(name).toHaveText('민트의 방');
    await plays(page, 'visit');
    await expect(name).toHaveCount(0);
    await expect(soundButton(page)).toBeVisible();
    // The sheet is closed by the way back before the room is left.
    await soundButton(page).tap();
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('.mr-top h1')).toHaveText('민트의 방');
    await button(page, '방 목록으로').tap();
    await expect(page.locator('.mr-top h1')).toHaveText('방 구경');
    await page.evaluate(() => { location.hash = '#/myroom'; });
    await expect(button(page, '꾸미기')).toBeVisible();
    expect(await heard(page)).toMatchObject({ effects: ['visit'], tracks: 1, running: 1 });
    await page.evaluate(() => { location.hash = '#/'; });
    await expect.poll(async () => (await heard(page)).running).toBe(0);
  });
});
