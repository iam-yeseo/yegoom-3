// Vite's development modules must always reach the dev server.
if ('serviceWorker' in navigator && !document.querySelector('script[src="/src/main.tsx"]')) {
  window.addEventListener('load', () => {
    const sw = navigator.serviceWorker;
    if (!sw.controller) {
      sw.addEventListener('controllerchange', () => {
        const loadedAssets = performance.getEntriesByType('resource').map(entry => new URL(entry.name))
          .filter(url => url.origin === location.origin && !url.pathname.startsWith('/api/')).map(url => url.pathname);
        sw.controller?.postMessage({ loadedAssets });
      }, { once: true });
    }
    sw.register('/sw.js').catch(() => {});
  });
}
