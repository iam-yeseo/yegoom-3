import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';

let server: ReturnType<typeof createLocalD1>;
beforeAll(async () => { server = createLocalD1({ script: 'export default { fetch: () => Response.json({ kept: true }, { status: 401, headers: { "Retry-After": "7" } }) };' }); await server.ready; });
afterAll(async () => { await server.dispose(); });

it('keeps an answer readable when the garbage collector runs before a test reads it', async () => {
  setFlagsFromString('--expose-gc');
  const collect = runInNewContext('gc') as () => void;
  const first = await server.dispatchFetch('http://localhost/');
  await (await server.dispatchFetch('http://localhost/')).text();
  collect();
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(first.status).toBe(401);
  expect(first.headers.get('retry-after')).toBe('7');
  expect(await first.json()).toEqual({ kept: true });
});
