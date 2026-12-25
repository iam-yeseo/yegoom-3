import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const ORIGIN = 'http://localhost:8788';
const NOW = '2026-10-30T03:41:00Z'; // 12:41 KST, the day the server stands at
const PHOTO = 'tests/fixtures/photo-wide.webp';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page) => page.getByRole('textbox', { name: '메시지', exact: true });
const bubble = (page: Page, text: string) => page.locator('.chat-line', { hasText: text });
const menu = (page: Page) => page.getByRole('dialog', { name: '메시지 메뉴' });
async function say(page: Page, text: string) {
  await field(page).fill(text);
  await button(page, '보내기').click();
}
const atEnd = (page: Page) => page.locator('.chat-list').evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight < 2);

test.describe('without a server', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/**', route => { throw new Error(`The preview asked for ${route.request().url()}`); });
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('home opens 수다방, which fills the screen without the tab bar and ends at the newest message', async ({ page }) => {
    await page.goto('/#/preview');
    await button(page, '수다방').click();
    await expect(page).toHaveURL(/#\/preview\/chat$/);
    await expect(page.getByRole('heading', { name: '수다방' })).toBeVisible();
    await expect(page.locator('.tabbar')).toBeHidden();
    for (const [width, height] of [[390, 844], [320, 568], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => atEnd(page), `${width}`).toBe(true);
      const input = (await page.locator('.chat-input').boundingBox())!, app = (await page.locator('.app-shell').boundingBox())!;
      expect(input.y + input.height, `${width}`).toBeCloseTo(app.y + app.height, 0);
      expect(input.y + input.height, `${width}`).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, scrollY]), `${width}`).toEqual([true, 0]);
    }
    await button(page, '뒤로 가기').click();
    await expect(page.locator('.home')).toBeVisible();
  });

  // The home indicator's room (34px) used to make the page longer than the screen, on iPhones only.
  test('on a phone with a home indicator nothing but the conversation can be dragged', async ({ browser }) => {
    // Low enough for the conversation to be longer than the room.
    const context = await browser.newContext({ viewport: { width: 390, height: 620 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage(), finger = await context.newCDPSession(page);
    await finger.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 34 } });
    await page.goto(`${ORIGIN}/#/preview/chat`);
    await expect.poll(() => atEnd(page)).toBe(true);
    const drag = async (from: number, by: number) => {
      const at = (y: number) => [{ x: 195, y }];
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
      for (let step = 1; step <= 8; step++) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + by * step / 8) });
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    /** How far the page has been at most, and where the two ends of the room are now. */
    const ends = () => page.evaluate(() => {
      const place = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return { moved: Number(document.documentElement.dataset.moved), bar: Math.round(place('.chat .game-toolbar').top), field: Math.round(place('.chat-input').bottom) };
    });
    await page.evaluate(() => {
      const { dataset } = document.documentElement;
      dataset.moved = '0';
      addEventListener('scroll', () => { dataset.moved = String(Math.max(Number(dataset.moved), scrollY)); });
    });
    for (const [from, by] of [[30, 200], [576, -300], [564, 40], [400, -300]] as const) await drag(from, by);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
    expect(await ends()).toEqual({ moved: 0, bar: 0, field: 620 });
    const list = page.locator('.chat-list'), before = await list.evaluate(node => node.scrollTop);
    await drag(200, 200);
    await expect.poll(() => list.evaluate(node => node.scrollTop)).toBeLessThan(before);
    // A banner above takes from the conversation: the field stays where it is.
    await context.setOffline(true);
    const banner = page.locator('.connection-banner');
    await expect(banner).toBeVisible();
    const { height } = (await banner.boundingBox())!;
    expect(await ends()).toEqual({ moved: 0, bar: Math.round(height), field: 620 });
    await context.close();
  });

  test('rotating a phone lets a wrapped draft scroll without another keystroke', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage(), finger = await context.newCDPSession(page);
    await page.goto(`${ORIGIN}/#/preview/chat`);
    await expect(page.locator('.chat-photo')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const draft = field(page);
    await draft.fill('한글'.repeat(52));
    await draft.blur();
    const overflow = () => draft.evaluate(node => node.scrollHeight - node.clientHeight);
    await expect.poll(overflow).toBe(0);
    await expect(draft).toHaveCSS('touch-action', 'pinch-zoom');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(overflow).toBeGreaterThan(0);
    await expect(draft).toHaveCSS('touch-action', /pan-y/);
    await draft.evaluate(node => { node.scrollTop = 0; });
    const box = (await draft.boundingBox())!;
    const point = (dy: number) => [{ x: box.x + 40, y: box.y + box.height - 10 - dy }];
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) });
    for (let step = 1; step <= 5; step++) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(step * 18) });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => draft.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(overflow).toBe(0);
    await expect(draft).toHaveCSS('touch-action', 'pinch-zoom');
    await context.close();
  });

  // An iPhone lays its keyboard over the page and pushes the page up: by scrolling
  // it, by moving the view over it, or while innerHeight leaves the keyboard out too.
  for (const pushed of ['scrolled', 'moved', 'scrolled with a smaller innerHeight'] as const) {
    test(`the title and the field both stay in view over an iPhone keyboard (${pushed})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block',
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
      const page = await context.newPage();
      await page.addInitScript(() => {
        const view = Object.assign(new EventTarget(), { width: 390, height: 844, offsetTop: 0, offsetLeft: 0, pageLeft: 0, scale: 1 });
        Object.defineProperty(view, 'pageTop', { get: () => view.offsetTop + scrollY });
        Object.defineProperty(window, 'visualViewport', { value: view });
      });
      await page.goto(`${ORIGIN}/#/preview/chat`);
      await expect.poll(() => atEnd(page)).toBe(true);
      const keyboard = (height: number) => page.evaluate(({ height, pushed }) => {
        const view = window.visualViewport as unknown as { height: number; offsetTop: number } & EventTarget;
        view.height = 844 - height;
        if (pushed.includes('innerHeight')) Object.defineProperty(window, 'innerHeight', { value: 844 - height, configurable: true });
        if (pushed === 'moved') view.offsetTop = height;
        else {
          document.body.style.paddingBottom = `${height}px`;
          window.scrollTo(0, height);
        }
        view.dispatchEvent(new Event('resize'));
      }, { height, pushed });
      /** Distances from the top of what is in view. */
      const seen = () => page.evaluate(() => {
        const place = (selector: string) => document.querySelector(selector)!.getBoundingClientRect(), { offsetTop } = window.visualViewport!;
        return { title: Math.round(place('.chat h1').top - offsetTop), input: Math.round(place('.chat-input').bottom - offsetTop) };
      });
      const { title } = await seen();
      const box = (await field(page).boundingBox())!, finger = await context.newCDPSession(page);
      const at = (dy: number) => [{ x: box.x + 60, y: box.y + box.height / 2 - dy }];
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(40) });
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(field(page), 'a drag is not a tap').not.toBeFocused();
      await field(page).tap();
      await expect(field(page)).toBeFocused();
      await expect(field(page)).toHaveCSS('transform', 'none');
      await keyboard(336);
      await expect.poll(seen).toEqual({ title, input: 508 });
      // The list follows its new height in the next frame.
      await expect.poll(() => atEnd(page)).toBe(true);
      // Dragging the page up while the keyboard is open does not take the title away either.
      if (pushed !== 'moved') {
        await page.evaluate(() => window.scrollTo(0, 200));
        await expect.poll(seen).toEqual({ title, input: 508 });
      }
      await keyboard(0);
      await expect.poll(seen).toEqual({ title, input: 844 });
      // Some leave the view pushed up a little after the keyboard has gone.
      await page.evaluate(() => { Object.assign(window.visualViewport!, { offsetTop: 24 }); window.visualViewport!.dispatchEvent(new Event('scroll')); });
      await expect.poll(seen).toEqual({ title, input: 844 });
      await context.close();
    });
  }

  test('holding a message opens its reactions, and one person has one reaction', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`${ORIGIN}/#/preview/chat`);
    const line = bubble(page, '야추 이긴 사람이');
    const box = (await line.locator('.chat-bubble').boundingBox())!;
    const touch = await context.newCDPSession(page);
    const point = { x: box.x + 30, y: box.y + 15 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await expect(menu(page)).toBeVisible();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Letting go does not press anything, and nothing looks picked.
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator('[aria-pressed=true]')).toHaveCount(0);
    await expect(menu(page)).toBeFocused();
    await menu(page).getByRole('button', { name: '웃음', exact: true }).tap();
    await expect(menu(page)).toHaveCount(0);
    const chips = line.locator('.chat-reactions button');
    await expect(chips).toHaveText(['1']);
    await expect(chips).toHaveAttribute('aria-pressed', 'true');
    // Another one takes its place, and pressing the chip takes it back.
    await line.locator('.chat-bubble').dispatchEvent('contextmenu');
    await menu(page).getByRole('button', { name: '하트', exact: true }).tap();
    await expect(chips).toHaveCount(1);
    await expect(chips).toHaveAccessibleName(/^하트 1명, yeseo/);
    await chips.tap();
    await expect(chips).toHaveCount(0);
    // A scroll is not a hold.
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y - 40 }] });
    await page.waitForTimeout(500);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(menu(page)).toHaveCount(0);
    await context.close();
  });

  test('a second finger or a long press cancels swipe to reply', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`${ORIGIN}/#/preview/chat`);
    const photo = page.locator('.chat-photo');
    await photo.scrollIntoViewIfNeeded();
    const box = (await photo.boundingBox())!, point = (by: number, id = 1) => ({ x: box.x + box.width - 22 - by, y: box.y + 22, id });
    const touch = await context.newCDPSession(page);
    const pull = async () => {
      for (const by of [32, 82]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(by)] });
    };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
    await pull();
    await expect(page.locator('.chat-line[data-armed]')).toHaveCount(1);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(82), point(20, 2)] });
    await expect(page.locator('.chat-line[data-pulling]')).toHaveCount(0);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.chat-replying')).toHaveCount(0);
    await expect(menu(page)).toHaveCount(0);

    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
    await expect(menu(page)).toBeVisible();
    await pull();
    await expect(page.locator('.chat-line[data-pulling]')).toHaveCount(0);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(menu(page)).toBeVisible();
    await expect(page.locator('.chat-replying')).toHaveCount(0);
    await context.close();
  });

  test('a cancelled pull restores the photo and a pinch lets the reader zoom and pan', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`${ORIGIN}/#/preview/chat`);
    const viewer = page.locator('.chat-viewer'), picture = viewer.locator('img'), header = viewer.locator('header');
    await page.locator('.chat-photo').tap();
    await expect(viewer).toBeVisible();
    const touch = await context.newCDPSession(page);
    const pull = async () => {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 164, y: 210 }] });
      for (const y of [340, 416]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 164, y }] });
    };
    await pull();
    await expect(header).toHaveCSS('opacity', '0');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(picture).toHaveCSS('translate', 'none');
    await expect(header).toHaveCSS('opacity', '1');
    await pull();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(viewer).toHaveCount(0);

    await page.locator('.chat-photo').tap();
    await expect(viewer).toBeVisible();
    const pinch = (by: number) => [{ id: 1, x: 145 - by, y: 430 }, { id: 2, x: 245 + by, y: 430 }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pinch(0) });
    for (const by of [15, 30, 45, 60, 75]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pinch(by) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.visualViewport!.scale)).toBeGreaterThan(1);
    await expect(picture).toHaveCSS('touch-action', 'auto');
    await pull();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(picture).toHaveCSS('translate', 'none');
    await expect(header).toHaveCSS('opacity', '1');
    await context.close();
  });

  test('a computer answers with Enter, and a photo is looked at, chosen and sent on its own', async ({ page }) => {
    await page.goto('/#/preview/chat');
    const line = bubble(page, '점심에 진짜');
    await line.locator('.chat-row').hover();
    await line.getByRole('button', { name: '답장하기' }).click();
    await expect(page.locator('.chat-replying')).toContainText('min에게 답장');
    await expect(field(page)).toBeFocused();
    await expect(button(page, '보내기')).toBeDisabled();
    await field(page).pressSequentially('나도');
    await page.keyboard.press('Shift+Enter');
    await field(page).pressSequentially('https://example.com/menu 여기');
    await page.keyboard.press('Enter');
    const sent = page.locator('.chat-group.mine').last();
    await expect(sent.locator('.chat-quote')).toHaveText('min에게 답장점심에 진짜 붕어빵 먹음');
    await expect(sent.locator('.chat-text')).toHaveText('나도\nhttps://example.com/menu 여기');
    await expect(sent.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.locator('.chat-replying')).toHaveCount(0);
    await expect(field(page)).toHaveValue('');
    await expect.poll(() => atEnd(page)).toBe(true);

    await page.locator('input[type=file]').setInputFiles({ name: 'large.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
    await expect(page.getByRole('alert')).toHaveText('사진은 5MB까지 보낼 수 있어요');
    await page.locator('input[type=file]').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') });
    await expect(page.getByRole('alert')).not.toHaveText('사진은 5MB까지 보낼 수 있어요');
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await expect(page.locator('.chat-picked')).toContainText('사진 1장7일 뒤에 사라져요');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await button(page, '사진 보내기').click();
    const photo = page.locator('.chat-group.mine').last().getByRole('button', { name: '사진 크게 보기' });
    await photo.click();
    const viewer = page.getByRole('dialog', { name: 'yeseo의 사진' });
    await expect(viewer.locator('footer')).toHaveText(/^\d+월 \d+일에 사라져요$/);
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
  });
});

// With its movements, on a phone: the other tests look at the room without them.
test('a message is answered by pulling it to the left, and the answer leads back to it', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/#/preview/chat`);
  await expect.poll(() => atEnd(page)).toBe(true);
  // The first one: its answer carries the same words.
  const line = bubble(page, '야추 이긴 사람이').first();
  const touch = await context.newCDPSession(page);
  const pull = async (by: number, down = 0) => {
    const box = (await line.locator('.chat-bubble').boundingBox())!;
    const from = { x: box.x + 120, y: box.y + 15 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    // Move past the hold tolerance on the first event, even on a slow test machine.
    for (const part of [.5, .75, 1]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x - by * part, y: from.y + down * part }] });
    const armed = await line.getAttribute('data-armed');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return armed !== null;
  };
  // Not far enough.
  expect(await pull(40)).toBe(false);
  await expect(page.locator('.chat-replying')).toHaveCount(0);
  await expect(menu(page)).toHaveCount(0);
  expect(await pull(90)).toBe(true);
  await expect(page.locator('.chat-replying')).toContainText('siwon에게 답장');
  await expect(field(page)).toBeFocused();
  await expect(menu(page)).toHaveCount(0);
  await say(page, '콜');
  await expect(page.locator('.chat-replying')).toHaveCount(0);
  await expect.poll(() => atEnd(page)).toBe(true);
  // Everything that moved has come to rest where it belongs.
  await expect.poll(() => page.evaluate(() => document.querySelector('.chat')!.getAnimations({ subtree: true }).length)).toBe(0);
  const sent = page.locator('.chat-group.mine').last();
  expect(await sent.locator('.chat-bubble').evaluate(node => [getComputedStyle(node).scale, getComputedStyle(node).opacity])).toEqual(['none', '1']);
  // The way down shows further up, and goes away at the end.
  const down = page.locator('.chat-down');
  await expect(down).not.toHaveAttribute('data-on');
  await page.locator('.chat-list').evaluate(node => { node.scrollTop = 0; });
  await button(page, '맨 아래로').tap();
  await expect.poll(() => atEnd(page)).toBe(true);
  await expect(down).not.toHaveAttribute('data-on');
  await sent.locator('.chat-quote').tap();
  await expect(line.locator('.chat-bubble')).toHaveAttribute('data-found');
  await expect(line.locator('.chat-bubble')).toBeInViewport({ ratio: 1 });
  await expect(line.locator('.chat-bubble')).not.toHaveAttribute('data-found');
  // A reaction flies to its place and leaves nothing behind.
  await sent.locator('.chat-bubble').dispatchEvent('contextmenu');
  await menu(page).getByRole('button', { name: '하트', exact: true }).tap();
  await expect(sent.locator('.chat-reactions button')).toHaveText(['1']);
  await expect(page.locator('.chat-flying')).toHaveCount(0);
  await expect(sent.locator('.chat-reactions button')).toHaveCSS('opacity', '1');
  // A scroll that leans to the side only scrolls.
  await line.scrollIntoViewIfNeeded();
  const before = await page.locator('.chat-list').evaluate(node => node.scrollTop);
  expect(await pull(60, 60)).toBe(false);
  await expect(page.locator('.chat-replying')).toHaveCount(0);
  await expect.poll(() => page.locator('.chat-list').evaluate(node => node.scrollTop)).toBeLessThan(before);
  await context.close();
});

test.describe('signed in', () => {
  async function enter(browser: Browser, username: string, ip: string) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block', extraHTTPHeaders: { 'CF-Connecting-IP': ip } });
    const page = await context.newPage();
    const response = await page.request.post(`${ORIGIN}/api/auth/login`, { headers: { Origin: ORIGIN }, data: { username, password: 'e2e-only-password-2026' } });
    expect(response.status()).toBe(200);
    await page.goto(`${ORIGIN}/#/chat`);
    await expect(field(page)).toBeEnabled();
    return page;
  }
  const line = (page: Page, text: string): Locator => bubble(page, text);

  async function openHistory(browser: Browser, ip: string) {
    const page = await enter(browser, 'min', ip);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 420 });
    const now = Date.parse(NOW), userId = 'other';
    const messages = Array.from({ length: 80 }, (_, i) => ({
      id: i + 1, userId, createdAt: now - (80 - i) * 60_000, text: `메시지 ${i + 1}`, photo: null, reactions: [],
      replyTo: i === 79 ? { id: 41, userId, text: '메시지 41' } : null,
    }));
    // The first visible message joins the preceding group when the older page arrives.
    messages[39]!.createdAt = messages[40]!.createdAt;
    await page.route('**/api/chat**', route => {
      const query = new URL(route.request().url()).searchParams;
      const base = { serverNow: now, version: 80 };
      if (query.has('since')) return route.fulfill({ json: { ...base, unchanged: true } });
      const older = query.get('before') === '41';
      return route.fulfill({ json: { ...base, people: [{ id: userId, username: 'siwon', displayName: 'siwon' }],
        messages: older ? messages.slice(0, 40) : messages.slice(40), older: !older } });
    });
    await page.reload();
    await expect(page.locator('.chat-line')).toHaveCount(40);
    await expect.poll(() => atEnd(page)).toBe(true);
    return page;
  }

  test('following a quote reaches and highlights the original even when earlier messages regroup it', async ({ browser }) => {
    const page = await openHistory(browser, '192.0.2.76');
    await page.locator('.chat-quote').click();
    const original = page.locator('.chat-group:has([data-id="40"]) [data-id="41"] .chat-bubble');
    await expect(original).toHaveAttribute('data-found');
    await expect(page.locator('.chat-line')).toHaveCount(80);
    await expect(original).toBeInViewport({ ratio: 1 });
    await expect(original).not.toHaveAttribute('data-found');
    await page.context().close();
  });

  for (const news of [false, true]) {
    const name = news ? 'siwon의 새 메시지 보기' : '맨 아래로';
    test(`${name} reaches the end when earlier messages arrive mid-scroll`, async ({ browser }) => {
      const page = await openHistory(browser, news ? '192.0.2.78' : '192.0.2.77');
      // Hold the fully received page in the browser until the first frame of the
      // downward scroll. A round trip to the test runner can outlast the animation.
      await page.locator('.chat-list').evaluate(node => new Promise<void>(ready => {
        const read = window.fetch;
        window.fetch = async (...args: Parameters<typeof fetch>) => {
          const response = await read(...args);
          if (!response.url.endsWith('/api/chat?before=41')) return response;
          window.fetch = read;
          await response.clone().arrayBuffer();
          await new Promise<void>(release => {
            node.addEventListener('scroll', () => release(), { once: true });
            ready();
          });
          return response;
        };
        node.scrollTop = 250;
      }));
      if (news) {
        const now = Date.parse(NOW);
        await page.route('**/api/chat?since=80', route => route.fulfill({ json: {
          serverNow: now, version: 81, people: [{ id: 'other', username: 'siwon', displayName: 'siwon' }],
          messages: [{ id: 81, userId: 'other', createdAt: now, text: '새 소식', photo: null, reactions: [], replyTo: null }],
        } }));
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
      }
      await button(page, name).click();
      await expect(page.locator('.chat-line')).toHaveCount(news ? 81 : 80);
      await expect.poll(() => atEnd(page)).toBe(true);
      await expect(page.locator('.chat-down')).not.toHaveAttribute('data-on');
      await page.context().close();
    });
  }

  test('what one says, answers and reacts reaches the other by itself', async ({ browser }) => {
    test.setTimeout(60_000);
    const min = await enter(browser, 'min', '192.0.2.71'), siwon = await enter(browser, 'siwon', '192.0.2.72');
    await expect(button(min, '사진 고르기')).toBeEnabled();
    await say(min, '붕어빵 먹을 사람');
    await expect(line(min, '붕어빵 먹을 사람').locator('.chat-time')).toBeVisible();
    await expect(line(siwon, '붕어빵 먹을 사람')).toBeVisible();
    await expect(siwon.getByRole('group', { name: 'min의 말' })).toBeVisible();

    await line(siwon, '붕어빵 먹을 사람').locator('.chat-bubble').click({ button: 'right' });
    await menu(siwon).getByRole('button', { name: '답장', exact: true }).click();
    await expect(field(siwon)).toBeFocused();
    await say(siwon, '나 두 개');
    await expect(line(min, '나 두 개').locator('.chat-quote')).toHaveText('min에게 답장붕어빵 먹을 사람');
    await line(siwon, '나 두 개').waitFor();
    await line(siwon, '붕어빵 먹을 사람').first().locator('.chat-bubble').click({ button: 'right' });
    await menu(siwon).getByRole('button', { name: '엄지 척', exact: true }).click();
    await expect(line(min, '붕어빵 먹을 사람').first().locator('.chat-reactions button')).toHaveAccessibleName('엄지 척 1명, siwon');

    // A photo arrives as a picture the other side can open.
    await min.locator('input[type=file]').setInputFiles(PHOTO);
    await button(min, '사진 보내기').click();
    const photo = siwon.getByRole('button', { name: '사진 크게 보기' }).last();
    await expect(photo.locator('img')).toHaveJSProperty('complete', true);
    expect(await photo.locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await photo.click();
    await expect(siwon.getByRole('dialog', { name: 'min의 사진' })).toBeVisible();
    await siwon.keyboard.press('Escape');
    await expect(siwon.getByRole('dialog')).toHaveCount(0);
    // Someone reading further up stays there and is told of what has come.
    await siwon.setViewportSize({ width: 390, height: 420 });
    await siwon.locator('.chat-list').evaluate(node => { node.scrollTop = 0; });
    await expect(button(siwon, '맨 아래로')).toBeVisible();
    await say(min, '식기 전에 와');
    await expect(button(siwon, 'min의 새 메시지 보기')).toContainText('식기 전에 와');
    expect(await siwon.locator('.chat-list').evaluate(node => node.scrollTop)).toBe(0);
    await button(siwon, 'min의 새 메시지 보기').click();
    await expect.poll(() => atEnd(siwon)).toBe(true);
    await expect(siwon.locator('.chat-down')).toHaveAttribute('inert');
    // No bell for a chat message.
    const { notifications } = await (await siwon.request.get(`${ORIGIN}/api/bootstrap`)).json() as { notifications: { recent: { title: string }[] } };
    expect(JSON.stringify(notifications.recent)).not.toContain('붕어빵 먹을 사람');
    await Promise.all([min, siwon].map(page => page.context().close()));
  });

  test('a message that did not get through waits for 다시 보내기 and is stored once', async ({ browser }) => {
    const page = await enter(browser, 'yeseo', '192.0.2.73');
    const ids: string[] = [];
    // The first one reaches the server, and its answer is lost on the way back.
    await page.route('**/api/chat', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      ids.push(route.request().postDataJSON().requestId);
      if (ids.length > 1) return route.continue();
      await route.fetch();
      await route.abort('failed');
    });
    await say(page, '한 번만 보이는 말');
    await expect(button(page, '다시 보내기').or(line(page, '한 번만 보이는 말').locator('.chat-time'))).toBeVisible();
    // The room may have answered meanwhile: then the message is simply there.
    await expect(line(page, '한 번만 보이는 말').locator('.chat-time')).toBeVisible();
    await expect(line(page, '한 번만 보이는 말')).toHaveCount(1);
    await expect(button(page, '다시 보내기')).toHaveCount(0);

    await page.route('**/api/chat', route => route.request().method() === 'POST' ? route.abort('failed') : route.continue());
    await say(page, '못 간 말');
    await expect(button(page, '다시 보내기')).toBeVisible();
    await page.unroute('**/api/chat');
    await button(page, '다시 보내기').click();
    await expect(line(page, '못 간 말').locator('.chat-time')).toBeVisible();
    await expect(line(page, '못 간 말')).toHaveCount(1);
    await page.context().close();
  });

  test('the first words of an empty room, and a room that cannot be read', async ({ browser }) => {
    const page = await enter(browser, 'yeseo', '192.0.2.74');
    const empty = { messages: [], people: [], version: 0, older: false, serverNow: Date.parse(NOW) };
    await page.route('**/api/chat?*', route => route.fulfill({ json: empty }));
    await page.route('**/api/chat', route => route.fulfill({ json: empty }));
    await page.reload();
    await expect(page.locator('.chat-empty')).toHaveText('아직 아무 말도 없어요먼저 인사를 건네 보세요');
    let down = true;
    await page.unrouteAll();
    await page.route('**/api/chat**', route => down ? route.fulfill({ status: 503, json: { error: { code: 'TEST', message: '대화를 불러오지 못했어요.' } } }) : route.continue());
    await page.reload();
    await expect(button(page, '다시 불러오기')).toBeVisible();
    await expect(button(page, '사진 고르기')).toBeDisabled();
    down = false;
    await button(page, '다시 불러오기').click();
    await expect(page.locator('.chat-empty', { hasText: '불러오지' })).toHaveCount(0);
    await expect(button(page, '사진 고르기')).toBeEnabled();
    await page.context().close();
  });

  test('the room is left for the login screen once another account has signed in', async ({ browser }) => {
    const page = await enter(browser, 'min', '192.0.2.75');
    await page.request.post(`${ORIGIN}/api/auth/login`, { headers: { Origin: ORIGIN }, data: { username: 'siwon', password: 'e2e-only-password-2026' } });
    await say(page, '남의 이름으로는 못 보내요');
    await expect(page.locator('.chat')).toHaveCount(0);
    const { messages } = await (await page.request.get(`${ORIGIN}/api/chat`)).json() as { messages: { text: string | null }[] };
    expect(messages.map(({ text }) => text)).not.toContain('남의 이름으로는 못 보내요');
    await page.context().close();
  });
});
