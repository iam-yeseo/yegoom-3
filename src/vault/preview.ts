import type { LedgerEntry, User } from "../../shared/types";
import { settleVault, vaultStatsFor, VAULT_RULES, type VaultResponse, type VaultRound } from "../../shared/vault";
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
  const sample = (id: string, h: number, base: number, carry: number): VaultRound => ({
    id, base, carry, total: base + carry, opensAt: iso(yesterday + h * hour), closesAt: iso(yesterday + (h + 1) * hour),
  });
  const history = [
    settleVault(sample("sample-2", 16, 23_000, 7_000), [guest("siwon", 15_000), guest("min", 15_000), { userId: user.id, displayName: user.displayName, amount: 1 }]),
    settleVault(sample("sample-1", 10, 18_000, 0), [guest("min", 0), guest("siwon", 11_000)]),
  ];
  return {
    summary, history, nextBefore: null, viewerId: user.id, serverTime: iso(Date.now()), gold: user.gold, delta: 0, ledger: [],
    stats: vaultStatsFor(history, user.id),
  };
}
function credit(state: VaultPreview, amount: number, reason: string, user: User): VaultPreview {
  const at = iso(Date.now());
  const entry: LedgerEntry = { id: "vault-" + state.summary.open!.id, amount, currency: "gold", reason, createdAt: at };
  return { ...state, gold: user.gold + amount, delta: state.delta + amount, serverTime: at,
    ledger: amount ? [entry, ...state.ledger] : state.ledger };
}
export function enterPreview(state: VaultPreview, user: User, amount: number): VaultPreview {
  const { open, mine } = state.summary;
  if (!open || mine !== null || Date.now() >= Date.parse(open.closesAt)) throw new Error("지금은 참여할 수 없어요.");
  const fine = amount > open.total ? VAULT_RULES.fine : 0;
  if (user.gold < fine) throw new Error("벌금을 낼 골드가 부족해요.");
  return { ...credit(state, -fine, "금고 털기 벌금", user), summary: { ...state.summary, mine: amount } };
}
export function closePreview(state: VaultPreview, user: User): VaultPreview {
  const { open, mine, completedToday } = state.summary;
  if (!open) return state;
  const entries = [guest("siwon", 0), guest("min", Math.floor(open.total / 4))];
  if (mine !== null) entries.push({ userId: user.id, displayName: user.displayName, amount: mine });
  const result = settleVault(open, entries);
  const own = result.entries.find(row => row.userId === user.id);
  const payout = own?.payout ?? 0;
  const history = [result, ...state.history];
  return {
    ...credit(state, payout, "금고 털기 성공", user), stats: vaultStatsFor(history, user.id), history,
    summary: { open: null, mine: null, completedToday: completedToday + 1, lastId: result.id },
  };
}
export function reopenPreview(state: VaultPreview): VaultPreview {
  const now = Date.now(), base = VAULT_RULES.minBase + Math.floor(Math.random() * (VAULT_RULES.maxBase - VAULT_RULES.minBase + 1)), carry = state.history[0].carryOut;
  const open = { ...previewVaultSummary(now).open!, id: "preview-" + state.history.length, base, carry, total: base + carry };
  return { ...state, serverTime: iso(now), summary: { ...state.summary, open, completedToday: state.summary.completedToday % 2 } };
}
