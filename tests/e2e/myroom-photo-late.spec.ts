import { expect, test, type Page } from '@playwright/test';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { button, choose, openFrame, pick, players, press, said } from './photo-frame';
import { keepRoom } from './room-account';

// A request whose answer was lost can reach the server long after the app has asked what became of it. Until then the
// room looks as it did before, so that is no answer: the player is told that nobody knows, and once they have it
// settled, what comes later than that is turned away. The request that is held here goes to the real Worker as it was
// sent, at the moment the test says so. Nothing in the app or in the Worker knows of it.
const PORT = 8869, base = `http://localhost:${PORT}`;
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  server = await startClockServers('myroom-photo-late', PORT, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
test.use({ baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const { enter, frameOf, hang, other } = players(base);
/** The connection breaks just after the next saving has left. `arrive`: the server gets it after all, and answers. */
async function hold(page: Page) {
  let held: { headers: Record<string, string>; data: string } | undefined;
  await page.route('**/api/myroom/save', async route => {
    if (held) { await route.continue(); return; }
    held = { headers: route.request().headers(), data: route.request().postData()! };
    await route.abort('connectionreset');
  });
  return { async arrive() {
    const { headers: { 'x-expected-user-id': id, origin }, data } = held!;
    return (await page.request.post('/api/myroom/save', { headers: { 'X-Expected-User-Id': id!, Origin: origin ?? base, 'Content-Type': 'application/json' }, data })).status();
  } };
}
const comeBack = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); });
const note = (page: Page) => page.locator('.mr-kept');

const STILL = '전에 걸어 둔 사진이 그대로 걸려 있어요.', EMPTY = '사진은 걸려 있지 않아요.', DOWN = '사진을 내리고 기본 그림을 걸었어요.', UP = '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.';
/** `kept`: what is said once it is known to be there. `settled`: when the app was opened again meanwhile, and it never came.
 * `failed`: the same while the photo is still in the window, with the way to try again. */
const ways = {
  '거는': { first: 'drawing-1', go: '액자에 걸기', unsure: '걸렸는지 확인하지 못했어요', kept: UP, settled: EMPTY, failed: '사진을 걸지 못했어요', again: '다시 걸기', done: '사진을 걸었어요.',
    change: (page: Page) => choose(page, 'photo-wide.webp') },
  '바꾸는': { first: 'photo', go: '액자에 걸기', unsure: '걸렸는지 확인하지 못했어요', kept: UP, settled: STILL, failed: '사진을 걸지 못했어요', again: '다시 걸기', done: '사진을 걸었어요.',
    async change(page: Page) { await openFrame(page); await pick(page, 'photo-square.jpg'); await press(page, '방에서 보기'); } },
  '내리는': { first: 'photo', go: '사진 내리기', unsure: '내려갔는지 확인하지 못했어요', kept: DOWN, settled: null, failed: '사진을 내리지 못했어요', again: '다시 내리기', done: DOWN,
    async change(page: Page) { await openFrame(page); await press(page, '사진 내리기'); } },
};
for (const [way, { first, go, unsure, kept, settled, failed, again, done, change }] of Object.entries(ways)) {
  async function begin(page: Page) {
    await enter(page);
    if (first !== 'photo') await keepRoom(page, base, { frame: first });
    await page.goto('/#/myroom');
    const before = first === 'photo' ? await hang(page, 'photo-wide.webp') : first;
    await change(page);
    const line = await hold(page);
    // The window that the photo is taken down in has a button of the same name as the one behind it.
    await button(page, go).last().tap();
    const ask = page.getByRole('dialog', { name: unsure });
    // Asked twice, the account had the room of before both times. That is not taken for a no.
    await expect(ask).toBeVisible();
    expect(await frameOf(page)).toBe(before);
    return { before, line, ask };
  }

  test(`사진을 ${way} 요청이 늦게 반영되면 확인 전까지 모른다고 하고, 확인하면 방문자가 보는 대로 알린다`, async ({ page, browser }) => {
    const { before, line, ask } = await begin(page), visitor = await other(browser);
    expect(await line.arrive()).toBe(200);
    const now = await frameOf(page);
    expect(now).not.toBe(before);
    await expect(ask).toContainText('다른 플레이어에게 보일 수 있어요.');
    await press(page, '다시 확인');
    await said(page, kept);
    if (now) expect(await visitor.sees(now)).toBe(200); else expect(await visitor.frame(page)).toBeNull();
    if (before.startsWith('photo-')) expect(await visitor.sees(before)).toBe(404);
    await expect(page.locator('.mr-picture')).toHaveCount(now ? 1 : 0);
    await expect(note(page)).toHaveCount(0);
    await visitor.close();
  });

  test(`사진을 ${way} 요청이 반영되기 전에 다시 확인하면 취소하고, 늦게 와도 되살아나지 않는다`, async ({ page, browser }) => {
    const { before, line } = await begin(page), visitor = await other(browser);
    await press(page, '다시 확인');
    const trouble = page.getByRole('alertdialog', { name: failed });
    await expect(trouble).toBeVisible();
    expect(await line.arrive()).toBe(409);
    expect(await frameOf(page)).toBe(before);
    if (before.startsWith('photo-')) expect(await visitor.sees(before)).toBe(200); else expect((await visitor.frame(page)).answer).toBe('우산');
    await trouble.getByRole('button', { name: again }).tap();
    await said(page, done);
    const now = await frameOf(page);
    expect(now).not.toBe(before);
    // It was the very same photo that was sent again, so by now the first request asks for what is there. Nothing changes.
    expect(await line.arrive()).toBe(200);
    expect(await frameOf(page)).toBe(now);
    await visitor.close();
  });

  test(`사진을 ${way} 요청이 반영되기 전에 내려도 늦게 온 요청이 되살리지 않는다`, async ({ page, browser }) => {
    const { before, line } = await begin(page), visitor = await other(browser);
    await press(page, '사진 내리기');
    if (way === '바꾸는') {
      // The one that was asked about never hung there. The one before it does, and that has not been spoken of yet.
      const still = page.getByRole('alertdialog', { name: '전에 건 사진이 걸려 있어요' });
      await expect(still).toContainText('방금 고른 사진은 걸리지 않았어요.');
      await expect(still.locator('.mr-two-art img')).toHaveAttribute('src', /^(blob|data):/);
      expect([await line.arrive(), await frameOf(page), await visitor.sees(before)]).toEqual([409, before, 200]);
      await press(page, '그대로 두기');
      await said(page, '전에 건 사진을 그대로 두었어요.');
      expect(await frameOf(page)).toBe(before);
      await openFrame(page);
      await press(page, '사진 내리기');
      await button(page, '사진 내리기').last().tap();
    }
    await said(page, way === '거는' ? EMPTY : DOWN);
    const now = way === '거는' ? before : null;
    expect(await frameOf(page)).toBe(now);
    // The very same room once more changes nothing, and is not refused for that.
    expect(await line.arrive()).toBe(way === '내리는' ? 200 : 409);
    expect(await frameOf(page)).toBe(now);
    if (before.startsWith('photo-')) expect([await visitor.sees(before), await visitor.frame(page)]).toEqual([404, null]);
    await visitor.close();
  });

  for (const late of [true, false]) test(`사진을 ${way} 요청은 다시 접속하고 돌아와도 모르는 채로 남고, ${late ? '늦게 반영되면 저절로 알린다' : '확인하면 취소된다'}`, async ({ page, browser }) => {
    const { before, line, ask } = await begin(page);
    await page.reload();
    await expect(note(page)).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
    // Neither the tab that is looked at again nor the connection that is back settles it by itself.
    for (let time = 0; time < 2; time++) {
      const read = page.waitForResponse('**/api/myroom');
      await comeBack(page);
      await read;
      await expect(note(page)).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
      await expect(page.locator('.mr-notice')).not.toContainText('사진');
    }
    if (late) {
      expect(await line.arrive()).toBe(200);
      const now = await frameOf(page), visitor = await other(browser);
      expect(now).not.toBe(before);
      await comeBack(page);
      await said(page, way === '내리는' ? EMPTY : UP);
      await expect(page.locator('.mr-picture')).toHaveCount(now ? 1 : 0);
      if (now) expect(await visitor.sees(now)).toBe(200); else expect([await visitor.frame(page), await visitor.sees(before)]).toEqual([null, 404]);
      await visitor.close();
    } else {
      await press(page, '확인하기');
      await expect(ask).toBeVisible();
      await press(page, '다시 확인');
      if (settled) await said(page, settled); else await expect(page.getByRole('alertdialog', { name: failed })).toBeVisible();
      expect([await line.arrive(), await frameOf(page)]).toEqual([409, before]);
      await page.reload();
      await expect(button(page, '꾸미기')).toBeVisible();
    }
    await expect(note(page)).toHaveCount(0);
  });
}

test('사진 대신 그림을 거는 요청도 반영되거나 취소될 때까지 모른다고 한다', async ({ page }) => {
  await enter(page);
  await page.goto('/#/myroom');
  const before = await hang(page, 'photo-wide.webp'), ask = page.getByRole('dialog', { name: '바뀌었는지 확인하지 못했어요' });
  async function change() {
    await openFrame(page);
    await press(page, '내 그림');
    await page.getByRole('button', { name: /^우산/ }).tap();
    const line = await hold(page);
    await press(page, '액자에 걸기');
    await expect(ask).toBeVisible();
    return line;
  }
  let line = await change();
  await press(page, '다시 확인');
  await said(page, STILL);
  expect([await line.arrive(), await frameOf(page)]).toEqual([409, before]);
  line = await change();
  expect(await line.arrive()).toBe(200);
  await press(page, '다시 확인');
  await said(page, '고른 그림을 걸었어요.');
  expect(await frameOf(page)).toBe('drawing-1');
});

test('확인하지 못한 채 방을 꾸며 저장하면 사진이 어떻게 됐는지도 함께 알린다', async ({ page }) => {
  await enter(page);
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  const line = await hold(page);
  await press(page, '액자에 걸기');
  // The window can be closed while the photo is still on its way, and then nothing is hung at all.
  await expect(page.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
  await press(page, '닫기');
  await expect(note(page)).toBeVisible();
  await press(page, '꾸미기');
  await page.locator('img[data-piece=sofa]').press('Enter');
  await press(page, '보관', '완료');
  await said(page, '저장했어요. 사진은 걸려 있지 않아요.');
  await expect(note(page)).toHaveCount(0);
  expect([await line.arrive(), await frameOf(page)]).toEqual([409, null]);
});
