// 예굼탐정단 — what a run may read. Shared by the preview client and the Worker,
// so both hand the screens exactly the same view.
import { missingOf } from './engine';
import { PUZZLE_IDS, type EpisodeRules, type EpisodeSecrets, type MysteryRun, type MysteryView } from './types';

export function viewOf(run: MysteryRun, rules: EpisodeRules, secrets: EpisodeSecrets): MysteryView {
  const pick = <T,>(ids: readonly string[], from: Record<string, T>) => Object.fromEntries(ids.filter(id => from[id]).map(id => [id, from[id]!]));
  const hints: MysteryView['hints'] = {};
  for (const id of PUZZLE_IDS) if (run.hintLevels[id]) hints[id] = rules.hints[id].slice(0, run.hintLevels[id]);
  const missing = Object.fromEntries(PUZZLE_IDS.map(id => [id, run.solvedPuzzleIds.includes(id) ? [] : missingOf(run, rules.puzzles[id].requires)])) as MysteryView['missing'];
  return {
    run, hints, missing,
    clues: pick(run.evidenceIds, secrets.clues),
    solvedNotes: pick(run.solvedPuzzleIds, secrets.solvedNotes as Record<string, string>),
    leaveNotice: run.evidenceIds.includes(secrets.unfinishedTraceClueId) && !run.evidenceIds.includes(rules.ending.trueEvidenceId),
    ending: run.status === 'completed' && run.ending ? { id: run.ending, ...secrets.endings[run.ending] } : null,
  };
}
