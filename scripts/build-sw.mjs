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
const visited = new Set();
const shell = new Set(['/', '/splash.js', '/register-sw.js', '/manifest.webmanifest']);
function addModule(key) {
  if (visited.has(key)) return;
  visited.add(key);
  const chunk = manifest[key];
  shell.add('/' + chunk.file);
  for (const css of chunk.css ?? []) shell.add('/' + css);
  for (const dependency of chunk.imports ?? []) addModule(dependency);
}
addModule('index.html');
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
const revisionPath = '/.yegoom-cache-revisions';
const known = path => Object.hasOwn(revisions, path);
async function install() {
  const cache = await caches.open(CACHE);
  const oldName = (await caches.keys()).filter(key => key.startsWith('yegoom3-') && key !== CACHE).at(-1);
  const previous = oldName ? await caches.open(oldName) : null;
  const revisionList = await previous?.match(revisionPath);
  const old = revisionList ? await revisionList.json() : {};
  const paths = new Set(FILES);
  if (revisionList) {
    for (const request of await previous.keys()) {
      const path = new URL(request.url).pathname;
      if (known(path) && old[path] === revisions[path]) paths.add(path);
    }
  }
  await Promise.all([...paths].map(async path => {
    if (old[path] === revisions[path]) {
      const response = await previous.match(path);
      if (response) { await cache.put(path, response); return; }
    }
    await cache.add(new Request(path, { cache: 'reload' }));
  }));
  await cache.put(revisionPath, new Response(JSON.stringify(revisions)));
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
`;
const version = createHash('sha256').update(worker).digest('hex').slice(0, 16);
await writeFile(join(dir, 'sw.js'), `const CACHE = "yegoom3-${version}";\n${worker}`);
console.log(`PWA precache: ${shell.size} shell assets; remaining assets cached on demand.`);
