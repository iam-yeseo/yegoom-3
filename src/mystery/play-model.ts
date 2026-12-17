// 예굼탐정단 — what the play view's parts share. UI state only: none of this is saved.
import { useRef } from "react";
import type { MysteryAction, MysteryView, Outcome } from "../../shared/mystery/types";
import type { EpisodePublic } from "./episodes/types";

export interface Gains { items: string[]; evidence: string[] }
export const gainsOf = (outcome: Outcome): Gains => (outcome.ok ? { items: outcome.gainedItems, evidence: outcome.gainedEvidence } : { items: [], evidence: [] });

/** The dialog in view. One at a time; `back` lets a record return to where it was opened from. */
export type Modal =
  | { kind: "intro"; page: number }
  | { kind: "inspect"; hotspotId: string; revisit: boolean; gains: Gains; note?: string }
  | { kind: "inventory" }
  | { kind: "notebook"; tab: "clues" | "statements" }
  | { kind: "clue"; clueId: string; back: Modal | null }
  | { kind: "deduction" }
  | { kind: "hint" }
  | { kind: "leave" };

export interface PlayApi {
  episode: EpisodePublic;
  view: MysteryView;
  /** Sends one action. Null when nothing was judged (another tab changed the save). */
  act(action: MysteryAction): Promise<{ outcome: Outcome; view: MysteryView } | null>;
  open(modal: Modal): void;
  close(): void;
  selectedItemId: string | null;
  selectItem(id: string | null): void;
  /** Walk out through the unlocked exit (asks first when something is half-found). */
  leave(): void;
}
/** Name of an item the run holds (its text comes with the run, not with the screens). */
export const itemName = (view: MysteryView, id: string) => view.items[id]?.name ?? "아이템";

/** Ignores a second press while the first is still being handled. */
export function useGuard() {
  const busy = useRef(false);
  return async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try { await work(); } finally { busy.current = false; }
  };
}
