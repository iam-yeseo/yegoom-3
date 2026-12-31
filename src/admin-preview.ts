import { ADMIN_LIMITS, type AdminBingoConfig, type AdminChange, type AdminClawConfig, type AdminState, type PredictionRules } from "../shared/admin";
import { defaultOperations, validateOperation, type OperationUpdate } from "../shared/operation-settings";
import { DEFAULT_BINGO_ITEM_COUNT } from "../shared/bingo-plus";
import { BINGO_RULES, PREDICTION_IDS } from "../shared/balance";
import { SWITCHES, type GameSwitches, type SwitchId } from "../shared/game-switches";
import { defaultPredictionRules, validatePredictionRules } from "../shared/game-settings";
import type { GameId } from "../shared/types";

/** Explicit administrator preview only. These sample strengths are unrelated to the server configuration. */
export function createAdminPreview(): AdminState {
  const now = new Date();
  const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return { today, tomorrow, serverTime: now.toISOString(), changes: [], marketHolidays: [],
    stock: { ai: { enabled: true, provider: 'openai', keys: { anthropic: false, openai: false }, keyConfigured: false, today: { calls: 0, costMicroUsd: 0 }, month: { calls: 0, costMicroUsd: 0 } }, news: [] },
    claw: { payoutEvery: 8, weakPickup: .4, weakCarry: .25 },
    bingo: { wordCount: BINGO_RULES.words, itemCount: DEFAULT_BINGO_ITEM_COUNT },
    operations: defaultOperations(),
    switches: Object.fromEntries(SWITCHES.map(item => [item.id, true])) as GameSwitches,
    games: PREDICTION_IDS.map(id => ({ id, rules: defaultPredictionRules(id),
      scheduledRules: null, canApplyToday: id !== "wake" && id !== "commute",
      activityReason: id === "commute" ? "출근 여부를 보호하기 위해 내일부터 적용해요."
        : id === "wake" ? "오늘 이미 예측이 있어요. 다음 날부터 적용할 수 있어요." : null })),
  };
}
function change(state: AdminState, target: string, before: unknown, after: unknown, effectiveFrom: string): AdminChange[] {
  return [{ id: crypto.randomUUID(), adminId: "preview-admin", adminName: "운영 미리보기", target,
    before: structuredClone(before), after: structuredClone(after), effectiveFrom, createdAt: new Date().toISOString() }, ...state.changes].slice(0, 20);
}
export function savePreviewGame(state: AdminState, id: GameId, input: PredictionRules, effectiveFrom: string): AdminState {
  const checked = validatePredictionRules(id, input);
  if ("error" in checked) throw new Error(checked.error);
  if (![state.today, state.tomorrow].includes(effectiveFrom)) throw new Error("오늘 또는 다음 날부터 적용할 수 있어요.");
  const game = state.games.find(value => value.id === id)!;
  const today = effectiveFrom === state.today;
  if (today && !game.canApplyToday) throw new Error(game.activityReason ?? "오늘 활동이 있어요.");
  return { ...state, serverTime: new Date().toISOString(),
    games: state.games.map(value => value.id === id ? { ...value, ...(today ? { rules: checked.rules } : { scheduledRules: checked.rules }) } : value),
    changes: change(state, `game:${id}`, today ? game.rules : game.scheduledRules ?? game.rules, checked.rules, effectiveFrom),
  };
}
export function savePreviewClaw(state: AdminState, config: AdminClawConfig): AdminState {
  const [minimum, maximum] = ADMIN_LIMITS.payoutEvery;
  if (!Number.isInteger(config.payoutEvery) || config.payoutEvery < minimum || config.payoutEvery > maximum
    || [config.weakPickup, config.weakCarry].some(value => !Number.isFinite(value) || value * 100 < ADMIN_LIMITS.weakPowerPercent[0]
      || value * 100 > ADMIN_LIMITS.weakPowerPercent[1] || Math.abs(value * 100 - Math.round(value * 100)) > 1e-8)) {
    throw new Error("집게 힘과 주기를 허용 범위 안에서 골라 주세요.");
  }
  const now = new Date().toISOString();
  return { ...state, claw: { ...config }, serverTime: now, changes: change(state, "claw", state.claw, config, now) };
}
export function savePreviewBingo(state: AdminState, config: AdminBingoConfig): AdminState {
  const [minimum, maximum] = ADMIN_LIMITS.bingoWords;
  if (!Number.isInteger(config.wordCount) || config.wordCount < minimum || config.wordCount > maximum) throw new Error(`빙고 단어 수는 ${minimum}개부터 ${maximum}개까지 고를 수 있어요.`);
  const count = config.itemCount === undefined ? state.bingo.itemCount ?? DEFAULT_BINGO_ITEM_COUNT : config.itemCount;
  if (!Number.isInteger(count) || count < ADMIN_LIMITS.bingoItems[0] || count > ADMIN_LIMITS.bingoItems[1]) throw new Error("시작 아이템은 0~8개로 설정해 주세요.");
  const now = new Date().toISOString();
  config = { ...config, itemCount: count };
  return { ...state, bingo: config, serverTime: now, changes: change(state, "bingo", state.bingo, config, now) };
}
export function savePreviewSwitch(state: AdminState, game: SwitchId, enabled: boolean): AdminState {
  if (state.switches[game] === enabled) return state;
  const now = new Date().toISOString();
  return { ...state, switches: { ...state.switches, [game]: enabled }, serverTime: now,
    changes: change(state, `switch:${game}`, { enabled: !enabled }, { enabled }, now) };
}

export function savePreviewOperation(state: AdminState, { target, settings }: OperationUpdate): AdminState {
  const checked = validateOperation(target, settings);
  if ("error" in checked) throw new Error(checked.error);
  const { current, scheduled } = state.operations[target];
  const before = scheduled ?? current;
  const now = new Date().toISOString();
  const same = JSON.stringify(current) === JSON.stringify(checked.settings);
  if (JSON.stringify(before) === JSON.stringify(checked.settings)) return state;
  const value = target === "kuji" ? { current: checked.settings, scheduled: null }
    : { current, scheduled: same ? null : checked.settings };
  return { ...state, serverTime: now, operations: { ...state.operations, [target]: value },
    changes: change(state, `operation:${target}`, before, checked.settings, target === "kuji" ? now : state.tomorrow) };
}
