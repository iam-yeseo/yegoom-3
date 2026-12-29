import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { readRecord } from '../../shared/myroom';
import { readRoom, restore, storePiece } from '../../shared/room-layout';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { button, choose, openFrame, pick, players, press, said } from './photo-frame';
import { keepRoom, savedRoom } from './room-account';

// 성공 조건을 검증한다. 46deb2e에서는 두 건 모두 실패한다.
const port = 9327, base = 'http://localhost:' + port;
const { enter, frameOf, other } = players(base);
let server: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30000);
  server = await startClockServers('myroom-photo-open-dialog', port, ['2026-10-30T00:00:00Z'], 'myroom');
});
test.afterAll(() => server?.stop());
test.use({ baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

async function start(page: Page) {
  await enter(page);
  await keepRoom(page, base, { frame: 'drawing-1' });
  await page.goto('/#/myroom');
  await choose(page, 'photo-wide.webp');
  await press(page, '액자에 걸기');
  await said(page, '사진을 걸었어요.');
  return (await frameOf(page))!;
}

test('이전 사진을 내리려던 중 다른 탭에서 사진을 바꾸면 새 사진을 보여 주고 다시 묻는다', async ({ page, context, browser }, info) => {
  const first = await start(page);
  const b = await context.newPage();
  await b.goto('/#/myroom');
  await openFrame(b);
  await pick(b, 'photo-square.jpg');
  await press(b, '방에서 보기');
  await openFrame(page);
  await press(page, '사진 내리기');
  await expect(page.getByRole('dialog', { name: '사진을 내릴까요?' })).toBeVisible();
  const visitor = await other(browser);
  let release!: () => void, ready!: (status: number) => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const saved = new Promise<number>(resolve => { ready = resolve; });
  // 탭 B의 저장 요청은 실제로 한 번만 보낸다. 서버가 저장한 응답의 전달만 잠깐 늦춘다.
  await b.route('**/api/myroom/save', async route => {
    const answer = await route.fetch();
    ready(answer.status());
    await hold;
    await route.fulfill({ response: answer });
  }, { times: 1 });
  const writes: number[] = [];
  page.on('response', r => { if (r.url().endsWith('/api/myroom/save')) writes.push(r.status()); });
  try {
    await press(b, '액자에 걸기');
    expect(await saved).toBe(200);
    const second = (await frameOf(page))!;
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
    const before = await visitor.sees(second);
    expect(before).toBe(200);
    await button(page, '사진 내리기').last().tap();
    const changed = page.getByText('액자가 먼저 바뀌었어요', { exact: true });
    await expect(changed.or(page.locator('.mr-notice').filter({ hasText: '기본 그림을 걸었어요' })).first()).toBeVisible();
    const after = await visitor.sees(second), frame = await frameOf(page);
    console.log({ writes, before, after, secondStillOnDisplay: frame === second, asked: await changed.isVisible() });
    await page.screenshot({ path: info.outputPath('after-confirm.png') });
    expect.soft(after).toBe(200);
    expect.soft(frame).toBe(second);
    await expect(changed).toBeVisible();
    await press(page, '그대로 두기');
    expect(await frameOf(page)).toBe(second);
  } finally { release(); await visitor.close(); }
});

test('사진 상세를 열어 둔 중에 다른 기기에서 액자를 보관하면 공개 안내도 바뀐다', async ({ page, browser }, info) => {
  const id = await start(page), visitor = await other(browser);
  try {
    await openFrame(page);
    const caption = page.locator('.mr-mine figcaption');
    await expect(caption).toContainText('전시 중');
    expect(await visitor.sees(id)).toBe(200);
    const layout = readRoom((await savedRoom(page, base))!.room.layout);
    await keepRoom(page, base, { layout: readRecord({ layout: storePiece(layout, 'drawing'), dolls: null, frame: null })!.layout });
    const response = page.waitForResponse('**/api/myroom');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await response;
    const latest = (await savedRoom(page, base))!.revision;
    await expect.poll(() => page.evaluate(() => {
      const account = JSON.parse(localStorage.getItem('yegoom:myroom:user:e2e-min:account')!);
      return { revision: account.revision, stored: JSON.parse(account.layout).drawing.stored };
    })).toEqual({ revision: latest, stored: true });
    const access = await visitor.sees(id), picture = await visitor.frame(page);
    expect(access).toBe(404);
    expect(picture).toBeNull();
    await expect.soft(caption).toContainText('보관 중');
    console.log({ latest, stored: true, access, picture, caption: await caption.innerText() });
    await page.screenshot({ path: info.outputPath('after-store.png') });
  } finally { await visitor.close(); }
});

// ---------- 갈라지는 경우 ----------
const changed = (page: Page) => page.getByRole('alertdialog', { name: '액자가 먼저 바뀌었어요' });
const caption = (page: Page) => page.locator('.mr-mine figcaption');
const note = (page: Page) => page.locator('.mr-kept');
const DOWN = '사진을 내리고 기본 그림을 걸었어요.';
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** 탭 A는 사진 1을 내릴지 묻는 중이고, 탭 B는 사진 2를 고르고 걸기 직전이다. */
async function twoTabs(page: Page, context: BrowserContext, asking = true) {
  const first = await start(page), b = await context.newPage();
  await b.goto('/#/myroom');
  await openFrame(b);
  await pick(b, 'photo-square.jpg');
  await press(b, '방에서 보기');
  if (asking) {
    await openFrame(page);
    await press(page, '사진 내리기');
    await expect(page.getByRole('dialog', { name: '사진을 내릴까요?' })).toBeVisible();
  }
  return { first, b };
}
/** 탭 B가 사진 2를 건다. 서버는 저장했지만 B는 답을 듣지 못한다: `held`는 늦게 듣고, `lost`는 끝내 듣지 못한다. */
async function hangUnheard(b: Page, how: 'held' | 'lost') {
  let release!: () => void, ready!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; }), kept = new Promise<void>(resolve => { ready = resolve; });
  if (how === 'held') await b.route('**/api/myroom/save', async route => {
    const answer = await route.fetch();
    ready();
    await hold;
    await route.fulfill({ response: answer });
  }, { times: 1 });
  else await b.route('**/api/myroom/save', async route => {
    // B가 다시 물을 때는 아직 전의 방이다. 요청은 그 뒤에 닿는다.
    await route.abort('connectionreset');
    await expect(b.getByRole('dialog', { name: '걸렸는지 확인하지 못했어요' })).toBeVisible();
    expect((await b.request.post('/api/myroom/save', { data: route.request().postData()!,
      headers: { 'X-Expected-User-Id': route.request().headers()['x-expected-user-id']!, Origin: base, 'Content-Type': 'application/json' } })).status()).toBe(200);
    ready();
  }, { times: 1 });
  await press(b, '액자에 걸기');
  await kept;
  return { release, second: (await frameOf(b))! };
}

for (const how of ['held', 'lost'] as const) test(`새 사진은 닫아도 남고, 보고 나서 내리면 내려간다 (${how})`, async ({ page, context, browser }) => {
  const { first, b } = await twoTabs(page, context), { release, second } = await hangUnheard(b, how), visitor = await other(browser);
  expect(second).not.toBe(first);
  await button(page, '사진 내리기').last().tap();
  await expect(changed(page)).toContainText('다른 기기에서 다른 사진을 먼저 걸었어요.');
  // 묻는 창에 보이는 것이 사진 2다.
  await expect(changed(page).locator('.mr-two-art img')).toHaveJSProperty('complete', true);
  await press(page, '닫기');
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([second, 200]);
  await expect(note(page)).toHaveCount(0);
  // 탭 B도 제 사진이 걸렸다고 듣는다.
  release();
  if (how === 'held') await said(b, '사진을 걸었어요.');
  else { await press(b, '다시 확인'); await said(b, '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.'); }
  await openFrame(page);
  await expect(caption(page)).toContainText('전시 중');
  await press(page, '사진 내리기');
  await button(page, '사진 내리기').last().tap();
  await said(page, DOWN);
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([null, 404]);
  await visitor.close();
});

// iOS 27.3 Safari에서 본 조건이다. 탭 A로 돌아오면 A도 방을 다시 읽는데, `late`는 그 답까지 늦는다.
for (const read of ['heard', 'late'] as const) test(`탭으로 돌아와 다시 읽는 중에 내려도 새 사진을 먼저 보여 준다 (${read})`, async ({ page, context, browser }) => {
  const { b } = await twoTabs(page, context), { release, second } = await hangUnheard(b, 'held'), visitor = await other(browser);
  let answer!: () => void, asked!: () => void;
  const hold = new Promise<void>(resolve => { answer = resolve; }), reading = new Promise<void>(resolve => { asked = resolve; });
  if (read === 'late') await page.route('**/api/myroom', async route => { asked(); await hold; await route.continue(); }, { times: 1 });
  const first = page.waitForResponse('**/api/myroom');
  await comeBack(page);
  await (read === 'late' ? reading : first);
  await expect(page.getByRole('dialog', { name: '사진을 내릴까요?' })).toBeVisible();
  await button(page, '사진 내리기').last().tap();
  await expect(changed(page)).toBeVisible();
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([second, 200]);
  // 늦은 답이 뒤이어 와도 묻는 창과 사진 2는 그대로다.
  answer();
  await first;
  await expect(changed(page)).toContainText('다른 기기에서 다른 사진을 먼저 걸었어요.');
  release();
  await said(b, '사진을 걸었어요.');
  await press(page, '그대로 두기');
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([second, 200]);
  await visitor.close();
});

test('다시 묻는 창에서 바로 내리면 그 사진이 내려간다', async ({ page, context, browser }) => {
  const { b } = await twoTabs(page, context), { release, second } = await hangUnheard(b, 'held'), visitor = await other(browser);
  await button(page, '사진 내리기').last().tap();
  await expect(changed(page)).toBeVisible();
  expect(await visitor.sees(second)).toBe(200);
  await press(page, '사진 내리기');
  await said(page, DOWN);
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([null, 404]);
  // 그 뒤에 온 옛 답으로 탭 B가 사진이 걸렸다고 하지 않는다.
  release();
  await expect(changed(b)).toContainText('다른 기기에서 기본 그림을 먼저 걸었어요.');
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([null, 404]);
  await visitor.close();
});

test('다른 탭이 건 사진을 확인하던 창에서도 사진을 보여 주고 나서 내린다', async ({ page, context, browser }) => {
  const { b } = await twoTabs(page, context, false), { second } = await hangUnheard(b, 'lost'), visitor = await other(browser);
  await expect(note(page)).toContainText('사진이 걸려 있는지 확인하지 못했어요.');
  await press(page, '확인하기', '사진 내리기');
  await expect(changed(page)).toBeVisible();
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([second, 200]);
  await press(page, '그대로 두기');
  await said(page, '다른 사진을 그대로 두었어요.');
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([second, 200]);
  await press(b, '다시 확인');
  await said(b, '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.');
  await visitor.close();
});

test('다른 탭이 건 사진을 그림으로도 덮어쓰지 않는다', async ({ page, context, browser }) => {
  const { b } = await twoTabs(page, context, false);
  await openFrame(page);
  await press(page, '내 그림');
  await page.getByRole('button', { name: /^우산/ }).tap();
  const { release, second } = await hangUnheard(b, 'held'), visitor = await other(browser);
  await press(page, '액자에 걸기');
  await said(page, '다른 기기에서 액자를 먼저 바꿨어요.');
  expect([await frameOf(page), await visitor.sees(second)]).toEqual([second, 200]);
  release();
  await said(b, '사진을 걸었어요.');
  await visitor.close();
});

/** 다른 기기에서 액자를 가구함에 넣거나 다시 꺼낸다. */
async function putAway(page: Page, away: boolean) {
  const layout = readRoom((await savedRoom(page, base))!.room.layout);
  await keepRoom(page, base, { layout: readRecord({ layout: away ? storePiece(layout, 'drawing') : restore(layout, 'drawing')!, dolls: null, frame: null })!.layout });
}

test('상세를 열어 둔 채로 액자를 보관하고 다시 꺼내면 그때마다 방문자가 보는 것과 같다', async ({ page, browser }) => {
  const id = await start(page), visitor = await other(browser);
  await openFrame(page);
  for (const away of [true, false, true, false]) {
    await putAway(page, away);
    await comeBack(page);
    await expect(caption(page)).toContainText(away ? '보관 중' : '전시 중');
    expect([await visitor.sees(id), await visitor.frame(page)]).toEqual(away ? [404, null] : [200, { kind: 'photo', id }]);
  }
  // 창을 닫으면 방의 배치도 따라온다.
  await putAway(page, true);
  await comeBack(page);
  await expect(caption(page)).toContainText('보관 중');
  await press(page, '닫기');
  await expect(page.locator('.mr-picture')).toHaveCount(0);
  await visitor.close();
});

test('다른 탭에서 액자를 보관해도 열린 상세가 바로 바뀐다', async ({ page, context, browser }) => {
  const id = await start(page), visitor = await other(browser), b = await context.newPage();
  await b.goto('/#/myroom');
  await openFrame(page);
  await press(b, '꾸미기');
  await b.locator('img[data-piece=drawing]').press('Enter');
  await press(b, '보관', '완료');
  await said(b, '저장했어요.');
  await expect(caption(page)).toContainText('보관 중');
  expect(await visitor.sees(id)).toBe(404);
  await press(b, '꾸미기', '가구함');
  await b.getByRole('dialog', { name: '가구함' }).getByRole('button', { name: /^캐치마인드 액자/ }).tap();
  await press(b, '완료');
  await said(b, '저장했어요.');
  await expect(caption(page)).toContainText('전시 중');
  expect(await visitor.sees(id)).toBe(200);
  await visitor.close();
});

test('사진을 불러오지 못했을 때의 안내도 보관과 전시를 따른다', async ({ page, browser }) => {
  const id = await start(page), visitor = await other(browser);
  await page.route('**/api/myroom/photos/*', route => route.abort('connectionreset'));
  await page.reload();
  await openFrame(page);
  const missing = page.getByRole('alert').filter({ hasText: '사진을 불러오지 못했어요' });
  await expect(missing).toContainText('다른 플레이어에게는 보일 수 있어요.');
  await putAway(page, true);
  await comeBack(page);
  await expect(missing).toContainText('지금은 나만 볼 수 있어요.');
  await expect(caption(page)).toContainText('보관 중');
  expect(await visitor.sees(id)).toBe(404);
  await putAway(page, false);
  await comeBack(page);
  await expect(missing).toContainText('다른 플레이어에게는 보일 수 있어요.');
  await expect(caption(page)).toContainText('전시 중');
  expect(await visitor.sees(id)).toBe(200);
  await visitor.close();
});

test('액자를 보관해도 맞추던 사진과 고른 그림은 그대로다', async ({ page, browser }) => {
  const first = await start(page), visitor = await other(browser);
  await openFrame(page);
  await pick(page, 'photo-square.jpg');
  const size = page.getByLabel('사진 크기');
  await size.fill('180');
  await putAway(page, true);
  await comeBack(page);
  await expect.poll(async () => visitor.sees(first)).toBe(404);
  await expect(size).toHaveValue('180');
  await press(page, '방에서 보기');
  await putAway(page, false);
  await comeBack(page);
  await press(page, '취소');
  await expect(size).toHaveValue('180');
  await press(page, '취소', '내 그림');
  // 고른 것이 없을 때만 딱지가 보인다. 지금 걸린 것은 사진이라 그림에는 딱지가 없다.
  const umbrella = page.getByRole('button', { name: /^우산/ });
  await umbrella.tap();
  await putAway(page, true);
  await comeBack(page);
  await expect(umbrella).toHaveAttribute('aria-pressed', 'true');
  await press(page, '액자에 걸기');
  await said(page, '우산 그림을 걸었어요.');
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  await visitor.close();
});

test('내 그림의 딱지도 액자를 보관하는 동안에는 보관 중이다', async ({ page }) => {
  await enter(page);
  await keepRoom(page, base, { frame: 'drawing-1' });
  await page.goto('/#/myroom');
  await openFrame(page);
  const hung = page.locator('.mr-tile i');
  await expect(hung).toHaveText('전시 중');
  await putAway(page, true);
  await comeBack(page);
  await expect(hung).toHaveText('보관 중');
  await expect(page.getByRole('button', { name: /, 보관 중$/ })).toHaveCount(1);
  await putAway(page, false);
  await comeBack(page);
  await expect(hung).toHaveText('전시 중');
});
