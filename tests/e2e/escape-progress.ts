import { expect, test, type Page } from '@playwright/test';
import { episodes, type Episode, type EscapeRun, type EscapeState } from '../../shared/escape';
import { machineFor, scenes } from '../../shared/season';
import { demos } from '../../worker/demos';

// Reach later chapters with regular signed-in moves. The database and unlocks use
// the same route as the player, including the final server-scored operation.
export async function clearEarlierEpisodes(page: Page, username: string, target: Episode) {
  const headers = {
    Origin: new URL(test.info().project.use.baseURL!).origin,
    'X-Expected-User-Id': 'e2e-' + username,
  };
  const path = '/api/escape/arcade';
  for (const episode of episodes) {
    if (episode >= target) break;
    const url = path + '?episode=' + episode;
    const state = await (await page.request.get(url)).json() as EscapeState;
    if (state.best) continue;
    expect(state.canPlay).toBe(true);
    let run: EscapeRun | null = state.run;
    async function send(action: object) {
      const response = await page.request.post(url, {
        headers, data: { ...action, id: run?.id ?? null, revision: run?.revision ?? 0 },
      });
      expect(response.status()).toBe(200);
      const result = await response.json() as EscapeState;
      run = result.run;
      return result;
    }
    const { run: started } = await send({ type: 'start', season: 1 });
    for (const point of scenes[episode]) {
      const d = machineFor(episode, started!.workshop!, point);
      const result = await send({ type: 'operate', station: point.id, moves: d ? demos[d.kind + episode][d.v] : [] });
      if (point === scenes[episode].at(-1)) {
        expect(result.run?.phase).toBe('done');
        expect(result.unlockedThrough).toBeGreaterThan(episode);
      }
    }
  }
}
