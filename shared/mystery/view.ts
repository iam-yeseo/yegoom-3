// 예굼탐정단 — what a run may read. Shared by the preview client and the Worker,
// so both hand the screens exactly the same view.
import { missingOf, trueReady } from './engine';
import { PUZZLE_IDS, type ClueContent, type EpisodeRules, type EpisodeSecrets, type MysteryRun, type MysteryView } from './types';

export function viewOf(run: MysteryRun, rules: EpisodeRules, secrets: EpisodeSecrets): MysteryView {
  const pick = <T,>(ids: readonly string[], from: Record<string, T>) => Object.fromEntries(ids.filter(id => from[id]).map(id => [id, from[id]!]));
  const hints: MysteryView['hints'] = {};
  for (const id of PUZZLE_IDS) if (run.hintLevels[id]) hints[id] = rules.hints[id].slice(0, run.hintLevels[id]);
  const missing = Object.fromEntries(PUZZLE_IDS.map(id => [id, run.solvedPuzzleIds.includes(id) ? [] : missingOf(run, rules.puzzles[id].requires)])) as MysteryView['missing'];
  // A record can grow once a puzzle is solved; until then only its first lines are sent.
  const clues: Record<string, ClueContent> = {};
  for (const id of run.evidenceIds) {
    const clue = secrets.clues[id];
    if (!clue) continue;
    const { more, ...shown } = clue;
    clues[id] = more && run.solvedPuzzleIds.includes(more.solved) ? { ...shown, lines: [...shown.lines, ...more.lines] } : shown;
  }
  const { trueEvidenceId, traceEvidenceId } = rules.ending;
  const leaveNotice = trueReady(run, rules) ? null : run.evidenceIds.includes(trueEvidenceId) ? 'unread'
    : !traceEvidenceId || run.evidenceIds.includes(traceEvidenceId) ? 'trace' : null;
  const done = run.status === 'completed' && run.ending;
  return {
    run, hints, missing, clues, leaveNotice,
    items: pick(run.inventoryIds, secrets.items),
    solvedNotes: pick(run.solvedPuzzleIds, secrets.solvedNotes as Record<string, string>),
    ending: done ? { id: done, ...secrets.endings[done] } : null,
    bridge: done ? secrets.bridge : null,
  };
}
