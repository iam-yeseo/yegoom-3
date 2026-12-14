// 예굼탐정단 (image point-and-click mystery) — types shared by the pure engine,
// the local preview client and the Worker. Kept apart from shared/types.ts:
// `GameId` there belongs to the prediction games.

export type SceneId = 'north' | 'east' | 'south' | 'west';
export const SCENE_ORDER: readonly SceneId[] = ['north', 'east', 'south', 'west'];
/** Every episode has the same five puzzle slots: two main ones, an optional
 * one (p3), the final deduction (p4) and the way out (p5). */
export type PuzzleId = 'p1' | 'p2' | 'p3' | 'p4' | 'p5';
export const PUZZLE_IDS: readonly PuzzleId[] = ['p1', 'p2', 'p3', 'p4', 'p5'];
export type Ending = 'normal' | 'true';
export type HintLevel = 0 | 1 | 2 | 3;
/** In unlock order, including the transition between seasons. */
export const EPISODE_IDS = [
  'ep01', 'ep02', 'ep03', 'ep04', 'ep05', 'ep06',
  'ep07', 'ep08', 'ep09', 'ep10', 'ep11', 'ep12',
  'ep13', 'ep14', 'ep15', 'ep16', 'ep17', 'ep18',
] as const;

/** One play-through. Everything here is progress shared by whoever plays the
 * run; what a single viewer is looking at (open dialog, chosen item, typed
 * digits) is UI state and is never stored. `sceneId` is the one exception: it
 * only remembers where a solo player left off. */
export interface MysteryRun {
  schemaVersion: 2;
  episodeId: string;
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
  /** Steps of a multi-step puzzle done so far, as `puzzle:step`. */
  marks: string[];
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
  /** Names a predefined kind of view (never code). */
  actionId: string;
}

export type UseTarget = { kind: 'hotspot' | 'clue'; id: string };
export type PuzzleAnswer =
  | { code: string }
  | { suspectId: string; clueIds: string[]; reasonId?: string }
  /** A conclusion (not a person) and the two records that prove it. */
  | { claimId: string; clueIds: string[] }
  | { choices: Record<string, string> }
  /** Several options picked at once, in no particular order. */
  | { picks: string[] }
  | { order: string[] }
  | { step: string };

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

/** A particular wrong answer that deserves its own explanation. Every condition
 * given must hold; the first entry that fits is told. */
export interface Feedback {
  code?: string;
  suspectId?: string;
  claimId?: string;
  /** The answer used this record. */
  clueId?: string;
  /** These choices were made exactly so. */
  when?: Readonly<Record<string, string>>;
  /** This choice field is not the right one. */
  wrongField?: string;
  /** The card at this place of an order is not the right one. */
  wrongAt?: number;
  /** This option was among the picks. */
  picked?: string;
  text: string;
}
interface PuzzleBase {
  requires: Requirement;
  grants: Grant;
  feedback?: readonly Feedback[];
}
export type PuzzleRule =
  | (PuzzleBase & { kind: 'code'; answer: string })
  | (PuzzleBase & { kind: 'deduction'; suspectId: string; clueIds: readonly string[]; reasonId?: string })
  /** The final deduction of a case that proves what happened rather than who did it. */
  | (PuzzleBase & { kind: 'claim'; claimId: string; clueIds: readonly string[] })
  /** Exactly the listed options picked out of `options`, in any order. */
  | (PuzzleBase & { kind: 'pick'; options: readonly string[]; answer: readonly string[] })
  /** One option chosen for each named field. */
  | (PuzzleBase & { kind: 'choice'; answers: Readonly<Record<string, string>> })
  /** Cards put into one particular order. */
  | (PuzzleBase & { kind: 'order'; sequence: readonly string[] })
  /** Steps carried out one after another, each kept once done. */
  | (PuzzleBase & { kind: 'steps'; steps: readonly string[] })
  /** Solved by using or combining items, never by submitting an answer. */
  | (PuzzleBase & { kind: 'use' });

/** Two items put together. They are used up; what comes of it is a new item,
 * a record, a solved puzzle or any mix of those. */
export interface CombineRule { inputs: readonly [string, string]; output?: string; grants?: Grant; solves?: PuzzleId }
export interface UseRule {
  itemId: string;
  targets: readonly UseTarget[];
  requires: Requirement;
  grants: Grant;
  solves?: PuzzleId;
}

/** The judging side of an episode: answers, prerequisites and rewards. The
 * Worker judges with it; in the browser only the preview's client loads it. */
export interface EpisodeRules {
  episodeId: string;
  contentVersion: string;
  startScene: SceneId;
  hotspots: Readonly<Record<string, { sceneId: SceneId; grants?: Grant }>>;
  itemIds: readonly string[];
  clueIds: readonly string[];
  suspectIds: readonly string[];
  /** The conclusions offered by a `claim` deduction. */
  claimIds?: readonly string[];
  /** Statements can be read once this is satisfied. */
  statementRequires: Requirement;
  puzzles: Readonly<Record<PuzzleId, PuzzleRule>>;
  combines: readonly CombineRule[];
  uses: readonly UseRule[];
  hints: Readonly<Record<PuzzleId, readonly [string, string, string]>>;
  ending: {
    requires: readonly PuzzleId[];
    trueEvidenceId: string;
    /** The true ending needs that record read, not just held. */
    trueNeedsRead: boolean;
    /** When set, the "something is half-found" notice appears only once this record is held. */
    traceEvidenceId?: string;
  };
}

export type RejectReason =
  | 'completed'        // the run has ended; nothing more is accepted
  | 'unknown'          // an id the episode does not define
  | 'not_owned'        // an item or clue the run does not hold
  | 'unmet'            // prerequisites are missing (never counted as a wrong answer)
  | 'invalid'          // an answer of the wrong shape, or a step out of turn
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
  /** For `wrong`: what this particular wrong answer gets told. */
  note?: string;
}
export type Outcome = Accepted | Rejected;
export interface Transition { state: MysteryRun; outcome: Outcome }

/** Totals shown on the record screen. */
export interface RunTotals { hintSteps: number; wrongAttempts: number; evidence: number; elapsedActiveMs: number }

// ── What a player gets to read ─────────────────────────────────────────────

export interface ClueContent {
  name: string;
  lines: readonly string[];
  note?: string;
  /** Lines added to the record once a puzzle is solved. */
  more?: { solved: PuzzleId; lines: readonly string[] };
}
export interface ItemContent { name: string; description: string; glyph: string }
export interface EndingContent { title: string; text: string; scene: readonly string[] }
/** Text that is handed out only once a run has earned it. */
export interface EpisodeSecrets {
  clues: Record<string, ClueContent>;
  items: Record<string, ItemContent>;
  solvedNotes: Partial<Record<PuzzleId, string>>;
  endings: Record<Ending, EndingContent>;
  /** Shown after either ending: what leads on to the next episode. */
  bridge: { title: string; lines: readonly string[]; quote?: string } | null;
}
/** A run plus everything it has earned the right to read. */
export interface MysteryView {
  run: MysteryRun;
  /** Text of the clues held. */
  clues: Record<string, ClueContent>;
  /** Names and descriptions of the items held. */
  items: Record<string, ItemContent>;
  /** Hint texts opened so far, by puzzle. */
  hints: Partial<Record<PuzzleId, string[]>>;
  solvedNotes: Partial<Record<PuzzleId, string>>;
  /** What each unsolved puzzle still lacks before an answer can be judged. */
  missing: Record<PuzzleId, RequirementKind[]>;
  /** Leaving now would miss something: a trace not followed up, or a record held but not read. */
  leaveNotice: 'trace' | 'unread' | null;
  ending: ({ id: Ending } & EndingContent) | null;
  bridge: EpisodeSecrets['bridge'];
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

/** Where one episode stands for a player. An episode opens once the one before
 * it has been cleared with any ending; a true ending is never required. */
export interface EpisodeStatus {
  episodeId: string;
  /** False while the episode is not out yet (it then plays only in the preview). */
  released: boolean;
  unlocked: boolean;
  run: 'none' | 'playing' | 'completed';
  progress: EpisodeProgress;
}
export interface SeasonState {
  episodes: EpisodeStatus[];
  /** Whether this account may play (players only). */
  canPlay: boolean;
}

// ── Server API (signed-in play) ────────────────────────────────────────────

/** Viewer bookkeeping sent along with a request; never a game action. */
export interface Bookkeeping { sceneId?: SceneId; addActiveMs?: number }
export interface MysteryState {
  /** `outdated`: the stored run belongs to older content and cannot be continued. */
  status: 'empty' | 'ready' | 'outdated';
  view: MysteryView | null;
  /** Also identifies an outdated run that the player explicitly chooses to replace. */
  runId?: string | null;
  /** Grows with every write to the run; a request carrying an older one is refused. */
  revision: number;
  progress: EpisodeProgress;
  board: BoardEntry[];
  /** Whether this account may play (players only). */
  canPlay: boolean;
  serverNow: number;
}
export interface MysteryStartInput { episodeId: string; requestId: string; previousRunId: string | null; previousRevision: number }
export interface MysteryActInput extends Bookkeeping { runId: string; revision: number; requestId: string; action: MysteryAction }
export interface MysteryKeepInput extends Bookkeeping { runId: string; revision: number; requestId?: string }
export interface MysteryWriteResponse {
  view: MysteryView;
  revision: number;
  /** Present for an action; absent for bookkeeping. */
  outcome?: Outcome;
  /** Sent when the run has just been completed. */
  progress?: EpisodeProgress;
  board?: BoardEntry[];
}
