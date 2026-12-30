/** A page left open for days keeps running the version it was opened with: the service worker installs the next one and
 * waits. This asks for a newer version now and then, and tells the page when one is waiting that the page is not already.
 * A page that was just loaded is usually the new version itself (its document comes from the network first), so the
 * waiting worker is asked whether it knows this page's script before anything is shown. */
const CHECK_EVERY_MS = 30 * 60_000;

const entryScript = () => {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  return script ? new URL(script.src, location.href).pathname : null;
};
function knows(worker: ServiceWorker, path: string): Promise<boolean | null> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 3000);
    channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data === true ? true : event.data === false ? false : null); };
    worker.postMessage({ type: "knows", path }, [channel.port2]);
  });
}

export function watchAppUpdate(onReady: () => void): () => void {
  const sw = navigator.serviceWorker;
  // The notice is an extra: a browser whose serviceWorker is only part of the real one (no `ready` to wait for) has
  // nothing to watch, and the screen must open all the same.
  if (!sw || typeof sw.ready?.then !== "function") return () => {};
  let live = true, registration: ServiceWorkerRegistration | undefined, checkedAt = Date.now();
  const ask = async () => {
    const waiting = registration?.waiting, path = entryScript();
    if (!live || !waiting || !sw.controller || !path) return;
    // No answer means a worker that cannot say: nothing is shown rather than a notice that may be wrong.
    if (await knows(waiting, path) === false && live) onReady();
  };
  const follow = (worker: ServiceWorker | null | undefined) =>
    worker?.addEventListener("statechange", () => { if (worker.state === "installed") void ask(); });
  const found = () => follow(registration?.installing);
  const check = () => {
    if (!registration || document.hidden || !navigator.onLine || Date.now() - checkedAt < CHECK_EVERY_MS) return;
    checkedAt = Date.now();
    void registration.update().catch(() => {});
  };
  void sw.ready.then(ready => {
    if (!live) return;
    registration = ready;
    ready.addEventListener("updatefound", found);
    follow(ready.installing);
    void ask();
  }).catch(() => {});
  const timer = window.setInterval(check, CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", check);
  return () => {
    live = false;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
    registration?.removeEventListener("updatefound", found);
  };
}

/** Lets the waiting version take over, then opens the page again with it. */
export function applyAppUpdate() {
  const sw = navigator.serviceWorker;
  let reloaded = false;
  const reload = () => { if (!reloaded) { reloaded = true; location.reload(); } };
  if (!sw) { reload(); return; }
  sw.addEventListener("controllerchange", reload, { once: true });
  // The document itself always comes from the network first, so a plain reload is enough when the worker does not answer.
  window.setTimeout(reload, 3000);
  void sw.getRegistration().then(registration => {
    if (registration?.waiting) registration.waiting.postMessage({ type: "skip-waiting" });
    else reload();
  }, reload);
}
