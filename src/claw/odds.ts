import { DOLL_GRADES, type DollGrade } from "../../shared/balance";
import { DOLL_COUNT } from "../../shared/claw-physics";
import { DOLLS, GRADES, type DollKind } from "../../shared/dolls";

const WHOLE = 10_000;
/** "9.375%", "0.5%": no more digits than there are. */
export const percent = (share: number) => `${Number((share / 100).toFixed(3))}%`;
/** How likely one place of a new machine gets this very doll, in ten-thousandths. */
export function chanceOf(doll: DollKind, dolls: readonly DollKind[] = DOLLS): number {
  if (!doll.active || doll.grade === null) return 0;
  return DOLL_GRADES[doll.grade].share / dolls.filter(other => other.active && other.grade === doll.grade).length;
}
export interface GradeOdds { grade: DollGrade; share: number; kinds: number; each: number }
export const gradeOdds = (dolls: readonly DollKind[] = DOLLS): GradeOdds[] => GRADES.map(grade => {
  const share = DOLL_GRADES[grade].share, kinds = dolls.filter(doll => doll.active && doll.grade === grade).length;
  return { grade, share, kinds, each: kinds ? share / kinds : 0 };
});
/** How likely a whole machine holds at least one doll of a grade, in whole percent. */
export const perMachine = (grade: DollGrade) => Math.round(100 * (1 - (1 - DOLL_GRADES[grade].share / WHOLE) ** DOLL_COUNT));
