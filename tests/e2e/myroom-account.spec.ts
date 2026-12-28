import { expect, test, type Browser, type Page } from '@playwright/test';
import { initial, resize, storePiece, type Layout } from '../../src/myroom/layout';
import { keepRoom, savedRoom, signIn } from './room-account';

// The room of a signed-in player, in the real local Worker and D1, on two devices at a time.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const OWN = 'yegoom:myroom:user:e2e-min';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, ...names: string[]) => { for (const name of names) await button(page, name).tap(); };
/** The room itself. The small ones in the window come after it. */
const stage = (page: Page) => page.locator('[data-room-stage]').first();
const girl = (page: Page) => page.locator('[data-piece=girl] img').first();
const notice = (page: Page) => page.locator('.mr-notice');
const ready = (page: Page) => expect(button(page, '꾸미기')).toBeVisible();
const choice = (page: Page) => page.getByRole('alertdialog', { name: '어느 방을 남길까요?' });
const frog: Layout = { ...initial, look: { ...initial.look, who: 'frog' } }, wide = resize({ ...storePiece(initial, 'sofa'), look: { who: 'cat', parts: null, paper: 'star', floor: 'choco' } }, 12);
const open = async (page: Page) => { await page.goto('/#/myroom'); await ready(page); };
const seed = (page: Page, layout: Layout) => page.addInitScript(([key, text]) => {
  if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem(key!, text!); }
}, [OWN, JSON.stringify(layout)]);
async function device(browser: Browser, baseURL: string, address: string, username = 'min', viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ baseURL, viewport, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await context.newPage();
  await signIn(page, baseURL, address, { username, room: null });
  return page;
}
async function dress(page: Page, name: string, file: RegExp) {
  await press(page, '꾸미기', '캐릭터', name);
  await expect(girl(page)).toHaveAttribute('src', file);
  await press(page, '고르기 닫기');
}

test('a room that was decorated on the phone is there on the computer, and only for that player', async ({ page, browser, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.221');
  await open(page);
  await press(page, '꾸미기', '방', '크기');
  await page.locator('.mr-sizes button').last().tap();
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  await press(page, '이 크기로 꾸미기', '완료');
  await expect(notice(page)).toContainText('저장했어요. 방문한 사람도 이 방을 봐요.');

  const computer = await device(browser, baseURL!, '192.0.2.222');
  await open(computer);
  await expect(stage(computer)).toHaveAttribute('data-size', '12');
  const friend = await device(browser, baseURL!, '192.0.2.223', 'siwon');
  await open(friend);
  await expect(stage(friend)).toHaveAttribute('data-size', '8');
  await dress(friend, '개구리 우비', /frog-s/);
  await press(friend, '완료');
  await ready(friend);
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ size: 12, look: { who: 'girl' } });
  // The computer follows once it is looked at again.
  await dress(page, '토끼 잠옷', /bunny-s/);
  await press(page, '완료');
  await ready(page);
  await computer.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(girl(computer)).toHaveAttribute('src', /bunny-s/);
  await computer.context().close();
  await friend.context().close();
});

test('the room of this device moves to an account that has none', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.224', { username: 'yeseo', room: null });
  await page.addInitScript(([key, text]) => { if (!localStorage.getItem(key!)) localStorage.setItem(key!, text!); }, [OWN.replace('min', 'yeseo'), JSON.stringify(wide)]);
  expect(await savedRoom(page, baseURL!, 'yeseo')).toBeNull();
  await open(page);
  await expect(notice(page)).toContainText('이 기기에서 꾸민 방을 계정에 저장했어요.');
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  expect((await savedRoom(page, baseURL!, 'yeseo'))).toMatchObject({ revision: 1, room: { layout: { size: 12, look: wide.look } } });
  await page.reload();
  await ready(page);
  await page.waitForTimeout(300);
  expect((await savedRoom(page, baseURL!, 'yeseo'))!.revision).toBe(1);
});

test('decorating on two devices: nothing is written over until one of the rooms is chosen', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.225');
  await open(page);
  await dress(page, '토끼 잠옷', /bunny-s/);
  await keepRoom(page, baseURL!, { layout: wide });
  const other = await savedRoom(page, baseURL!);
  await press(page, '완료');
  const ask = choice(page), cards = ask.locator('.mr-rooms button'), keep = ask.getByRole('button', { name: '이 방 남기기' });
  await expect(ask).toContainText('다른 기기에서 먼저 저장한 방이 있어요.');
  await expect(cards.first()).toContainText('먼저 저장한 방');
  await expect(cards.first()).toContainText('12×12칸');
  await expect(cards.last()).toContainText('지금 꾸민 방');
  await expect(cards.last()).toContainText('8×8칸');
  await expect(cards.first().locator('[data-room-stage]')).toHaveAttribute('data-size', '12');
  await expect(cards.last().locator('[data-piece=girl] img').first()).toHaveAttribute('src', /bunny-s/);
  await expect(keep).toBeDisabled();
  await ask.getByRole('button', { name: '계속 꾸미기' }).tap();
  await expect(girl(page)).toHaveAttribute('src', /bunny-s/);
  expect(await savedRoom(page, baseURL!)).toEqual(other);
  // Meanwhile yet another one: the choice was not about that one.
  await press(page, '완료');
  await cards.last().tap();
  await expect(cards.last()).toHaveAttribute('aria-pressed', 'true');
  await keepRoom(page, baseURL!, { layout: frog });
  await keep.tap();
  await expect(cards.first()).toContainText('8×8칸');
  await expect(keep).toBeDisabled();
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ look: { who: 'frog' } });
  await cards.last().tap();
  await keep.tap();
  await expect(notice(page)).toContainText('저장했어요. 방문한 사람도 이 방을 봐요.');
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ look: { who: 'bunny' } });

  await dress(page, '민트 후드', /mint-s/);
  await keepRoom(page, baseURL!, { layout: wide });
  await press(page, '완료');
  await cards.first().tap();
  await keep.tap();
  await expect(notice(page)).toContainText('먼저 저장한 방을 불러왔어요.');
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  await expect(girl(page)).toHaveAttribute('src', /cat-s/);
  await page.reload();
  await ready(page);
  await expect(stage(page)).toHaveAttribute('data-size', '12');
});

test('a device with a room of its own asks before the room opens, and leaving chooses nothing', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.226');
  await keepRoom(page, baseURL!, { layout: wide });
  await seed(page, frog);
  await page.goto('/#/myroom');
  const ask = choice(page), cards = ask.locator('.mr-rooms button'), keep = ask.getByRole('button', { name: '이 방 남기기' });
  await expect(ask).toContainText('계정에 저장한 방과 이 기기의 방이 달라요.');
  await expect(cards.last()).toContainText('이 기기의 방');
  await expect(keep).toBeDisabled();
  await ask.getByRole('button', { name: '홈으로' }).tap();
  await expect(ask).toHaveCount(0);
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ size: 12 });
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).look.who, OWN)).toBe('frog');

  await page.goto('/#/myroom');
  // A failure leaves both where they are.
  await page.route('**/api/myroom/save', route => route.abort());
  await cards.last().tap();
  await keep.tap();
  await expect(ask.getByRole('alert')).toContainText('저장됐는지 확인하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
  // Without a connection it does not even leave this device. Then it is certain.
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  await keep.tap();
  await expect(ask.getByRole('alert')).toContainText('저장하지 못했어요. 두 방은 그대로 있어요.');
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }));
  await page.unroute('**/api/myroom/save');
  await keep.tap();
  await expect(notice(page)).toContainText('이 기기의 방을 계정에 저장했어요.');
  await expect(girl(page)).toHaveAttribute('src', /frog-s/);
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ size: 8, look: { who: 'frog' } });
  await page.reload();
  await ready(page);
  await expect(ask).toHaveCount(0);
});

test('while it is being saved nothing can be pressed, and what cannot be saved stays on the screen', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.227');
  await open(page);
  await dress(page, '토끼 잠옷', /bunny-s/);
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/myroom/save', async route => { await wait; await route.abort(); });
  await press(page, '완료');
  await expect(page.getByText('꾸민 방을 저장하는 중이에요.')).toBeVisible();
  for (const name of ['취소', '완료', '가구함', '방', '캐릭터', '실행 취소', '꾸미기 그만하기']) await expect(button(page, name)).toBeDisabled();
  const sofa = page.locator('img[data-piece=sofa]'), spot = await sofa.getAttribute('style');
  await sofa.focus();
  await page.keyboard.press('ArrowRight');
  release();
  // It was sent, and the account still has the room of before. It can be on its way.
  const unsure = page.getByRole('alertdialog', { name: '저장됐는지 확인하지 못했어요' }), ask = page.getByRole('alertdialog', { name: '저장하지 못했어요' });
  await expect(unsure).toBeVisible();
  await expect(sofa).toHaveAttribute('style', spot!);
  await unsure.getByRole('button', { name: '계속 꾸미기' }).tap();
  await expect(girl(page)).toHaveAttribute('src', /bunny-s/);
  expect((await savedRoom(page, baseURL!))!.room.layout).toBeNull();
  // Without a connection it does not even leave this device. Then it is certain.
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  await press(page, '완료');
  await expect(ask).toContainText('방은 저장하기 전 그대로예요.');
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }));
  await page.unroute('**/api/myroom/save');
  await ask.getByRole('button', { name: '다시 저장' }).tap();
  await expect(notice(page)).toContainText('저장했어요. 방문한 사람도 이 방을 봐요.');
  expect((await savedRoom(page, baseURL!))!.room.layout).toMatchObject({ look: { who: 'bunny' } });
});

test('an answer that was lost on its way is looked up, and is not taken for another device', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.228');
  await open(page);
  await dress(page, '토끼 잠옷', /bunny-s/);
  const before = (await savedRoom(page, baseURL!))!.revision;
  let sent = 0;
  await page.route('**/api/myroom/save', async route => { sent++; await route.fetch(); await route.abort(); });
  await press(page, '완료');
  // The account has the room, so nothing went wrong for the player.
  await expect(notice(page)).toContainText('저장했어요. 방문한 사람도 이 방을 봐요.');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(await savedRoom(page, baseURL!)).toMatchObject({ revision: before + 1, room: { layout: { look: { who: 'bunny' } } } });
  expect(sent).toBe(1);
});

test('a room that is kept without an answer is not kept twice when the player tries again', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.235');
  await open(page);
  await dress(page, '토끼 잠옷', /bunny-s/);
  await page.route('**/api/myroom/save', async route => { await route.fetch(); await route.abort(); });
  // Nor can the account be asked what it has now.
  await page.route(url => url.pathname === '/api/myroom', route => route.abort());
  await press(page, '완료');
  const ask = page.getByRole('alertdialog', { name: '저장됐는지 확인하지 못했어요' });
  await expect(ask).toBeVisible();
  const { revision } = (await savedRoom(page, baseURL!))!;
  await page.unroute('**/api/myroom/save');
  await ask.getByRole('button', { name: '다시 저장' }).tap();
  await expect(notice(page)).toContainText('저장했어요. 방문한 사람도 이 방을 봐요.');
  expect((await savedRoom(page, baseURL!))!.revision).toBe(revision);
});

for (const [width, height] of [[390, 844], [320, 568], [844, 390], [667, 320], [1280, 800]] as const) {
  test(`both rooms and both buttons fit on ${width}×${height}`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height });
    await signIn(page, baseURL!, '192.0.2.229');
    await keepRoom(page, baseURL!, { layout: wide });
    await seed(page, frog);
    await page.goto('/#/myroom');
    const ask = choice(page), cards = ask.locator('.mr-rooms button');
    await cards.first().tap();
    const frame = (await ask.boundingBox())!;
    expect(frame.x).toBeGreaterThanOrEqual(0);
    expect(frame.y).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width).toBeLessThanOrEqual(width);
    expect(frame.y + frame.height).toBeLessThanOrEqual(height);
    expect(await ask.locator('.mr-window-body').evaluate(el => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth])).toEqual([0, 0]);
    for (const el of await ask.locator('h2, p, strong, small, footer button').all()) {
      expect(await el.evaluate(node => node.scrollWidth <= node.clientWidth + 1), await el.innerText()).toBe(true);
    }
    // The pictures are whole and inside their cards.
    for (const card of await cards.all()) {
      const outer = (await card.boundingBox())!, room = (await card.locator('.mr-stand-area').boundingBox())!;
      expect(room.width).toBeGreaterThan(80);
      expect(room.x).toBeGreaterThanOrEqual(outer.x);
      expect(room.x + room.width).toBeLessThanOrEqual(outer.x + outer.width);
      expect(room.y + room.height).toBeLessThanOrEqual(outer.y + outer.height);
    }
    await page.waitForTimeout(400);
    await info.attach('choice', { body: await page.screenshot({ path: `.test-build/choice-${width}x${height}.png` }), contentType: 'image/png' });
  });
}
