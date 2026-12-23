// node scripts/escape-preview.mjs <folder>: a playable copy of the season, without a server.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, loadConfigFromFile } from 'vite';

const out = resolve(process.argv[2] ?? '.test-build/escape-preview');
// The app's own settings, apart from its two pages.
const { config } = await loadConfigFromFile({ command: 'build', mode: 'production' }, 'vite.config.ts');
await build({ ...config, configFile: false, root: 'scripts/escape-preview', base: './', publicDir: false, logLevel: 'warn',
  build: { outDir: out, emptyOutDir: true } });
// Fonts are named from the site's root, and this page may live in a folder.
for (const file of readdirSync(out + '/assets')) if (file.endsWith('.css'))
  writeFileSync(`${out}/assets/${file}`, readFileSync(`${out}/assets/${file}`, 'utf8').replaceAll('/fonts/', '../fonts/'));
// The first font in the list covers this game. The others are only fallbacks.
mkdirSync(out + '/fonts');
for (const file of readdirSync('public/fonts')) if (file.startsWith('tmoney')) cpSync('public/fonts/' + file, out + '/fonts/' + file);
cpSync('public/escape', out + '/escape', { recursive: true });
console.log('built', out);
