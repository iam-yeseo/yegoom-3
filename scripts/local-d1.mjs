import { Miniflare } from 'miniflare';

/** The same D1 binding used by integration tests and the local read-cost measurements. */
export function createLocalD1({ script = 'export default { fetch() { return new Response("ok"); } };', persistence, bindings = {} } = {}) {
  return new Miniflare({
    cf: false,
    resourcePersistencePath: persistence,
    workers: [{ config: {
      name: 'yegoom-test', compatibilityDate: '2026-08-06',
      manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents: script } } },
      env: { ...Object.fromEntries(Object.entries(bindings).map(([name, value]) => [name, { type: 'text', value }])), DB: { type: 'd1', id: 'DB' } },
    } }],
  });
}
