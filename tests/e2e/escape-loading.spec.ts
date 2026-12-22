import { expect, test, type Page } from '@playwright/test';
import type { EscapeState } from '../../shared/escape';

// A phone on a poor connection: slow pictures, dropped pictures and a silent server.
test.use({ serviceWorkers: 'block', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
test.setTimeout(60_000);
const api = '/api/escape/public';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function toName(page: Page, name: string) {
  await button(page, '게임 시작').tap();
  await button(page, '이야기 건너뛰기').tap();
  await page.getByRole('textbox').fill(name);
}
const save = async (page: Page) => (await (await page.request.get(api)).json()) as EscapeState;

test('the front page is ready with covers only, and each later file is fetched once', async ({ page }) => {
  const files: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^\/(escape\/(art|audio)|fonts)\//.test(url.pathname)) files.push(url.pathname.split('/').pop()! + (url.search ? '?' : ''));
  });
  const rooms = /^(front|back|gardenFront|gardenBack)\.webp/;
  // Hold the rooms back: the start button may not wait for them.
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => rooms.test(url.pathname.split('/').pop()!), async route => { await held; await route.continue(); });
  await page.goto('/escape/');
  await expect(button(page, '게임 시작')).toBeEnabled();
  expect(files.filter(name => name.includes('-thumb.webp'))).toHaveLength(10);
  expect(files.filter(name => /over\.webp|^ep\d/.test(name) && !name.includes('thumb'))).toEqual(['cover.webp?']);
  expect(files.filter(name => name.endsWith('.mp3?')).length).toBeLessThanOrEqual(2);
  expect(files.filter(name => /woff2/.test(name) && !/^tmoney-\w+-core\./.test(name))).toEqual([]);
  // Browsing on to another episode asks for its cover, not for its room.
  await page.getByRole('button', { name: /^EP. 02 / }).tap();
  await expect(button(page, '게임 시작')).toBeEnabled();
  expect(files.filter(name => name.startsWith('garden') && !rooms.test(name))).toEqual(['gardenCover-thumb.webp?', 'gardenCover.webp?']);
  await toName(page, '느린손님');
  await expect(button(page, '방을 준비하고 있어요…')).toBeDisabled();
  expect((await save(page)).progress[2]).toBeUndefined();
  release();
  await button(page, '탐색 시작').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  await expect(page.locator('.eg-loading')).toHaveCount(0);
  await expect.poll(() => files.filter(name => name === 'gardenBack.webp?').length).toBe(1);
  await expect.poll(() => files.filter(name => name === 'garden.mp3?').length).toBe(1);
  expect(files.filter(name => /^(front|back)\./.test(name)).length).toBeLessThanOrEqual(1);
  for (const name of files.filter(name => name.endsWith('.mp3?'))) expect(files.filter(other => other === name), name).toHaveLength(1);
  const art = await page.request.get('/escape/art/front.webp');
  expect(art.headers()['cache-control']).toBe('public, max-age=2592000');
});

test('a dropped picture is fetched again, and a lost one can be retried in place', async ({ page }) => {
  const dropped = new Map<string, number>();
  let down = true;
  await page.route('**/escape/art/*.webp*', async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    if (name === 'courier7.webp' && !dropped.has(name)) { dropped.set(name, 1); return route.abort(); }
    if (name === 'front.webp' && down) { dropped.set(name, (dropped.get(name) ?? 0) + 1); return route.abort(); }
    return route.continue();
  });
  let documents = 0;
  page.on('request', request => { if (request.resourceType() === 'document') documents++; });
  await page.goto('/escape/');
  await expect(button(page, '게임 시작')).toBeEnabled();
  await toName(page, '끊긴손님');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('그림을 받지 못했어요', { timeout: 15_000 });
  expect(dropped.get('front.webp')).toBeGreaterThanOrEqual(3);
  await expect(button(page, '탐색 시작')).toHaveCount(0);
  down = false;
  await button(page, '다시 시도').tap();
  await button(page, '탐색 시작').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(documents).toBe(1);
});

test('a resumed room offers a retry inside the room when its picture is lost', async ({ page }) => {
  await page.goto('/escape/');
  await toName(page, '이어손님');
  await button(page, '탐색 시작').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  let down = true;
  await page.route('**/escape/art/front.webp*', route => down ? route.abort() : route.continue());
  await page.reload();
  await button(page, '이어하기').tap();
  const cover = page.locator('.eg-loading');
  await expect(cover).toBeVisible();
  await expect(button(page, '접수 책상')).toBeDisabled();
  await expect(button(page, '설정 및 나가기')).toBeEnabled();
  await expect(cover).toContainText('그림을 받지 못했어요', { timeout: 15_000 });
  down = false;
  await cover.getByRole('button', { name: '다시 시도' }).tap();
  await expect(cover).toHaveCount(0);
  await button(page, '접수 책상').tap();
  await expect(page.locator('.eg-saved')).toBeVisible();
});

test('a write nobody answers gives the screen back and resumes the saved game', async ({ page }) => {
  await page.goto('/escape/');
  await toName(page, '멈춘손님');
  let silent = true;
  // The server receives the write, but its answer never reaches the phone.
  await page.route('**' + api + '*', async route => {
    if (!silent || route.request().method() !== 'POST') return route.continue();
    await route.fetch();
  });
  await button(page, '탐색 시작').tap();
  const dialog = page.getByRole('dialog');
  await expect(button(page, '닫기')).toBeDisabled();
  await expect(dialog.getByRole('alert')).toContainText('저장 여부를 확인할 수 없어요', { timeout: 16_000 });
  await expect(button(page, '닫기')).toBeEnabled();
  silent = false;
  await button(page, '다시 불러오기').tap();
  await expect(button(page, '이어하기')).toBeVisible();
  await button(page, '이어하기').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  expect((await save(page)).run?.name).toBe('멈춘손님');
});

test('invented guest cookies cannot start a game', async ({ request, baseURL }) => {
  const start = (cookie: string) => request.post(api, {
    headers: { Origin: new URL(baseURL!).origin, Cookie: cookie },
    data: { type: 'start', season: 1, name: '가짜손님', id: null, revision: 0 },
  });
  for (const value of ['a'.repeat(64), 'a'.repeat(64) + '.' + 'b'.repeat(64)]) {
    const response = await start('escape_guest=' + value);
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'NO_GUEST' } });
  }
  const lobby = await request.get(api);
  const cookie = lobby.headers()['set-cookie'].split(';')[0]!;
  expect(cookie).toMatch(/^escape_guest=[a-f0-9]{64}\.[a-f0-9]{64}$/);
  expect((await start(cookie)).status()).toBe(200);
});
