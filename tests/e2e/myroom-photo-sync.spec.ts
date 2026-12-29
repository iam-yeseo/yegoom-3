import { expect, test, type Page } from '@playwright/test';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { button, choose, openFrame, pick, players, press, said } from './photo-frame';
import { keepRoom } from './room-account';

// Others are looking at the photo in the frame, so what the player is told about it has to be what the account
// has: with an answer that never came, a photo that could not be brought here, and another device that was quicker.
const PORT = 8868, base = `http://localhost:${PORT}`;
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  server = await startClockServers('myroom-photo-sync', PORT, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
test.use({ baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const { enter, frameOf, hang, other } = players(base);
// One player can only send so many photos a day, and this file needs more than that. Only 'min' has drawings.
const yeseo = players(base, 'yeseo', 140);
const enterAs = (page: Page, username: string) => enter(page, username);
const hangs = (page: Page) => page.locator('.mr-picture');
/** The next saving fails: before the server gets it, or once the server has kept it. `deaf`: afterwards the room cannot be asked for either. */
async function breakSaving(page: Page, when: 'before' | 'after', deaf = false) {
  let kept = false;
  await page.route('**/api/myroom/save', async route => {
    if (when === 'after') { expect((await route.fetch()).status()).toBe(200); kept = true; }
    if (deaf) await page.route('**/api/myroom', again => again.abort('connectionreset'));
    await route.abort('connectionreset');
  });
  return { kept: () => kept, async mend() { await page.unroute('**/api/myroom/save'); await page.unroute('**/api/myroom'); } };
}

// What hangs there at first, how the player changes it, what is said once it is known to be done, and what when it is not.
const ways = {
  '거는': { first: 'drawing-1' as const, done: '사진을 걸었어요.', failed: '사진을 걸지 못했어요', unsure: '걸렸는지 확인하지 못했어요', heed: '걸렸다면 다른 플레이어에게 보일 수 있어요.',
    async change(page: Page) { await choose(page, 'photo-wide.webp'); }, go: '액자에 걸기' },
  '바꾸는': { first: 'photo' as const, done: '사진을 걸었어요.', failed: '사진을 걸지 못했어요', unsure: '걸렸는지 확인하지 못했어요', heed: '걸렸다면 다른 플레이어에게 보일 수 있어요.',
    async change(page: Page) { await openFrame(page); await pick(page, 'photo-square.jpg'); await press(page, '방에서 보기'); }, go: '액자에 걸기' },
  '내리는': { first: 'photo' as const, done: '사진을 내리고 기본 그림을 걸었어요.', failed: '사진을 내리지 못했어요', unsure: '내려갔는지 확인하지 못했어요', heed: '걸려 있다면 다른 플레이어에게 보일 수 있어요.',
    async change(page: Page) { await openFrame(page); await press(page, '사진 내리기'); }, go: '사진 내리기' },
};
for (const [way, { first, done, failed, unsure, heed, change, go }] of Object.entries(ways)) {
  async function begin(page: Page) {
    await enterAs(page, 'min');
    if (first !== 'photo') await keepRoom(page, base, { frame: first });
    await page.goto('/#/myroom');
    const before = first === 'photo' ? await hang(page, 'photo-wide.webp') : first;
    await change(page);
    return before;
  }
  test(`사진을 ${way} 요청이 이 기기를 떠나지 않았으면 전에 걸린 그대로라고 알린다`, async ({ page }) => {
    const before = await begin(page);
    // The app looks whether there is a connection before it sends anything. The photo is up there by then, but hangs nowhere.
    const online = (on: boolean) => page.evaluate(on => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on }), on);
    let sent = 0;
    page.on('request', request => { if (request.url().endsWith('/api/myroom/save')) sent++; });
    await page.route('**/api/myroom/photos', async route => { const response = await route.fetch(); await online(false); await route.fulfill({ response }); });
    if (way === '내리는') await online(false);
    await press(page, go);
    const trouble = page.getByRole('alertdialog', { name: failed });
    await expect(trouble).toContainText(way === '내리는' ? '아직 액자에 걸려 있어서' : /지금 걸린 (그림|사진)은 그대로예요/);
    expect([sent, await frameOf(page)]).toEqual([0, before]);
    await online(true);
    await trouble.getByRole('button', { name: /다시/ }).tap();
    await said(page, done);
    expect(sent).toBe(1);
    expect(await frameOf(page)).not.toBe(before);
  });
  test(`사진을 ${way} 요청이 반영된 뒤 응답만 끊기면 서버에 물어보고 된 대로 보여 준다`, async ({ page, browser }) => {
    const before = await begin(page), line = await breakSaving(page, 'after');
    await press(page, go);
    await said(page, done);
    expect(line.kept()).toBe(true);
    const now = await frameOf(page), visitor = await other(browser);
    expect(now).not.toBe(before);
    await expect(hangs(page)).toHaveCount(now ? 1 : 0);
    if (before.startsWith('photo-')) expect(await visitor.sees(before)).toBe(404);
    if (now) expect(await visitor.sees(now)).toBe(200); else expect(await visitor.frame(page)).toBeNull();
    // Nothing is sent once more, and nothing is left to be said.
    await line.mend();
    await page.reload();
    await expect(button(page, '꾸미기')).toBeVisible();
    await expect(page.locator('.mr-kept')).toHaveCount(0);
    expect(await frameOf(page)).toBe(now);
    await visitor.close();
  });
  for (const when of ['before', 'after'] as const) test(`사진을 ${way} 결과를 서버에서도 확인하지 못하면(${when === 'after' ? '반영됨' : '반영 안 됨'}) 모른다고 말하고, 다시 확인하면 된 대로 보여 준다`, async ({ page, browser }) => {
    const before = await begin(page), line = await breakSaving(page, when, true);
    await press(page, go);
    const ask = page.getByRole('dialog', { name: unsure });
    await expect(ask).toContainText(heed);
    await press(page, '다시 확인');
    await expect(ask.getByRole('alert')).toHaveText('아직 확인하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
    // The window can be closed, but not what it was about. It is still there when the app is opened again.
    await press(page, '닫기');
    const note = page.locator('.mr-kept');
    await expect(note).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
    await expect(note).toContainText('다른 플레이어에게 보일 수 있어요.');
    await page.route('**/api/myroom', route => route.abort('connectionreset'));
    await page.reload();
    await expect(note).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
    await press(page, '확인하기');
    await expect(ask).toBeVisible();
    await line.mend();
    await press(page, '다시 확인');
    const now = await frameOf(page), visitor = await other(browser);
    expect(now === before).toBe(when === 'before');
    // A request that the server never got is given up by asking for good, so it is known by now that it will not come.
    if (way === '내리는' && when === 'before') await expect(page.getByRole('alertdialog', { name: failed })).toContainText('다른 플레이어도 볼 수 있어요.');
    else await said(page, when === 'after' ? now ? '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.' : done
      : before.startsWith('photo-') ? '전에 걸어 둔 사진이 그대로 걸려 있어요.' : '사진은 걸려 있지 않아요.');
    if (now?.startsWith('photo-')) expect(await visitor.sees(now)).toBe(200);
    await expect(note).toHaveCount(0);
    await visitor.close();
  });
}

test('걸렸는지 모르는 사진은 그 자리에서 내릴 수 있다', async ({ page, browser }) => {
  await yeseo.enter(page);
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  const line = await breakSaving(page, 'after', true);
  await press(page, '액자에 걸기');
  await expect(page.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
  await line.mend();
  const up = (await yeseo.frameOf(page))!, visitor = await yeseo.other(browser);
  expect(await visitor.sees(up)).toBe(200);
  await press(page, '사진 내리기');
  await said(page, '사진을 내리고 기본 그림을 걸었어요.');
  expect([await yeseo.frameOf(page), await visitor.sees(up), await visitor.frame(page)]).toEqual([null, 404, null]);
  await visitor.close();
});

test('걸리지 않은 사진을 내리려 해도 전부터 걸린 그림은 그대로 있다', async ({ page }) => {
  await enterAs(page, 'min');
  await keepRoom(page, base, { frame: 'drawing-1' });
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  const line = await breakSaving(page, 'before', true);
  await press(page, '액자에 걸기');
  await expect(page.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
  await line.mend();
  await press(page, '사진 내리기');
  await said(page, '사진은 걸려 있지 않아요.');
  expect(await frameOf(page)).toBe('drawing-1');
});

test('연결이 돌아오면 걸렸는지 저절로 다시 확인한다', async ({ page }) => {
  await yeseo.enter(page);
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  const line = await breakSaving(page, 'after', true);
  await press(page, '액자에 걸기');
  // The window can be closed while the photo is still on its way, and then nothing is hung at all.
  await expect(page.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
  await press(page, '닫기');
  await expect(page.locator('.mr-kept')).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
  await line.mend();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await said(page, '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.');
  await expect(page.locator('.mr-kept')).toHaveCount(0);
  await expect(hangs(page)).toHaveCount(1);
});

test('사진 대신 그림을 걸다 응답이 끊겨도 사진이 내려갔다고 단정하지 않는다', async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await hang(page, 'photo-wide.webp');
  await openFrame(page);
  await press(page, '내 그림');
  await page.getByRole('button', { name: /^우산/ }).tap();
  const line = await breakSaving(page, 'after', true);
  await press(page, '액자에 걸기');
  await expect(page.getByRole('dialog', { name: '바뀌었는지 확인하지 못했어요' })).toContainText('걸려 있다면 다른 플레이어에게 보일 수 있어요.');
  await line.mend();
  await press(page, '다시 확인');
  await said(page, '고른 그림을 걸었어요.');
  await expect(page.getByRole('img', { name: '액자에 걸린 그림 우산' })).toBeVisible();
});

test('사진 파일만 불러오지 못해도 걸려 있다고 알리고 내릴 수 있다', async ({ page, browser }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  const id = await hang(page, 'photo-wide.webp'), visitor = await other(browser);
  let go: () => void = () => {};
  const held = new Promise<void>(resolve => { go = resolve; });
  await page.route('**/api/myroom/photos/*', async route => { await held; await route.abort('connectionreset'); });
  await page.reload();
  // The frame shows an empty sheet, not the picture that hangs there while nothing else does.
  await expect(page.locator('img[data-piece=drawing]')).toHaveAttribute('src', /frame-/);
  await openFrame(page);
  const list = page.getByRole('dialog', { name: '액자' });
  await expect(list).toContainText('사진을 불러오는 중이에요');
  await expect(list).toContainText('전시 중내 사진이 걸려 있어요');
  go();
  await expect(list.getByRole('alert')).toContainText('사진을 불러오지 못했어요');
  await expect(list).toContainText('다른 플레이어에게는 보일 수 있어요.');
  await expect(button(page, '사진 바꾸기')).toBeEnabled();
  // Nor does the other tab say that the first picture hangs there.
  await press(page, '내 그림');
  await expect(page.getByRole('button', { name: /^기본 그림/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /전시 중/ })).toHaveCount(0);
  await press(page, '내 사진', '다시 불러오기');
  await expect(list.getByRole('alert')).toBeVisible();
  expect(await visitor.sees(id)).toBe(200);
  await press(page, '사진 내리기');
  await page.getByRole('dialog', { name: '사진을 내릴까요?' }).getByRole('button', { name: '사진 내리기' }).tap();
  await said(page, '사진을 내리고 기본 그림을 걸었어요.');
  expect([await visitor.sees(id), await visitor.frame(page)]).toEqual([404, null]);
  await expect(page.locator('img[data-piece=drawing]')).toHaveAttribute('src', /drawing-/);
  // It is not the same as an empty frame.
  await openFrame(page);
  await press(page, '내 사진');
  await expect(list).toContainText('좋아하는 사진 한 장을 걸어 보세요');
  await visitor.close();
});

test('다시 불러오면 걸어 둔 사진이 보인다', async ({ page }) => {
  await yeseo.enter(page);
  await page.goto('/#/myroom');
  await yeseo.hang(page, 'photo-wide.webp');
  await page.route('**/api/myroom/photos/*', route => route.abort('connectionreset'));
  await page.reload();
  await openFrame(page);
  await expect(button(page, '다시 불러오기')).toBeVisible();
  await page.unroute('**/api/myroom/photos/*');
  await press(page, '다시 불러오기');
  await expect(page.getByRole('img', { name: '액자에 걸어 둔 내 사진' })).toBeVisible();
  await expect(page.locator('.mr-mine')).toContainText('전시 중2026년 10월 30일에 걸었어요');
});

/** Another device has changed the frame, and this one hears of it while its question is still open. */
async function meanwhile(page: Page, frame: string | null) {
  await keepRoom(page, base, { frame });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('yegoom:myroom:user:e2e-min:frame'))).toBe(frame);
}
for (const heard of [true, false]) test(`내릴지 묻는 사이 다른 기기가 바꾼 전시는 다시 묻고 나서 내린다(${heard ? '미리 알게 된 때' : '누르고 알게 된 때'})`, async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await hang(page, 'photo-wide.webp');
  await openFrame(page);
  await press(page, '사진 내리기');
  const ask = page.getByRole('dialog', { name: '사진을 내릴까요?' });
  await expect(ask).toBeVisible();
  if (heard) await meanwhile(page, 'drawing-1'); else await keepRoom(page, base, { frame: 'drawing-1' });
  await ask.getByRole('button', { name: '사진 내리기' }).tap();
  const changed = page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
  await expect(changed).toContainText('다른 기기에서 우산 그림을 먼저 걸었어요.');
  await expect(changed).toContainText('이 그림을 내리고 기본 그림을 걸까요?');
  expect(await frameOf(page)).toBe('drawing-1');
  // And once more, before the answer to that.
  await keepRoom(page, base, { frame: 'drawing-2' });
  await press(page, '그림 내리기');
  await expect(changed).toContainText('그사이 다른 기기에서 바다 그림으로 또 바꿨어요.');
  expect(await frameOf(page)).toBe('drawing-2');
  if (heard) {
    await press(page, '그대로 두기');
    await said(page, '바다 그림을 그대로 두었어요.');
    await expect(page.getByRole('img', { name: '액자에 걸린 그림 바다' })).toBeVisible();
    expect(await frameOf(page)).toBe('drawing-2');
  } else {
    await press(page, '그림 내리기');
    await said(page, '그림을 내리고 기본 그림을 걸었어요.');
    expect(await frameOf(page)).toBeNull();
  }
});

test('그대로 두겠다고 답하는 사이 바뀐 전시는 보여 주고 다시 묻고, 확인하지 못하면 그대로 두었다고 하지 않는다', async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await hang(page, 'photo-wide.webp');
  const changed = page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
  async function begin() {
    await openFrame(page);
    await press(page, '사진 내리기');
    await keepRoom(page, base, { frame: 'drawing-1' });
    await page.getByRole('dialog', { name: '사진을 내릴까요?' }).getByRole('button', { name: '사진 내리기' }).tap();
    await expect(changed).toContainText('다른 기기에서 우산 그림을 먼저 걸었어요.');
  }
  await begin();
  await keepRoom(page, base, { frame: 'drawing-2' });
  await press(page, '그대로 두기');
  await expect(changed).toContainText('그사이 다른 기기에서 바다 그림으로 또 바꿨어요.');
  await expect(page.getByRole('img', { name: '액자에 걸린 그림 바다', includeHidden: true })).toBeAttached();
  await expect(page.locator('.mr-notice')).not.toContainText('그대로 두었어요');
  // Nobody can say now what hangs there, and nobody does. The window can still be left.
  await page.route('**/api/myroom', route => route.abort('connectionreset'));
  await press(page, '그대로 두기');
  await expect(changed.getByRole('alert')).toHaveText('액자를 확인하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
  await expect(page.locator('.mr-notice')).not.toContainText('그대로 두었어요');
  await press(page, '닫기');
  await expect(changed).toHaveCount(0);
  await expect(page.locator('.mr-notice')).not.toContainText('그대로 두었어요');
  await page.unroute('**/api/myroom');
  // With the connection back it is what the account has that is spoken of.
  await hang(page, 'photo-wide.webp');
  await begin();
  await press(page, '그대로 두기');
  await said(page, '우산 그림을 그대로 두었어요.');
  await expect(page.getByRole('img', { name: '액자에 걸린 그림 우산' })).toBeVisible();
  // The other device has emptied the frame: there is nothing to be left there.
  await hang(page, 'photo-wide.webp');
  await begin();
  await keepRoom(page, base, { frame: null });
  await press(page, '그대로 두기');
  await said(page, '다른 기기에서 액자를 먼저 바꿨어요.');
  await expect(page.locator('img[data-piece=drawing]')).toHaveAttribute('src', /drawing-/);
  expect(await frameOf(page)).toBeNull();
});

for (const answer of ['그대로 두기', '사진 내리기', '닫기'] as const) test(`확인하지 못한 창에서 내리려 해도 다른 기기의 새 사진은 다시 묻기 전까지 걸려 있다(${answer})`, async ({ page, browser }) => {
  await yeseo.enter(page);
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  const line = await breakSaving(page, 'after', true);
  await press(page, '액자에 걸기');
  await expect(page.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
  await line.mend();
  const mine = (await yeseo.frameOf(page))!, theirs = await yeseo.elsewhere(browser, 'photo-square.jpg'), visitor = await yeseo.other(browser);
  expect(theirs).not.toBe(mine);
  await press(page, '사진 내리기');
  const changed = page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
  await expect(changed).toContainText('다른 기기에서 다른 사진을 먼저 걸었어요.');
  await expect(changed).toContainText('이 사진을 내리고 기본 그림을 걸까요?');
  await expect(changed.locator('.mr-two-art img')).toHaveAttribute('src', /^blob:/);
  // Until the answer to that, everybody goes on seeing it.
  expect([await yeseo.frameOf(page), await visitor.sees(theirs), await visitor.sees(mine)]).toEqual([theirs, 200, 404]);
  await press(page, answer);
  if (answer === '사진 내리기') {
    await said(page, '사진을 내리고 기본 그림을 걸었어요.');
    expect([await yeseo.frameOf(page), await visitor.sees(theirs), await visitor.frame(page)]).toEqual([null, 404, null]);
  } else {
    if (answer === '그대로 두기') await said(page, '다른 사진을 그대로 두었어요.');
    await expect(changed).toHaveCount(0);
    await expect(hangs(page)).toHaveCount(1);
    expect([await yeseo.frameOf(page), await visitor.sees(theirs)]).toEqual([theirs, 200]);
  }
  await visitor.close();
});

for (const side of ['theirs', 'mine'] as const) test(`어느 쪽을 걸지 고르는 사이 전시가 또 바뀌면 새 전시로 다시 고른다(${side === 'theirs' ? '다른 기기 것' : '고른 사진'})`, async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await choose(page, 'photo-square.jpg');
  await keepRoom(page, base, { frame: 'drawing-1' });
  await press(page, '액자에 걸기');
  const clash = page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
  await expect(clash).toContainText('다른 기기에서 우산 그림을 먼저 걸었어요.');
  await clash.getByRole('button', { name: side === 'theirs' ? /우산 그림/ : /고른 사진/ }).tap();
  await keepRoom(page, base, { frame: 'drawing-2' });
  await press(page, '고른 쪽 걸기');
  await expect(clash).toContainText('그사이 다른 기기에서 바다 그림으로 또 바꿨어요.');
  await expect(button(page, '고른 쪽 걸기')).toBeDisabled();
  expect(await frameOf(page)).toBe('drawing-2');
  await clash.getByRole('button', { name: side === 'theirs' ? /바다 그림/ : /고른 사진/ }).tap();
  await press(page, '고른 쪽 걸기');
  await said(page, side === 'theirs' ? '바다 그림을 그대로 두었어요.' : '사진을 걸었어요.');
  if (side === 'theirs') {
    await expect(page.getByRole('img', { name: '액자에 걸린 그림 바다' })).toBeVisible();
    expect(await frameOf(page)).toBe('drawing-2');
  } else expect(await frameOf(page)).toMatch(/^photo-/);
});

test('확인과 저장 사이에 바뀐 전시도 덮어쓰지 않는다', async ({ page }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  await hang(page, 'photo-wide.webp');
  await openFrame(page);
  await press(page, '사진 내리기');
  // The other device keeps its room in the very moment that this one is on its way.
  let first = true;
  await page.route('**/api/myroom/save', async route => { if (first) { first = false; await keepRoom(page, base, { frame: 'drawing-1' }); } await route.continue(); });
  await page.getByRole('dialog', { name: '사진을 내릴까요?' }).getByRole('button', { name: '사진 내리기' }).tap();
  await expect(page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' })).toContainText('우산 그림');
  expect(await frameOf(page)).toBe('drawing-1');
});

test('액자를 가구함에 넣어 두면 전시 중이라고 하지 않는다', async ({ page, browser }) => {
  await enterAs(page, 'min');
  await page.goto('/#/myroom');
  const id = await hang(page, 'photo-wide.webp'), visitor = await other(browser);
  await press(page, '꾸미기');
  await page.locator('img[data-piece=drawing]').press('Enter');
  await press(page, '보관', '완료');
  await said(page, '저장했어요.');
  expect(await visitor.sees(id)).toBe(404);
  // The window can still be reached while nobody knows what became of the photo.
  await page.evaluate(() => { const key = 'yegoom:myroom:user:e2e-min:account'; localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), doubt: [null] })); });
  await page.route('**/api/myroom', route => route.abort('connectionreset'));
  await page.reload();
  await press(page, '확인하기');
  await expect(page.getByRole('dialog', { name: '내려갔는지 확인하지 못했어요' })).toBeVisible();
  await visitor.close();
});
