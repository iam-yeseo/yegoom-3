import { readdirSync, statSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const soundRow = (page: Page) => page.getByRole('button', { name: /^소리와 음악/ });
/** The switches live in the sheet behind the 소리와 음악 row. */
async function toggle(page: Page, name: '배경음악' | '효과음', on: boolean) {
  await soundRow(page).click();
  const sheet = page.getByRole('dialog', { name: '소리와 음악' });
  await expect(sheet.getByRole('switch', { name })).toBeChecked({ checked: !on });
  await sheet.getByRole('switch', { name }).click();
  await expect(sheet.getByRole('switch', { name })).toBeChecked({ checked: on });
  await sheet.getByRole('button', { name: '닫기' }).click();
  await expect(sheet).toHaveCount(0);
}
const cell = (page: Page, label: string) => page.locator('.yacht-cell').filter({ hasText: label });
const confirm = (page: Page) => page.locator('.yacht-confirm .primary-button');
const roll = (page: Page) => page.locator('.yacht-roll');
// Keep the separate yacht fanfare out of checks for ordinary rolls.
const ordinaryRolls = () => { let die = 0; Math.random = () => (die++ % 6) / 6; };
// The roll and fanfare are only 50 ms apart. Decoders trim MP3 padding differently.
// Identify the encoded buffers before decoding, then observe which ones actually start.
const clips = readdirSync('public/yacht/audio').filter(file => file.endsWith('.mp3'));
const names = Object.fromEntries(clips.map(file => [statSync('public/yacht/audio/' + file).size, file.slice(0, -4)]));
type Playback = { effects: string[]; tracks: string[]; running: number };
const playback = (page: Page) => page.evaluate(() =>
  (window as Window & { yachtAudio?: () => Playback }).yachtAudio!());
const ready = (page: Page, name: string) => page.evaluate(name =>
  (window as Window & { yachtDecoded?: Set<string> }).yachtDecoded!.has(name), name);

test.beforeEach(async ({ page }) => {
  expect(Object.keys(names)).toHaveLength(clips.length);
  await page.addInitScript(names => {
    const decoded = new WeakMap<AudioBuffer, string>(), loops = new Set<AudioBufferSourceNode>();
    const yachtDecoded = new Set<string>();
    const effects: string[] = [], tracks: string[] = [];
    const { decodeAudioData } = BaseAudioContext.prototype;
    BaseAudioContext.prototype.decodeAudioData = function (data, done, failed) {
      const name = names[data.byteLength];
      return decodeAudioData.call(this, data, buffer => {
        if (name) { decoded.set(buffer, name); yachtDecoded.add(name); }
        done?.(buffer);
      }, failed);
    };
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (!this.buffer?.getChannelData(0).some(sample => sample !== 0)) return;
      const name = decoded.get(this.buffer);
      if (!name) return;
      (this.loop ? tracks : effects).push(name);
      if (!this.loop) return;
      loops.add(this);
      this.addEventListener('ended', () => loops.delete(this));
    };
    Object.assign(window, { yachtDecoded, yachtAudio: () => ({
      effects, tracks, running: [...loops].filter(node => node.context.state === 'running').length,
    }) });
  }, names);
});

test('야추다이스 plays the together track and the cues for rolls, holds, scores, turns and the end', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(ordinaryRolls);
  await page.clock.install();
  await page.goto('/#/preview/games');
  await page.locator('.game-row', { hasText: '야추다이스' }).click();
  await expect(button(page, '게임 시작하기')).toBeVisible();
  // Opened by a tap on its row: the music needs no other.
  await expect.poll(() => playback(page)).toEqual({ effects: [], tracks: ['music'], running: 1 });
  await button(page, '게임 시작하기').click();
  await roll(page).click();
  await page.locator('.yacht-die').first().click();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['roll', 'hold']);
  await cell(page, '초이스').click();
  await confirm(page).click();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['roll', 'hold', 'score']);
  // Taking over is my own move; the turn cue is for a turn that comes back to me.
  await page.getByRole('button', { name: 'min님 대신 플레이' }).click();
  await roll(page).click();
  await page.locator('.yacht-cell.is-open').filter({ hasText: '+0' }).first().click();
  await expect(confirm(page)).toContainText(' 0점 기록');
  await confirm(page).click();
  await page.clock.fastForward(5000);
  await expect(roll(page)).toBeEnabled();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['roll', 'hold', 'score', 'roll', 'zero', 'turn']);
  for (let round = 2; round <= 12; round++) {
    await roll(page).click();
    await page.locator('.yacht-cell:enabled').first().click();
    await confirm(page).click();
    await page.clock.fastForward(5000);
  }
  await expect(page.locator('.yacht-results li')).toHaveCount(3);
  await expect.poll(async () => (await playback(page)).effects.at(-1)).toBe('end');
  expect((await playback(page)).tracks).toEqual(['music']);
  await button(page, '뒤로 가기').click();
  await expect.poll(async () => (await playback(page)).running).toBe(0);
});

test('야추다이스 싱글 rolls on start over its own track and remembers each switch', async ({ page }) => {
  await page.addInitScript(ordinaryRolls);
  await page.goto('/#/preview/play/yacht-single');
  await toggle(page, '효과음', false);
  await page.reload();
  await expect(soundRow(page)).toContainText('음악만 켜짐');
  await button(page, '게임 시작하기').click();
  await expect(page.locator('.yacht-die:enabled')).toHaveCount(5);
  await expect.poll(() => playback(page)).toEqual({ effects: [], tracks: ['single'], running: 1 });
  await toggle(page, '배경음악', false);
  await expect.poll(async () => (await playback(page)).running).toBe(0);
  await toggle(page, '효과음', true);
  await expect.poll(async () => (await playback(page)).effects).toEqual(['hold']);
  await page.locator('.yacht-die').first().click();
  await roll(page).click();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['hold', 'hold', 'roll']);
  await page.reload();
  await expect(soundRow(page)).toContainText('효과음만 켜짐');
  // The preview game starts over on reload; its first roll comes with the start.
  await button(page, '게임 시작하기').click();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['roll']);
  expect((await playback(page)).tracks).toEqual([]);
});

test('야추다이스 still rolls and scores when all audio fails', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let blocked = 0;
  await page.route('**/yacht/audio/*.mp3', request => { blocked++; return request.abort(); });
  await page.goto('/#/preview/play/yacht-single');
  await button(page, '게임 시작하기').click();
  await page.locator('.yacht-cell:enabled').first().click();
  await confirm(page).click();
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(1);
  expect(blocked).toBeGreaterThan(0);
  expect(await playback(page)).toEqual({ effects: [], tracks: [], running: 0 });
  expect(errors).toEqual([]);
});

test('a yacht on the first solo roll plays the fanfare once per start and restart', async ({ page }) => {
  await page.goto('/#/preview/play/yacht-single');
  await expect.poll(async () => (await playback(page)).tracks).toEqual(['single']);
  await expect.poll(() => ready(page, 'roll')).toBe(true);
  await page.evaluate(() => { Math.random = () => .98; });
  await button(page, '게임 시작하기').click();
  await expect(page.locator('.yacht-tray h2')).toHaveText('야추!');
  await expect.poll(async () => (await playback(page)).effects).toEqual(['roll', 'yacht']);
  await button(page, '처음부터 다시 하기').click();
  await button(page, '다시 하기').click();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['roll', 'yacht', 'roll', 'yacht']);
  // Returning to that same board must not celebrate an old roll.
  await page.evaluate(() => { location.hash = '#/preview/games'; });
  await page.locator('.game-row').first().waitFor();
  await page.evaluate(() => { location.hash = '#/preview/play/yacht-single'; });
  await expect(page.locator('.yacht-tray h2')).toHaveText('야추!');
  await expect.poll(async () => (await playback(page)).tracks).toEqual(['single', 'single']);
  expect((await playback(page)).effects).toEqual(['roll', 'yacht', 'roll', 'yacht']);
});

test('a solo roll recovered after its yacht fanfare stays silent until the next roll', async ({ page }) => {
  await page.route('**/yacht/audio/roll.mp3', route => route.abort(), { times: 1 });
  const failed = page.waitForEvent('requestfailed', req => req.url().endsWith('/roll.mp3'));
  await page.goto('/#/preview/play/yacht-single');
  await failed;
  await expect.poll(() => ready(page, 'yacht')).toBe(true);
  let retry: Route | undefined;
  await page.route('**/yacht/audio/roll.mp3', route => { retry = route; }, { times: 1 });
  // Keep the retry within the 600 ms cutoff, even on a slow test runner.
  await page.evaluate(() => {
    Math.random = () => .98;
    const now = performance.now();
    performance.now = () => now;
  });
  await button(page, '게임 시작하기').click();
  await expect(page.locator('.yacht-tray h2')).toHaveText('야추!');
  await expect.poll(async () => (await playback(page)).effects).toEqual(['yacht']);
  await expect.poll(() => !!retry).toBe(true);
  await page.evaluate(() => {
    const later = performance.now() + 250;
    performance.now = () => later;
  });
  await page.evaluate(ordinaryRolls);
  await retry!.fallback();
  await expect.poll(() => ready(page, 'roll')).toBe(true);
  expect((await playback(page)).effects).toEqual(['yacht']);
  await roll(page).click();
  await expect.poll(async () => (await playback(page)).effects).toEqual(['yacht', 'roll']);
});

test('a solo roll retries the roll clip and music after a failed preload', async ({ page }) => {
  await page.addInitScript(ordinaryRolls);
  await page.route('**/yacht/audio/roll.mp3', route => route.abort(), { times: 1 });
  await page.route('**/yacht/audio/single.mp3', route => route.abort(), { times: 1 });
  const failed = ['roll', 'single'].map(name => page.waitForEvent('requestfailed', req => req.url().endsWith('/' + name + '.mp3')));
  await page.goto('/#/preview/play/yacht-single');
  await Promise.all(failed);
  const recovered = page.waitForResponse(response => response.url().endsWith('/roll.mp3') && response.ok());
  await button(page, '게임 시작하기').click();
  await recovered;
  await expect.poll(() => ready(page, 'roll')).toBe(true);
  await expect.poll(async () => (await playback(page)).tracks).toEqual(['single']);
  // A clip that took over 600 ms must not play late. The next roll plays from cache.
  const rolls = async () => (await playback(page)).effects.filter(cue => cue === 'roll').length;
  const before = await rolls();
  await roll(page).click();
  await expect.poll(rolls).toBe(before + 1);
});
