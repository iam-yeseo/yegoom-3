import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const dir = 'dist';
async function walk(path) {
  const entries = await readdir(path, { withFileTypes: true });
  return (await Promise.all(entries.filter(entry => !entry.name.startsWith('.')).map(entry =>
    entry.isDirectory() ? walk(join(path, entry.name)) : join(path, entry.name)))).flat();
}

const manifest = JSON.parse(await readFile(join(dir, '.vite/manifest.json'), 'utf8'));
// 예굼탐정단 is judged by the server. The one file that can judge it in the browser holds every answer, and is
// built only while the game is open (vite.config.ts). A closed game's answers must never be among the published files.
const mysteryOpen = /\bmystery:\s*true\b/.test((await readFile('shared/balance.ts', 'utf8')).match(/export const FEATURES = \{[^}]*\}/)?.[0] ?? '');
const answers = Object.keys(manifest).filter(key => /(^|\/)(src\/mystery\/local-client|shared\/mystery\/(episodes|ep\d+))\.ts$/.test(key));
if (!mysteryOpen && answers.length) throw new Error('A closed game\'s answers are in the build: ' + answers.join(', '));
// A screen's new entry and static dependencies are enough to reopen it. Optional dynamic imports
// are restored separately when that code was actually loaded before the update.
function moduleFiles(entry) {
  const files = new Set();
  function visit(key) {
    const chunk = manifest[key];
    const file = '/' + chunk.file;
    if (files.has(file)) return;
    files.add(file);
    for (const asset of [...chunk.css ?? [], ...chunk.assets ?? []]) files.add('/' + asset);
    for (const dependency of chunk.imports ?? []) visit(dependency);
  }
  visit(entry);
  return [...files];
}
const shell = new Set(['/', '/launch.js', '/register-sw.js', '/manifest.webmanifest', ...moduleFiles('index.html')]);
const entries = {}, entryFiles = {};
const chunks = Object.entries(manifest).filter(([, chunk]) => chunk.isEntry || chunk.isDynamicEntry);
for (const [key, chunk] of chunks) {
  // Shared Rollup chunks can represent a dynamic entry without a facade source (e.g. Mystery).
  // Its unique logical name survives content hashing. Ambiguous names cannot identify a prior route.
  const id = chunk.src ?? (chunk.name && chunks.filter(([, other]) => other.name === chunk.name).length === 1 ? 'chunk:' + chunk.name : null);
  if (!id) continue;
  entries['/' + chunk.file] = id;
  entryFiles[id] = moduleFiles(key);
}
const revisions = {};
for (const file of (await walk(dir)).sort()) {
  const path = relative(dir, file);
  if (path === '_headers' || path === 'sw.js') continue;
  const url = path === 'index.html' ? '/' : '/' + path;
  revisions[url] = createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 16);
  if (url.startsWith('/icons/') || /^\/characters\/sprites\/[^/]+-idle\.webp$/.test(url)) shell.add(url);
}

const worker = `
const FILES = ${JSON.stringify([...shell])};
const revisions = ${JSON.stringify(revisions)};
const entries = ${JSON.stringify(entries)};
const entryFiles = ${JSON.stringify(entryFiles)};
const revisionPath = '/.yegoom-cache-revisions';
const known = path => Object.hasOwn(revisions, path);
// A missing file in an earlier deployment could return the SPA document with status 200.
// Never copy that fallback under a script or stylesheet name, even from an old cache.
function usable(path, response) {
  if (!response || !response.ok || response.redirected) return false;
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (path.endsWith('.js')) return type === 'application/javascript' || type === 'text/javascript';
  if (path.endsWith('.css')) return type === 'text/css';
  if (path === '/' || path.endsWith('.html')) return type === 'text/html';
  return type !== 'text/html';
}
async function install() {
  const cache = await caches.open(CACHE);
  // A failed installation can leave a partially populated cache, so use a completed revision index.
  let previous, metadata;
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith('yegoom3-') || name === CACHE) continue;
    const candidate = await caches.open(name), marker = await candidate.match(revisionPath);
    if (marker) {
      try { metadata = await marker.json(); } catch { continue; }
      previous = candidate;
      break;
    }
  }
  const old = metadata?.revisions ?? metadata ?? {};
  const paths = new Set(FILES);
  if (previous) {
    for (const request of await previous.keys()) {
      const path = new URL(request.url).pathname;
      // Preserve access to a visited asset after activation, including its new contents when its URL is stable.
      if (known(path)) paths.add(path);
      const priorEntry = metadata.entries?.[path];
      for (const file of entryFiles[priorEntry] ?? []) paths.add(file);
    }
  }
  await Promise.all([...paths].map(async path => {
    if (old[path] === revisions[path]) {
      const response = await previous.match(path);
      if (usable(path, response)) { await cache.put(path, response); return; }
    }
    const fresh = await fetch(new Request(path, { cache: 'reload' }));
    if (!usable(path, fresh)) throw new Error('Invalid app asset: ' + path);
    await cache.put(path, fresh);
  }));
  await cache.put(revisionPath, new Response(JSON.stringify({ revisions, entries })));
}
self.addEventListener('install', event => event.waitUntil(install()));
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('yegoom3-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
async function asset(request, path) {
  const cache = await caches.open(CACHE).catch(() => null);
  const cached = await cache?.match(path).catch(() => null);
  if (usable(path, cached)) return cached;
  // Discard any stale HTTP cache entry when repairing the installed shell.
  const response = await fetch(request, cached ? { cache: 'reload' } : undefined);
  if (cache && usable(path, response)) {
    await cache.put(path, response.clone()).catch(() => {});
  }
  return response;
}
async function navigate(request) {
  // Resume from the installed document when a half-open connection never answers.
  // Keep the network request alive if the browser evicted the local copy.
  const network = fetch(request, { cache: 'no-cache' });
  let timer;
  try {
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 5000); });
    const response = await Promise.race([network.catch(() => null), timeout]);
    if (response && response.status < 500) return response;
    const saved = await caches.open(CACHE).then(cache => cache.match('/')).catch(() => null);
    return usable('/', saved) ? saved : response || network;
  } finally {
    clearTimeout(timer);
  }
}
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    // The standalone game needs its server. Never substitute the arcade login page.
    if (url.pathname === '/escape' || url.pathname.startsWith('/escape/')) return;
    event.respondWith(navigate(request));
  } else if (known(url.pathname) && url.pathname !== '/') {
    event.respondWith(asset(request, url.pathname));
  }
});
// A page that has stayed open asks whether this version is newer than itself, and says when to take over (src/app-update.ts).
self.addEventListener('message', event => {
  if (event.data?.type === 'knows' && typeof event.data.path === 'string') event.ports[0]?.postMessage(known(event.data.path));
  if (event.data?.type === 'skip-waiting') event.waitUntil(self.skipWaiting());
});
// Assets requested before the first page was controlled should also work offline.
self.addEventListener('message', event => {
  if (!Array.isArray(event.data?.loadedAssets)) return;
  // Keep a version query: the browser already holds the file under exactly that address.
  const urls = [...new Set(event.data.loadedAssets)].filter(path => typeof path === 'string').map(path => new URL(path, self.location.origin))
    .filter(url => url.origin === self.location.origin && url.pathname !== '/' && known(url.pathname));
  event.waitUntil(Promise.all(urls.map(url => asset(new Request(url), url.pathname).catch(() => {}))));
});

${await readFile(new URL('./push-sw.js', import.meta.url), 'utf8')}
`;
const version = createHash('sha256').update(worker).digest('hex').slice(0, 16);
await writeFile(join(dir, 'sw.js'), `const CACHE = "yegoom3-${version}";\n${worker}`);
console.log(`PWA precache: ${shell.size} shell assets; remaining assets cached on demand.`);
