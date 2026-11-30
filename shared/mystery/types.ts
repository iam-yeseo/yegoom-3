// 예굼탐정단 (image point-and-click mystery) — types shared by the pure engine,
// the local preview client and, later, the Worker. Kept apart from shared/types.ts:
// `GameId` there belongs to the prediction games.

export type SceneId = 'north' | 'east' | 'south' | 'west';
export const SCENE_ORDER: readonly SceneId[] = ['north', 'east', 'south', 'west'];
export type PuzzleId = 'p1' | 'p2' | 'p3' | 'p4' | 'p5';
export const PUZZLE_IDS: readonly PuzzleId[] = ['p1', 'p2', 'p3', 'p4', 'p5'];
export type Ending = 'normal' | 'true';
export type HintLevel = 0 | 1 | 2 | 3;

/** One play-through. Everything here is progress shared by whoever plays the
 * run; what a single viewer is looking at (open dialog, chosen item, typed
 * digits) is UI state and is never stored. `sceneId` is the one exception: it
 * only remembers where a solo player left off. */
export interface MysteryRun {
  schemaVersion: 1;
  episodeId: 'ep01';
  contentVersion: string;
  runId: string;
  /** Separates the preview's save from each signed-in player's. */
  ownerKey: string;
  status: 'playing' | 'completed';
  sceneId: SceneId;
  inspectedIds: string[];
  inventoryIds: string[];
  evidenceIds: string[];
  readStatementIds: string[];
  readClueIds: string[];
  solvedPuzzleIds: PuzzleId[];
  usedItemTargetKeys: string[];
  hintLevels: Partial<Record<PuzzleId, HintLevel>>;
  wrongAttempts: Partial<Record<PuzzleId, number>>;
  elapsedActiveMs: number;
  ending: Ending | null;
  updatedAt: number;
}

export interface Hotspot {
  id: string;
  sceneId: SceneId;
  label: string;
  /** Position inside the 4:3 scene frame, 0..1. */
  rect: { x: number; y: number; width: number; height: number };
  /** Names a predefined action (never code). */
  actionId: string;
}

export type UseTarget = { kind: 'hotspot' | 'clue'; id: string };
export type PuzzleAnswer = { code: string } | { suspectId: string; clueIds: string[] };

/** The only inputs the engine accepts. Moving between scenes, opening dialogs
 * and the play clock are local UI matters and are not actions. */
export type MysteryAction =
  | { type: 'inspect'; hotspotId: string }
  | { type: 'readClue'; clueId: string }
  | { type: 'readStatement'; suspectId: string }
  | { type: 'combine'; itemIds: [string, string] }
  | { type: 'useItem'; itemId: string; target: UseTarget }
  | { type: 'submitPuzzle'; puzzleId: PuzzleId; answer: PuzzleAnswer }
  | { type: 'requestHint'; puzzleId: PuzzleId; level: 1 | 2 | 3 }
  | { type: 'finish' };

/** What must already be true of a run. Every listed id has to be present. */
export interface Requirement {
  inspected?: readonly string[];
  items?: readonly string[];
  evidence?: readonly string[];
  readClues?: readonly string[];
  readStatements?: readonly string[];
  solved?: readonly PuzzleId[];
  usedKeys?: readonly string[];
}
export type RequirementKind = keyof Requirement;

export interface Grant { items?: readonly string[]; evidence?: readonly string[] }

interface PuzzleBase { requires: Requirement; grants: Grant }
export type PuzzleRule =
  | (PuzzleBase & { kind: 'code'; answer: string })
  | (PuzzleBase & { kind: 'deduction'; suspectId: string; clueIds: readonly string[] })
  /** Solved by using an item, never by submitting an answer. */
  | (PuzzleBase & { kind: 'use' });

export interface CombineRule { inputs: readonly [string, string]; output: string }
export interface UseRule {
  itemId: string;
  targets: readonly UseTarget[];
  requires: Requirement;
  grants: Grant;
  solves?: PuzzleId;
}

/** The judging side of an episode: answers, prerequisites and rewards. In the
 * preview it ships with the local client; with a server it stays on the server. */
export interface EpisodeRules {
  episodeId: 'ep01';
  contentVersion: string;
  startScene: SceneId;
  hotspots: Readonly<Record<string, { sceneId: SceneId; grants?: Grant }>>;
  itemIds: readonly string[];
  clueIds: readonly string[];
  suspectIds: readonly string[];
  /** Statements can be read once this is satisfied. */
  statementRequires: Requirement;
  puzzles: Readonly<Record<PuzzleId, PuzzleRule>>;
  combines: readonly CombineRule[];
  uses: readonly UseRule[];
  hints: Readonly<Record<PuzzleId, readonly [string, string, string]>>;
  ending: { requires: readonly PuzzleId[]; trueEvidenceId: string };
}

export type RejectReason =
  | 'completed'        // the run has ended; nothing more is accepted
  | 'unknown'          // an id the episode does not define
  | 'not_owned'        // an item or clue the run does not hold
  | 'unmet'            // prerequisites are missing (never counted as a wrong answer)
  | 'invalid'          // an answer of the wrong shape
  | 'wrong'            // judged and wrong: the only refusal that changes the run
  | 'no_effect'        // a combination or use that does nothing
  | 'hint_order';      // asked for a hint level beyond the next one

export interface Accepted {
  ok: true;
  /** False when the action repeated something already done. */
  changed: boolean;
  gainedItems: string[];
  lostItems: string[];
  gainedEvidence: string[];
  solved: PuzzleId[];
  hint?: { puzzleId: PuzzleId; level: 1 | 2 | 3; text: string };
  ending?: Ending;
}
export interface Rejected {
  ok: false;
  reason: RejectReason;
  /** For `unmet`: which kinds of prerequisite are missing. */
  missing?: RequirementKind[];
}
export type Outcome = Accepted | Rejected;
export interface Transition { state: MysteryRun; outcome: Outcome }

/** Totals shown on the record screen. */
export interface RunTotals { hintSteps: number; wrongAttempts: number; evidence: number; elapsedActiveMs: number }
