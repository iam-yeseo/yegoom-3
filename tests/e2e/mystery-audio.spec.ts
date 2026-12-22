import { expect, test, type Locator, type Page } from '@playwright/test';
import { EPISODE_IDS } from '../../shared/mystery/types';
import { recordKey } from '../../src/mystery/local-client';
import { close, dialog, face, startRun, target } from './mystery-steps';

test.use({ serviceWorkers: 'block' });
const route = '/#/preview/play/mystery';

type Playback = { tracks: number[]; running: number; stopped: number; effects: number };
const playback = (page: Page) => page.evaluate(() => (window as Window & { mysteryPlayback?: () => Playback }).mysteryPlayback!());

// Observe the real decoder and Web Audio graph. A download or a changed button
// alone does not establish that the corresponding music actually started.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const loops: AudioBufferSourceNode[] = [], tracks: number[] = [];
    const stopped = new Set<AudioBufferSourceNode>(), ended = new Set<AudioBufferSourceNode>();
    let effects = 0;
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (!this.buffer) return;
      if (!this.loop) { effects++; return; }
      // Compare a sparse sample of decoded PCM so copying one MP3 to three
      // different URLs cannot pass. No particular song length is assumed.
      const samples = this.buffer.getChannelData(0);
      let hash = 0;
      for (let i = 0; i < samples.length; i += Math.max(1, Math.floor(samples.length / 4096))) {
        hash = Math.imul(hash, 31) + Math.round(samples[i]! * 32767) | 0;
      }
      tracks.push(hash);
      loops.push(this);
      this.addEventListener('ended', () => ended.add(this));
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      stop.apply(this, args);
      if (this.loop) stopped.add(this);
    };
    Object.assign(window, { mysteryPlayback: (): Playback => ({
      tracks, effects, stopped: stopped.size,
      // A fade-out schedules stop() in the future. Wait for the actual end
      // of the source, or disposal of its context, before declaring silence.
      running: loops.filter(node => !ended.has(node) && node.context.state === 'running').length,
    }) });
  });
});

const button = (scope: Locator, name: string) => scope.getByRole('button', { name, exact: true });
test('방탈출 공개판은 새 배경음을 반복하고 효과음 설정을 따로 저장한다', async ({ page }) => {
  const clips = new Set<string>();
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (response.ok() && path.startsWith('/escape/audio/')) clips.add(path);
  });
  await page.goto('/escape/');
  // The front page fetches only its own clicks; the track and the rest follow the start.
  const start = page.getByRole('button', { name: /게임 시작/ });
  await expect(start).toBeEnabled();
  await expect.poll(() => clips.size).toBe(2);
  await start.click();
  await expect.poll(() => clips.size).toBe(14);
  await expect.poll(() => playback(page)).toMatchObject({ running: 1 });
  await button(page.getByRole('dialog'), '다음').click();
  expect((await playback(page)).effects).toBeGreaterThan(0);
  await button(page.getByRole('dialog'), '닫기').click();
  await expect.poll(() => playback(page)).toMatchObject({ running: 0, stopped: 1 });
  await page.getByRole('button', { name: '설정', exact: true }).click();
  await page.getByRole('switch', { name: /효과음/ }).click();
  await page.reload();
  await start.click();
  await expect.poll(() => playback(page)).toMatchObject({ running: 1, effects: 0 });
  await button(page.getByRole('dialog'), '다음').click();
  expect((await playback(page)).effects).toBe(0);
});

async function controls(scope: Locator, music: boolean, effects: boolean) {
  await expect(button(scope, music ? '배경음악 끄기' : '배경음악 켜기')).toBeVisible();
  await expect(button(scope, effects ? '효과음 끄기' : '효과음 켜기')).toBeVisible();
}
async function quit(page: Page) {
  await button(page.locator('.play-top'), '나가기').click();
  await expect(page.locator('.mystery-lobby')).toBeVisible();
}

async function unlockPastSeasons(page: Page) {
  await page.addInitScript(keys => {
    for (const key of keys) localStorage.setItem(key, JSON.stringify({
      firstStartedAt: 1000, endingsSeen: ['normal'],
      firstClear: { runId: key, ending: 'normal', clearedAt: 61000, elapsedMs: 60000, activeMs: 60000, hintSteps: 0, wrongAttempts: 0, rewardGold: 0 },
    }));
  }, EPISODE_IDS.slice(0, 12).map(id => recordKey('preview', id)));
}

test('예굼탐정단: each season starts its own music in play and stops it on exit', async ({ page }) => {
  const requested = new Set<string>();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/^\/mystery\/audio\/s[123]\.mp3$/.test(path)) requested.add(path);
  });
  await unlockPastSeasons(page);
  await page.goto(route);

  for (const season of [1, 2, 3]) {
    const first = page.getByRole('list', { name: `시즌 ${season} 에피소드` }).locator('.mystery-episode').first();
    await first.click(); // EP.01, EP.07, EP.13
    await controls(page.locator('.mystery-page'), true, true);
    expect((await playback(page)).tracks).toHaveLength(season - 1);

    await startRun(page);
    await controls(page.locator('.play-top'), true, true);
    await expect.poll(() => playback(page)).toMatchObject({ running: 1, stopped: season - 1 });
    expect(requested).toContain(`/mystery/audio/s${season}.mp3`);
    const { tracks } = await playback(page);
    expect(tracks).toHaveLength(season);
    expect(tracks[season - 1]).not.toBe(0);
    expect(new Set(tracks).size).toBe(season);

    await quit(page);
    await expect.poll(() => playback(page)).toMatchObject({ running: 0, stopped: season });
    await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
    await expect(first).toBeVisible();
    expect((await playback(page)).tracks).toHaveLength(season);
  }
});

test('예굼탐정단: lobby and play controls persist independently across reloads and continuing', async ({ page }) => {
  await page.goto(route);
  await page.locator('.mystery-episode').first().click();
  const lobby = page.locator('.mystery-page'), top = page.locator('.play-top');
  await controls(lobby, true, true);
  await button(lobby, '효과음 끄기').click();
  await controls(lobby, true, false);
  await button(lobby, '배경음악 끄기').click();
  await controls(lobby, false, false);
  await button(lobby, '배경음악 켜기').click();
  await controls(lobby, true, false);
  expect((await playback(page)).tracks).toHaveLength(0);

  await page.reload();
  await controls(lobby, true, false);
  await startRun(page);
  await controls(top, true, false);
  await expect.poll(() => playback(page)).toMatchObject({ running: 1 });
  const muted = await playback(page);
  await face(page, '동쪽');
  expect(await playback(page)).toEqual(muted);

  await button(top, '효과음 켜기').click();
  await controls(top, true, true);
  const before = await playback(page);
  await face(page, '남쪽');
  await expect.poll(async () => (await playback(page)).effects).toBeGreaterThan(before.effects);
  expect((await playback(page)).tracks).toEqual(muted.tracks);
  await button(top, '배경음악 끄기').click();
  await controls(top, false, true);
  await expect.poll(() => playback(page)).toMatchObject({ running: 0, stopped: 1 });
  await quit(page);
  await controls(lobby, false, true);

  await page.reload();
  await controls(lobby, false, true);
  await button(lobby, '이어하기').click();
  await controls(top, false, true);
  const resumed = await playback(page);
  await face(page, '서쪽');
  await expect.poll(async () => (await playback(page)).effects).toBeGreaterThan(resumed.effects);
  expect((await playback(page)).tracks).toHaveLength(0);
  await button(top, '배경음악 켜기').click();
  await controls(top, true, true);
  await expect.poll(() => playback(page)).toMatchObject({ running: 1 });
  await button(top, '효과음 끄기').click();
  await controls(top, true, false);
  const musicOnly = await playback(page);
  await face(page, '북쪽');
  expect(await playback(page)).toEqual(musicOnly);

  await quit(page);
  await expect.poll(() => playback(page)).toMatchObject({ running: 0, stopped: 1 });
  await controls(lobby, true, false);
  await button(lobby, '이어하기').click();
  await controls(top, true, false);
  await expect.poll(() => playback(page)).toMatchObject({ running: 1, stopped: 1, tracks: [...musicOnly.tracks, ...musicOnly.tracks] });
  await quit(page);
  await expect.poll(() => playback(page)).toMatchObject({ running: 0, stopped: 2 });
});

test('예굼탐정단: missing audio leaves captions, investigation and saving available', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await unlockPastSeasons(page);
  await page.route('**/mystery/audio/*.mp3', request => request.abort());
  await page.goto(route);
  await page.getByRole('list', { name: '시즌 3 에피소드' }).locator('.mystery-episode').first().click();
  await startRun(page);
  await target(page, '여울의 헤드폰').click();
  const panel = dialog(page);
  await button(panel, '소리 재생').click();
  await expect(panel.getByText('재생할 수 없어요.', { exact: false })).toBeVisible();
  await expect(panel.locator('.mystery-sample strong')).toContainText('따릉');
  await button(panel, '두 번째').click();
  await expect(panel.locator('.mystery-sample strong')).toContainText('부스럭');
  // Restore the connection without reloading the game. A negative cache
  // entry must not make the failed decode permanent.
  await page.unroute('**/mystery/audio/*.mp3');
  await button(panel, '소리 재생').click();
  await expect(panel.locator('.mystery-listening-time')).toHaveCount(1);
  await button(panel, '첫 번째').click();
  await expect(panel.locator('.mystery-listening-time')).toHaveCount(0);
  await close(page);
  await face(page, '동쪽');
  await quit(page);
  await button(page.locator('.mystery-page'), '이어하기').click();
  await expect(page.locator('.mystery-top strong')).toHaveText('동쪽');
  expect(errors).toEqual([]);
});

test('방탈출 열 편은 서로 다른 배경음을 재생하고 편을 바꿀 때 이전 소리를 끈다', async ({ page }) => {
  test.setTimeout(75000);
  await page.goto('/escape/');
  for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    await page.getByRole('button', { name: new RegExp('^EP. ' + String(id).padStart(2,'0') + ' ') }).click();
    await page.getByRole('button', { name: '게임 시작', exact: true }).click();
    await expect.poll(() => playback(page)).toMatchObject({ running: 1 });
    expect(new Set((await playback(page)).tracks).size).toBe(id);
    await button(page.getByRole('dialog'), '닫기').click();
    await expect.poll(() => playback(page)).toMatchObject({ running: 0, stopped: id });
  }
});
