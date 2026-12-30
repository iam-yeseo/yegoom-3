import { mkdir } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { subwaySlot } from '../../shared/balance';
import { subwayCourse, type SubwayRoute } from '../../shared/subway-engine';

// 초속 0cm: the lobby, the 3D play view with its brake handle, and a run from
// departure to the recorded stop.
test.use({ serviceWorkers: 'block' });
test.setTimeout(90_000);
const shell = (page: Page) => page.getByRole('region', { name: '초속 0cm' });
const notch = (page: Page, label: string) => page.locator('.subway-notch', { hasText: new RegExp(`^${label}$`) });
async function login(page: Page, ip: string) {
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': ip });
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: 'http://localhost:8788', 'CF-Connecting-IP': ip },
    data: { username: 'siwon', password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

async function expectPicture(panel: Locator, route: SubwayRoute) {
  const picture = panel.locator('.subway-hero .subway-picture img, .cover-picture img');
  await expect(picture).toHaveAttribute('src', `/subway/routes/${route.id}.webp`);
  await expect(picture).toBeVisible();
  await picture.evaluate((image: HTMLImageElement) => image.decode());
}

async function expectCabFrame(page: Page, area: '지상' | '지하', route: SubwayRoute) {
  const canvas = page.locator('.subway-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAccessibleName(new RegExp(`^${area} ${route.title}.*${route.station}역`));
  // Sample the track during the frame, before WebGL discards the drawing
  // buffer. Software WebGL can take several seconds for the first readback.
  // A working HUD over a blank canvas must not pass.
  await expect.poll(() => canvas.evaluate(async (element: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame);
    const gl = element.getContext('webgl2');
    if (!gl || gl.isContextLost()) return 0;
    const row = new Uint8Array(gl.drawingBufferWidth * 4);
    gl.readPixels(0, Math.floor(gl.drawingBufferHeight / 3), gl.drawingBufferWidth, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    return new Set(new Uint32Array(row.buffer)).size;
  }), { timeout: 15_000 }).toBeGreaterThan(3);
}

test('subway: preview all six routes across midnight without consuming or changing the current surface run', async ({ page }) => {
  const now = new Date('2026-10-30T22:20:00+09:00');
  const slot = subwaySlot(now.getTime());
  const current = subwayCourse(slot).route;
  await page.clock.setFixedTime(now);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/subway');
  const timetable = page.getByRole('region', { name: '구간 미리 보기' });
  const choices = timetable.getByRole('button');
  await expect(choices).toHaveCount(6);
  await expect(timetable.getByRole('button', { name: /역 지상 / })).toHaveCount(3);
  await expect(timetable.getByRole('button', { name: /역 지하 / })).toHaveCount(3);
  // Tomorrow's 02:00 and 03:00 repeat tonight's 22:00 and 23:00.
  const departures = [[0, '22시'], [1, '23시'], [2, '내일 00시'], [3, '내일 01시'], [6, '내일 04시'], [7, '내일 05시']] as const;
  for (const [index, [offset, when]] of departures.entries()) {
    const { route, speedKmh, distance } = subwayCourse(slot + offset);
    const choice = choices.nth(index);
    await expect(choice).toHaveAccessibleName(`${when} ${route.station}역 ${route.underground ? '지하' : '지상'} ${route.title} 미리 보기`);
    await choice.click();
    const dialog = page.getByRole('dialog', { name: `${when} 열차 미리 보기` });
    await expectPicture(dialog, route);
    await expect(dialog).toContainText(`${route.station}역`);
    await expect(dialog).toContainText(`${speedKmh}km/h`);
    await expect(dialog).toContainText(`${distance}m`);
    await dialog.getByRole('button', { name: '확인' }).click();
  }
  await expect.poll(() => choices.locator('img').evaluateAll(images => new Set(images
    .filter((image): image is HTMLImageElement => image instanceof HTMLImageElement && image.naturalWidth > 0)
    .map(image => image.currentSrc)).size)).toBe(6);
  await expectPicture(page.locator('.subway-run'), current);
  await page.getByRole('button', { name: /출발하기/ }).click();
  await expect(page.locator('.subway-banner')).toContainText('이번 역은');
  await expectCabFrame(page, '지상', current);
});

test('subway: the longest station name fits on narrow screens at the large font setting', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.addInitScript(() => localStorage.setItem('yegoom3:font-size', 'large'));
  await page.clock.setFixedTime(new Date('2026-10-30T11:20:00+09:00'));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/#/preview/play/subway');
  await page.getByRole('button', { name: /출발하기/ }).click();
  const name = page.locator('.subway-destination strong');
  await expect(name).toHaveText('을지로삼가요역');
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [568, 320]] as const) {
    await page.setViewportSize({ width, height });
    expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});

test('subway preview: the cab view and the brake handle fit any screen, and the handle answers buttons and the up and down arrow keys', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  // Start well inside the 09:00 slot so the preview always picks the same course.
  const now = new Date('2026-10-30T09:20:00+09:00');
  const current = subwayCourse(subwaySlot(now.getTime())).route;
  await page.clock.install({ time: now });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/games');
  const tile = page.locator('.home-tile', { hasText: '초속 0cm' });
  await expect(tile).toContainText('운행 가능');
  await expect(tile.locator('img')).toHaveAttribute('src', '/subway/tile.webp');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/subway$/);
  await expect(page.locator('.subway-run .fact-row')).toContainText('km/h');
  await expectPicture(page.locator('.subway-run'), current);
  await mkdir('docs/screenshots', { recursive: true });
  await page.screenshot({ path: 'docs/screenshots/subway-lobby-390.png', fullPage: true });
  await page.getByRole('button', { name: /출발하기/ }).click();
  await expect(shell(page)).toBeVisible();
  await expect(page.locator('.subway-banner')).toContainText('이번 역은');
  // The handle is locked until the roll-in ends, then starts in N.
  await expect(notch(page, 'N')).toBeEnabled({ timeout: 6000 });
  await expect(notch(page, 'N')).toHaveAttribute('aria-pressed', 'true');
  await expectCabFrame(page, '지하', current);
  // Hold the same live cab frame across rotations. Otherwise a slow GPU can
  // let the train pass the station and the result dialog cover the buttons.
  // 09:22 is past the test's 90s deadline but in the same slot. The controller
  // treats the single long frame as a stall, so no driving time is skipped.
  await page.clock.pauseAt(new Date(now.getTime() + 120_000));
  const controls = page.locator('.subway-controls');
  await expect(shell(page)).toHaveAttribute('data-tone', 'light');
  const appFont = await page.locator('html').evaluate(el => getComputedStyle(el).fontFamily);
  for (const element of [page.locator('.subway-destination strong'), controls.locator('.subway-gauge b').first(), notch(page, 'B3'), controls.locator('.primary-button')]) {
    await expect(element).toHaveCSS('font-family', appFont);
  }
  const desk = controls.locator('.subway-desk');
  await expect(desk).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.9)');
  if (await page.evaluate(() => CSS.supports('backdrop-filter', 'blur(6px)'))) {
    await expect(desk).toHaveCSS('backdrop-filter', 'blur(6px)');
  }
  // Only the desk's fill lets the tracks show through. Keep the readings and active controls solid.
  const opaque = controls.locator('.subway-desk, .subway-gauge, .subway-pressure, button:enabled');
  await expect(controls).toHaveCSS('opacity', '1');
  expect(await opaque.evaluateAll(nodes => nodes.every(node => getComputedStyle(node).opacity === '1'))).toBe(true);
  const canvas = page.locator('.subway-canvas');
  for (const [width, height] of [[320, 568], [390, 844], [390, 600], [568, 320], [844, 390], [1024, 640], [1280, 720], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    // Check both the canvas bounds and clipping by ancestors after rotation.
    await expect(canvas).toBeInViewport({ ratio: 1 });
    const bounds = (await shell(page).boundingBox())!;
    expect(await canvas.boundingBox()).toEqual(bounds);
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width / el.height))
      .toBeCloseTo(bounds.width / bounds.height, 2);
    await expect(controls).toBeInViewport({ ratio: 1 });
    if (width >= 1024) {
      expect(bounds).toEqual({ x: 0, y: 0, width, height });
      const sign = (await shell(page).locator('.play-top').boundingBox())!;
      const view = (await page.locator('.subway-view').boundingBox())!;
      const gauges = (await desk.boundingBox())!;
      const notches = (await controls.locator('.subway-notches').boundingBox())!;
      const steps = (await controls.locator('.subway-steps').boundingBox())!;
      for (const area of [sign, view, (await controls.boundingBox())!]) {
        expect(area.x + area.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 0);
      }
      expect(sign.y + sign.height).toBeLessThanOrEqual(view.y);
      expect(view.y + view.height).toBeLessThanOrEqual(Math.min(gauges.y, notches.y));
      expect(gauges.x + gauges.width).toBeLessThan(notches.x);
      expect(steps.y).toBeGreaterThan(notches.y + notches.height);
      expect(steps.x).toBe(notches.x);
      expect(steps.width).toBe(notches.width);
    }
    const blocked = await shell(page).locator('button:enabled').evaluateAll(buttons => buttons.filter(button => {
      const r = button.getBoundingClientRect();
      return !button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }).map(button => button.getAttribute('aria-label') || button.textContent));
    expect(blocked, `${width}×${height}`).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.resume();
  // Arrow keys: ↑ brakes one notch harder, ↓ eases one. Left and right do nothing.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(notch(page, 'B2')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(notch(page, 'B2')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(notch(page, 'B1')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(notch(page, 'N')).toHaveAttribute('aria-pressed', 'true');
  // Buttons: one step at a time, or straight to a notch.
  await page.getByRole('button', { name: '제동 한 단 강하게' }).dispatchEvent('pointerdown', { button: 0, isPrimary: true });
  await expect(notch(page, 'B1')).toHaveAttribute('aria-pressed', 'true');
  await notch(page, 'B4').dispatchEvent('pointerdown', { button: 0, isPrimary: true });
  await expect(notch(page, 'B4')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '제동 한 단 풀기' }).dispatchEvent('pointerdown', { button: 0, isPrimary: true });
  await expect(notch(page, 'B3')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'docs/screenshots/subway-play-390.png' });
  // The emergency brake (space bar) stops the train well short; the outside view and the result follow.
  await page.keyboard.press('Space');
  await expect(notch(page, 'EB')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.subway-verdict')).toContainText('정지위치', { timeout: 40_000 });
  const result = page.locator('.play-result-dialog');
  await expect(result).toContainText('+50G', { timeout: 10_000 });
  await expect(result).toContainText('기록했어요');
  await expect(result.locator('.play-result-art')).toHaveAttribute('src', '/subway/result-oops.webp');
  await expectPicture(result, current);
  await page.screenshot({ path: 'docs/screenshots/subway-result-390.png', animations: 'disabled' });
  await result.getByRole('button', { name: '확인' }).click();
  await expect(shell(page)).toHaveCount(0);
  await expect(page.locator('.subway-run')).toContainText('정지위치');
  await expect(page.locator('.bottom-bar .primary-button')).toContainText('다음 열차');
  await expect(page.locator('.bottom-bar .primary-button')).toBeDisabled();
  await expect(page.locator('.subway-icon')).toHaveAttribute('src', '/subway/result-oops.webp');
  await expect(page.getByRole('button', { name: /출발하기/ })).toHaveCount(0);
});

test('a subway run is recorded by the server once the train stands, pays gold only and credits the first-run achievement', async ({ page }) => {
  await login(page, '192.0.2.81');
  const before = (await (await page.request.get('/api/bootstrap')).json()).user;
  await page.goto('/#/play/subway');
  await page.getByRole('button', { name: /출발하기/ }).click();
  await expect(notch(page, 'N')).toBeEnabled({ timeout: 6000 });
  await notch(page, 'EB').dispatchEvent('pointerdown', { button: 0, isPrimary: true });
  const result = page.locator('.play-result-dialog');
  await expect(result).toContainText('기록했어요', { timeout: 50_000 });
  await expect(result).toContainText('+50G');
  await result.getByRole('button', { name: '확인' }).click();
  const state = await (await page.request.get('/api/subway')).json();
  expect(state).toMatchObject({ available: false, played: true, completed: true, kind: 'stop', gold: 50 });
  expect(state.errorCm).toBeLessThan(-300);
  expect(state.today).toEqual([expect.objectContaining({ username: 'siwon', kind: 'stop', gold: 50, errorCm: state.errorCm })]);
  const after = (await (await page.request.get('/api/bootstrap')).json()).user;
  expect(after.gold - before.gold).toBe(50);
  expect(after.weeklyScore).toBe(before.weeklyScore);
  const achievements = await (await page.request.get('/api/achievements')).json();
  expect(achievements.progress.map((row: { key: string }) => row.key)).toContain('subway_join');
});

test('a failed 3D renderer leaves the hour available for a retry', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-30T00:20:00Z'));
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      if (type === 'webgl2') return null;
      return Reflect.apply(getContext, this, [type, options]);
    } as typeof getContext;
  });
  await page.goto('/#/preview/play/subway');
  await page.getByRole('button', { name: /출발하기/ }).click();
  await expect(page.getByRole('alert')).toContainText('3D 화면');
  await expect(page.getByRole('button', { name: /출발하기/ })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole('button', { name: /출발하기/ })).toBeEnabled();
});
