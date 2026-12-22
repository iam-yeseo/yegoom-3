// Vite's development modules must always reach the dev server.
if ('serviceWorker' in navigator && !document.querySelector('script[src="/src/main.tsx"]')) {
  const sw = navigator.serviceWorker;
  // Reuse a menu tab by changing only its hash. Recheck after focus in case
  // the user started a game or opened a sheet while the worker chose a tab.
  sw.addEventListener('message', event => {
    if (!sw.controller || event.source !== sw.controller) return;
    const { type, link } = event.data ?? {};
    if (typeof link !== 'string' || !/^#\/[a-z]+(?:\/[a-z0-9:-]+)*$/.test(link)) return;
    const idle = ['', '#/', '#/games', '#/ranking', '#/shop', '#/profile', '#/notifications', '#/notifications/notices'].includes(location.hash)
      && !document.querySelector('dialog[open], [data-play-open], input:focus, textarea:focus, [contenteditable]:focus');
    if (type === 'push-check') event.ports[0]?.postMessage(location.hash === link ? 'here' : idle ? 'idle' : 'busy');
    if (type === 'push-open' && idle) location.hash = link;
  });
  window.addEventListener('load', () => {
    if (!sw.controller) {
      sw.addEventListener('controllerchange', () => {
        const loadedAssets = performance.getEntriesByType('resource').map(entry => new URL(entry.name))
          .filter(url => url.origin === location.origin && !url.pathname.startsWith('/api/')).map(url => url.pathname + url.search);
        sw.controller?.postMessage({ loadedAssets });
      }, { once: true });
    }
    sw.register('/sw.js').catch(() => {});
  });
}
