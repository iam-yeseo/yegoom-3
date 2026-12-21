// Keep startup recovery independent of the module graph. An installed copy may
// have an old document whose hashed entry has disappeared since the last visit.
(function () {
  const root = document.getElementById('root');
  const splash = document.getElementById('splash');
  const recovery = document.getElementById('launch-recovery');
  if (!root || !recovery) return;
  if (splash && navigator.standalone === true) splash.classList.add('standalone');

  const url = new URL(location.href);
  const retried = url.searchParams.has('app-retry');
  const retry = new URL(url);
  retry.searchParams.set('app-retry', String(Date.now()));
  recovery.querySelector('a').href = retry.href;

  function started() {
    if (!root.firstChild) return;
    observer.disconnect();
    clearTimeout(timer);
    window.removeEventListener('error', moduleFailed, true);
    recovery.remove();
    if (retried) {
      const current = new URL(location.href);
      current.searchParams.delete('app-retry');
      try { history.replaceState(history.state, '', current.href); } catch { /* Standalone history can be restricted. */ }
    }
  }

  // During an update the old service worker still controls this window. It may
  // replay an HTML fallback even on reload. Only repair malformed boot scripts.
  async function repairOldScripts() {
    if (!('caches' in window)) return;
    const scripts = document.querySelectorAll('script[type="module"][src], link[rel="modulepreload"]');
    const urls = Array.from(scripts, tag => tag.src || tag.href)
      .filter(src => src.startsWith(location.origin + '/assets/'));
    const names = (await caches.keys()).filter(name => name.startsWith('yegoom3-'));
    await Promise.all(urls.map(async src => {
      let damaged = false;
      for (const name of names) {
        const cache = await caches.open(name);
        const entry = await cache.match(src);
        if (entry && /text\/html/i.test(entry.headers.get('content-type') || '')) {
          await cache.delete(src);
          damaged = true;
        }
      }
      if (damaged) await fetch(src, { cache: 'reload' });
    }));
  }

  async function recover() {
    if (root.firstChild) return;
    clearTimeout(timer);
    window.removeEventListener('error', moduleFailed, true);
    // Carry the retry limit in the URL, even when private storage is unavailable.
    if (!retried && navigator.onLine) {
      await Promise.race([
        repairOldScripts().catch(() => {}),
        new Promise(resolve => setTimeout(resolve, 1200)),
      ]);
      if (!root.firstChild && recovery.isConnected) location.replace(retry.href);
      return;
    }
    if (splash) splash.remove();
    recovery.classList.add('show');
  }

  // The edge can append a module for analytics. A blocked optional script
  // must not interrupt a healthy boot or the account request already in flight.
  const entry = document.querySelector('script[type="module"][src^="/assets/index-"]');
  function moduleFailed(event) {
    if (entry && event.target === entry) recover();
  }
  const observer = new MutationObserver(started);
  observer.observe(root, { childList: true });
  const timer = setTimeout(recover, retried ? 5000 : 10000);
  window.addEventListener('error', moduleFailed, true);
  started();
})();
