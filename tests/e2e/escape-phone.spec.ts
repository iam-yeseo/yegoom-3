import { expect, test, type Page } from '@playwright/test';
import { advance, arcadeApi, button, guestApi, login, origin, read, talk, visit, walker } from './escape-steps';

// What a phone player holds: battery while standing still, a screen on its side, and stray fingers.
test.use({ serviceWorkers: 'block', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** A guest already standing on the map. */
async function arrive(page: Page, until: 'start' | 'chase' = 'start') {
  await page.goto('/escape/');
  // By now the page has its guest number: a request beside it would be given another.
  await expect(button(page, '빈소 들어가기')).toBeEnabled();
  await advance(page, guestApi, until, '한손');
  await page.reload();
  await resume(page);
}
async function resume(page: Page) {
  await button(page, '이어하기').click();
  await expect(page.locator('.eg-courier')).toBeVisible();
  await expect(page.locator('.eg-loading')).toHaveCount(0);
}
type Finger = { x: number; y: number; id: number };
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  // Chromium lifts the listed fingers; an empty list lifts all that are left.
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
}
async function middle(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('the map draws little on a phone, and nothing at all behind an open sheet', async ({ page }) => {
  await arrive(page);
  const motions = () => page.locator('.hs-view').evaluate(view => view.getAnimations({ subtree: true })
    .filter(a => a.effect!.getComputedTiming().iterations === Infinity)
    .map(a => ({ state: a.playState, moves: (a.effect as KeyframeEffect).getKeyframes().flatMap(k => Object.keys(k)) })));
  const running = await motions();
  // Three breathing friends, and the mark on whatever is close by.
  expect(running.length).toBeGreaterThanOrEqual(3);
  expect(running.length).toBeLessThan(6);
  expect(new Set(running.map(a => a.state))).toEqual(new Set(['running']));
  // Anything else would lay out or paint the map on every frame.
  expect(running.flatMap(a => a.moves).filter(k => !['transform', 'translate', 'scale', 'opacity', 'offset', 'computedOffset', 'easing', 'composite'].includes(k))).toEqual([]);

  // The clock shows whole seconds and changes once per second.
  const clock = page.locator('.eg-time');
  await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
  const changes = await clock.evaluate(node => new Promise<number>(resolve => {
    let n = 0;
    new MutationObserver(list => { n += list.length; }).observe(node, { characterData: true, childList: true, subtree: true });
    setTimeout(() => resolve(n), 3000);
  }));
  expect(changes).toBeGreaterThanOrEqual(2);
  expect(changes).toBeLessThanOrEqual(4);

  for (const name of ['가방', '힌트', '설정 및 나가기']) {
    await button(page, name).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(new Set((await motions()).map(a => a.state)), name).toEqual(new Set(['paused']));
    await button(page, '닫기').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(new Set((await motions()).map(a => a.state)), name).toEqual(new Set(['running']));
  }
});

test('a second finger on the joystick does not stop the walk', async ({ page }) => {
  await arrive(page);
  const touch = await fingers(page), { x, y } = await middle(page, '.eg-stick');
  // From the entrance the hall lies to the left.
  const a = { x: x - 40, y, id: 1 }, b = { x, y: y + 20, id: 2 };
  await touch('touchStart', [{ ...a, x }]);
  await touch('touchMove', [a]);
  await touch('touchStart', [a, b]);
  await touch('touchEnd', [b]);
  const before = (await walker(page)).x;
  await expect.poll(async () => before - (await walker(page)).x).toBeGreaterThan(4);
  await touch('touchEnd', []);
  await page.waitForTimeout(100);
  const stopped = (await walker(page)).x;
  await page.waitForTimeout(300);
  expect((await walker(page)).x).toBeCloseTo(stopped, 3);
});

test('walking moves finished layers only, and the walker keeps its place when the phone turns', async ({ page }) => {
  await arrive(page);
  const touch = await fingers(page), { x, y } = await middle(page, '.eg-stick');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'LayoutCount')!.value;
  const from = await walker(page), count = await layouts();
  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchMove', [{ x: x - 40, y, id: 1 }]);
  await expect.poll(async () => from.x - (await walker(page)).x).toBeGreaterThan(12);
  // Laying out the map on every frame would take one for each of the 40 frames or more.
  expect(await layouts() - count).toBeLessThan(20);
  await touch('touchEnd', []);
  await page.waitForTimeout(200);

  const there = await walker(page);
  for (const [width, height] of [[740, 360], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const now = await walker(page);
      return Math.hypot(now.x - there.x, now.y - there.y);
    }).toBeLessThan(.5);
    await expect(page.locator('.eg-courier')).toBeInViewport({ ratio: 1 });
  }
});

test('every button is in reach on a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/escape/');
  await expect(button(page, '빈소 들어가기')).toBeInViewport({ ratio: 1 });
  await arrive(page);
  for (const [width, height] of [[740, 360], [568, 320]] as const) {
    await page.setViewportSize({ width, height });
    for (const selector of ['.eg-stick', '.eg-near', '.eg-time', '.eg-tools', '.eg-objective'])
      await expect(page.locator(selector), selector + ' at ' + width).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await visit(page, '현관문');
  await visit(page, '배전반');
  await expect(page.locator('.hs-wires')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('dialog').getByRole('button', { name: /막혔어, 도와줘/ })).toBeInViewport({ ratio: 1 });
});

test('the app rests during a run, catches up on the way out, and follows a changed login', async ({ page }) => {
  await login(page, 'min');
  await page.clock.install({ time: new Date('2026-10-30T00:00:00Z') });
  const reads: string[] = [];
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/bootstrap')) reads.push(pathname);
  });
  /** Come back to a run that was begun elsewhere. */
  const enter = async (username: string) => {
    await advance(page, arcadeApi, 'start', undefined, 'e2e-' + username);
    // A fresh page, not a new hash on the open one: that one may first go home over the changed login.
    await page.goto('about:blank');
    await page.goto('/#/play/escape');
    await resume(page);
  };
  const look = () => page.locator('.hs-mark[aria-label="현관문"]').evaluate(e => (e as HTMLElement).click());
  await enter('min');
  await expect(page.locator('#root')).toBeHidden();
  const before = reads.length;
  expect(before).toBeGreaterThan(0);
  for (let minute = 0; minute < 3; minute++) await page.clock.fastForward(61_000);
  await look();
  await expect(talk(page)).toBeVisible();
  await read(page);
  expect(reads.length).toBe(before);
  await button(page, '설정 및 나가기').tap();
  await button(page, '첫 화면으로').tap();
  await button(page, '아케이드로 돌아가기').tap();
  await expect(page.locator('.home')).toBeVisible();
  await expect.poll(() => reads.length).toBe(before + 1);

  // Another tab signs in as someone else while this one is on the map.
  await enter('min');
  await login(page, 'yeseo');
  await look();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.home')).toBeVisible();
  await expect(page.locator('.eg')).toHaveCount(0);
  expect((await (await page.request.get('/api/bootstrap')).json()).user.id).toBe('e2e-yeseo');
  await expect(page.locator('.home')).toContainText('yeseo님');

  // And a login that ended elsewhere leads to the door, not to a retry that cannot work.
  await login(page, 'min');
  await enter('min');
  await page.request.post('/api/auth/logout', { headers: { Origin: origin() } });
  await look();
  await expect(page.locator('input[name=username]')).toBeVisible();
  await expect(page.locator('.eg')).toHaveCount(0);
});
