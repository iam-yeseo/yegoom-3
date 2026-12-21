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
const shell = new Set(['/', '/splash.js', '/register-sw.js', '/manifest.webmanifest', ...moduleFiles('index.html')]);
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
  if (url.startsWith('/icons/') || url.startsWith('/claw/dolls/') || /^\/characters\/sprites\/[^/]+-idle\.webp$/.test(url)) shell.add(url);
}

const worker = `
const FILES = ${JSON.stringify([...shell])};
const revisions = ${JSON.stringify(revisions)};
const entries = ${JSON.stringify(entries)};
const entryFiles = ${JSON.stringify(entryFiles)};
const revisionPath = '/.yegoom-cache-revisions';
const known = path => Object.hasOwn(revisions, path);
async function install() {
  const cache = await caches.open(CACHE);
  // A failed installation can leave a partially populated cache, so use a completed revision index.
  let previous, metadata;
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith('yegoom3-') || name === CACHE) continue;
    const candidate = await caches.open(name), marker = await candidate.match(revisionPath);
    if (marker) { previous = candidate; metadata = await marker.json(); break; }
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
      if (response) { await cache.put(path, response); return; }
    }
    await cache.add(new Request(path, { cache: 'reload' }));
  }));
  await cache.put(revisionPath, new Response(JSON.stringify({ revisions, entries })));
}
self.addEventListener('install', event => event.waitUntil(install()));
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('yegoom3-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
async function asset(request, path) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(path);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && !response.redirected && !response.headers.get('content-type')?.includes('text/html')) {
    await cache.put(path, response.clone()).catch(() => {});
  }
  return response;
}
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    // The standalone game needs its server. Never substitute the arcade login page.
    if (url.pathname === '/escape' || url.pathname.startsWith('/escape/')) return;
    event.respondWith(fetch(request).catch(() => caches.open(CACHE).then(cache => cache.match('/')).then(response => response || Response.error())));
  } else if (known(url.pathname) && url.pathname !== '/') {
    event.respondWith(asset(request, url.pathname));
  }
});
// Assets requested before the first page was controlled should also work offline.
self.addEventListener('message', event => {
  if (!Array.isArray(event.data?.loadedAssets)) return;
  const paths = [...new Set(event.data.loadedAssets)].filter(path => typeof path === 'string' && path !== '/' && known(path));
  event.waitUntil(Promise.all(paths.map(path => asset(new Request(new URL(path, self.location.origin)), path).catch(() => {}))));
});

${await readFile(new URL('./push-sw.js', import.meta.url), 'utf8')}
`;
const version = createHash('sha256').update(worker).digest('hex').slice(0, 16);
await writeFile(join(dir, 'sw.js'), `const CACHE = "yegoom3-${version}";\n${worker}`);
console.log(`PWA precache: ${shell.size} shell assets; remaining assets cached on demand.`);
