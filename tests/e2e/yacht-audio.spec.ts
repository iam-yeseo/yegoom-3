import { expect, test, type Page } from '@playwright/test';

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
// Encoded lengths of public/yacht/audio. Decoders may add a few milliseconds,
// so each started buffer is matched to the nearest one.
const lengths = { roll: 1.38, hold: .24, score: .55, zero: .78, bonus: .99, yacht: 1.44, turn: .63, end: 2.3, music: 33.65, single: 31.84 };
type Playback = { effects: string[]; tracks: string[]; running: number };
const playback = (page: Page) => page.evaluate(lengths => {
  const { starts, loops } = (window as Window & { yachtAudio?: { starts: [number, boolean][]; loops: Set<AudioBufferSourceNode> } }).yachtAudio!;
  const name = (duration: number) => Object.entries(lengths).sort(([, a], [, b]) => Math.abs(a - duration) - Math.abs(b - duration))[0]![0];
  return {
    effects: starts.filter(([, loop]) => !loop).map(([duration]) => name(duration)),
    tracks: starts.filter(([, loop]) => loop).map(([duration]) => name(duration)),
    running: [...loops].filter(node => node.context.state === 'running').length,
  } satisfies Playback;
}, lengths);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const starts: [number, boolean][] = [], loops = new Set<AudioBufferSourceNode>();
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (!this.buffer?.getChannelData(0).some(sample => sample !== 0)) return;
      starts.push([this.buffer.duration, this.loop]);
      if (!this.loop) return;
      loops.add(this);
      this.addEventListener('ended', () => loops.delete(this));
    };
    Object.assign(window, { yachtAudio: { starts, loops } });
  });
});

test('야추다이스 plays the together track and the cues for rolls, holds, scores, turns and the end', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install();
  await page.goto('/#/preview/games');
  await page.locator('.game-row', { hasText: '야추다이스' }).click();
  await expect(button(page, '게임 시작하기')).toBeVisible();
  expect(await playback(page)).toEqual({ effects: [], tracks: [], running: 0 });
  await button(page, '게임 시작하기').click();
  await expect.poll(() => playback(page)).toEqual({ effects: [], tracks: ['music'], running: 1 });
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
