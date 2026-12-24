import type { ClawSummary } from '../shared/types';

/** Home needs the wallet summary, without loading the machine physics. A
 * preview visit starts with a few plays, so the machine can be tried at once. */
export function previewClawSummary(now = Date.now()): ClawSummary {
  return { coins: 3, serverNow: now, isAdmin: false };
}
