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

// ── What a player gets to read ─────────────────────────────────────────────

export interface ClueContent { name: string; lines: readonly string[]; note?: string }
/** Text that is handed out only once a run has earned it. */
export interface EpisodeSecrets {
  clues: Record<string, ClueContent>;
  solvedNotes: Partial<Record<PuzzleId, string>>;
  endings: Record<Ending, { title: string; text: string }>;
  /** The leave notice is shown while this clue is held and the true-ending one is not. */
  unfinishedTraceClueId: string;
}
/** A run plus everything it has earned the right to read. */
export interface MysteryView {
  run: MysteryRun;
  /** Text of the clues held. */
  clues: Record<string, ClueContent>;
  /** Hint texts opened so far, by puzzle. */
  hints: Partial<Record<PuzzleId, string[]>>;
  solvedNotes: Partial<Record<PuzzleId, string>>;
  /** What each unsolved puzzle still lacks before an answer can be judged. */
  missing: Record<PuzzleId, RequirementKind[]>;
  /** Leaving now would skip something half-found. */
  leaveNotice: boolean;
  ending: { id: Ending; title: string; text: string } | null;
}

// ── Records: the first clear only ──────────────────────────────────────────

/** A player's first clear of an episode: the one that is put on the board and
 * rewarded. Later play-throughs never change it. */
export interface FirstClear {
  runId: string;
  ending: Ending;
  clearedAt: number;
  /** From the very first start of the episode to this clear, time away included. */
  elapsedMs: number;
  /** Time actually spent with the game open, for reference. */
  activeMs: number;
  hintSteps: number;
  wrongAttempts: number;
  rewardGold: number;
}
export interface EpisodeProgress {
  /** When the player first started the episode; a new start never moves it. */
  firstStartedAt: number | null;
  firstClear: FirstClear | null;
  /** Endings reached in any play-through. */
  endingsSeen: Ending[];
}
export const NO_PROGRESS: EpisodeProgress = { firstStartedAt: null, firstClear: null, endingsSeen: [] };
/** One row of the episode's board: who cleared it and how long it took them. */
export interface BoardEntry { username: string; displayName: string; startedAt: number; clearedAt: number; elapsedMs: number; hintSteps: number; wrongAttempts: number }

// ── Server API (signed-in play) ────────────────────────────────────────────

/** Viewer bookkeeping sent along with a request; never a game action. */
export interface Bookkeeping { sceneId?: SceneId; addActiveMs?: number }
export interface MysteryState {
  /** `outdated`: the stored run belongs to older content and cannot be continued. */
  status: 'empty' | 'ready' | 'outdated';
  view: MysteryView | null;
  /** Grows with every write to the run; a request carrying an older one is refused. */
  revision: number;
  progress: EpisodeProgress;
  board: BoardEntry[];
  /** Whether this account may play (players only). */
  canPlay: boolean;
  serverNow: number;
}
export interface MysteryStartInput { episodeId: string; requestId: string }
export interface MysteryActInput extends Bookkeeping { runId: string; revision: number; requestId: string; action: MysteryAction }
export interface MysteryKeepInput extends Bookkeeping { runId: string; revision: number }
export interface MysteryWriteResponse {
  view: MysteryView;
  revision: number;
  /** Present for an action; absent for bookkeeping. */
  outcome?: Outcome;
  /** Sent when the run has just been completed. */
  progress?: EpisodeProgress;
  board?: BoardEntry[];
}
