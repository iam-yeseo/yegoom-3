import { expect, test, type Page } from '@playwright/test';
import { initial, resize, storePiece, type Layout } from '../../src/myroom/layout';
import { keepRoom, savedRoom, signIn } from './room-account';

// The other sides of myroom-sync-review.spec.ts, with rooms that are really kept in the local Worker and D1.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

const OWN = 'yegoom:myroom:user:e2e-min';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, ...names: string[]) => { for (const name of names) await button(page, name).tap(); };
const stage = (page: Page) => page.locator('[data-room-stage]').first();
const notice = (page: Page) => page.locator('.mr-notice');
const ready = (page: Page) => expect(button(page, '꾸미기')).toBeVisible();
const choice = (page: Page) => page.getByRole('alertdialog', { name: '어느 방을 남길까요?' });
const wide = resize(storePiece(initial, 'sofa'), 12), frog: Layout = { ...initial, look: { ...initial.look, who: 'frog' } };
const seed = (page: Page, layout: Layout) => page.addInitScript(([key, text]) => {
  if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem(key!, text!); }
}, [OWN, JSON.stringify(layout)]);

test('before the room opens a choice is only good for the room it was made over', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.231');
  await keepRoom(page, baseURL!, { layout: resize(initial, 10) });
  await seed(page, frog);
  await page.goto('/#/myroom');
  const ask = choice(page), cards = ask.locator('.mr-rooms button'), keep = ask.getByRole('button', { name: '이 방 남기기' });
  await expect(cards.first()).toContainText('10×10칸');
  await cards.first().tap();
  await keepRoom(page, baseURL!, { layout: resize(initial, 11) });
  await keep.tap();
  await expect(cards.first()).toContainText('11×11칸');
  await expect(ask).toContainText('그사이 방이 또 바뀌었어요');
  await expect(keep).toBeDisabled();
  // It cannot be asked again: both rooms stay as they are.
  await cards.first().tap();
  await page.route('**/api/myroom', route => route.abort());
  await keep.tap();
  await expect(ask.getByRole('alert')).toContainText('두 방은 그대로 있어요.');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).look.who, OWN)).toBe('frog');
  await page.unroute('**/api/myroom');
  await keep.tap();
  await expect(notice(page)).toContainText('새로 바뀐 방을 불러왔어요.');
  await expect(stage(page)).toHaveAttribute('data-size', '11');
});

test('while decorating, giving a room up that cannot be fetched keeps the one on the screen', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.232');
  await page.goto('/#/myroom');
  await press(page, '꾸미기', '캐릭터', '토끼 잠옷', '고르기 닫기');
  await keepRoom(page, baseURL!, { layout: wide });
  await press(page, '완료');
  const ask = choice(page), cards = ask.locator('.mr-rooms button'), keep = ask.getByRole('button', { name: '이 방 남기기' });
  await cards.first().tap();
  await page.route('**/api/myroom', route => route.abort());
  await keep.tap();
  await expect(ask.getByRole('alert')).toContainText('방을 불러오지 못했어요. 두 방은 그대로 있어요.');
  await ask.getByRole('button', { name: '계속 꾸미기' }).tap();
  await expect(page.locator('[data-piece=girl] img').first()).toHaveAttribute('src', /bunny-s/);
  await expect(button(page, '실행 취소')).toBeEnabled();
});

test('the dolls are sent while the cabinet is still open, and once more when they could not be', async ({ page, baseURL }) => {
  await signIn(page, baseURL!, '192.0.2.233');
  await page.route('**/api/claw/collection*', route => route.fulfill({ json: { counts: { 1: 3, 5: 4 } } }));
  await page.goto('/#/myroom');
  await button(page, '인형 진열장 보기').press('Enter');
  const dialog = page.getByRole('dialog', { name: '인형 진열장' }), places = dialog.locator('.mr-places button'), note = dialog.locator('.mr-kept');
  await expect(places.first()).toHaveAttribute('aria-label', /1번 인형/);
  await expect(note).toHaveCount(0);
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

for (const [width, height] of [[320, 568], [360, 740], [390, 844], [667, 320], [844, 390]] as const) {
  test(`a room kept last year says when, inside its card on ${width}×${height}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date('2027-01-03T09:18:00+09:00'));
    await signIn(page, baseURL!, '192.0.2.234');
    await seed(page, frog);
    const levels = [8, 9, 10, 11, 12].map(tiles => ({ tiles, gold: tiles === 8 ? 0 : null }));
    await page.route('**/api/myroom', route => route.fulfill({ json: { lab: true, level: 1, levels,
      saved: { revision: 4, savedAt: '2026-12-28T17:54:12+09:00', room: { layout: wide, dolls: { dolls: [1, 2, null, null, null, null], chosen: true }, frame: null } } } }));
    await page.goto('/#/myroom');
    const ask = choice(page), cards = ask.locator('.mr-rooms button');
    await expect(cards.first()).toContainText('2026년 12월 28일');
    await expect(cards.first()).toContainText('오후 5:54 · 12×12칸');
    await expect(ask.locator('.mr-differ')).toContainText('인형 2개');
    await page.evaluate(() => document.fonts.ready);
    for (const card of await cards.all()) {
      const outside = await card.evaluate(el => {
        const box = el.getBoundingClientRect();
        return Math.max(...[...el.querySelectorAll('strong, small span')].flatMap(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return [...range.getClientRects()].flatMap(line => [box.left - line.left, line.right - box.right, line.bottom - box.bottom]);
        }));
      });
      expect(outside).toBeLessThanOrEqual(0);
    }
    const frame = (await ask.boundingBox())!;
    expect(frame.y).toBeGreaterThanOrEqual(0);
    expect(frame.y + frame.height).toBeLessThanOrEqual(height);
    const buttons = await ask.locator('footer button').all();
    for (const one of buttons) await expect(one).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `.test-build/last-year-${width}x${height}.png` });
  });
}
