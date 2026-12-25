import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import type { EscapeRequest } from '../../shared/escape';
import type { Episode } from '../../shared/season';
import type { openPreview } from '../../scripts/escape-preview/saves';

const request = (tab: Page, episode: Episode, action?: EscapeRequest) => tab.evaluate(async ({ episode, action }) => {
  const play = (window as Window & { play?: ReturnType<typeof openPreview> }).play!;
  try { return { run: (await play(episode, action)).run, error: null }; }
  catch (e) { return { run: null, error: (e as { code: string }).code }; }
}, { episode, action });
const start = { type: 'start', id: null, revision: 0, active: 0, total: 0 } as const;

test.beforeEach(async ({ context }) => {
  const bundle = await build({ entryPoints: ['scripts/escape-preview/saves.ts'], bundle: true, write: false,
    platform: 'browser', format: 'iife', globalName: 'preview' });
  await context.route('**/standalone', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await context.addInitScript({ content: bundle.outputFiles[0]!.text + '\nwindow.play = preview.openPreview();' });
});

test('standalone tabs commit a simultaneous start or hint only once, even with stale local storage', async ({ context, page }) => {
  // Model independent renderer caches that haven't received each other's storage events.
  await context.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) { return key === 'escape.preview.2' ? null : get.call(this, key); };
  });
  const tabs = [page, await context.newPage()];
  await Promise.all(tabs.map(tab => tab.goto('/standalone')));
  const starts = await Promise.all(tabs.map(tab => request(tab, 101, start)));
  expect(starts.map(s => s.error)).toEqual(expect.arrayContaining([null, 'STALE_RUN']));
  const { id, revision } = starts.find(s => s.run)!.run!;
  const hints = await Promise.all(tabs.map(tab => request(tab, 101,
    { type: 'advice', station: 'next', id, revision, active: 1_000, total: 1_000 })));
  expect(hints.map(s => s.error)).toEqual(expect.arrayContaining([null, 'STALE_RUN']));
  const other = await request(tabs[1]!, 102, start);
  await page.reload();
  expect((await request(page, 101)).run).toMatchObject({ id, revision: 2, hints: 1, played: 1_000 });
  expect((await request(page, 102)).run?.id).toBe(other.run!.id);
});

test('a standalone write that runs out of space stays private to its tab', async ({ page, context }) => {
  await page.goto('/standalone');
  const { id, revision } = (await request(page, 101, start)).run!;
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  const hint = await request(page, 101, { type: 'advice', station: 'next', id, revision, active: 500, total: 500 });
  expect(hint.run?.hints).toBe(1);
  await request(page, 102, start);
  expect((await request(page, 101)).run?.hints).toBe(1);
  const other = await context.newPage();
  await other.goto('/standalone');
  expect((await request(other, 101)).run).toMatchObject({ id, revision, hints: 0 });
  expect((await request(other, 102)).run).toBeNull();
});
