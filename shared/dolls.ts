import { DOLL_GRADES, type DollGrade } from './balance';
import list from './doll-list.json' with { type: 'json' };

// Every doll there is. The machine, the collection and the rooms all read this one list
// (shared/doll-list.json), and scripts/add-dolls.mjs is what writes new dolls into it.
// A doll is found by its id, never by its place in the list: ids can have gaps between them.

export interface DollKind {
  /** Stays with a doll for good. It is in the receipts, the machines and the rooms of the players. */
  id: number;
  /** null: not decided yet. */
  name: string | null;
  /** Heavier dolls slip out of a weak claw sooner. */
  weight: number;
  radius: number;
  grade: DollGrade | null;
  image: string;
  /** Whether it still goes into new machines. A doll that no longer does stays in the collection. */
  active: boolean;
}
export const GRADES = [1, 2, 3, 4] as const satisfies readonly DollGrade[];
export const WEIGHTS = [.8, .85, .9, .95, 1, 1.05, 1.1, 1.15, 1.2] as const;
/** The physics leaves this much room around a doll (MAX_RADIUS in claw-physics.ts). */
const RADII = { min: 24, max: 36, usual: 32 } as const;
export const NEW_DOLL_RADIUS = RADII.usual;
export const dollImage = (id: number) => `/claw/dolls/doll-${id}.webp`;

/** The list as it is written down, or an error that says what is wrong with it. */
export function readDolls(value: unknown): DollKind[] {
  const { dolls } = (value ?? {}) as { dolls?: unknown };
  if (!Array.isArray(dolls) || !dolls.length) throw new Error('인형 목록이 비어 있어요.');
  const seen = new Set<number>();
  for (const doll of dolls as DollKind[]) {
    const { id, name, weight, radius, grade, image, active } = doll ?? {};
    const wrong = !Number.isSafeInteger(id) || id < 1 ? '번호' : seen.has(id) ? '번호(중복)'
      : name !== null && (typeof name !== 'string' || !name.trim() || name !== name.normalize('NFC')) ? '이름'
      : !(WEIGHTS as readonly number[]).includes(weight) ? '무게'
      : !Number.isInteger(radius) || radius < RADII.min || radius > RADII.max ? '반경'
      : grade !== null && !(GRADES as readonly number[]).includes(grade) ? '등급'
      : image !== dollImage(id) ? '그림 경로' : typeof active !== 'boolean' ? '등장 여부' : null;
    if (wrong) throw new Error(`인형 목록 ${id}번의 ${wrong} 값이 올바르지 않아요.`);
    seen.add(id);
  }
  return [...dolls as DollKind[]].sort((a, b) => a.id - b.id);
}

export const DOLLS: readonly DollKind[] = readDolls(list);
const byId = new Map(DOLLS.map(doll => [doll.id, doll]));
export const dollKind = (id: unknown): DollKind | undefined => byId.get(id as number);
export const isDoll = (id: unknown): id is number => byId.has(id as number);
export const dollName = (id: number) => dollKind(id)?.name ?? `${id}번 인형`;
export const gradeOf = (id: number): DollGrade | null => dollKind(id)?.grade ?? null;

/** Which grade a number from 0 to 9,999 stands for. */
export function gradeAt(roll: number, grades: Record<number, { share: number }> = DOLL_GRADES): DollGrade {
  let end = 0;
  for (const grade of GRADES) if (roll < (end += grades[grade]!.share)) return grade;
  throw new Error(`등급 확률 범위를 벗어난 값이에요: ${roll}`);
}
export type DrawDoll = (random: () => number) => DollKind;
/** Draws the doll for one place of a new machine. null while no doll has a grade yet: the machine
 * then goes on as it did before there were grades. Any other list that cannot be drawn from is
 * refused before a machine is made, and no grade ever stands in for an empty one. */
export function drawing(dolls: readonly DollKind[] = DOLLS, grades: Record<number, { share: number }> = DOLL_GRADES): DrawDoll | null {
  const active = dolls.filter(doll => doll.active), without = active.filter(doll => doll.grade === null);
  if (without.length && without.length === dolls.length) return null;
  if (without.length) throw new Error(`등급이 정해지지 않은 인형이 있어요: ${without.map(doll => doll.id).join(', ')}번`);
  const total = GRADES.reduce((sum, grade) => sum + grades[grade]!.share, 0);
  if (total !== 10_000 || GRADES.some(grade => !Number.isInteger(grades[grade]!.share) || grades[grade]!.share < 0)) {
    throw new Error(`등급 확률의 합이 10,000이 아니에요: ${total}`);
  }
  const pools = new Map(GRADES.map(grade => [grade, active.filter(doll => doll.grade === grade)]));
  for (const grade of GRADES) if (grades[grade]!.share && !pools.get(grade)!.length) throw new Error(`${DOLL_GRADES[grade].name} 등급에 나올 인형이 없어요.`);
  return random => {
    const pool = pools.get(gradeAt(Math.floor(random() * 10_000), grades))!;
    return pool[Math.floor(random() * pool.length)]!;
  };
}
/** Whether the dolls of this game have grades. Nothing about grades is shown before that. */
export const GRADED = DOLLS.every(doll => doll.grade !== null);
