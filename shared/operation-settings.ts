import { ARCADE_RULES, CLAW_RULES, DAILY_FREE, FREETHROW_RULES, KUJI_RULES, NICKNAME_TAG_RULES, SUBWAY_RULES, VAULT_RULES } from './balance';
import { SLOT_MS as BUNGEO_SLOT_MS } from './bungeo';
import type { DailyFreeLeft, KujiGrade } from './types';

export interface SoloHours { startHour: number; intervalHours: number }
export interface VaultOperation {
  firstHour: number;
  lastHour: number;
  rounds: number;
  gapHours: number;
  durationMinutes: number;
}
export type DailyFreeOperation = DailyFreeLeft;
export interface KujiOperation {
  lastOneGold: number;
  grades: Array<{ grade: KujiGrade; score: number; gold: number; lottoTickets: number; speettoTickets: number }>;
}
export const SOLO_TARGETS = ['freethrow', 'curling', 'penalty', 'claw', 'subway', 'bungeo'] as const;
export type SoloTarget = typeof SOLO_TARGETS[number];
export interface OperationSettings extends Record<SoloTarget, SoloHours> {
  vault: VaultOperation;
  kuji: KujiOperation;
  dailyFree: DailyFreeOperation;
}
export type OperationTarget = keyof OperationSettings;
export const OPERATION_TARGETS = [...SOLO_TARGETS, 'vault', 'kuji', 'dailyFree'] as const;
export const isSoloTarget = (key: string): key is SoloTarget => SOLO_TARGETS.some(id => id === key);
export const isOperationTarget = (key: string): key is OperationTarget => OPERATION_TARGETS.some(id => id === key);
export type AdminOperations = {
  [K in OperationTarget]: { current: OperationSettings[K]; scheduled: OperationSettings[K] | null };
};
export interface OperationUpdate {
  target: OperationTarget;
  settings: OperationSettings[OperationTarget];
  previous: OperationSettings[OperationTarget];
  today: string;
}

const HOUR = 3_600_000;
const defaults: OperationSettings = {
  subway: { startHour: 0, intervalHours: SUBWAY_RULES.slotMs / HOUR },
  bungeo: { startHour: 0, intervalHours: BUNGEO_SLOT_MS / HOUR },
  freethrow: { startHour: 0, intervalHours: FREETHROW_RULES.setIntervalMs / HOUR },
  claw: { startHour: 0, intervalHours: CLAW_RULES.coinIntervalMs / HOUR },
  curling: { startHour: ARCADE_RULES.curling.offsetMs / HOUR, intervalHours: ARCADE_RULES.curling.slotMs / HOUR },
  penalty: { startHour: ARCADE_RULES.penalty.offsetMs / HOUR, intervalHours: ARCADE_RULES.penalty.slotMs / HOUR },
  vault: { firstHour: VAULT_RULES.firstHour, lastHour: VAULT_RULES.lastHour, rounds: 2,
    gapHours: VAULT_RULES.gapHours, durationMinutes: VAULT_RULES.durationMs / 60_000 },
  dailyFree: { ...DAILY_FREE },
  kuji: { lastOneGold: KUJI_RULES.lastOneGold, grades: KUJI_RULES.grades.map(({ count, ...reward }) => reward) },
};
export function defaultOperation<K extends OperationTarget>(target: K): OperationSettings[K] {
  return structuredClone(defaults[target]);
}
export function defaultOperations(): AdminOperations {
  return Object.fromEntries(OPERATION_TARGETS.map(id => [id, { current: defaultOperation(id), scheduled: null }])) as AdminOperations;
}
export const FREE_MAX = { lotto: 100, speetto: 100, slot: 100, tag: NICKNAME_TAG_RULES.dailyLimit };
export const KUJI_MAX = { score: 1000, gold: 100000, lottoTickets: 100, speettoTickets: 100 };
export const FREE_KEYS = Object.keys(FREE_MAX) as Array<keyof DailyFreeOperation>;
export const REWARD_KEYS = Object.keys(KUJI_MAX) as Array<keyof typeof KUJI_MAX>;

const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
type Checked<K extends OperationTarget> = { settings: OperationSettings[K] } | { error: string };

/** Return canonical JSON with known keys only, also used by the preview. */
export function validateOperation<K extends OperationTarget>(id: K, input: unknown): Checked<K>;
export function validateOperation(id: OperationTarget, input: unknown): Checked<OperationTarget> {
  if (!record(input)) return { error: '설정값을 확인해 주세요.' };
  if (isSoloTarget(id)) {
    const { startHour, intervalHours } = input;
    if (!integer(startHour, 0, 23) || !integer(intervalHours, 1, 24))
      return { error: '첫 시각은 0~23시, 간격은 1~24시간으로 입력해 주세요.' };
    return { settings: { startHour, intervalHours } };
  }
  if (id === 'vault') {
    const { firstHour, lastHour, rounds, gapHours, durationMinutes } = input;
    if (!integer(firstHour, 0, 23) || !integer(lastHour, firstHour, 23))
      return { error: '마지막 시작 시각은 첫 시작 시각과 같거나 늦어야 해요.' };
    if (!integer(rounds, 1, 24) || !integer(gapHours, 1, 24))
      return { error: '횟수와 최소 간격은 1~24 사이의 정수로 입력해 주세요.' };
    if (!integer(durationMinutes, 10, 180) || durationMinutes % 10)
      return { error: '개방 시간은 10~180분 사이에서 10분 단위로 설정해 주세요.' };
    if (lastHour * 60 + durationMinutes > 1430) return { error: '마지막 금고가 밤 11시 50분까지 닫히게 설정해 주세요.' };
    if (rounds > 1 && durationMinutes > gapHours * 60) return { error: '금고가 겹치지 않도록 최소 간격을 늘려 주세요.' };
    if ((rounds - 1) * gapHours > lastHour - firstHour)
      return { error: `이 범위와 간격으로는 하루 최대 ${1 + Math.floor((lastHour - firstHour) / gapHours)}회까지 열 수 있어요.` };
    return { settings: { firstHour, lastHour, rounds, gapHours, durationMinutes } };
  }
  if (id === 'dailyFree') {
    const free = defaultOperation(id);
    for (const key of FREE_KEYS) {
      const value = input[key];
      if (!integer(value, 0, FREE_MAX[key])) return { error: `무료 지급량은 0~${FREE_MAX[key]} 사이의 정수로 입력해 주세요.` };
      free[key] = value;
    }
    return { settings: free };
  }
  const { grades, lastOneGold } = input;
  if (!integer(lastOneGold, 0, KUJI_MAX.gold)) return { error: '마지막 한 장 보상은 0~100,000골드로 입력해 주세요.' };
  if (!Array.isArray(grades) || grades.length !== KUJI_RULES.grades.length)
    return { error: 'A~H 등급별 보상을 모두 설정해 주세요.' };
  const rewards = defaultOperation('kuji');
  rewards.lastOneGold = lastOneGold;
  for (const tier of rewards.grades) {
    const row: unknown = grades.find(item => record(item) && item.grade === tier.grade);
    if (!record(row)) return { error: `${tier.grade}등급 보상이 빠졌어요.` };
    for (const key of REWARD_KEYS) {
      const value = row[key];
      if (!integer(value, 0, KUJI_MAX[key])) return { error: `${tier.grade}등급 보상은 0~${KUJI_MAX[key]} 사이의 정수로 입력해 주세요.` };
      tier[key] = value;
    }
  }
  return { settings: rewards };
}
