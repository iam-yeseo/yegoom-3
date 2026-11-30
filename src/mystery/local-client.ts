// 예굼탐정단 — the preview's client: judges with the fixture and keeps the run in
// this browser. The screens talk only to `MysteryClient`, so a server-backed
// client can replace this one later without touching them. No DOM here: the
// storage and the clock are handed in.
import { createRun, missingOf, parseRun, totalsOf, transition } from "../../shared/mystery/engine";
import { PUZZLE_IDS, type Ending, type EpisodeRules, type MysteryAction, type MysteryRun, type Outcome, type PuzzleId, type RequirementKind, type SceneId } from "../../shared/mystery/types";
import { EP01_RULES, EP01_SECRETS, type ClueContent } from "./episodes/ep01.fixture";

export type { ClueContent };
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
export interface EndingRecord { firstAt: number; clears: number; bestMs: number; hintSteps: number; wrongAttempts: number }
/** Finished runs, kept apart from the run in progress and across content versions. */
export interface EpisodeRecord { endings: Partial<Record<Ending, EndingRecord>> }

export type LoadResult =
  | { status: "empty" }
  | { status: "ready"; view: MysteryView }
  /** A save exists but cannot be read; it is left untouched until a new run is started. */
  | { status: "corrupt" }
  /** A save from older content: it cannot be continued. */
  | { status: "outdated" };
export type ActResult =
  | { status: "ok"; view: MysteryView; outcome: Outcome }
  /** The save changed in another tab: nothing was written. */
  | { status: "conflict" }
  | { status: "no_run" };
export type KeepResult = { status: "ok"; view: MysteryView } | { status: "conflict" } | { status: "no_run" };

export interface MysteryClient {
  load(): Promise<LoadResult>;
  /** Starts a new run, replacing any run in progress. Records are kept. */
  start(): Promise<MysteryView>;
  /** Judges one action. A repeated requestId returns the first answer again. */
  act(action: MysteryAction, requestId: string): Promise<ActResult>;
  /** Viewer bookkeeping that is not a game action: the scene in view and active play time. */
  keep(patch: { sceneId?: SceneId; addActiveMs?: number }): Promise<KeepResult>;
  records(): Promise<EpisodeRecord>;
  /** False when this device cannot store the run (it then lives in memory only). */
  persistent(): boolean;
  /** True when the stored run is no longer the one this client last wrote. */
  changedElsewhere(): boolean;
}

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const prefix = (ownerKey: string, rules: EpisodeRules) => `yegoom:mystery:v1:${encodeURIComponent(ownerKey)}:${rules.episodeId}:`;
export const saveKey = (ownerKey: string, rules: EpisodeRules = EP01_RULES) => `${prefix(ownerKey, rules)}${rules.contentVersion}`;
export const recordKey = (ownerKey: string, rules: EpisodeRules = EP01_RULES) => `${prefix(ownerKey, rules)}records`;

export function viewOf(run: MysteryRun, rules: EpisodeRules = EP01_RULES): MysteryView {
  const pick = <T,>(ids: readonly string[], from: Record<string, T>) => Object.fromEntries(ids.filter(id => from[id]).map(id => [id, from[id]!]));
  const hints: MysteryView["hints"] = {};
  for (const id of PUZZLE_IDS) if (run.hintLevels[id]) hints[id] = rules.hints[id].slice(0, run.hintLevels[id]);
  const missing = Object.fromEntries(PUZZLE_IDS.map(id => [id, run.solvedPuzzleIds.includes(id) ? [] : missingOf(run, rules.puzzles[id].requires)])) as MysteryView["missing"];
  return {
    run, hints, missing,
    clues: pick(run.evidenceIds, EP01_SECRETS.clues),
    solvedNotes: pick(run.solvedPuzzleIds, EP01_SECRETS.solvedNotes as Record<string, string>),
    leaveNotice: run.evidenceIds.includes(EP01_SECRETS.unfinishedTraceClueId) && !run.evidenceIds.includes(rules.ending.trueEvidenceId),
    ending: run.status === "completed" && run.ending ? { id: run.ending, ...EP01_SECRETS.endings[run.ending] } : null,
  };
}

function readRecord(raw: string | null): EpisodeRecord {
  const empty: EpisodeRecord = { endings: {} };
  if (!raw) return empty;
  try {
    const value = JSON.parse(raw) as { endings?: unknown };
    if (typeof value?.endings !== "object" || value.endings === null) return empty;
    const record: EpisodeRecord = { endings: {} };
    for (const ending of ["normal", "true"] as const) {
      const entry = (value.endings as Record<string, Record<string, unknown> | undefined>)[ending];
      const fields = ["firstAt", "clears", "bestMs", "hintSteps", "wrongAttempts"] as const;
      if (entry && fields.every(field => typeof entry[field] === "number" && Number.isFinite(entry[field]) && (entry[field] as number) >= 0))
        record.endings[ending] = Object.fromEntries(fields.map(field => [field, entry[field]])) as unknown as EndingRecord;
    }
    return record;
  } catch { return empty; }
}

export function createLocalMysteryClient(options: {
  ownerKey: string;
  /** Null (or one that throws) means memory-only play. */
  storage: StorageLike | null;
  now: () => number;
  newId: () => string;
  rules?: EpisodeRules;
}): MysteryClient {
  const { ownerKey, now, newId } = options;
  const rules = options.rules ?? EP01_RULES;
  const key = saveKey(ownerKey, rules), recordsAt = recordKey(ownerKey, rules);
  let storage = options.storage;
  let run: MysteryRun | null = null;
  /** The exact text this client believes is stored: anything else means another tab wrote. */
  let lastRaw: string | null = null;
  let memoryRecord: EpisodeRecord = { endings: {} };
  let lastRequest: { id: string; result: ActResult } | null = null;

  const read = (at: string): string | null => {
    if (!storage) return null;
    try { return storage.getItem(at); } catch { storage = null; return null; }
  };
  const write = (next: MysteryRun) => {
    run = next;
    const raw = JSON.stringify(next);
    if (!storage) return;
    try { storage.setItem(key, raw); lastRaw = raw; } catch { storage = null; }
  };
  /** Saves left by other content versions of this episode, for this owner only. */
  const outdatedKeys = (): string[] => {
    if (!storage) return [];
    try {
      const found: string[] = [];
      for (let index = 0; index < storage.length; index++) {
        const name = storage.key(index);
        if (name && name.startsWith(prefix(ownerKey, rules)) && name !== key && name !== recordsAt) found.push(name);
      }
      return found;
    } catch { storage = null; return []; }
  };
  const changedElsewhere = () => {
    if (!storage || !run) return false;
    const stored = read(key);
    // A read that just failed switched this client to memory-only play: no conflict.
    return !!storage && stored !== lastRaw;
  };
  const records = (): EpisodeRecord => (storage ? readRecord(read(recordsAt)) : memoryRecord);
  const remember = (finished: MysteryRun) => {
    if (!finished.ending) return;
    const record = records(), totals = totalsOf(finished), before = record.endings[finished.ending];
    // The best record is the fastest clear of that ending.
    const better = !before || totals.elapsedActiveMs < before.bestMs;
    record.endings[finished.ending] = {
      firstAt: before?.firstAt ?? finished.updatedAt, clears: (before?.clears ?? 0) + 1,
      bestMs: better ? totals.elapsedActiveMs : before!.bestMs,
      hintSteps: better ? totals.hintSteps : before!.hintSteps, wrongAttempts: better ? totals.wrongAttempts : before!.wrongAttempts,
    };
    memoryRecord = record;
    if (!storage) return;
    try { storage.setItem(recordsAt, JSON.stringify(record)); } catch { storage = null; }
  };

  return {
    async load() {
      const raw = read(key);
      if (!storage) return run ? { status: "ready", view: viewOf(run, rules) } : { status: "empty" };
      lastRaw = raw;
      if (raw === null) { run = null; return outdatedKeys().length ? { status: "outdated" } : { status: "empty" }; }
      const parsed = parseRun(raw, rules, ownerKey);
      if (!parsed.ok) { run = null; return { status: parsed.reason === "version" ? "outdated" : "corrupt" }; }
      run = parsed.run;
      return { status: "ready", view: viewOf(run, rules) };
    },
    async start() {
      const stale = outdatedKeys();
      if (storage) try { for (const name of stale) storage.removeItem(name); } catch { storage = null; }
      lastRequest = null;
      const fresh = createRun(rules, { runId: newId(), ownerKey, now: now() });
      write(fresh);
      return viewOf(fresh, rules);
    },
    async act(action, requestId) {
      if (lastRequest?.id === requestId) return lastRequest.result;
      if (!run) return { status: "no_run" };
      if (changedElsewhere()) return { status: "conflict" };
      const { state, outcome } = transition(run, action, rules);
      let current = run;
      if (state !== run) {
        current = { ...state, updatedAt: now() };
        write(current);
        if (current.status === "completed") remember(current);
      }
      const result: ActResult = { status: "ok", view: viewOf(current, rules), outcome };
      lastRequest = { id: requestId, result };
      return result;
    },
    async keep(patch) {
      if (!run) return { status: "no_run" };
      if (changedElsewhere()) return { status: "conflict" };
      // A finished run is a record: neither its clock nor its scene moves again.
      let current = run;
      if (current.status === "playing") {
        const sceneId = patch.sceneId ?? current.sceneId;
        const add = Math.max(0, Math.round(patch.addActiveMs ?? 0));
        if (sceneId !== current.sceneId || add > 0) {
          current = { ...current, sceneId, elapsedActiveMs: current.elapsedActiveMs + add, updatedAt: now() };
          write(current);
        }
      }
      return { status: "ok", view: viewOf(current, rules) };
    },
    async records() { return records(); },
    persistent: () => !!storage,
    changedElsewhere,
  };
}
