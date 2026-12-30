import { useEffect, useState, useSyncExternalStore } from "react";
import { DOLL_GRADES, type DollGrade } from "../../shared/balance";
import { dollImage } from "../../shared/dolls";
import "./grade.css";

/** One star, drawn with round corners like the rest of the pictures. */
export function Star({ size = 11 }: { size?: number }) {
  return <svg className="grade-star" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 3.6 2.5 5.2 5.7.8-4.1 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>
  </svg>;
}
export const Stars = ({ grade, size }: { grade: DollGrade; size?: number }) =>
  <span className="grade-stars" aria-hidden="true">{Array.from({ length: grade }, (_, i) => <Star key={i} size={size}/>)}</span>;
/** The stars of a grade with its name. */
export const GradeChip = ({ grade }: { grade: DollGrade }) =>
  <span className="grade-chip" data-grade={grade}><Stars grade={grade}/>{DOLL_GRADES[grade].name}</span>;
export const NewBadge = () => <span className="doll-new">NEW</span>;

const RETRIES = 2;
/** The picture of a doll. It loads when it comes near the screen. One that fails is asked for
 * again by itself, and a teddy stands in for it until then. */
export function DollPicture({ id, shade = false, eager = false, className = "" }: { id: number; shade?: boolean; eager?: boolean; className?: string }) {
  const [tries, setTries] = useState(0), [broken, setBroken] = useState(false);
  useEffect(() => {
    if (!broken) return;
    const again = () => { setTries(count => count + 1); setBroken(false); };
    const timer = tries < RETRIES ? window.setTimeout(again, 2000 * 4 ** tries) : undefined;
    window.addEventListener("online", again);
    return () => { clearTimeout(timer); window.removeEventListener("online", again); };
  }, [broken, tries]);
  const name = `doll-picture${shade ? " is-shade" : ""} ${className}`;
  if (broken) return <span className={`${name} is-missing`} aria-hidden="true">🧸</span>;
  return <img key={tries} className={name} src={dollImage(id)} alt="" draggable={false} decoding="async" loading={eager ? "eager" : "lazy"} onError={() => setBroken(true)}/>;
}

/** Whether a media query holds now. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(changed => {
    const media = window.matchMedia(query);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, () => window.matchMedia(query).matches);
}
/** Too small for the windows as they are on a phone held upright (작은 화면 시안: 320×568, 844×390). */
export const COMPACT = "(max-width: 359px), (max-height: 520px)";
