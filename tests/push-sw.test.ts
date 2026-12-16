import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

// Run the real worker and page-side scripts together, with a MessageChannel
// between them. No browser permission, live subscription or network is used.
const workerCode = readFileSync(new URL('../scripts/push-sw.js', import.meta.url), 'utf8');
const pageCode = readFileSync(new URL('../public/register-sw.js', import.meta.url), 'utf8');
const origin = 'https://arcade.test';
function tab(hash: string, editing = false) {
  const location = new URL('/' + hash, origin);
  const controller = {};
  let message!: (event: unknown) => void;
  const serviceWorker = {
    controller,
    addEventListener(type: string, callback: typeof message) { if (type === 'message') message = callback; },
  };
  runInNewContext(pageCode, {
    location, navigator: { serviceWorker }, window: { addEventListener() {} },
    document: { querySelector: (selector: string) => editing && selector.includes('dialog[open]') },
  });
  return {
    // The browser can still report the URL before the app's last hash change.
    url: origin + '/', location, focus: vi.fn(async () => {}),
    postMessage: vi.fn((data: unknown, ports: MessagePort[] = []) => message({ data, source: controller, ports })),
  };
}

function worker(...windows: ReturnType<typeof tab>[]) {
  const showNotification = vi.fn(async (_title: string, _options: NotificationOptions) => {});
  const openWindow = vi.fn(async (_url: string) => {});
  const handlers: Record<string, (event: unknown) => void> = {};
  const self = {
    location: { origin }, registration: { showNotification },
    clients: { matchAll: async () => windows, openWindow },
    addEventListener(type: string, handler: (event: unknown) => void) { handlers[type] = handler; },
  };
  runInNewContext(workerCode, { self, URL, MessageChannel, setTimeout, clearTimeout });
  async function send(type: string, fields: object) {
    const waitUntil = vi.fn((promise: Promise<unknown>) => promise);
    handlers[type]!({ ...fields, waitUntil });
    expect(waitUntil).toHaveBeenCalledOnce();
    await waitUntil.mock.calls[0]![0];
  }
  return {
    showNotification, openWindow,
    message: (type: string, port: unknown) => handlers.message!({ data: { type }, ports: [port] }),
    push: (json?: string) => send('push', { data: json === undefined ? null : { json: () => JSON.parse(json) } }),
    async click(link: unknown) {
      const close = vi.fn();
      await send('notificationclick', { notification: { close, data: { link } } });
      expect(close).toHaveBeenCalledOnce();
    },
  };
}

describe('PWA push delivery and notification taps', () => {
  it('answers a push readiness probe without triggering a notification', () => {
    const sw = worker(), port = { postMessage: vi.fn() };
    sw.message('loadedAssets', port);
    expect(port.postMessage).not.toHaveBeenCalled();
    sw.message('push-ready', port);
    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith(true);
    expect(sw.showNotification).not.toHaveBeenCalled();
  });

  it('shows a visible notification even when the game is already open', async () => {
    const app = tab('#/play/yacht'), sw = worker(app);
    const text = { title: '야추다이스 · 내 차례예요', body: '주사위를 굴려 주세요.', link: '#/play/yacht', tag: 'yacht' };
    await sw.push(JSON.stringify({ ...text, icon: 'https://other.test/icon.png' }));
    expect(sw.showNotification).toHaveBeenCalledExactlyOnceWith(text.title, {
      body: text.body, icon: '/icons/icon-192.png', data: { link: text.link }, tag: text.tag, renotify: true,
    });
    expect(app.postMessage).not.toHaveBeenCalled();
    expect(sw.openWindow).not.toHaveBeenCalled();
  });

  it('still displays an alert for missing or unusable payloads and rejects external links', async () => {
    const sw = worker();
    for (const json of [undefined, 'invalid', 'null', '{"title":1,"body":{},"link":"https://other.test/"}']) await sw.push(json);
    expect(sw.showNotification).toHaveBeenCalledTimes(4);
    for (const [title, options] of sw.showNotification.mock.calls) {
      expect(title).toBeTruthy();
      expect(options.body).toBeTruthy();
      expect(options.data).toEqual({ link: '#/notifications' });
      // Chrome throws for renotify without a tag, which would hide the alert.
      expect(options).not.toHaveProperty('renotify');
      expect(options).not.toHaveProperty('tag');
    }
  });

  it('checks the destination again at click time and opens an absolute app URL on cold start', async () => {
    const sw = worker();
    for (const link of ['https://other.test/', '#//other.test', 'javascript:alert(1)', '#/play/../admin', null]) {
      await sw.click(link);
      expect(sw.openWindow).toHaveBeenLastCalledWith(origin + '/#/notifications');
    }
    for (const link of ['#/play/bingo', '#/play/vault/2026-12-16:3', '#/games/achievements']) {
      await sw.click(link);
      expect(sw.openWindow).toHaveBeenLastCalledWith(origin + '/' + link);
    }
  });

  it('prefers a tab already on the requested game over an idle menu', async () => {
    const menu = tab('#/games'), game = tab('#/play/yacht'), sw = worker(menu, game);
    await sw.click('#/play/yacht');
    expect(game.focus).toHaveBeenCalledOnce();
    expect(menu.location.hash).toBe('#/games');
    expect(sw.openWindow).not.toHaveBeenCalled();
  });

  it('focuses a menu and changes only its hash, leaving an active game intact', async () => {
    const game = tab('#/play/catchmind'), menu = tab('#/'), sw = worker(game, menu);
    await sw.click('#/play/bingo');
    expect(menu.focus).toHaveBeenCalledOnce();
    expect(menu.location.hash).toBe('#/play/bingo');
    expect(game.location.hash).toBe('#/play/catchmind');
    expect(sw.openWindow).not.toHaveBeenCalled();
  });

  it('leaves other pages, active games and dialogs alone, and recovers if a tab closes', async () => {
    const other = tab('#/'), game = tab('#/play/bingo'), editing = tab('#/profile', true);
    other.url = 'https://other.test/';
    const sw = worker(other, game, editing);
    await sw.click('#/play/yacht');
    expect(other.postMessage).not.toHaveBeenCalled();
    expect(sw.openWindow).toHaveBeenCalledExactlyOnceWith(origin + '/#/play/yacht');
    const closed = tab('#/games');
    closed.focus.mockRejectedValue(new Error('Closed'));
    const retry = worker(closed);
    await retry.click('#/ranking');
    expect(retry.openWindow).toHaveBeenCalledExactlyOnceWith(origin + '/#/ranking');
  });
});
