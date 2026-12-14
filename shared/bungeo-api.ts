import type { Action, Profile, Run, SetupAction, Stats } from './bungeo';

export interface BungeoHistory {
  slot: number;
  elapsed: number;
  stats: Stats;
  expired: boolean;
}

export interface BungeoView {
  revision: number;
  profile: Profile;
  run: Run | null;
  history: BungeoHistory[];
  now: number;
  slot: number;
  closed: boolean;
}

export interface BungeoRequest {
  revision: number;
  requestId: string;
  expectedSlot?: number;
  op: 'setup' | 'start' | 'sync';
  setup?: SetupAction;
  /** Absolute play time in milliseconds, excluding time away. */
  actions?: { at: number; action: Action }[];
  elapsed?: number;
}
