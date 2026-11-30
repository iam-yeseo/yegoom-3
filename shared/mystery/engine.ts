// 예굼탐정단 — the pure state engine. No DOM, no storage, no clock: the same
// code can judge a run in the browser preview and, later, in the Worker.
import {
  PUZZLE_IDS, SCENE_ORDER,
  type Accepted, type Ending, type EpisodeRules, type Grant, type MysteryAction, type MysteryRun, type Outcome, type PuzzleId,
  type Rejected, type Requirement, type RequirementKind, type RunTotals, type SceneId, type Transition, type UseTarget,
} from './types';

export const useKey = (itemId: string, target: UseTarget) => `${itemId}>${target.kind}:${target.id}`;

export function createRun(rules: EpisodeRules, input: { runId: string; ownerKey: string; now: number }): MysteryRun {
  return {
    schemaVersion: 1, episodeId: rules.episodeId, contentVersion: rules.contentVersion,
    runId: input.runId, ownerKey: input.ownerKey, status: 'playing', sceneId: rules.startScene,
    inspectedIds: [], inventoryIds: [], evidenceIds: [], readStatementIds: [], readClueIds: [],
    solvedPuzzleIds: [], usedItemTargetKeys: [], hintLevels: {}, wrongAttempts: {},
    elapsedActiveMs: 0, ending: null, updatedAt: input.now,
  };
}

const FIELD: Record<RequirementKind, keyof MysteryRun> = {
  inspected: 'inspectedIds', items: 'inventoryIds', evidence: 'evidenceIds', readClues: 'readClueIds',
  readStatements: 'readStatementIds', solved: 'solvedPuzzleIds', usedKeys: 'usedItemTargetKeys',
};
/** Which kinds of prerequisite a run still lacks (empty when it is satisfied). */
export function missingOf(run: MysteryRun, requires: Requirement): RequirementKind[] {
  return (Object.keys(FIELD) as RequirementKind[]).filter(kind => {
    const held = run[FIELD[kind]] as readonly string[];
    return (requires[kind] ?? []).some(id => !held.includes(id));
  });
}
export const meets = (run: MysteryRun, requires: Requirement) => missingOf(run, requires).length === 0;

/** The one place an ending is decided. Null while the run cannot end yet. */
export function endingOf(run: MysteryRun, rules: EpisodeRules): Ending | null {
  if (!rules.ending.requires.every(id => run.solvedPuzzleIds.includes(id))) return null;
  return run.evidenceIds.includes(rules.ending.trueEvidenceId) ? 'true' : 'normal';
}

export function totalsOf(run: MysteryRun): RunTotals {
  const sum = (values: Partial<Record<PuzzleId, number>>) => Object.values(values).reduce<number>((total, value) => total + (value ?? 0), 0);
  return { hintSteps: sum(run.hintLevels), wrongAttempts: sum(run.wrongAttempts), evidence: run.evidenceIds.length, elapsedActiveMs: run.elapsedActiveMs };
}

const reject = (state: MysteryRun, reason: Rejected['reason'], missing?: RequirementKind[]): Transition =>
  ({ state, outcome: missing ? { ok: false, reason, missing } : { ok: false, reason } });
const accepted = (): Accepted => ({ ok: true, changed: false, gainedItems: [], lostItems: [], gainedEvidence: [], solved: [] });
const add = <T,>(list: readonly T[], value: T): T[] => (list.includes(value) ? [...list] : [...list, value]);

/** Hands out a reward once: whatever the run already holds is skipped. */
function grant(state: MysteryRun, grants: Grant | undefined, outcome: Accepted): MysteryRun {
  let next = state;
  for (const id of grants?.items ?? []) if (!next.inventoryIds.includes(id)) { next = { ...next, inventoryIds: [...next.inventoryIds, id] }; outcome.gainedItems.push(id); }
  for (const id of grants?.evidence ?? []) if (!next.evidenceIds.includes(id)) { next = { ...next, evidenceIds: [...next.evidenceIds, id] }; outcome.gainedEvidence.push(id); }
  return next;
}
function solve(state: MysteryRun, puzzleId: PuzzleId, grants: Grant, outcome: Accepted): MysteryRun {
  if (state.solvedPuzzleIds.includes(puzzleId)) return state;
  outcome.solved.push(puzzleId);
  return grant({ ...state, solvedPuzzleIds: [...state.solvedPuzzleIds, puzzleId] }, grants, outcome);
}
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set(a).size === a.length && a.every(id => b.includes(id));

/** Applies one action. The input run is never mutated; a refused action
 * returns the very same run, except a judged wrong answer, which is counted. */
export function transition(state: MysteryRun, action: MysteryAction, rules: EpisodeRules): Transition {
  if (state.status === 'completed') return reject(state, 'completed');
  const outcome = accepted();
  const done = (next: MysteryRun): Transition => ({ state: next, outcome: { ...outcome, changed: next !== state } as Outcome });

  switch (action.type) {
    case 'inspect': {
      const hotspot = rules.hotspots[action.hotspotId];
      if (!hotspot) return reject(state, 'unknown');
      const seen = state.inspectedIds.includes(action.hotspotId) ? state : { ...state, inspectedIds: [...state.inspectedIds, action.hotspotId] };
      return done(grant(seen, hotspot.grants, outcome));
    }
    case 'readClue': {
      if (!rules.clueIds.includes(action.clueId)) return reject(state, 'unknown');
      if (!state.evidenceIds.includes(action.clueId)) return reject(state, 'not_owned');
      return done(state.readClueIds.includes(action.clueId) ? state : { ...state, readClueIds: [...state.readClueIds, action.clueId] });
    }
    case 'readStatement': {
      if (!rules.suspectIds.includes(action.suspectId)) return reject(state, 'unknown');
      const missing = missingOf(state, rules.statementRequires);
      if (missing.length) return reject(state, 'unmet', missing);
      return done(state.readStatementIds.includes(action.suspectId) ? state : { ...state, readStatementIds: [...state.readStatementIds, action.suspectId] });
    }
    case 'combine': {
      const [first, second] = action.itemIds;
      if (![first, second].every(id => rules.itemIds.includes(id))) return reject(state, 'unknown');
      if (![first, second].every(id => state.inventoryIds.includes(id))) return reject(state, 'not_owned');
      const rule = first === second ? undefined : rules.combines.find(candidate => candidate.inputs.includes(first) && candidate.inputs.includes(second));
      if (!rule) return reject(state, 'no_effect');
      outcome.lostItems.push(first, second);
      return done(grant({ ...state, inventoryIds: state.inventoryIds.filter(id => id !== first && id !== second) }, { items: [rule.output] }, outcome));
    }
    case 'useItem': {
      const { itemId, target } = action;
      const known = target.kind === 'hotspot' ? !!rules.hotspots[target.id] : rules.clueIds.includes(target.id);
      if (!rules.itemIds.includes(itemId) || !known) return reject(state, 'unknown');
      if (!state.inventoryIds.includes(itemId) || target.kind === 'clue' && !state.evidenceIds.includes(target.id)) return reject(state, 'not_owned');
      const rule = rules.uses.find(candidate => candidate.itemId === itemId && candidate.targets.some(to => to.kind === target.kind && to.id === target.id));
      if (!rule) return reject(state, 'no_effect');
      const missing = missingOf(state, rule.requires);
      if (missing.length) return reject(state, 'unmet', missing);
      // Every target of one rule leads to the same result, so all are marked used together.
      let next = state;
      for (const to of rule.targets) next = { ...next, usedItemTargetKeys: add(next.usedItemTargetKeys, useKey(itemId, to)) };
      if (next.usedItemTargetKeys.length === state.usedItemTargetKeys.length) next = state;
      next = grant(next, rule.grants, outcome);
      return done(rule.solves ? solve(next, rule.solves, rules.puzzles[rule.solves].grants, outcome) : next);
    }
    case 'submitPuzzle': {
      const rule = rules.puzzles[action.puzzleId];
      if (!rule) return reject(state, 'unknown');
      if (state.solvedPuzzleIds.includes(action.puzzleId)) return done(state);
      if (rule.kind === 'use') return reject(state, 'invalid');
      const answer = action.answer;
      let correct: boolean;
      if (rule.kind === 'code') {
        // Codes stay strings so a leading zero is never lost.
        if (!('code' in answer) || typeof answer.code !== 'string' || !/^\d+$/.test(answer.code) || answer.code.length !== rule.answer.length) return reject(state, 'invalid');
        correct = answer.code === rule.answer;
      } else {
        if (!('suspectId' in answer) || typeof answer.suspectId !== 'string' || !Array.isArray(answer.clueIds) || answer.clueIds.some(id => typeof id !== 'string')) return reject(state, 'invalid');
        if (!rules.suspectIds.includes(answer.suspectId) || answer.clueIds.some(id => !rules.clueIds.includes(id))) return reject(state, 'unknown');
        if (answer.clueIds.some(id => !state.evidenceIds.includes(id))) return reject(state, 'not_owned');
        correct = answer.suspectId === rule.suspectId && sameSet(answer.clueIds, rule.clueIds);
      }
      // Knowing the answer is not enough: the clues must have been found first.
      const missing = missingOf(state, rule.requires);
      if (missing.length) return reject(state, 'unmet', missing);
      if (!correct) {
        const wrongAttempts = { ...state.wrongAttempts, [action.puzzleId]: (state.wrongAttempts[action.puzzleId] ?? 0) + 1 };
        return reject({ ...state, wrongAttempts }, 'wrong');
      }
      return done(solve(state, action.puzzleId, rule.grants, outcome));
    }
    case 'requestHint': {
      const texts = rules.hints[action.puzzleId];
      if (!texts || ![1, 2, 3].includes(action.level)) return reject(state, 'unknown');
      const opened = state.hintLevels[action.puzzleId] ?? 0;
      if (action.level > opened + 1) return reject(state, 'hint_order');
      outcome.hint = { puzzleId: action.puzzleId, level: action.level, text: texts[action.level - 1]! };
      // Reopening a hint is free; only the next level counts.
      return done(action.level <= opened ? state : { ...state, hintLevels: { ...state.hintLevels, [action.puzzleId]: action.level } });
    }
    case 'finish': {
      const ending = endingOf(state, rules);
      if (!ending) return reject(state, 'unmet', ['solved']);
      outcome.ending = ending;
      return done({ ...state, status: 'completed', ending });
    }
    default:
      return reject(state, 'unknown');
  }
}

// ── Untrusted input ────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 64;
/** Shapes an action that arrived over the network. Anything that is not exactly
 * one of the eight actions is null; ids are judged later by `transition`. */
export function parseAction(value: unknown): MysteryAction | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'inspect': return text(value.hotspotId) ? { type: 'inspect', hotspotId: value.hotspotId } : null;
    case 'readClue': return text(value.clueId) ? { type: 'readClue', clueId: value.clueId } : null;
    case 'readStatement': return text(value.suspectId) ? { type: 'readStatement', suspectId: value.suspectId } : null;
    case 'combine': {
      const ids = value.itemIds;
      return Array.isArray(ids) && ids.length === 2 && text(ids[0]) && text(ids[1]) ? { type: 'combine', itemIds: [ids[0], ids[1]] } : null;
    }
    case 'useItem': {
      const target = value.target;
      if (!text(value.itemId) || !isRecord(target) || target.kind !== 'hotspot' && target.kind !== 'clue' || !text(target.id)) return null;
      return { type: 'useItem', itemId: value.itemId, target: { kind: target.kind, id: target.id } };
    }
    case 'submitPuzzle': {
      const answer = value.answer;
      if (!(PUZZLE_IDS as readonly unknown[]).includes(value.puzzleId) || !isRecord(answer)) return null;
      const puzzleId = value.puzzleId as PuzzleId;
      if (typeof answer.code === 'string') return answer.code.length <= 16 ? { type: 'submitPuzzle', puzzleId, answer: { code: answer.code } } : null;
      const clueIds = answer.clueIds;
      if (!text(answer.suspectId) || !Array.isArray(clueIds) || clueIds.length > 16 || !clueIds.every(text)) return null;
      return { type: 'submitPuzzle', puzzleId, answer: { suspectId: answer.suspectId, clueIds: [...clueIds] } };
    }
    case 'requestHint':
      return (PUZZLE_IDS as readonly unknown[]).includes(value.puzzleId) && (value.level === 1 || value.level === 2 || value.level === 3)
        ? { type: 'requestHint', puzzleId: value.puzzleId as PuzzleId, level: value.level } : null;
    case 'finish': return { type: 'finish' };
    default: return null;
  }
}

// ── Saved runs ─────────────────────────────────────────────────────────────

export type ParsedRun = { ok: true; run: MysteryRun } | { ok: false; reason: 'corrupt' | 'version' };

const uniqueOf = (value: unknown, allowed: readonly string[]): value is string[] =>
  Array.isArray(value) && value.every(id => typeof id === 'string' && allowed.includes(id)) && new Set(value).size === value.length;
const count = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** Reads a stored run strictly: any field of the wrong type, an id the episode
 * does not know or a state the engine could not have produced is `corrupt`;
 * a save from other content or another schema is `version`. Nothing is repaired. */
export function parseRun(raw: string, rules: EpisodeRules, ownerKey: string): ParsedRun {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { ok: false, reason: 'corrupt' }; }
  if (!isRecord(value)) return { ok: false, reason: 'corrupt' };
  if (value.schemaVersion !== 1 || value.episodeId !== rules.episodeId || value.contentVersion !== rules.contentVersion)
    return typeof value.schemaVersion === 'number' && typeof value.contentVersion === 'string' ? { ok: false, reason: 'version' } : { ok: false, reason: 'corrupt' };
  const corrupt: ParsedRun = { ok: false, reason: 'corrupt' };
  const useKeys = rules.uses.flatMap(rule => rule.targets.map(target => useKey(rule.itemId, target)));
  const puzzleMap = (map: unknown, valid: (entry: unknown) => boolean) =>
    isRecord(map) && Object.entries(map).every(([key, entry]) => (PUZZLE_IDS as readonly string[]).includes(key) && valid(entry));
  if (typeof value.runId !== 'string' || !value.runId || value.ownerKey !== ownerKey) return corrupt;
  if (value.status !== 'playing' && value.status !== 'completed') return corrupt;
  if (!(SCENE_ORDER as readonly unknown[]).includes(value.sceneId)) return corrupt;
  if (!uniqueOf(value.inspectedIds, Object.keys(rules.hotspots)) || !uniqueOf(value.inventoryIds, rules.itemIds) || !uniqueOf(value.evidenceIds, rules.clueIds)
    || !uniqueOf(value.readStatementIds, rules.suspectIds) || !uniqueOf(value.readClueIds, rules.clueIds)
    || !uniqueOf(value.solvedPuzzleIds, PUZZLE_IDS) || !uniqueOf(value.usedItemTargetKeys, useKeys)) return corrupt;
  if (!puzzleMap(value.hintLevels, level => level === 0 || level === 1 || level === 2 || level === 3) || !puzzleMap(value.wrongAttempts, count)) return corrupt;
  if (typeof value.elapsedActiveMs !== 'number' || !Number.isFinite(value.elapsedActiveMs) || value.elapsedActiveMs < 0) return corrupt;
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt)) return corrupt;
  if (value.ending !== null && value.ending !== 'normal' && value.ending !== 'true') return corrupt;
  const run = value as unknown as MysteryRun;
  if (run.readClueIds.some(id => !run.evidenceIds.includes(id))) return corrupt;
  // An ending is stored only by `finish`, and must be the one the run earned.
  if (run.status === 'completed' ? run.ending === null || run.ending !== endingOf(run, rules) : run.ending !== null) return corrupt;
  return { ok: true, run: { ...run, sceneId: run.sceneId as SceneId } };
}
