import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { FEATURES } from './shared/balance';
import { NOTICES } from './shared/notices';

const localWorker = 'http://127.0.0.1:8787';
/** Text-size setting (내 정보 › 글자 크기): every pixel font size is multiplied by
 * `--font-scale` (1 = 크게, the original design), down to 12px at most; the few labels drawn
 * smaller than that keep their size. Layout, spacing and canvases are untouched. */
const scaled = (_: string, px: string) => `max(${Math.min(+px, 12)}px, calc(${px}px * var(--font-scale, 1)))`;
const fontScale = {
  postcssPlugin: 'yegoom-font-scale',
  Declaration: {
    'font-size': (declaration: { value: string }) => {
      if (declaration.value.includes('--font-scale')) return;
      declaration.value = declaration.value.replace(/(\d*\.?\d+)px/g, scaled);
    },
  },
};
/** One version for all escape-room pictures and sounds: they keep their names, so the
 * URL has to change before a phone can be told to hold on to them (public/_headers). */
function escapeFiles() {
  const hash = createHash('sha256');
  for (const kind of ['art', 'audio']) for (const file of readdirSync(`public/escape/${kind}`).sort())
    hash.update(file).update(readFileSync(`public/escape/${kind}/${file}`));
  return hash.digest('hex').slice(0, 10);
}
/** `virtual:notice-ids`: the ids of the posts, for the unread count on the first screen (src/notices-unread.ts).
 * This file is the configuration's own dependency, so the development server starts again when a post is added. */
const noticeIds = {
  name: 'yegoom-notice-ids',
  resolveId: (id: string) => id === 'virtual:notice-ids' ? '\0notice-ids' : null,
  load: (id: string) => id === '\0notice-ids' ? `export default ${JSON.stringify(NOTICES.map(notice => notice.id))};` : null,
};
export default defineConfig({
  // While 예굼탐정단 is closed, the file that judges it in the browser (and so holds every answer) is left out of the build.
  define: { 'import.meta.env.VITE_ESCAPE_FILES': JSON.stringify(escapeFiles()), 'import.meta.env.VITE_MYSTERY_OPEN': JSON.stringify(FEATURES.mystery) },
  plugins: [react(), noticeIds],
  css: { postcss: { plugins: [fontScale] } },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: localWorker,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (upstream, request) => {
            // Vite is the development app's origin. Rewrite only verified
            // same-origin requests for the separate local Worker process.
            // Cross-site or missing origins remain rejected by the Worker.
            if (request.headers.origin === `http://${request.headers.host}`) {
              upstream.setHeader('Origin', localWorker);
            }
          });
        },
      },
    },
  },
  build: { outDir: 'dist', manifest: true, sourcemap: false,
    rollupOptions: { input: ['index.html', 'escape/index.html'] } },
});
