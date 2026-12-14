import type { VaultSummary } from "../../shared/vault";

// Keep the sample game open even when the real bank is closed. Only this
// small summary is needed by the lobby. The full demo lives in the game chunk.
export function previewVaultSummary(now = Date.now()): VaultSummary {
  const start = Math.floor(now / 3_600_000) * 3_600_000;
  const day = new Date(start + 9 * 3_600_000).toISOString().slice(0, 10);
  return {
    open: { id: day + ":1", opensAt: new Date(start).toISOString(), closesAt: new Date(start + 3_600_000).toISOString(),
      base: 18_750, carry: 30_000, total: 48_750 },
    mine: null, completedToday: 0, lastId: "sample-2",
  };
}
