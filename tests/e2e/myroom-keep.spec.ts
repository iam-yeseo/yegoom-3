import { expect, test, type Page } from '@playwright/test';
import { initial } from '../../src/myroom/layout';
import { savedRoom, signIn } from './room-account';

// What myroom-review.spec.ts leaves out: the same faults from the other side, and the smaller ones.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const KEY = 'yegoom:myroom:preview:1', OWN = 'yegoom:myroom:user:e2e-min';
const LIVE = 'yegoom:myroom:live:user:e2e-min';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, ...names: string[]) => { for (const name of names) await button(page, name).tap(); };
const girl = (page: Page) => page.locator('[data-piece=girl] img').first();
const walls = (page: Page) => page.locator('.mr-room[src*="/walls-"]');
const stage = (page: Page) => page.locator('[data-room-stage]');
const notice = (page: Page) => page.locator('.mr-notice');
const walking = (page: Page) => page.locator('[data-walking=true]');
const ready = (page: Page) => expect(button(page, '꾸미기')).toBeVisible();
const kept = (page: Page, key = KEY) => page.evaluate(name => JSON.parse(localStorage.getItem(name) ?? 'null'), key);

function latch() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}
async function preview(page: Page) {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/myroom');
  await ready(page);
}
const enter = signIn;
/** Local storage that has no room left for one record. */
const fill = (page: Page, key: string) => page.evaluate(name => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (item, value) {
    if (item === name) throw new DOMException('full', 'QuotaExceededError');
    set.call(this, item, value);
  };
}, key);

test('a picture that comes late does not bring back what was undone, and one that never comes can be chosen again', async ({ page }) => {
  await preview(page);
  const late = latch();
  let broken = true;
  await page.route('**/myroom/walls-star-8*', async route => { await late.wait; await route.continue(); });
  await page.route('**/myroom/walls-sky-8*', route => broken ? route.abort() : route.continue());
  await press(page, '꾸미기', '방');
  await page.locator('[data-paper=star]').tap();
  await expect(page.locator('[data-paper=star]')).toHaveAttribute('aria-pressed', 'true');
  await press(page, '실행 취소');
  await expect(page.locator('[data-paper=cream]')).toHaveAttribute('aria-pressed', 'true');
  const arrived = page.waitForResponse('**/myroom/walls-star-8*');
  late.release();
  await arrived;
  await page.waitForTimeout(200);
  await expect(walls(page)).toHaveAttribute('src', /walls-cream-8/);
  await expect(button(page, '실행 취소')).toBeDisabled();

  await page.locator('[data-paper=sky]').tap();
  await expect(notice(page)).toContainText('그림을 불러오지 못했어요. 다시 눌러 주세요.');
  broken = false;
  await expect(page.locator('[data-paper=cream]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-paper=sky]').tap();
  await expect(walls(page)).toHaveAttribute('src', /walls-sky-8/);
  await press(page, '고르기 닫기', '완료');
  await ready(page);
  expect((await kept(page)).look.paper).toBe('sky');
});

test('a window that is only looking on shows the room another one has kept', async ({ page, context }) => {
  await preview(page);
  const other = await context.newPage();
  await preview(other);
  await page.bringToFront();
  await press(page, '꾸미기', '캐릭터', '개구리 우비');
  await expect(girl(page)).toHaveAttribute('src', /frog-s/);
  await press(page, '고르기 닫기', '완료');
  await ready(page);
  await other.bringToFront();
  await expect(girl(other)).toHaveAttribute('src', /frog-s/);
  await expect(button(other, '꾸미기')).toBeEnabled();
});

test('a key that is pressed just as the other room comes in is not lost', async ({ page }) => {
  await preview(page);
  const lost: number[] = [];
  // At every moment around the change, to the left and back to the right.
  for (let i = 0; i < 24; i++) {
    const walked = await page.evaluate(async ([key, text, wait, code]) => {
      localStorage.setItem(key, text);
      window.dispatchEvent(new StorageEvent('storage', { key }));
      await new Promise(resolve => setTimeout(resolve, wait));
      window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      let moved = false;
      for (let n = 0; n < 12; n++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        moved ||= !!document.querySelector('[data-walking=true]');
      }
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      return moved;
    }, [KEY, JSON.stringify({ ...initial, look: { ...initial.look, who: i % 2 ? 'girl' : 'frog' } }), Math.floor(i / 2), i % 2 ? 'ArrowRight' : 'ArrowLeft'] as const);
    if (!walked) lost.push(i);
    await expect(girl(page)).toHaveAttribute('src', i % 2 ? /girl-s/ : /frog-s/);
  }
  expect(lost).toEqual([]);
});

test('a room that was widened in another window is wide here too, and its next price is asked for again', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.192');
  const levels = [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: [0, 1500, 4000, null, null][i]! }));
  let level = 1;
  await page.route('**/api/myroom', route => route.fulfill({ json: { lab: false, level, levels } }));
  await page.goto('/#/myroom');
  await ready(page);
  level = 2;
  const wallet = page.waitForRequest(request => new URL(request.url()).pathname === '/api/bootstrap');
  await page.evaluate(([key, text]) => {
    localStorage.setItem(key, text);
    window.dispatchEvent(new StorageEvent('storage', { key }));
  }, [LIVE, JSON.stringify({ ...initial, size: 9 })] as const);
  await expect(stage(page)).toHaveAttribute('data-size', '9');
  await wallet;
  await press(page, '꾸미기', '방', '크기');
  await expect(button(page, '방 넓히기 · 4,000골드')).toBeEnabled();
});

test('a signed-in trial follows both larger and smaller layouts without a purchase lookup', async ({ page, baseURL, context }) => {
  await enter(page, baseURL!, '192.0.2.193');
  await page.goto('/#/myroom');
  await ready(page);
  const other = await context.newPage();
  await other.goto('/#/myroom');
  await ready(other);
  const calls: string[] = [];
  context.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/api/myroom')) calls.push(path);
  });
  for (const size of [12, 8]) {
    await page.bringToFront();
    await press(page, '꾸미기', '방', '크기');
    await page.locator('.mr-sizes button').nth(size - 8).tap();
    await expect(stage(page)).toHaveAttribute('data-size', String(size));
    await press(page, '이 크기로 꾸미기', '완료');
    await ready(page);
    await other.bringToFront();
    await expect(stage(other)).toHaveAttribute('data-size', String(size));
  }
  expect(calls).toEqual(Array(2).fill('/api/myroom/save'));
});

test('what another window has changed is only sent from here when that window never did', async ({ page, baseURL, context }) => {
  await enter(page, baseURL!, '192.0.2.194');
  await page.route('**/api/claw/collection*', route => route.fulfill({ json: { counts: { 5: 1 } } }));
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

test('two windows that are both decorating: the later one is asked before it writes over the other', async ({ page, context }) => {
  await preview(page);
  const other = await context.newPage();
  await preview(other);
  await press(other, '꾸미기', '캐릭터', '토끼 잠옷');
  await expect(girl(other)).toHaveAttribute('src', /bunny-s/);
  await press(other, '고르기 닫기');
  await page.bringToFront();
  await press(page, '꾸미기', '캐릭터', '개구리 우비');
  await expect(girl(page)).toHaveAttribute('src', /frog-s/);
  await press(page, '고르기 닫기', '완료');
  await ready(page);

  await other.bringToFront();
  const ask = other.getByRole('alertdialog', { name: '다른 창에서 방을 꾸몄어요' });
  await press(other, '완료');
  await expect(ask).toBeVisible();
  await press(other, '계속 꾸미기');
  await expect(girl(other)).toHaveAttribute('src', /bunny-s/);
  expect((await kept(other)).look.who).toBe('frog');
  await press(other, '완료', '이대로 저장');
  await ready(other);
  expect((await kept(other)).look.who).toBe('bunny');
  // And now the first one follows.
  await page.bringToFront();
  await expect(girl(page)).toHaveAttribute('src', /bunny-s/);
});

test('leaving without keeping brings in what the other window has kept', async ({ page, context }) => {
  await preview(page);
  const other = await context.newPage();
  await preview(other);
  await press(other, '꾸미기');
  await page.bringToFront();
  await press(page, '꾸미기', '캐릭터', '개구리 우비');
  await expect(girl(page)).toHaveAttribute('src', /frog-s/);
  await press(page, '고르기 닫기', '완료');
  await ready(page);
  await other.bringToFront();
  await expect(girl(other)).toHaveAttribute('src', /girl-s/);
  await press(other, '취소');
  await expect(girl(other)).toHaveAttribute('src', /frog-s/);
});

test('a purchase whose answer was lost is found again, with the gold and the room', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.187');
  const levels = [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: [0, 1500, 4000, null, null][i]! }));
  const purchases: unknown[] = [];
  let level = 1, down = true, wallet = 0;
  await page.route('**/api/myroom', route => down ? route.abort() : route.fulfill({ json: { lab: false, level, levels } }));
  await page.route('**/api/myroom/expand', route => {
    purchases.push(route.request().postDataJSON());
    level = 2;
    return route.abort();
  });
  await page.goto('/#/myroom');
  await ready(page);
  await press(page, '꾸미기', '방', '크기');
  // An offline lab build allows free trials only, until a release response arrives.
  await expect(page.locator('.myroom')).toHaveAttribute('data-lab', 'true');
  await expect(page.locator('.mr-sizes button')).toHaveCount(5);
  await expect(button(page, '이 크기로 꾸미기')).toBeEnabled();
  await expect(page.getByRole('button', { name: /방 넓히기/ })).toHaveCount(0);
  expect(purchases).toEqual([]);
  down = false;
  await page.reload();
  await expect(page.locator('.myroom')).toHaveAttribute('data-lab', 'false');
  await ready(page);
  await press(page, '꾸미기', '방', '크기');
  await press(page, '방 넓히기 · 1,500골드');
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/bootstrap') wallet++; });
  await press(page, '넓히기');
  await expect(notice(page)).toContainText('방이 9×9칸으로 넓어졌어요.');
  await expect(stage(page)).toHaveAttribute('data-size', '9');
  await expect.poll(() => wallet).toBe(1);
  await expect(button(page, '방 넓히기 · 4,000골드')).toBeEnabled();
  expect(purchases).toEqual([{ level: 2, gold: 1500 }]);
  // The size is kept with the room at once, whatever becomes of the decorating.
  expect((await kept(page, LIVE)).size).toBe(9);
});

test('nothing is for sale until the server has said which room it is, and a failed check can be repeated', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.188');
  const levels = [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: [0, 1500, 4000, null, null][i]! }));
  let reads = 0;
  const late = latch();
  await page.route('**/api/myroom', async route => {
    reads++;
    if (reads === 2) return route.abort();
    if (reads === 3) await late.wait;
    return route.fulfill({ json: { lab: false, level: 1, levels } });
  });
  await page.route('**/api/myroom/expand', route => route.abort());
  await page.goto('/#/myroom');
  await ready(page);
  await press(page, '꾸미기', '방', '크기', '방 넓히기 · 1,500골드', '넓히기');
  await expect(notice(page)).toContainText('방이 넓어졌는지 확인하지 못했어요.');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await press(page, '다시 확인하기');
  await expect(button(page, '확인하고 있어요')).toBeDisabled();
  late.release();
  await expect(button(page, '방 넓히기 · 1,500골드')).toBeEnabled();
  await expect(stage(page)).toHaveAttribute('data-size', '8');
});

test('an older answer never makes a room small again', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.189');
  const levels = [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: [0, 1500, 4000, null, null][i]! }));
  let reads = 0;
  await page.route('**/api/myroom', route => route.fulfill({ json: { lab: false, level: ++reads === 1 ? 2 : 1, levels } }));
  await page.route('**/api/myroom/expand', route => route.fulfill({ status: 409, json: { error: { code: 'NOT_ENOUGH_GOLD', message: '골드가 모자라요.' } } }));
  await page.goto('/#/myroom');
  await expect(stage(page)).toHaveAttribute('data-size', '9');
  await press(page, '꾸미기', '방', '크기', '방 넓히기 · 4,000골드', '넓히기');
  await expect(notice(page)).toContainText('골드가 모자라요.');
  await expect.poll(() => reads).toBe(2);
  await expect(button(page, '방 넓히기 · 4,000골드')).toBeEnabled();
  await expect(stage(page)).toHaveAttribute('data-size', '9');
});

test('the places of the dolls are kept with the account, even when this browser has no room for them', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.190');
  await page.route('**/api/claw/collection*', route => route.fulfill({ json: { counts: { 1: 3, 5: 4 } } }));
  await page.goto('/#/myroom');
  await button(page, '인형 진열장 보기').press('Enter');
  const dialog = page.getByRole('dialog', { name: '인형 진열장' }), places = dialog.locator('.mr-places button');
  await expect(places.first()).toHaveAttribute('aria-label', /번 인형/);
  await fill(page, OWN + ':dolls');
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

test('sample dolls have places of their own', async ({ page }) => {
  await preview(page);
  await button(page, '인형 진열장 보기').press('Enter');
  const dialog = page.getByRole('dialog', { name: '인형 진열장' }), places = dialog.locator('.mr-places button');
  await dialog.getByRole('button', { name: '예시 보기' }).tap();
  await expect(places.first()).toHaveAttribute('aria-label', /번 인형/);
  const before = await kept(page, KEY + ':dolls');
  await dialog.getByRole('button', { name: '비우기' }).tap();
  await expect(places.first()).toHaveAttribute('aria-label', /비어 있음/);
  await dialog.getByRole('button', { name: '내 기록 보기' }).tap();
  await expect(dialog).toContainText('0 / 15종');
  expect(await kept(page, KEY + ':dolls')).toEqual(before);
  // The sample is still the way it was left.
  await dialog.getByRole('button', { name: '예시 보기' }).tap();
  await expect(places.first()).toHaveAttribute('aria-label', /비어 있음/);
});

test('a destination she cannot reach also ends the way to the one before it', async ({ page, baseURL }) => {
  await enter(page, baseURL!, '192.0.2.191');
  // The front of the doll cabinet looks at the wall.
  const room = { ...initial, shelf: { ...initial.shelf, turn: 2 } };
  await page.addInitScript(([key, text]) => localStorage.setItem(key!, text!), [OWN, JSON.stringify(room)]);
  const asked: string[] = [];
  page.on('request', request => { const { pathname } = new URL(request.url()); if (pathname.startsWith('/api/stock')) asked.push(pathname); });
  await page.goto('/#/myroom');
  await ready(page);
  const board = button(page, '주식 전광판 보기'), shelf = button(page, '인형 진열장 보기');
  await board.press('Enter');
  await expect(walking(page)).toBeVisible();
  await shelf.press('Enter');
  await expect(notice(page)).toContainText('인형 진열장 앞이 막혀 있어요.');
  await expect(walking(page)).toHaveCount(0);
  // Longer than the way that was left and the moment she takes before the window.
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The same once she is there and the window is about to open.
  await board.press('Enter');
  // The arrival lasts just 420ms. The default assertion can poll 500ms apart.
  await expect.poll(() => notice(page).textContent(), { intervals: [50] }).toContain('주식 전광판에 도착했어요.');
  await shelf.press('Enter');
  await expect(notice(page)).toContainText('인형 진열장 앞이 막혀 있어요.');
  await page.waitForTimeout(900);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(asked).toEqual([]);
  await board.press('Enter');
  await expect(page.getByRole('dialog', { name: '주식 전광판' })).toBeVisible();
});

test('she is moved but not turned, and a press without a pointer chooses a piece once', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  const sofa = page.locator('img[data-piece=sofa]'), chosen = page.locator('.mr-picked strong');
  await sofa.evaluate(el => (el as HTMLElement).click());
  await expect(sofa).toHaveAttribute('aria-pressed', 'true');
  await expect(chosen).toHaveText('딸기우유 소파');
  await expect(button(page, '회전')).toBeVisible();
  await page.locator('[data-piece=girl]').first().evaluate(el => (el as HTMLElement).click());
  await expect(page.locator('[data-piece=girl]').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(sofa).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, '회전')).toHaveCount(0);
  await page.keyboard.press('r');
  await expect(button(page, '실행 취소')).toBeDisabled();
  // A finger still chooses once: the click that follows it changes nothing.
  const { x, y, width, height } = (await sofa.boundingBox())!;
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await expect(sofa).toHaveAttribute('aria-pressed', 'true');
});

test('a room that was tried larger is still the same room after it is small again', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기', '방');
  await page.locator('[data-paper=star]').tap();
  await expect(walls(page)).toHaveAttribute('src', /walls-star-8/);
  await press(page, '크기');
  await page.locator('.mr-sizes button').nth(4).tap();
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  await press(page, '고르기 닫기');
  // The focus goes back to the menu a frame later, and would take the keys away from the plant.
  await expect(button(page, '방')).toBeFocused();
  // The plant goes to the far corner, step by step.
  const plant = page.locator('img[data-piece=plant]');
  await plant.focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 30; i++) await page.keyboard.press(i % 2 ? 'ArrowDown' : 'ArrowRight');
  await press(page, '방', '크기');
  await page.locator('.mr-sizes button').first().tap();
  await expect(stage(page)).toHaveAttribute('data-size', '8');
  await press(page, '고르기 닫기', '완료');
  await ready(page);
  const pieces = await page.locator('[data-room-stage] [data-piece]').count();
  await page.reload();
  await ready(page);
  await expect(walls(page)).toHaveAttribute('src', /walls-star-8/);
  await expect(page.locator('[data-room-stage] [data-piece]')).toHaveCount(pieces);
});
