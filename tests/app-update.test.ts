import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyAppUpdate, watchAppUpdate } from '../src/app-update';

/** A service worker as the page sees it: it answers "do you know this script?" the way scripts/build-sw.mjs does. */
function worker(knows: boolean | 'silent') {
  const listeners: (() => void)[] = [];
  return {
    state: 'installed', asked: [] as unknown[],
    addEventListener(_type: string, listener: () => void) { listeners.push(listener); },
    postMessage(data: { type: string }, ports: MessagePort[] = []) {
      this.asked.push(data);
      if (data.type === 'knows' && knows !== 'silent') ports[0]!.postMessage(knows);
    },
    becomes(state: string) { this.state = state; for (const listener of listeners) listener(); },
  };
}
type Worker = ReturnType<typeof worker>;

function page({ controller = true, waiting = null as Worker | null, installing = null as Worker | null } = {}) {
  const found: (() => void)[] = [], changed: (() => void)[] = [];
  const registration = {
    waiting, installing, update: vi.fn(async () => {}),
    addEventListener(_type: string, listener: () => void) { found.push(listener); }, removeEventListener() {},
  };
  const serviceWorker = {
    controller: controller ? {} : null, ready: Promise.resolve(registration), getRegistration: async () => registration,
    addEventListener(_type: string, listener: () => void) { changed.push(listener); },
  };
  const reload = vi.fn();
  vi.stubGlobal('navigator', { serviceWorker, onLine: true });
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {}, querySelector: () => ({ src: 'https://arcade.test/assets/index-OLD.js' }) });
  vi.stubGlobal('location', { href: 'https://arcade.test/#/', reload });
  vi.stubGlobal('window', { setInterval: () => 1, clearInterval() {}, setTimeout: () => 1 });
  return { registration, reload, updatefound: () => found.forEach(listener => listener()), controllerchange: () => changed.forEach(listener => listener()) };
}
const settled = () => new Promise(resolve => setTimeout(resolve, 20));

afterEach(() => { vi.unstubAllGlobals(); });

describe('a page left open while a new version is published', () => {
  it('says so when the waiting version does not know the script this page runs', async () => {
    const waiting = worker(false), ready = vi.fn();
    page({ waiting });
    const stop = watchAppUpdate(ready);
    await settled();
    expect(waiting.asked).toEqual([{ type: 'knows', path: '/assets/index-OLD.js' }]);
    expect(ready).toHaveBeenCalledOnce();
    stop();
  });

  it('leaves the page alone when the browser hands over a service worker with nothing to wait for', async () => {
    const ready = vi.fn();
    page();
    // What tests/e2e/push-settings.spec.ts and some in-app browsers give: a registration to ask for, but no `ready`.
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => null, register: async () => null, addEventListener() {} }, onLine: true });
    const stop = watchAppUpdate(ready);
    await settled();
    expect(ready).not.toHaveBeenCalled();
    stop();
  });

  it('leaves the page alone when the registration never becomes ready', async () => {
    const ready = vi.fn(), unhandled = vi.fn();
    page();
    vi.stubGlobal('navigator', { serviceWorker: { controller: {}, ready: Promise.reject(new Error('no worker')) }, onLine: true });
    process.on('unhandledRejection', unhandled);
    const stop = watchAppUpdate(ready);
    await settled();
    process.off('unhandledRejection', unhandled);
    expect(ready).not.toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
    stop();
  });

  it('stays quiet when the waiting version is the one this page already runs', async () => {
    const ready = vi.fn();
    page({ waiting: worker(true) });
    const stop = watchAppUpdate(ready);
    await settled();
    expect(ready).not.toHaveBeenCalled();
    stop();
  });

  it('stays quiet on a first visit, where the worker is only being installed', async () => {
    const ready = vi.fn();
    page({ controller: false, waiting: worker(false) });
    const stop = watchAppUpdate(ready);
    await settled();
    expect(ready).not.toHaveBeenCalled();
    stop();
  });

  it('notices a version that arrives later', async () => {
    const ready = vi.fn(), opened = page();
    const stop = watchAppUpdate(ready);
    await settled();
    expect(ready).not.toHaveBeenCalled();
    const next = worker(false);
    next.state = 'installing';
    opened.registration.installing = next;
    opened.updatefound();
    opened.registration.installing = null;
    opened.registration.waiting = next;
    next.becomes('installed');
    await settled();
    expect(ready).toHaveBeenCalledOnce();
    stop();
  });

  it('says nothing after the screen that asked is gone', async () => {
    const ready = vi.fn();
    page({ waiting: worker(false) });
    watchAppUpdate(ready)();
    await settled();
    expect(ready).not.toHaveBeenCalled();
  });

  it('opens the page again only once the new version has taken over', async () => {
    const waiting = worker(false), opened = page({ waiting });
    applyAppUpdate();
    await settled();
    expect(waiting.asked).toEqual([{ type: 'skip-waiting' }]);
    expect(opened.reload).not.toHaveBeenCalled();
    opened.controllerchange();
    opened.controllerchange();
    expect(opened.reload).toHaveBeenCalledOnce();
  });
});
