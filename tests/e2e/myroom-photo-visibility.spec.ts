import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { readRecord } from '../../shared/myroom';
import { readRoom, restore, storePiece } from '../../shared/room-layout';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { button, choose, openFrame, pick, players, press, said } from './photo-frame';
import { keepRoom, savedRoom } from './room-account';

// 정상 동작을 기대하는 회귀 검사. 실제 사진 저장 요청의 순서와 브라우저 저장 공간만 통제한다.
const port = 9237, base = 'http://localhost:' + port;
const { elsewhere, enter, frameOf, other } = players(base);
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  server = await startClockServers('myroom-photo-visibility', port, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
test.use({ baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const unsure = (p: Page) => p.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' });
const revision = (p: Page) => p.evaluate(() =>
  Number(JSON.parse(localStorage.getItem('yegoom:myroom:user:e2e-min:account') ?? '{}').revision));
async function start(page: Page) {
  await enter(page);
  await keepRoom(page, base, { frame: 'drawing-1' });
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
}
async function waitOnPost(page: Page) {
  let saved: { data: string; owner: string } | undefined;
  await page.route('**/api/myroom/save', async route => {
    saved = { data: route.request().postData()!, owner: route.request().headers()['x-expected-user-id']! };
    await route.abort('connectionreset');
  }, { times: 1 });
  return {
    sent: () => !!saved,
    async release() {
      const { data, owner } = saved!;
      return (await page.request.post('/api/myroom/save', {
        headers: { 'X-Expected-User-Id': owner, Origin: base, 'Content-Type': 'application/json' }, data,
      })).status();
    },
  };
}

test('다른 탭이 갱신한 사진을 내릴 때 이전 조회가 뒤늦게 와도 버전과 공개 상태가 일치한다', async ({page, context, browser}) => {
  await start(page);
  const post = await waitOnPost(page);
  await press(page, '액자에 걸기');
  await expect(unsure(page)).toBeVisible();
  let resume!: () => void, notify!: () => void;
  const hold = new Promise<void>(resolve => { resume = resolve; });
  const got = new Promise<void>(resolve => { notify = resolve; });
  await page.route('**/api/myroom', async route => {
    const old = await route.fetch();
    notify();
    await hold;
    await route.fulfill({ response: old });
  }, { times: 1 });
  await press(page, '사진 내리기');
  await got;
  let latest = 0;
  let id = '';
  try {
    expect(await post.release()).toBe(200);
    id = (await frameOf(page))!;
    const second = await context.newPage();
    await second.goto('/#/myroom');
    await expect(second.locator('.mr-picture')).toHaveCount(1);
    latest = (await savedRoom(second, base))!.revision;
    await expect.poll(() => revision(page)).toBe(latest);
  } finally { resume(); }
  await expect(unsure(page)).toBeHidden();
  const visitor = await other(browser);
  try {
    const local = await revision(page), remote = await savedRoom(page, base);
    const access = await visitor.sees(id);
    console.log({ latest, local, remote: remote?.revision, access });
    expect.soft(local).toBeGreaterThanOrEqual(latest);
    expect.soft(remote?.room.frame).not.toBe(id);
    expect(access).toBe(404);
  } finally { await visitor.close(); }
});

test('저장 공간이 차면 복구할 수 없는 게시 요청을 보내지 않는다', async ({ page }) => {
  await start(page);
  await fill(page);
  const post = await waitOnPost(page);
  await press(page, '액자에 걸기');
  // 서버 복구 방식으로 수정한다면 이 한 건의 통과 기준을 재접속 후 복구되는지로 바꾼다.
  await expect(unsure(page).or(page.getByRole('alertdialog')).or(page.getByRole('alert')).first()).toBeVisible();
  expect(post.sent(), '복구 정보를 못 쓰면 게시 전 안내하고 기존 그림을 유지').toBe(false);
  expect(await frameOf(page)).toBe('drawing-1');
});

test('미확인 상태에서 액자를 보관해도 주인의 안내가 방문자의 실제 접근 상태와 일치한다', async ({page, browser}) => {
  await start(page);
  await page.route('**/api/myroom/save', async route => {
    expect((await route.fetch()).status()).toBe(200);
    await page.route('**/api/myroom', r => r.abort('connectionreset'));
    await route.abort('connectionreset');
  }, { times: 1 });
  await press(page, '액자에 걸기');
  await expect(unsure(page)).toBeVisible();
  const id = (await frameOf(page))!;
  const visitor = await other(browser);
  try {
    expect(await visitor.sees(id)).toBe(200);
    await page.unroute('**/api/myroom');
    await press(page, '닫기', '꾸미기');
    await page.locator('img[data-piece=drawing]').press('Enter');
    await press(page, '보관', '완료');
    await said(page, '저장했어요.');
    const notice = await page.locator('.mr-notice').innerText();
    expect(readRoom((await savedRoom(page, base))!.room.layout).drawing.stored).toBe(true);
    expect(await visitor.sees(id)).toBe(404);
    expect(await visitor.frame(page)).toBeNull();
    expect(notice).not.toContain('다른 플레이어도 볼 수 있어요.');
  } finally { await visitor.close(); }
});

// ---------- 위 세 건에서 갈라지는 경우 ----------
const UP = '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.', DOWN = '사진을 내리고 기본 그림을 걸었어요.';
const PUT_AWAY = '액자를 보관했어요. 지금은 다른 플레이어에게 사진이 보이지 않아요.';
const note = (page: Page) => page.locator('.mr-kept');
const failed = (page: Page) => page.getByRole('alertdialog', { name: '사진을 걸지 못했어요' });
const account = async (page: Page) => (await savedRoom(page, base))!.revision;

/** The next answer to what the room is now is an old one: the server says it at once, and it only comes when `come` is called. */
async function holdRead(page: Page) {
  let come!: () => void, ask!: () => void;
  const wait = new Promise<void>(resolve => { come = resolve; }), asked = new Promise<void>(resolve => { ask = resolve; });
  await page.route('**/api/myroom', async route => {
    const old = await route.fetch();
    ask();
    await wait;
    await route.fulfill({ response: old });
  }, { times: 1 });
  return { asked, come };
}
/** Another tab of the same browser, with the room open. */
async function tab(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto('/#/myroom');
  await expect(button(page, '꾸미기')).toBeVisible();
  return page;
}
/** Nobody has said whether the photo hangs there. */
async function unknown(page: Page) {
  await start(page);
  const post = await waitOnPost(page);
  await press(page, '액자에 걸기');
  await expect(unsure(page)).toBeVisible();
  return post;
}
/** Takes every place that is left in the storage of the browser, or gives it back. */
const fill = (page: Page) => page.evaluate(() => {
  let used = 0;
  for (let n = 8 * 1024 * 1024; n >= 1; n >>= 1) {
    try { localStorage.setItem('quota-fill', 'x'.repeat(used + n)); used += n; }
    catch (e) { if ((e as Error).name !== 'QuotaExceededError') throw e; }
  }
});
const empty = (page: Page) => page.evaluate(() => localStorage.removeItem('quota-fill'));
/** How often the room was sent, and how often a photo was. */
function count(page: Page) {
  const sent = { rooms: 0, photos: 0 };
  page.on('request', request => {
    if (request.method() !== 'POST') return;
    if (request.url().endsWith('/api/myroom/save')) sent.rooms++;
    if (request.url().endsWith('/api/myroom/photos')) sent.photos++;
  });
  return sent;
}

for (const theirs of ['사진', '그림'] as const) test(`이전 조회를 기다리는 사이 다른 ${theirs}으로 바뀌었으면 ${theirs === '사진' ? '보여 주고 다시 묻는다' : '그대로 둔다'}`, async ({ page, context, browser }) => {
  const post = await unknown(page), read = await holdRead(page);
  await press(page, '사진 내리기');
  await read.asked;
  expect(await post.release()).toBe(200);
  const mine = (await frameOf(page))!;
  if (theirs === '그림') await keepRoom(page, base, { frame: 'drawing-2' });
  const second = await tab(context);
  if (theirs === '사진') {
    await openFrame(second);
    await pick(second, 'photo-square.jpg');
    await press(second, '방에서 보기', '액자에 걸기');
    await said(second, '사진을 걸었어요.');
  }
  const now = (await frameOf(page))!, latest = await account(page), visitor = await other(browser);
  expect(now).not.toBe(mine);
  read.come();
  if (theirs === '사진') {
    const changed = page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
    await expect(changed).toBeVisible();
    expect([await frameOf(page), await visitor.sees(now), await visitor.sees(mine)]).toEqual([now, 200, 404]);
    await press(page, '사진 내리기');
    await said(page, DOWN);
    expect([await frameOf(page), await visitor.sees(now)]).toEqual([null, 404]);
  } else {
    await said(page, '다른 기기에서 액자를 먼저 바꿨어요.');
    expect([await frameOf(page), await visitor.sees(mine)]).toEqual(['drawing-2', 404]);
    await expect(page.getByRole('img', { name: '액자에 걸린 그림 바다' })).toBeVisible();
  }
  expect(await revision(page)).toBeGreaterThanOrEqual(latest);
  await visitor.close();
});

test('이전 조회를 버린 뒤 다시 묻지도 못하면 모르는 채로 두고, 연결되면 방문자가 보는 대로 알린다', async ({ page, context, browser }) => {
  const post = await unknown(page);
  // Whatever is asked after the old answer gets none.
  await page.route('**/api/myroom', route => route.abort('connectionreset'));
  const read = await holdRead(page);
  await press(page, '사진 내리기');
  await read.asked;
  expect(await post.release()).toBe(200);
  const id = (await frameOf(page))!, latest = await account(page);
  await tab(context);
  await expect.poll(() => revision(page)).toBe(latest);
  read.come();
  await expect(unsure(page)).toContainText('아직 확인하지 못했어요.');
  expect(await revision(page)).toBe(latest);
  await press(page, '닫기');
  await expect(note(page)).toContainText('다른 플레이어에게 보일 수 있어요.');
  await page.unroute('**/api/myroom');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await said(page, UP);
  await expect(note(page)).toHaveCount(0);
  const visitor = await other(browser);
  expect(await visitor.sees(id)).toBe(200);
  await visitor.close();
});

test('확인 창을 열어 둔 사이 다른 탭이 결과를 확인했으면 창을 닫을 때 알린다', async ({ page, context, browser }) => {
  const post = await unknown(page);
  expect(await post.release()).toBe(200);
  const id = (await frameOf(page))!, latest = await account(page);
  await tab(context);
  await expect.poll(() => revision(page)).toBe(latest);
  await expect(unsure(page)).toBeVisible();
  await press(page, '닫기');
  await said(page, UP);
  await expect(note(page)).toHaveCount(0);
  const visitor = await other(browser);
  expect(await visitor.sees(id)).toBe(200);
  await visitor.close();
});

for (const [when, event] of [['탭으로 돌아왔을 때', 'visibilitychange'], ['저절로 다시 확인할 때', 'online']] as const) {
  test(`${when} 온 이전 조회가 다른 탭이 확인한 사진을 없던 일로 하지 않는다`, async ({ page, context, browser }) => {
    const post = await unknown(page);
    await press(page, '닫기');
    await expect(note(page)).toBeVisible();
    const read = await holdRead(page);
    await page.evaluate(name => (name === 'online' ? window : document).dispatchEvent(new Event(name)), event);
    await read.asked;
    expect(await post.release()).toBe(200);
    const id = (await frameOf(page))!, latest = await account(page);
    await tab(context);
    await expect.poll(() => revision(page)).toBe(latest);
    // The other tab has heard of it, and this one says so as soon as it knows.
    if (event === 'visibilitychange') await said(page, UP);
    const again = page.waitForResponse('**/api/myroom');
    read.come();
    await again;
    await said(page, UP);
    await expect(note(page)).toHaveCount(0);
    await expect(page.locator('.mr-picture')).toHaveCount(1);
    expect(await revision(page)).toBe(latest);
    const visitor = await other(browser);
    expect(await visitor.sees(id)).toBe(200);
    await visitor.close();
  });
}

test('‘그대로 두기’를 이전 조회로 확인했다고 하지 않는다', async ({ page, context, browser }) => {
  await start(page);
  await press(page, '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  await openFrame(page);
  await press(page, '사진 내리기');
  const theirs = await elsewhere(browser, 'photo-square.jpg'), second = await tab(context);
  await button(page, '사진 내리기').last().tap();
  await expect(page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' })).toBeVisible();
  const read = await holdRead(page);
  await press(page, '그대로 두기');
  await read.asked;
  await openFrame(second);
  await press(second, '사진 내리기');
  await button(second, '사진 내리기').last().tap();
  await said(second, DOWN);
  const latest = await account(page), visitor = await other(browser);
  expect(await visitor.sees(theirs)).toBe(404);
  read.come();
  await said(page, '다른 기기에서 액자를 먼저 바꿨어요.');
  expect([await frameOf(page), await revision(page)]).toEqual([null, latest]);
  await expect(page.locator('.mr-picture')).toHaveCount(0);
  await visitor.close();
});

test('저장 공간이 모자라면 사진을 올리지도 않고, 공간을 비우면 고른 사진을 그대로 건다', async ({ page, browser }) => {
  await start(page);
  await fill(page);
  const sent = count(page);
  await press(page, '액자에 걸기');
  await expect(failed(page)).toContainText('이 기기의 저장 공간이 부족해요. 공간을 비우고 다시 걸어 주세요. 지금 걸린 그림은 그대로예요.');
  await press(page, '다시 걸기');
  await expect(failed(page)).toBeVisible();
  expect([sent, await frameOf(page)]).toEqual([{ rooms: 0, photos: 0 }, 'drawing-1']);
  await empty(page);
  await press(page, '다시 걸기');
  await said(page, '사진을 걸었어요.');
  expect(sent).toEqual({ rooms: 1, photos: 1 });
  const visitor = await other(browser);
  expect(await visitor.sees((await frameOf(page))!)).toBe(200);
  await visitor.close();
});

test('저장 공간이 모자라도 걸린 사진은 내릴 수 있고, 다른 것으로 바꾸는 일만 멈춘다', async ({ page, browser }) => {
  await start(page);
  await press(page, '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  const id = (await frameOf(page))!, visitor = await other(browser);
  await fill(page);
  const sent = count(page);
  await openFrame(page);
  await pick(page, 'photo-square.jpg');
  await press(page, '방에서 보기', '액자에 걸기');
  await expect(failed(page)).toContainText('지금 걸린 사진은 그대로예요.');
  await press(page, '취소', '닫기');
  // A drawing in its place would be seen as well. With the first picture nothing new is.
  await openFrame(page);
  await press(page, '내 그림');
  await page.getByRole('button', { name: /^우산/ }).tap();
  await press(page, '액자에 걸기');
  await expect(page.getByRole('alert')).toContainText('기본 그림을 고르면 사진은 지금 내릴 수 있어요.');
  expect([sent, await visitor.sees(id)]).toEqual([{ rooms: 0, photos: 0 }, 200]);
  await press(page, '다른 그림 고르기', '닫기');
  await openFrame(page);
  await press(page, '사진 내리기');
  await button(page, '사진 내리기').last().tap();
  await said(page, DOWN);
  expect([await frameOf(page), await visitor.sees(id)]).toEqual([null, 404]);
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  await expect(page.locator('.mr-picture')).toHaveCount(0);
  await visitor.close();
});

/** The photo hangs there, but nobody has said so. */
async function unheard(page: Page) {
  await start(page);
  await page.route('**/api/myroom/save', async route => {
    expect((await route.fetch()).status()).toBe(200);
    await page.route('**/api/myroom', each => each.abort('connectionreset'));
    await route.abort('connectionreset');
  }, { times: 1 });
  await press(page, '액자에 걸기');
  await expect(unsure(page)).toBeVisible();
  await press(page, '닫기');
  await page.unroute('**/api/myroom');
  return (await frameOf(page))!;
}
/** On another device the frame is put into the cabinet, or taken out of it. */
async function putAway(page: Page, away: boolean) {
  const layout = readRoom((await savedRoom(page, base))!.room.layout);
  await keepRoom(page, base, { layout: readRecord({ layout: away ? storePiece(layout, 'drawing') : restore(layout, 'drawing')!, dolls: null, frame: null })!.layout });
}
const onShow = async (page: Page) => { await openFrame(page); await expect(page.locator('.mr-mine figcaption')).toContainText('전시 중'); await press(page, '닫기'); };

test('보관한 액자를 다시 꺼내면 안내와 액자 창이 방문자가 보는 것과 같다', async ({ page, browser }) => {
  const id = await unheard(page), visitor = await other(browser);
  await press(page, '꾸미기');
  await page.locator('img[data-piece=drawing]').press('Enter');
  await press(page, '보관', '완료');
  await said(page, '저장했어요. ' + PUT_AWAY);
  await expect(note(page)).toHaveCount(0);
  expect([await visitor.sees(id), await visitor.frame(page)]).toEqual([404, null]);
  await press(page, '꾸미기', '가구함');
  await page.getByRole('dialog', { name: '가구함' }).getByRole('button', { name: /^캐치마인드 액자/ }).tap();
  await press(page, '완료');
  await said(page, '저장했어요. 방문한 사람도 이 방을 봐요.');
  expect([await visitor.sees(id), await visitor.frame(page)]).toEqual([200, { kind: 'photo', id }]);
  await onShow(page);
  await visitor.close();
});

for (const [how, ask] of [['다시 확인을 누르면', (page: Page) => press(page, '확인하기', '다시 확인')],
  ['저절로 다시 확인하면', (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')))],
  ['탭으로 돌아오면', (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))]] as const) {
  test(`다른 기기에서 액자를 보관한 뒤 ${how} 보이지 않는다고 하고, 다시 꺼내면 전시 중이다`, async ({ page, browser }) => {
    const id = await unheard(page), visitor = await other(browser);
    expect(await visitor.sees(id)).toBe(200);
    await putAway(page, true);
    await ask(page);
    await said(page, PUT_AWAY);
    await expect(note(page)).toHaveCount(0);
    expect(await visitor.sees(id)).toBe(404);
    await putAway(page, false);
    await page.reload();
    await onShow(page);
    expect(await visitor.sees(id)).toBe(200);
    await visitor.close();
  });
}

test('고르는 사이 다른 기기에서 액자를 보관했으면 걸어도 보이지 않는다고 한다', async ({ page, browser }) => {
  await start(page);
  await putAway(page, true);
  await press(page, '액자에 걸기');
  await said(page, PUT_AWAY);
  const id = (await frameOf(page))!, visitor = await other(browser);
  expect(id).toMatch(/^photo-/);
  expect(await visitor.sees(id)).toBe(404);
  await visitor.close();
});

test('내리지 못한 사진이 보관한 액자에 있으면 보인다고 하지 않는다', async ({ page, browser }) => {
  const id = await unheard(page), visitor = await other(browser);
  await press(page, '확인하기', '다시 확인');
  await said(page, UP);
  await openFrame(page);
  await press(page, '사진 내리기');
  await page.route('**/api/myroom/save', route => route.abort('connectionreset'), { times: 1 });
  await button(page, '사진 내리기').last().tap();
  await expect(page.getByRole('dialog', { name: '내려갔는지 확인하지 못했어요' })).toBeVisible();
  await putAway(page, true);
  await press(page, '다시 확인');
  const stuck = page.getByRole('alertdialog', { name: '사진을 내리지 못했어요' });
  await expect(stuck).toContainText('액자를 보관하는 동안에는 다른 플레이어에게 보이지 않아요.');
  expect([await frameOf(page), await visitor.sees(id)]).toEqual([id, 404]);
  await press(page, '다시 내리기');
  await said(page, DOWN);
  expect(await frameOf(page)).toBeNull();
  await visitor.close();
});
