import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { CLAW_RULES } from '../../shared/balance';
import { simulateAttempt, type Board } from '../../shared/claw-physics';
import type { BootstrapResponse, ClawCollection, ClawPlayInput, ClawResponse } from '../../shared/types';

/** Builds the app with the names and grades of the proposal, and says how a server gives it out. What is deployed never sees them. */
export function buildGraded() {
  mkdirSync('.test-build', { recursive: true });
  const E2E_DOLL_LIST = 'tests/fixtures/doll-list.proposed.json', E2E_DIST = mkdtempSync('.test-build/graded-');
  const built = spawnSync(process.execPath, ['scripts/build-graded.mjs', E2E_DOLL_LIST, E2E_DIST], { encoding: 'utf8' });
  if (built.status !== 0) throw new Error(built.stderr);
  return { env: { E2E_DOLL_LIST, E2E_DIST }, remove: () => rmSync(E2E_DIST, { recursive: true, force: true }) };
}
const doll = (id: string, type: number, x: number, y: number) => ({ id, type, x, y, radius: 32, weight: 1, angle: 0 });
/** One doll under the middle of the machine. */
export const one = (type: number): Board => [doll('1-1', type, .5, 360 / 420)];
/** Two that come out together: the claw takes the first past the second, which leans on the glass above the chute. */
export const pair = (a: number, b: number): Board => [doll('1-1', a, .5, 360 / 420), doll('1-2', b, 130 / 600, 96 / 420)];
/** Others that stay where they are, at the right wall. */
export const rest = (...types: number[]): Board => types.map((type, i) => doll(`1-${30 - i}`, type, .93, (384 - i * 50) / 420));
/** What a player of the proposal has: nine kinds, twenty-one dolls. */
export const some: ClawCollection = { counts: { 1: 3, 2: 1, 3: 4, 5: 2, 7: 1, 8: 5, 10: 2, 12: 1, 14: 2 },
  first: Object.fromEntries([1, 2, 5, 7, 8, 10, 12, 14].map(id => [id, '2026-10-12T15:30:00.000Z'])) };

/** One login for all tests of a file: the Worker lets an account in only so many times in a quarter of an hour. */
let session: Promise<Awaited<ReturnType<ReturnType<Page['context']>['cookies']>>> | undefined;
async function signIn(page: Page, base: string) {
  session ??= page.request.post(base + '/api/auth/login', { headers: { Origin: base, 'CF-Connecting-IP': '192.0.2.170' }, data: { username: 'min', password: 'e2e-only-password-2026' } })
    .then(answer => { expect(answer.status()).toBe(200); return page.context().cookies(); });
  await page.context().addCookies(await session);
}
/** A signed-in player at a machine that holds exactly `board`. The claw never slips, and what it brings
 * up is counted as the Worker counts it. `next` is the machine after this one. */
export async function machineWith(page: Page, base: string, { board, collection = some, next, lost = 0 }: {
  board: Board; collection?: ClawCollection; next?: Board;
  /** How many answers to a play get lost on their way. */
  lost?: number;
}) {
  await signIn(page, base);
  const bootstrap = await (await page.request.get(base + '/api/bootstrap')).json() as BootstrapResponse;
  let state: ClawResponse = { coins: 5, serverNow: Date.parse(bootstrap.serverTime), isAdmin: false, board, generation: 1, version: 0, nextPlayAt: 0 };
  let counts = { ...collection.counts };
  const plays: ClawPlayInput[] = [], first = { ...collection.first };
  await page.route('**/api/bootstrap', route => route.fulfill({ json: { ...bootstrap, announcements: [], claw: state } }));
  await page.route('**/api/claw', route => route.fulfill({ json: { ...state, result: undefined } }));
  await page.route('**/api/claw/collection', route => route.fulfill({ json: { ...collection, counts, first } }));
  await page.route('**/api/claw/play', async route => {
    const input = route.request().postDataJSON() as ClawPlayInput, again = plays.some(play => play.requestId === input.requestId);
    plays.push(input);
    if (!again) {
      const sim = simulateAttempt(state.board, { x: input.x, stop: input.stop, pickup: 1, carry: 1 }), n = sim.prizes.length, cleared = !sim.board.length;
      const before = Object.fromEntries(sim.prizes.map(prize => [prize.type, counts[prize.type] ?? 0]));
      counts = { ...counts };
      for (const { type } of sim.prizes) { if (!counts[type]) first[type] = bootstrap.serverTime; counts[type] = (counts[type] ?? 0) + 1; }
      state = { ...state, coins: state.coins - 1, version: state.version + 1, generation: state.generation + Number(cleared), board: cleared ? next ?? rest(1, 2, 3) : sim.board,
        result: { requestId: input.requestId, playId: `fixture-${input.requestId}`, engine: CLAW_RULES.engine, x: input.x, stop: input.stop ?? null,
          grip: { pickup: 1, carry: 1, strong: true }, caught: n > 0, prizes: sim.prizes, doll: sim.prizes[0] ?? null, before,
          target: sim.target, points: n * CLAW_RULES.dollScore + (cleared ? CLAW_RULES.clearScore : 0), gold: n * CLAW_RULES.dollGold + (cleared ? CLAW_RULES.clearGold : 0),
          clearBonus: cleared ? CLAW_RULES.clearScore : 0, clearGold: cleared ? CLAW_RULES.clearGold : 0, cleared, released: sim.released, reason: sim.reason } };
    }
    if (plays.length <= lost) return route.abort('failed');
    return route.fulfill({ json: { ...state, ...(again ? { replayed: true } : {}) } });
  });
  await page.goto(`${base}/#/play/claw`);
  await expect(page.locator('.claw-cabinet')).toHaveAttribute('data-state', 'idle');
  await expect(page.getByRole('region', { name: '남은 횟수' })).toContainText('5회');
  return { plays };
}
/** Plays once, straight down in the middle of the machine. A held key can run past it on a busy computer, so short taps bring it back. */
export async function catchIt(page: Page) {
  const at = async () => Number((await page.locator('.claw-glass canvas').getAttribute('aria-label'))!.match(/(\d+)퍼센트/)![1]);
  await page.getByRole('button', { name: '뽑기 시작', exact: true }).click();
  await expect(page.locator('.claw-cabinet')).toHaveAttribute('data-state', 'ready');
  await page.keyboard.down('ArrowRight');
  await expect.poll(at, { intervals: [20] }).toBeGreaterThanOrEqual(44);
  await page.keyboard.up('ArrowRight');
  await expect(async () => {
    const x = await at();
    if (x < 48) await page.keyboard.press('ArrowRight', { delay: 20 });
    if (x > 52) await page.keyboard.press('ArrowLeft', { delay: 20 });
    expect(x).toBeGreaterThanOrEqual(48);
    expect(x).toBeLessThanOrEqual(52);
  }).toPass({ intervals: [30], timeout: 6000 });
  await page.getByRole('button', { name: '집게 내리기', exact: true }).click();
}
