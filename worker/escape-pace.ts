import type { Episode } from '../shared/season';

/** The least time a person needs to clear an episode: walking to everything without reading a word.
 * Kept well under a fast human, because its only job is to keep scripts that answer in
 * milliseconds off the ranking. The played time is the browser's own count (only it knows when the
 * screen was showing), so this floor is also the best time a tampered count can claim. On
 * 2026-12-30 the fastest real records were 11 to 17 minutes for episodes 101 to 105, so the floors
 * went from 30-45 seconds to a minute and a half and two minutes. A person faster than that waits
 * and presses again; nothing is lost. */
const SHORTEST: Record<Episode, number> = { 101: 90_000, 102: 120_000, 103: 120_000, 104: 120_000, 105: 120_000, 106: 120_000, 107: 120_000, 108: 120_000, 109: 120_000, 110: 120_000 };
export const shortestClear = (episode: Episode) => SHORTEST[episode];
