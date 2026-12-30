import { expect, test, type Page } from '@playwright/test';
import { muteUntilTouched } from './phone-audio';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: true, viewport: { width: 390, height: 844 } });

/** Loops that are playing into a running context, by the length of their file. */
const tracks = (page: Page) => page.evaluate(() => (window as Window & { tracks?: () => { running: number; started: number; contexts: number } }).tracks!());
test.beforeEach(async ({ page }) => {
  await muteUntilTouched(page);
  // Christmas Eve, with every solo game open.
  await page.clock.setFixedTime(new Date('2026-12-24T03:20:00Z'));
  await page.addInitScript(() => {
    const loops = new Set<AudioBufferSourceNode>(), contexts = new Set<BaseAudioContext>();
    let started = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      contexts.add(this.context);
      // Longer than any effect: this is the music.
      if (!this.loop || this.buffer!.duration < 10) return;
      started++; loops.add(this);
      this.addEventListener('ended', () => loops.delete(this));
    };
    Object.assign(window, { tracks: () => ({ started, contexts: contexts.size, running: [...loops].filter(node => node.context.state === 'running').length }) });
  });
});

const games = [
  ['자유투', '/preview/play/freethrow'], ['승부차기', '/preview/play/penalty'], ['컬링', '/preview/play/curling'],
  ['산타 배달', '/preview/play/santa'], ['초속 0cm', '/preview/play/subway'], ['인형뽑기', '/preview/play/claw'],
  ['금고 털기', '/preview/play/vault'], ['야추다이스', '/preview/play/yacht'], ['야추 싱글', '/preview/play/yacht-single'], ['방탈출', '/preview/play/escape'],
  ['예기요', '/preview/play/snack'], ['마이룸', '/preview/myroom'],
] as const;

test('every game with music plays it as its page opens, one track at a time, and stops as it is left', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#/preview/games');
  await page.locator('.game-row').first().waitFor();
  // The tap that opens the first game is the only one these pages ever get.
  await page.getByRole('tab', { name: /게임/ }).or(page.getByRole('button', { name: '게임', exact: true })).first().tap();
  for (const [index, [name, path]] of games.entries()) {
    await page.evaluate(hash => { location.hash = hash; }, '#' + path);
    await expect.poll(() => tracks(page), name).toEqual({ started: index + 1, running: 1, contexts: 1 });
    await page.evaluate(() => { location.hash = '#/preview/games'; });
    await expect.poll(async () => (await tracks(page)).running, name).toBe(0);
  }
});

test('a game opened straight from its address starts the music with the first touch anywhere', async ({ page }) => {
  await page.goto('/#/preview/play/freethrow');
  await expect(page.locator('.set-lobby-card h2')).toBeVisible();
  await expect.poll(() => tracks(page)).toMatchObject({ started: 1, running: 0 });
  await page.locator('.set-lobby-card h2').tap();
  await expect.poll(async () => (await tracks(page)).running).toBe(1);
  // The switch on the page is the game's own: it stays off in the court and after a reload.
  await page.getByRole('button', { name: '소리 켜짐' }).tap();
  await expect.poll(async () => (await tracks(page)).running).toBe(0);
  await page.getByRole('button', { name: /^연습/ }).tap();
  await expect(page.getByRole('button', { name: '소리 켜기' })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await page.getByRole('button', { name: '소리 꺼짐' }).tap();
  await expect.poll(() => tracks(page)).toMatchObject({ started: 1, running: 1 });
  // One track goes on from the page into the court.
  await page.getByRole('button', { name: /^연습/ }).tap();
  await expect(page.getByRole('button', { name: '소리 끄기' })).toBeVisible();
  await page.waitForTimeout(700);
  expect(await tracks(page)).toMatchObject({ started: 1, running: 1 });
});

test('the Santa recap keeps its music switch after the lobby disappears', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-26T04:00:00Z'));
  await page.goto('/#/preview/play/santa');
  await expect(page.getByRole('article')).toBeVisible();
  await page.getByRole('article').tap();
  await expect.poll(async () => (await tracks(page)).running).toBe(1);
  await page.getByRole('button', { name: '소리 켜짐' }).tap();
  await expect.poll(async () => (await tracks(page)).running).toBe(0);
});

test('Santa starts silently when the lobby mute switch cannot be saved', async ({ page }) => {
  await page.addInitScript(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'yegoom3:santa:muted') throw new DOMException('quota', 'QuotaExceededError');
      setItem.call(this, key, value);
    };
    const files: string[] = [], fetch = window.fetch;
    window.fetch = (...args: Parameters<typeof fetch>) => {
      const clip = String(args[0]).match(/\/santa\/sfx\/(bells|hohoho)\.mp3$/);
      if (clip) files.push(clip[1]);
      return fetch(...args);
    };
    Object.assign(window, { departureSounds: files });
  });
  const sounds = () => page.evaluate(() => (window as Window & { departureSounds?: string[] }).departureSounds);
  await page.goto('/#/preview/play/santa');
  await page.getByRole('button', { name: '소리 켜짐' }).tap();
  await expect(page.getByRole('button', { name: '소리 꺼짐' })).toBeVisible();
  await page.getByRole('button', { name: /산타 출발/ }).tap();
  await expect(page.getByRole('progressbar', { name: '배달한 집' }).locator('.is-now')).toHaveCount(1);
  const unmute = page.getByRole('button', { name: '소리 켜기' });
  await expect(unmute).toHaveAttribute('aria-pressed', 'false');
  // No departure clip should even be requested until sound is enabled again.
  expect(await sounds()).toEqual([]);
  await unmute.tap();
  await expect.poll(sounds).toEqual(expect.arrayContaining(['bells', 'hohoho']));
});

test('a failed canvas setup releases its audio share when leaving each game', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    // Keep the context itself observable after the loop has stopped.
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) Object.assign(window, { audioState: () => this.context.state });
      start.apply(this, args);
    };
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      if (this.closest('.play-shell')) return null;
      return getContext.apply(this, args);
    } as typeof getContext;
  });
  const state = () => page.evaluate(() => (window as Window & { audioState?: () => string }).audioState?.());
  await page.goto('/#/preview/games');
  await page.locator('.game-row').first().waitFor();
  for (const game of ['freethrow', 'curling', 'penalty', 'santa', 'freethrow']) {
    await page.evaluate(game => { location.hash = '#/preview/play/' + game; }, game);
    await page.getByRole('button', { name: game === 'santa' ? /산타 출발/ : /^연습/ }).tap();
    await expect(page.locator('.play-shell [role=alert]')).toBeVisible();
    await expect.poll(state, game).toBe('running');
    await page.evaluate(() => { location.hash = '#/preview/games'; });
    await expect(page.locator('.play-shell')).toHaveCount(0);
    await expect.poll(state, game).toBe('suspended');
  }
});
