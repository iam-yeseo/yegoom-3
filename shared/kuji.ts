import { KUJI_RULES } from './balance';
import { liveValue } from './live';
import type { KujiGrade } from './types';

export const KUJI_GRADES: readonly KujiGrade[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
/** A board's tickets are drawn on one sheet of at most this many cells. */
export const KUJI_MAX_SIZE = 100;
/** One grade of a board: how many of its tickets there are and what each pays. */
export interface KujiPrize { grade: KujiGrade; count: number; score: number; gold: number; lottoTickets: number; speettoTickets: number; /** Boards opened before 2027 have none. */ tagTickets?: number }
/** What a board was opened with. It is written into the board, so a change counts from the next one. */
export interface KujiTemplate {
  lastOneGold: number; lastOneScore: number; grades: readonly KujiPrize[];
  /** Event boards only: which event it belongs to, its name, and its own price. */
  event?: string; name?: string; price?: number;
}

const original = () => ({ lastOneGold: liveValue('kuji.lastOneGold'), lastOneScore: liveValue('kuji.lastOneScore'), grades: liveValue('kuji.grades') }) as KujiTemplate;
/** The template the next board is opened with. */
export const nextKujiTemplate = (): KujiTemplate => ({ lastOneGold: KUJI_RULES.lastOneGold, lastOneScore: KUJI_RULES.lastOneScore, grades: KUJI_RULES.grades });
/** An opened board's own template. The first boards stored none, and those before 2027 stored no counts. */
export function storedKujiTemplate(json: string | null): KujiTemplate {
  const first = original();
  if (json === null) return first;
  const saved = JSON.parse(json) as Partial<KujiTemplate>;
  return { ...first, ...saved, grades: (saved.grades ?? first.grades).map(prize => ({ ...first.grades.find(({ grade }) => grade === prize.grade), ...prize })) };
}
export const kujiCount = (grades: readonly KujiPrize[]): number => grades.reduce((sum, prize) => sum + prize.count, 0);
export const kujiSize = (template: KujiTemplate) => kujiCount(template.grades);
