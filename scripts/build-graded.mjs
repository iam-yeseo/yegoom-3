// The app as it will be once every doll has its name and its grade, for tests and for looking at:
//   node scripts/build-graded.mjs [list.json] [folder]
// Only shared/doll-list.json is exchanged, in this artifact alone. What is deployed is always built
// by `npm run build` from the list in the repository. scripts/e2e-server.mjs takes the same list for
// its Worker (E2E_DOLL_LIST) and serves this folder (E2E_DIST).
import { build } from 'vite';
import { dollList } from './doll-list-plugin.mjs';

const [list = 'tests/fixtures/doll-list.proposed.json', outDir = '.test-build/dist-graded'] = process.argv.slice(2);
await build({ logLevel: 'warn', plugins: [dollList(list)], build: { outDir, emptyOutDir: true } });
