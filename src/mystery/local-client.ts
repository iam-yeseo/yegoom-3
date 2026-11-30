// 예굼탐정단 — the preview's client: judges in the browser with the episode's
// rules and keeps the run on this device. No DOM here: the storage and the
// clock are handed in. The signed-in screens use server-client.ts instead and
// never load this file (it carries the answers).
import { createRun, parseRun, totalsOf, transition } from "../../shared/mystery/engine";
import { EP01_RULES, EP01_SECRETS } from "../../shared/mystery/ep01";
import { NO_PROGRESS, type BoardEntry, type Ending, type EpisodeProgress, type EpisodeRules, type FirstClear, type MysteryRun } from "../../shared/mystery/types";
import { viewOf as buildView } from "../../shared/mystery/view";
import type { ActResult, MysteryClient } from "./client";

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
export const viewOf = (run: MysteryRun, rules: EpisodeRules = EP01_RULES) => buildView(run, rules, EP01_SECRETS);

const time = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isEnding = (value: unknown): value is Ending => value === "normal" || value === "true";
/** Reads the stored record leniently: whatever cannot be trusted is dropped. */
function readProgress(raw: string | null): EpisodeProgress {
  if (!raw) return { ...NO_PROGRESS, endingsSeen: [] };
  try {
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (typeof value !== "object" || value === null) return { ...NO_PROGRESS, endingsSeen: [] };
    const clear = value.firstClear as Record<string, unknown> | null | undefined;
    const numbers = ["clearedAt", "elapsedMs", "activeMs", "hintSteps", "wrongAttempts", "rewardGold"] as const;
    const firstClear = clear && typeof clear.runId === "string" && isEnding(clear.ending) && numbers.every(field => time(clear[field])) ? clear as unknown as FirstClear : null;
    return {
      firstStartedAt: time(value.firstStartedAt) ? value.firstStartedAt : firstClear ? firstClear.clearedAt - firstClear.elapsedMs : null,
      firstClear,
      endingsSeen: Array.isArray(value.endingsSeen) ? [...new Set(value.endingsSeen.filter(isEnding))] : firstClear ? [firstClear.ending] : [],
    };
  } catch { return { ...NO_PROGRESS, endingsSeen: [] }; }
}

export function createLocalMysteryClient(options: {
  ownerKey: string;
  /** Null (or one that throws) means memory-only play. */
  storage: StorageLike | null;
  now: () => number;
  newId: () => string;
  /** Whose name the preview's board shows for a first clear on this device. */
  viewer?: { username: string; displayName: string };
  rules?: EpisodeRules;
}): MysteryClient {
  const { ownerKey, now, newId } = options;
  const rules = options.rules ?? EP01_RULES;
  const viewer = options.viewer ?? { username: ownerKey, displayName: ownerKey };
  const key = saveKey(ownerKey, rules), recordsAt = recordKey(ownerKey, rules);
  let storage = options.storage;
  let run: MysteryRun | null = null;
  /** The exact text this client believes is stored: anything else means another tab wrote. */
  let lastRaw: string | null = null;
  let memoryProgress: EpisodeProgress = { ...NO_PROGRESS, endingsSeen: [] };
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
  const progress = (): EpisodeProgress => (storage ? readProgress(read(recordsAt)) : memoryProgress);
  const saveProgress = (next: EpisodeProgress) => {
    memoryProgress = next;
    if (!storage) return;
    try { storage.setItem(recordsAt, JSON.stringify(next)); } catch { storage = null; }
  };
  /** The first clear is recorded once; a later play-through only adds its ending to the list seen. */
  const remember = (finished: MysteryRun) => {
    if (!finished.ending) return;
    const before = progress(), totals = totalsOf(finished);
    const firstStartedAt = before.firstStartedAt ?? finished.updatedAt;
    saveProgress({
      firstStartedAt,
      firstClear: before.firstClear ?? {
        runId: finished.runId, ending: finished.ending, clearedAt: finished.updatedAt, elapsedMs: Math.max(0, finished.updatedAt - firstStartedAt),
        activeMs: totals.elapsedActiveMs, hintSteps: totals.hintSteps, wrongAttempts: totals.wrongAttempts, rewardGold: 0,
      },
      endingsSeen: before.endingsSeen.includes(finished.ending) ? before.endingsSeen : [...before.endingsSeen, finished.ending],
    });
  };
  /** Scene and play time ride along with a save; a finished run is a record and takes neither. */
  const withBookkeeping = (current: MysteryRun, extra: { sceneId?: MysteryRun["sceneId"]; addActiveMs?: number } | undefined): MysteryRun => {
    if (current.status !== "playing") return current;
    const sceneId = extra?.sceneId ?? current.sceneId, add = Math.max(0, Math.round(extra?.addActiveMs ?? 0));
    return sceneId === current.sceneId && add === 0 ? current : { ...current, sceneId, elapsedActiveMs: current.elapsedActiveMs + add };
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
      // The clock of the record starts with the very first run and is never reset by a later one.
      const before = progress();
      if (before.firstStartedAt === null) saveProgress({ ...before, firstStartedAt: fresh.updatedAt });
      return viewOf(fresh, rules);
    },
    async act(action, requestId, extra) {
      if (lastRequest?.id === requestId) return lastRequest.result;
      if (!run) return { status: "no_run" };
      if (changedElsewhere()) return { status: "conflict" };
      const before = withBookkeeping(run, extra);
      const { state, outcome } = transition(before, action, rules);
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
      let current = withBookkeeping(run, patch);
      if (current !== run || patch.force && current.status === "playing") {
        current = { ...current, updatedAt: now() };
        write(current);
      }
      return { status: "ok", view: viewOf(current, rules) };
    },
    progress,
    board(): BoardEntry[] {
      const { firstClear } = progress();
      return firstClear ? [{ ...viewer, startedAt: firstClear.clearedAt - firstClear.elapsedMs, clearedAt: firstClear.clearedAt, elapsedMs: firstClear.elapsedMs,
        hintSteps: firstClear.hintSteps, wrongAttempts: firstClear.wrongAttempts }] : [];
    },
    persistent: () => !!storage,
    changedElsewhere,
    canPlay: () => true,
  };
}
