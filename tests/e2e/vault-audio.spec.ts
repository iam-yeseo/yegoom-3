import { expect, test, type Page } from '@playwright/test';
import { muteUntilTouched } from './phone-audio';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
const route = '/#/preview/play/vault';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
type Playback = { tracks: number; running: number; effects: number };
const playback = (page: Page) => page.evaluate(() => (window as Window & { vaultPlayback?: () => Playback }).vaultPlayback!());

test.beforeEach(async ({ page }) => {
  await muteUntilTouched(page);
  await page.clock.setFixedTime(new Date('2026-12-14T02:15:22Z'));
  // Observe actual decoded buffers. A request or a changed icon alone cannot
  // tell us that the loop started, stopped, or was accidentally started twice.
  await page.addInitScript(() => {
    const loops = new Set<AudioBufferSourceNode>();
    let tracks = 0, effects = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (!this.buffer?.getChannelData(0).some(sample => sample !== 0)) return;
      if (!this.loop) { effects++; return; }
      tracks++;
      loops.add(this);
      this.addEventListener('ended', () => loops.delete(this));
    };
    Object.assign(window, { vaultPlayback: (): Playback => ({
      tracks, effects, running: [...loops].filter(node => node.context.state === 'running').length,
    }) });
  });
});

/** Turns one channel on or off in the 소리와 음악 sheet. */
async function toggle(page: Page, channel: '배경음악' | '효과음', on: boolean) {
  await page.getByRole('button', { name: /^소리와 음악/ }).click();
  const setting = page.getByRole('switch', { name: channel });
  await expect(setting).toHaveAttribute('aria-checked', String(!on));
  await setting.click();
  await expect(setting).toHaveAttribute('aria-checked', String(on));
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function confirm(page: Page) {
  await button(page, '100G 챙기기').click();
  await button(page, '확정하기').click();
  await expect(page.locator('.vault-sealed')).toContainText('100G');
}
async function settle(page: Page) {
  await button(page, '미리보기 · 지금 마감하기').click();
  await expect(page.locator('.vault-entries .is-mine')).toContainText('획득 100G');
}

test('금고 털기 has its loop ready as it opens, lets the first touch start it, plays the choice, seal and result, and stops on exit', async ({ page }) => {
  await page.goto(route);
  // Opened from its address: the browser holds the music back until the page is touched.
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 0, effects: 0 });
  await button(page, '+100').click();
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 1, effects: 1 });
  await confirm(page);
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 1, effects: 2 });
  await settle(page);
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 1, effects: 3 });
  await button(page, '확인').click();
  await button(page, '뒤로 가기').click();
  await expect.poll(() => playback(page)).toMatchObject({ tracks: 1, running: 0 });
});

test('금고 털기 remembers music and effects independently and respects each setting on reload', async ({ page }) => {
  await page.goto(route);
  await toggle(page, '효과음', false);
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 1, effects: 0 });
  await page.reload();
  await expect(page.getByRole('button', { name: /^소리와 음악/ })).toContainText('음악만');
  await button(page, '+100').click();
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 1, effects: 0 });
  await toggle(page, '배경음악', false);
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 0, effects: 0 });
  await toggle(page, '효과음', true);
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 0, effects: 1 });
  await page.reload();
  await expect(page.getByRole('button', { name: /^소리와 음악/ })).toContainText('효과음만');
  await button(page, '+100').click();
  await expect.poll(() => playback(page)).toEqual({ tracks: 0, running: 0, effects: 1 });
  await toggle(page, '배경음악', true);
  await expect.poll(() => playback(page)).toEqual({ tracks: 1, running: 1, effects: 1 });
  // The coin is already decoded. Muting must still silence it on this visit.
  await toggle(page, '효과음', false);
  await button(page, '+100').click();
  await button(page, '200G 챙기기').click();
  await button(page, '확정하기').click();
  await expect(page.locator('.vault-sealed')).toContainText('200G');
  expect(await playback(page)).toEqual({ tracks: 1, running: 1, effects: 1 });
});

test('금고 털기 reveals each choice and plays only the verdict when the animation is skipped', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(route);
  await button(page, '냄새만 맡기').click();
  await expect.poll(() => playback(page)).toMatchObject({ effects: 1 });
  await button(page, '0G 챙기기').click();
  await button(page, '확정하기').click();
  await expect.poll(() => playback(page)).toMatchObject({ effects: 2 });
  await button(page, '미리보기 · 지금 마감하기').click();
  await expect(page.locator('.vault-secret')).toHaveCount(3);
  await expect(button(page, '확인')).toBeVisible();
  // Two dial clicks and a single result cue on the last reveal.
  await expect.poll(() => playback(page)).toMatchObject({ tracks: 1, effects: 5 });
  await button(page, '확인').click();
  await page.locator('.vault-case').nth(1).click();
  await button(page, '건너뛰기').click();
  // The first report may still be fading out, and a closing dialog is no longer one to a reader.
  await expect(page.getByRole('dialog', { name: '금고 털기 사건 보고서' })).toContainText('누가 1G 가져갔어?');
  await expect.poll(() => playback(page)).toMatchObject({ tracks: 1, effects: 6 });
});

test('금고 털기 still accepts and settles an entry when all audio fails', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let blocked = 0;
  await page.route('**/vault/audio/*.mp3', request => { blocked++; return request.abort(); });
  await page.goto(route);
  await button(page, '+100').click();
  await confirm(page);
  await settle(page);
  expect(blocked).toBeGreaterThan(0);
  expect(await playback(page)).toEqual({ tracks: 0, running: 0, effects: 0 });
  expect(errors).toEqual([]);
});

test('the vault music can still be muted if the first lookup fails', async ({ page, baseURL }) => {
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL!).origin, 'CF-Connecting-IP': '192.0.2.179' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  await page.route('**/api/vault', route => route.abort());
  await page.goto('/#/play/vault');
  await page.locator('.vault-error p').click();
  await expect.poll(async () => (await playback(page)).running).toBe(1);
  await toggle(page, '배경음악', false);
  await expect.poll(async () => (await playback(page)).running).toBe(0);
});

test('the vault retries a coin sound that failed to preload', async ({ page }) => {
  await page.route('**/vault/audio/coin.mp3', route => route.abort(), { times: 1 });
  const failed = page.waitForEvent('requestfailed', req => req.url().endsWith('/coin.mp3'));
  await page.goto(route);
  await failed;
  await button(page, '+100').click();
  await expect.poll(async () => (await playback(page)).effects).toBe(1);
});
