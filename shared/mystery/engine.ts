// 예굼탐정단 — the pure state engine. No DOM, no storage, no clock: the same
// code judges a run in the browser preview and in the Worker.
import {
  PUZZLE_IDS, SCENE_ORDER,
  type Accepted, type Ending, type EpisodeRules, type Feedback, type Grant, type MysteryAction, type MysteryRun, type Outcome, type PuzzleAnswer, type PuzzleId, type PuzzleRule,
  type Rejected, type Requirement, type RequirementKind, type RunTotals, type SceneId, type Transition, type UseTarget,
} from './types';

export const useKey = (itemId: string, target: UseTarget) => `${itemId}>${target.kind}:${target.id}`;
export const stepMark = (puzzleId: PuzzleId, step: string) => `${puzzleId}:${step}`;

export function createRun(rules: EpisodeRules, input: { runId: string; ownerKey: string; now: number }): MysteryRun {
  return {
    schemaVersion: 2, episodeId: rules.episodeId, contentVersion: rules.contentVersion,
    runId: input.runId, ownerKey: input.ownerKey, status: 'playing', sceneId: rules.startScene,
    inspectedIds: [], inventoryIds: [], evidenceIds: [], readStatementIds: [], readClueIds: [],
    solvedPuzzleIds: [], usedItemTargetKeys: [], marks: [], hintLevels: {}, wrongAttempts: {},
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

/** Whether the run has what the true ending asks for: the record held, and read where the episode says so. */
export function trueReady(run: MysteryRun, rules: EpisodeRules): boolean {
  const id = rules.ending.trueEvidenceId;
  return run.evidenceIds.includes(id) && (!rules.ending.trueNeedsRead || run.readClueIds.includes(id));
}
/** The one place an ending is decided. Null while the run cannot end yet. */
export function endingOf(run: MysteryRun, rules: EpisodeRules): Ending | null {
  if (!rules.ending.requires.every(id => run.solvedPuzzleIds.includes(id))) return null;
  return trueReady(run, rules) ? 'true' : 'normal';
}
/** How many steps of a step puzzle are done. */
export const stepsDone = (run: MysteryRun, puzzleId: PuzzleId, rule: PuzzleRule): number =>
  (rule.kind === 'steps' ? rule.steps.filter(step => run.marks.includes(stepMark(puzzleId, step))).length : 0);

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
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(id => typeof id === 'string');

/** Judges an answer against its rule. `invalid` is an answer of the wrong shape for that puzzle. */
function judge(rule: PuzzleRule, answer: PuzzleAnswer, state: MysteryRun, rules: EpisodeRules): 'correct' | 'wrong' | 'invalid' | 'unknown' | 'not_owned' {
  switch (rule.kind) {
    case 'code':
      // Codes stay strings so a leading zero is never lost.
      if (!('code' in answer) || typeof answer.code !== 'string' || !/^\d+$/.test(answer.code) || answer.code.length !== rule.answer.length) return 'invalid';
      return answer.code === rule.answer ? 'correct' : 'wrong';
    case 'deduction': {
      if (!('suspectId' in answer) || typeof answer.suspectId !== 'string' || !strings(answer.clueIds)) return 'invalid';
      if (answer.reasonId !== undefined && typeof answer.reasonId !== 'string') return 'invalid';
      // A reason is part of the answer exactly where the episode asks for one.
      if ((rule.reasonId === undefined) !== (answer.reasonId === undefined)) return 'invalid';
      if (!rules.suspectIds.includes(answer.suspectId) || answer.clueIds.some(id => !rules.clueIds.includes(id))) return 'unknown';
      if (answer.clueIds.some(id => !state.evidenceIds.includes(id))) return 'not_owned';
      return answer.suspectId === rule.suspectId && sameSet(answer.clueIds, rule.clueIds) && answer.reasonId === rule.reasonId ? 'correct' : 'wrong';
    }
    case 'claim': {
      if (!('claimId' in answer) || typeof answer.claimId !== 'string' || !strings(answer.clueIds)) return 'invalid';
      if (!(rules.claimIds ?? []).includes(answer.claimId) || answer.clueIds.some(id => !rules.clueIds.includes(id))) return 'unknown';
      if (answer.clueIds.some(id => !state.evidenceIds.includes(id))) return 'not_owned';
      return answer.claimId === rule.claimId && sameSet(answer.clueIds, rule.clueIds) ? 'correct' : 'wrong';
    }
    case 'pick':
      if (!('picks' in answer) || !strings(answer.picks) || new Set(answer.picks).size !== answer.picks.length || answer.picks.length !== rule.answer.length) return 'invalid';
      if (answer.picks.some(id => !rule.options.includes(id))) return 'unknown';
      return sameSet(answer.picks, rule.answer) ? 'correct' : 'wrong';
    case 'choice': {
      if (!('choices' in answer) || typeof answer.choices !== 'object' || answer.choices === null) return 'invalid';
      const fields = Object.keys(rule.answers), given = answer.choices;
      if (!sameSet(Object.keys(given), fields) || fields.some(field => typeof given[field] !== 'string')) return 'invalid';
      return fields.every(field => given[field] === rule.answers[field]) ? 'correct' : 'wrong';
    }
    case 'order':
      if (!('order' in answer) || !strings(answer.order) || !sameSet(answer.order, rule.sequence)) return 'invalid';
      return answer.order.every((id, index) => id === rule.sequence[index]) ? 'correct' : 'wrong';
    default:
      return 'invalid';
  }
}

/** Whether a feedback entry describes this (wrong) answer: every condition it names has to hold. */
function fits(entry: Feedback, answer: PuzzleAnswer, rule: PuzzleRule): boolean {
  const choices = 'choices' in answer ? answer.choices : undefined, order = 'order' in answer ? answer.order : undefined;
  const checks: boolean[] = [];
  if (entry.code !== undefined) checks.push('code' in answer && answer.code === entry.code);
  if (entry.suspectId !== undefined) checks.push('suspectId' in answer && answer.suspectId === entry.suspectId);
  if (entry.claimId !== undefined) checks.push('claimId' in answer && answer.claimId === entry.claimId);
  if (entry.clueId !== undefined) checks.push('clueIds' in answer && answer.clueIds.includes(entry.clueId));
  if (entry.when !== undefined) checks.push(!!choices && Object.entries(entry.when).every(([field, option]) => choices[field] === option));
  if (entry.wrongField !== undefined) checks.push(!!choices && rule.kind === 'choice' && choices[entry.wrongField] !== rule.answers[entry.wrongField]);
  if (entry.wrongAt !== undefined) checks.push(!!order && rule.kind === 'order' && order[entry.wrongAt] !== rule.sequence[entry.wrongAt]);
  if (entry.picked !== undefined) checks.push('picks' in answer && answer.picks.includes(entry.picked));
  return checks.length > 0 && checks.every(Boolean);
}

/** Applies one action. The input run is never mutated; a refused action
 * returns the very same run, except a judged wrong answer, which is counted. */
export function transition(state: MysteryRun, action: MysteryAction, rules: EpisodeRules): Transition {
  if (state.status === 'completed') return reject(state, 'completed');
  const outcome = accepted();
  const done = (next: MysteryRun): Transition => ({ state: next, outcome: { ...outcome, changed: next !== state } as Outcome });

  switch (action.type) {
    case 'inspect': {
      const hotspot = Object.hasOwn(rules.hotspots, action.hotspotId) ? rules.hotspots[action.hotspotId] : undefined;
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
      let next: MysteryRun = { ...state, inventoryIds: state.inventoryIds.filter(id => id !== first && id !== second) };
      next = grant(next, { items: rule.output ? [rule.output] : [], evidence: rule.grants?.evidence }, outcome);
      return done(rule.solves ? solve(next, rule.solves, rules.puzzles[rule.solves].grants, outcome) : next);
    }
    case 'useItem': {
      const { itemId, target } = action;
      const known = target.kind === 'hotspot' ? Object.hasOwn(rules.hotspots, target.id) : rules.clueIds.includes(target.id);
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
      const puzzleId = action.puzzleId, rule = rules.puzzles[puzzleId];
      if (!rule) return reject(state, 'unknown');
      if (state.solvedPuzzleIds.includes(puzzleId)) return done(state);
      if (rule.kind === 'use') return reject(state, 'invalid');
      const answer = action.answer;
      if (rule.kind === 'steps') {
        if (!('step' in answer) || typeof answer.step !== 'string' || !rule.steps.includes(answer.step)) return reject(state, 'invalid');
        const missing = missingOf(state, rule.requires);
        if (missing.length) return reject(state, 'unmet', missing);
        const count = stepsDone(state, puzzleId, rule), index = rule.steps.indexOf(answer.step);
        // A step already done is a repeat; one further ahead has to wait its turn.
        if (index < count) return done(state);
        if (index > count) return reject(state, 'invalid');
        const next = { ...state, marks: [...state.marks, stepMark(puzzleId, answer.step)] };
        return done(count + 1 === rule.steps.length ? solve(next, puzzleId, rule.grants, outcome) : next);
      }
      const verdict = judge(rule, answer, state, rules);
      if (verdict === 'invalid' || verdict === 'unknown' || verdict === 'not_owned') return reject(state, verdict);
      // Knowing the answer is not enough: the clues must have been found first.
      const missing = missingOf(state, rule.requires);
      if (missing.length) return reject(state, 'unmet', missing);
      if (verdict === 'wrong') {
        const wrongAttempts = { ...state.wrongAttempts, [puzzleId]: (state.wrongAttempts[puzzleId] ?? 0) + 1 };
        const note = rule.feedback?.find(entry => fits(entry, answer, rule))?.text;
        return { state: { ...state, wrongAttempts }, outcome: note ? { ok: false, reason: 'wrong', note } : { ok: false, reason: 'wrong' } };
      }
      return done(solve(state, puzzleId, rule.grants, outcome));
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
const texts = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 16 && value.every(text);

function parseAnswer(answer: unknown): PuzzleAnswer | null {
  if (!isRecord(answer)) return null;
  if (typeof answer.code === 'string') return answer.code.length <= 16 ? { code: answer.code } : null;
  if (text(answer.step)) return { step: answer.step };
  if (texts(answer.order)) return { order: [...answer.order] };
  if (texts(answer.picks)) return { picks: [...answer.picks] };
  if (text(answer.claimId)) return texts(answer.clueIds) ? { claimId: answer.claimId, clueIds: [...answer.clueIds] } : null;
  if (isRecord(answer.choices)) {
    const entries = Object.entries(answer.choices);
    return entries.length <= 16 && entries.every(([field, option]) => text(field) && text(option)) ? { choices: Object.fromEntries(entries) as Record<string, string> } : null;
  }
  if (!text(answer.suspectId) || !texts(answer.clueIds)) return null;
  if (answer.reasonId !== undefined && !text(answer.reasonId)) return null;
  return { suspectId: answer.suspectId, clueIds: [...answer.clueIds], ...(answer.reasonId === undefined ? {} : { reasonId: answer.reasonId }) };
}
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
      if (!(PUZZLE_IDS as readonly unknown[]).includes(value.puzzleId)) return null;
      const answer = parseAnswer(value.answer);
      return answer ? { type: 'submitPuzzle', puzzleId: value.puzzleId as PuzzleId, answer } : null;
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
  if (value.schemaVersion !== 2 || value.episodeId !== rules.episodeId || value.contentVersion !== rules.contentVersion)
    return typeof value.schemaVersion === 'number' && typeof value.contentVersion === 'string' ? { ok: false, reason: 'version' } : { ok: false, reason: 'corrupt' };
  const corrupt: ParsedRun = { ok: false, reason: 'corrupt' };
  const useKeys = rules.uses.flatMap(rule => rule.targets.map(target => useKey(rule.itemId, target)));
  const marks = PUZZLE_IDS.flatMap(id => { const rule = rules.puzzles[id]; return rule.kind === 'steps' ? rule.steps.map(step => stepMark(id, step)) : []; });
  const puzzleMap = (map: unknown, valid: (entry: unknown) => boolean) =>
    isRecord(map) && Object.entries(map).every(([key, entry]) => (PUZZLE_IDS as readonly string[]).includes(key) && valid(entry));
  if (typeof value.runId !== 'string' || !value.runId || value.ownerKey !== ownerKey) return corrupt;
  if (value.status !== 'playing' && value.status !== 'completed') return corrupt;
  if (!(SCENE_ORDER as readonly unknown[]).includes(value.sceneId)) return corrupt;
  if (!uniqueOf(value.inspectedIds, Object.keys(rules.hotspots)) || !uniqueOf(value.inventoryIds, rules.itemIds) || !uniqueOf(value.evidenceIds, rules.clueIds)
    || !uniqueOf(value.readStatementIds, rules.suspectIds) || !uniqueOf(value.readClueIds, rules.clueIds)
    || !uniqueOf(value.solvedPuzzleIds, PUZZLE_IDS) || !uniqueOf(value.usedItemTargetKeys, useKeys) || !uniqueOf(value.marks, marks)) return corrupt;
  if (!puzzleMap(value.hintLevels, level => level === 0 || level === 1 || level === 2 || level === 3) || !puzzleMap(value.wrongAttempts, count)) return corrupt;
  if (typeof value.elapsedActiveMs !== 'number' || !Number.isFinite(value.elapsedActiveMs) || value.elapsedActiveMs < 0) return corrupt;
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt)) return corrupt;
  if (value.ending !== null && value.ending !== 'normal' && value.ending !== 'true') return corrupt;
  const run = value as unknown as MysteryRun;
  if (run.readClueIds.some(id => !run.evidenceIds.includes(id))) return corrupt;
  // Steps are done in order, so the marks of a step puzzle are always its first few.
  for (const id of PUZZLE_IDS) {
    const rule = rules.puzzles[id];
    if (rule.kind === 'steps' && rule.steps.some((step, index) => run.marks.includes(stepMark(id, step)) && index > 0 && !run.marks.includes(stepMark(id, rule.steps[index - 1]!)))) return corrupt;
  }
  // An ending is stored only by `finish`, and must be the one the run earned.
  if (run.status === 'completed' ? run.ending === null || run.ending !== endingOf(run, rules) : run.ending !== null) return corrupt;
  return { ok: true, run: { ...run, sceneId: run.sceneId as SceneId } };
}
