import type { CaseEpisode } from '../shared/case';
import type { Episode, EscapeRun } from '../shared/escape';
import { scenes } from '../shared/season';

const READ_MS = 1_000, DEVICE_MS = 4_000, FIRST_RELEASE_MS = 15_000;

/** Walking to everything in the rebuilt first episode takes longer than this without reading a word. */
const CASE_MS = 30_000;

/** The least time a person needs to clear an episode: walk to every object, open it,
 * and work each device by hand. Kept well under a fast human, because its only job is
 * to keep scripts that answer in milliseconds off the ranking. */
export function shortestClear(episode: Episode | CaseEpisode, run: EscapeRun): number {
  if (episode === 101) return CASE_MS;
  if (!run.workshop) return FIRST_RELEASE_MS;
  return scenes[episode].reduce((ms, site) => ms + (site.kind === 'note' || site.kind === 'door' ? READ_MS : DEVICE_MS), 0);
}
