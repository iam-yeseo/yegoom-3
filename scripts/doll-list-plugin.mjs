import { readFileSync } from 'node:fs';

const LIST = /[\\/]shared[\\/]doll-list\.json$/;
/** For Vite. */
export const dollList = path => ({ name: 'yegoom-doll-list', enforce: 'pre', load: id => LIST.test(id) ? readFileSync(path, 'utf8') : undefined });
/** For esbuild. */
export const dollListBundle = path => ({ name: 'yegoom-doll-list', setup(bundle) {
  bundle.onLoad({ filter: LIST }, () => ({ contents: readFileSync(path, 'utf8'), loader: 'json' }));
} });
