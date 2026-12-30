import type { ArcadeGame } from '../shared/balance';

/** A solo game is scored by playing the recorded moves again, so a script could send a whole run the instant it starts.
 * The server knows when the run started: a record may not cover more play than the time that has passed since.
 * This does not tell a practised hand from a script that waits (docs/decisions.md): it only keeps a record tied to the
 * time it takes to play. The browser starts its clock after the start is answered, so a real run always has time to spare. */
const SLACK_MS = 2_000;
/** The least one curling stone or one penalty kick takes on screen, well under the animation itself. */
const TRY_MS: Record<ArcadeGame, number> = { curling: 2_000, penalty: 1_000 };

export const coversPlay = (startedAt: string, now: number, playedMs: number) => now - Date.parse(startedAt) + SLACK_MS >= playedMs;
export const arcadePlayMs = (game: ArcadeGame, tries: number) => tries * TRY_MS[game];
