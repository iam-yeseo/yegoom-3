import { expect, test, type Page } from '@playwright/test';
import { episodes, type Episode, type EscapeState } from '../../shared/escape';
import { machineFor, scenes, type Site } from '../../shared/season';
import type { Kind } from '../../shared/machines';
import { demos } from '../../worker/demos';
import { walker } from './escape-travel';

// What a phone player holds: battery while standing still, a screen on its side, and stray fingers.
test.use({ serviceWorkers: 'block', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const origin = () => new URL(test.info().project.use.baseURL!).origin;

async function visit(page: Page) {
  await page.goto('/escape/');
  // By now the page has its guest number: a request beside it would be given another.
  await expect(button(page, '게임 시작')).toBeEnabled();
}
/** Play up to a place with regular moves, then stand in front of it. */
async function reach(page: Page, episode: Episode, find: (site: Site) => boolean, account?: string) {
  const url = '/api/escape/' + (account ? 'arcade' : 'public') + '?episode=' + episode;
  let { run } = await (await page.request.get(url)).json() as EscapeState;
  const send = async (action: object) => {
    const response = await page.request.post(url, {
      headers: { Origin: origin(), ...(account ? { 'X-Expected-User-Id': account } : {}) },
      data: { ...action, id: run?.id ?? null, revision: run?.revision ?? 0 },
    });
    expect(response.status()).toBe(200);
    run = (await response.json() as EscapeState).run;
  };
  await send({ type: 'start', season: 1, ...(account ? {} : { name: '한손' }) });
  for (const site of scenes[episode]) {
    if (find(site)) {
      await page.evaluate(([owner, episode, id, { room, x, y }]) => {
        const suffix = episode === 1 ? '' : '.' + episode;
        localStorage.setItem('escape.last.' + owner, String(episode));
        sessionStorage.setItem('escape.room' + suffix, id + ':' + room);
        sessionStorage.setItem('escape.position' + suffix, JSON.stringify({ id, room, x: Math.min(82, Math.max(18, x)), y: y < 32 ? 43 : Math.min(93, y + (y < 65 ? 9 : 0)) }));
      }, [account ?? 'guest', episode, run!.id, site] as const);
      await page.reload();
      await button(page, '이어하기').tap();
      await expect(page.locator('.eg-courier')).toBeVisible();
      await expect(page.locator('.eg-loading')).toHaveCount(0);
      return site;
    }
    const device = machineFor(episode, run!.workshop!, site);
    await send({ type: 'operate', station: site.id, moves: device ? demos[device.kind + episode][device.v] : [] });
  }
  throw new Error('no such place in episode ' + episode);
}
async function openDevice(page: Page, episode: Episode, kind: Kind) {
  const site = await reach(page, episode, site => site.kind === kind);
  await button(page, site.label).tap();
  await expect(page.locator('.ws-machine')).toBeVisible();
  // The sheet grows into place; a finger needs the final positions.
  await page.locator('.eg-modal').evaluate(sheet => Promise.all(sheet.getAnimations().map(a => a.finished)));
}
type Finger = { x: number; y: number; id: number };
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  // Chromium lifts the listed fingers; an empty list lifts all that are left.
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
}
/** The moves made so far on the device that is open. */
const moves = (page: Page, episode: Episode) => page.evaluate(prefix => {
  const key = Object.keys(sessionStorage).find(key => key.startsWith(prefix));
  return key ? JSON.parse(sessionStorage[key]).moves as number[] : [];
}, 'escape.machine.' + episode + '.');

test('the room draws little on a phone, and nothing at all behind an open sheet', async ({ page }) => {
  await visit(page);
  // Late in episode 7 the clouds are out.
  await reach(page, 7, site => site === scenes[7].at(-1));
  await expect(page.locator('.eg-weather.clouds b:visible')).toHaveCount(9);
  expect(new Set(await page.locator('.eg-weather :is(i, b)').evaluateAll(all => all.map(i => getComputedStyle(i).filter)))).toEqual(new Set(['none']));
  const motions = () => page.locator('.eg-scene').evaluate(scene => scene.getAnimations({ subtree: true })
    .filter(a => a.effect!.getComputedTiming().iterations === Infinity)
    .map(a => ({ state: a.playState, moves: (a.effect as KeyframeEffect).getKeyframes().flatMap(k => Object.keys(k)) })));
  const running = await motions();
  // Three groups of clouds, and the light on each thing not looked at yet.
  expect(running.length).toBeGreaterThan(3);
  expect(running.length).toBeLessThan(9);
  expect(new Set(running.map(a => a.state))).toEqual(new Set(['running']));
  // Anything else would lay out or paint the room on every frame.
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

  for (const name of ['가방', '설정 및 나가기']) {
    await button(page, name).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(new Set((await motions()).map(a => a.state)), name).toEqual(new Set(['paused']));
    await button(page, '닫기').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(new Set((await motions()).map(a => a.state)), name).toEqual(new Set(['running']));
  }
});

test('every device on its side shows its answer button without scrolling', async ({ page }) => {
  test.setTimeout(150_000);
  await visit(page);
  const seen = new Set<Kind>();
  for (const episode of episodes) for (const { kind } of scenes[episode]) {
    if (kind === 'note' || kind === 'door' || seen.has(kind)) continue;
    seen.add(kind);
    await page.setViewportSize({ width: 740, height: 360 });
    await openDevice(page, episode, kind);
    for (const [width, height] of [[740, 360], [568, 320]] as const) {
      await page.setViewportSize({ width, height });
      const submit = page.locator('.ws-machine .primary-button');
      await expect(submit, `${kind} at ${width}`).toBeInViewport({ ratio: 1 });
      const cut = await page.locator('.eg-modal').evaluate(sheet => {
        const box = sheet.getBoundingClientRect();
        return { below: sheet.querySelector('.ws-machine .primary-button')!.getBoundingClientRect().bottom > box.bottom,
          beside: [...sheet.querySelectorAll('.ws-machine *')].some(node => { const r = node.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1); }) };
      });
      expect(cut, `${kind} at ${width}`).toEqual({ below: false, beside: false });
    }
  }
  expect(seen.size).toBe(22);

  // With a hint open the sheet is longer: it scrolls from a plain button too, and the answer stays in reach.
  await page.setViewportSize({ width: 568, height: 320 });
  await openDevice(page, 7, 'wind');
  await button(page, '장치 힌트').tap();
  const sheet = page.locator('.eg-modal');
  await sheet.evaluate(node => { node.scrollTop = 0; });
  const arrow = (await button(page, '아래').boundingBox())!;
  const touch = await fingers(page), x = arrow.x + arrow.width / 2, y = arrow.y + arrow.height / 2;
  await touch('touchStart', [{ x, y, id: 1 }]);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', [{ x, y: y - 10 * i, id: 1 }]);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd', []);
  await expect.poll(() => sheet.evaluate(node => node.scrollTop)).toBeGreaterThan(20);
  await expect(page.locator('.ws-machine .primary-button')).toBeInViewport({ ratio: 1 });
  expect(await moves(page, 7)).toEqual([]);
});

test('a device follows the first finger only', async ({ page }) => {
  await visit(page);
  const touch = await fingers(page);
  const middle = async (locator: ReturnType<Page['locator']>, id: number, dx = 0) => {
    const box = (await locator.boundingBox())!;
    return { x: box.x + box.width / 2 + dx, y: box.y + box.height / 2, id };
  };
  await openDevice(page, 1, 'pump');
  const pump = page.locator('.ws-hold'), lit = page.locator('.ws-meter .on');
  const a = await middle(pump, 1, -40), b = await middle(pump, 2, 40);
  await touch('touchStart', [a]);
  await expect(lit.nth(1)).toBeVisible();
  // The second finger comes and goes; the first one is still pumping.
  await touch('touchStart', [a, b]);
  await touch('touchEnd', [b]);
  expect(await moves(page, 1)).toEqual([]);
  await expect(lit.nth(3)).toBeVisible();
  // Now the first leaves while another stays behind.
  await touch('touchStart', [a, b]);
  await touch('touchEnd', [a]);
  await expect.poll(async () => (await moves(page, 1)).length).toBe(1);
  const [pressure] = (await moves(page, 1));
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  expect(await moves(page, 1)).toEqual([pressure]);
  await expect(lit).toHaveCount(pressure!);

  // A thumb resting beside the device is not a finger on it.
  await openDevice(page, 1, 'path');
  const thumb = { x: 6, y: 830, id: 1 };
  const start = page.locator('.ws-grid .tip');
  const cell = Number(await start.getAttribute('data-cell'));
  const size = Math.sqrt(await page.locator('.ws-grid > :not(svg)').count());
  const next = await page.locator('[data-cell]:not(.wall):not(.lit)').evaluateAll((cells, [cell, size]) => cells
    .map(node => Number((node as HTMLElement).dataset.cell)).find(i => Math.abs(i - cell!) === size! || (Math.abs(i - cell!) === 1 && Math.floor(i / size!) === Math.floor(cell! / size!)))!, [cell, size]);
  await touch('touchStart', [thumb]);
  const from = await middle(start, 2), to = await middle(page.locator(`[data-cell="${next}"]`), 2);
  await touch('touchStart', [thumb, from]);
  await touch('touchMove', [thumb, { ...to, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }]);
  await touch('touchMove', [thumb, to]);
  await touch('touchEnd', []);
  await expect(page.locator(`[data-cell="${next}"]`)).toHaveClass(/lit/);

  // Two sliders: the one under the second finger neither moves nor shows a value that was not played.
  await openDevice(page, 3, 'radio');
  const dials = page.locator('.ws-range input');
  const one = await middle(dials.nth(0), 1), two = await middle(dials.nth(1), 2);
  await touch('touchStart', [one]);
  await touch('touchMove', [{ ...one, x: one.x + 20 }]);
  await touch('touchStart', [{ ...one, x: one.x + 20 }, two]);
  await touch('touchMove', [{ ...one, x: one.x + 20 }, { ...two, x: two.x + 40 }]);
  await touch('touchEnd', [two]);
  await expect(dials.nth(1)).toHaveValue('0');
  await touch('touchEnd', []);
  await expect.poll(async () => (await moves(page, 3)).length).toBe(1);
  await expect(dials.nth(0)).toHaveValue(String((await moves(page, 3))[0]));
  await expect(dials.nth(1)).toHaveValue('0');
});

test('a second finger on the joystick does not stop the walk', async ({ page }) => {
  await visit(page);
  await reach(page, 1, site => site === scenes[1][0]);
  const touch = await fingers(page);
  const stick = (await page.locator('.eg-stick').boundingBox())!;
  const x = stick.x + stick.width / 2, y = stick.y + stick.height / 2;
  const x0 = async () => (await walker(page)).x;
  const start = await x0();
  const sign = start < 50 ? 1 : -1;
  const a = { x: x + sign * 40, y, id: 1 }, b = { x, y: y + 20, id: 2 };
  await touch('touchStart', [{ ...a, x }]);
  await touch('touchMove', [a]);
  await touch('touchStart', [a, b]);
  await touch('touchEnd', [b]);
  const before = await x0();
  await expect.poll(async () => (await x0() - before) * sign).toBeGreaterThan(6);
  await touch('touchEnd', []);
  await page.waitForTimeout(100);
  const stopped = await x0();
  await page.waitForTimeout(300);
  expect(await x0()).toBe(stopped);
});

test('walking moves finished layers only, and the walker keeps its place when the phone turns', async ({ page }) => {
  await visit(page);
  await reach(page, 7, site => site === scenes[7].at(-1));
  const touch = await fingers(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'LayoutCount')!.value;
  const states = (selector: string) => page.locator(selector).evaluateAll(all =>
    [...new Set(all.flatMap(node => node.getAnimations({ subtree: true }).map(a => a.playState)))]);
  const stick = (await page.locator('.eg-stick').boundingBox())!;
  const x = stick.x + stick.width / 2, y = stick.y + stick.height / 2;
  const from = await walker(page), count = await layouts();
  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchMove', [{ x, y: y + 40, id: 1 }]);
  await expect.poll(async () => (await walker(page)).y - from.y).toBeGreaterThan(20);
  // Laying out the room on every frame would take one for each of the 25 frames or more.
  expect(await layouts() - count).toBeLessThan(15);
  // The lights wait for the walk to end. The weather does not.
  expect(await states('.eg-spot')).toEqual(['paused']);
  expect(await states('.eg-weather')).toEqual(['running']);
  await touch('touchEnd', []);
  await expect.poll(() => states('.eg-spot')).toEqual(['running']);

  const there = await walker(page);
  await page.setViewportSize({ width: 740, height: 360 });
  await expect.poll(async () => {
    const now = await walker(page);
    return Math.hypot(now.x - there.x, now.y - there.y);
  }).toBeLessThan(.5);
});

async function login(page: Page, username: string) {
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: origin(), 'CF-Connecting-IP': '192.0.2.62' },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

test('the app rests during a run, catches up on the way out, and follows a changed login', async ({ page }) => {
  await login(page, 'yeseo');
  await page.clock.install({ time: new Date('2026-10-30T00:00:00Z') });
  const reads: string[] = [];
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/bootstrap')) reads.push(pathname);
  });
  await page.goto('/#/play/escape');
  await expect(page.locator('.eg-actions .primary-button')).toBeEnabled();
  const [note] = scenes[1];
  await reach(page, 1, site => site === note, 'e2e-yeseo');
  await expect(page.locator('#root')).toBeHidden();
  const before = reads.length;
  expect(before).toBeGreaterThan(0);
  for (let minute = 0; minute < 3; minute++) await page.clock.fastForward(61_000);
  await button(page, note!.label).tap();
  await expect(page.locator('.eg-saved')).toBeVisible();
  await button(page, '닫기').tap();
  expect(reads.length).toBe(before);
  await button(page, '설정 및 나가기').tap();
  await button(page, '첫 화면으로').tap();
  await button(page, '아케이드로 돌아가기').tap();
  await expect(page.locator('.home')).toBeVisible();
  await expect.poll(() => reads.length).toBe(before + 1);

  // Another tab signs in as someone else while this one is in the room.
  await page.goto('/#/play/escape');
  await reach(page, 1, site => site === note, 'e2e-yeseo');
  await login(page, 'min');
  await button(page, note!.label).tap();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.home')).toBeVisible();
  await expect(page.locator('.eg')).toHaveCount(0);
  expect((await (await page.request.get('/api/bootstrap')).json()).user.id).toBe('e2e-min');
  await expect(page.locator('.home')).toContainText('min님');

  // And a login that ended elsewhere leads to the door, not to a retry that cannot work.
  await login(page, 'yeseo');
  await page.reload();
  await page.goto('/#/play/escape');
  await reach(page, 1, site => site === note, 'e2e-yeseo');
  await page.request.post('/api/auth/logout', { headers: { Origin: origin() } });
  await button(page, note!.label).tap();
  await expect(page.locator('input[name=username]')).toBeVisible();
  await expect(page.locator('.eg')).toHaveCount(0);
});
