import type { LedgerEntry, User } from "../../shared/types";
import { VAULT_RULES } from "../../shared/balance";
import { settleVault, vaultCarry, vaultFailureFine, vaultStatsFor, type VaultResponse, type VaultRound } from "../../shared/vault";
import { previewVaultSummary } from "./summary";

// A separate, local bank. The preview can fast-forward the hour, but it uses
// the same ledger deltas and result rules as the signed-in game.
export interface VaultPreview extends VaultResponse { delta: number; ledger: LedgerEntry[] }
const guest = (name: string, amount: number) => ({ userId: name, displayName: name, amount });
const iso = (at: number) => new Date(at).toISOString();
const hour = VAULT_RULES.durationMs;

export function createVaultPreview(user: User): VaultPreview {
  const summary = previewVaultSummary();
  const yesterday = Date.parse(summary.open!.id.slice(0, 10) + "T00:00:00+09:00") - 24 * hour;
  const sample = (id: string, h: number, base: number, carry: number, carries: number): VaultRound => ({
    id, base, carry, carries, total: base + carry, opensAt: iso(yesterday + h * hour), closesAt: iso(yesterday + (h + 1) * hour),
  });
  // The samples lead up to the open vault: its carry is their leftover.
  const history = [
    settleVault(sample("sample-2", 16, 9_000, 12_000, 2), [guest("siwon", 10_500), guest("min", 10_500), { userId: user.id, displayName: user.displayName, amount: 1 }]),
    settleVault(sample("sample-1", 10, 8_000, 7_500, 1), [guest("min", 0), guest("siwon", 3_500)]),
  ];
  return {
    summary, hours: { firstHour: VAULT_RULES.firstHour, lastHour: VAULT_RULES.lastHour, durationMs: VAULT_RULES.durationMs },
    history, nextBefore: null, viewerId: user.id, serverTime: iso(Date.now()), gold: user.gold, delta: 0, ledger: [],
    stats: vaultStatsFor(history, user.id),
  };
}
function credit(state: VaultPreview, amount: number, reason: string, user: User): VaultPreview {
  const at = iso(Date.now());
  const entry: LedgerEntry = { id: "vault-" + state.summary.open!.id + "-" + reason, amount, currency: "gold", reason, createdAt: at };
  return { ...state, gold: user.gold + amount, delta: state.delta + amount, serverTime: at,
    ledger: amount ? [entry, ...state.ledger] : state.ledger };
}
export function enterPreview(state: VaultPreview, user: User, amount: number): VaultPreview {
  const { open, mine } = state.summary;
  if (!open || mine !== null || Date.now() >= Date.parse(open.closesAt)) throw new Error("지금은 참여할 수 없어요.");
  const fine = amount > open.total ? VAULT_RULES.fine : 0;
  if (user.gold < fine) throw new Error("벌금을 낼 골드가 부족해요.");
  return { ...credit(state, -fine, "금고 털기 체포 벌금", user), summary: { ...state.summary, mine: amount } };
}
export function closePreview(state: VaultPreview, user: User): VaultPreview {
  const { open, mine, completedToday } = state.summary;
  if (!open) return state;
  const entries = [guest("siwon", 0), guest("min", Math.floor(open.total / 4))];
  if (mine !== null) entries.push({ userId: user.id, displayName: user.displayName, amount: mine });
  const result = settleVault(open, entries);
  const own = result.entries.find(row => row.userId === user.id);
  const fine = result.failed && own ? vaultFailureFine(user.gold) : 0;
  if (own && fine) own.failureFine = fine;
  const history = [result, ...state.history];
  return {
    ...credit(state, (own?.payout ?? 0) - fine, fine ? "금고 털기 실패 벌금" : "금고 털기 성공", user),
    stats: vaultStatsFor(history, user.id), history,
    summary: { ...state.summary, open: null, mine: null, completedToday: completedToday + 1, lastId: result.id },
  };
}
export function reopenPreview(state: VaultPreview): VaultPreview {
  const now = Date.now(), base = VAULT_RULES.minBase + Math.floor(Math.random() * (VAULT_RULES.maxBase - VAULT_RULES.minBase + 1));
  const last = state.history[0], { carry, carries } = vaultCarry(last, last.paid);
  const open = { ...previewVaultSummary(now).open!, id: "preview-" + state.history.length, base, carry, carries, total: base + carry };
  return { ...state, serverTime: iso(now), summary: { ...state.summary, open, completedToday: state.summary.completedToday % state.summary.roundsToday } };
}
