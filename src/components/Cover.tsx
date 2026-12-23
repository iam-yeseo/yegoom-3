import type { ReactNode } from "react";
import "../cover.css";

/** The first card of a story or solo game: a wide picture, two chips on it, the name and a line. */
export function Cover({ src, picture, onOpen, openLabel, height, left, right, title, aside, line, label, className = "", children }: {
  src?: string; /** In place of `src`, a picture with its own fallback. */ picture?: ReactNode;
  /** The whole card opens the game, like the button under it. */
  onOpen?: () => void; openLabel?: string;
  /** Picture height at the app's phone width; it keeps that shape on wider screens. */ height: number;
  left?: ReactNode; right?: ReactNode; title: ReactNode; /** Beside the name, such as 이름 바꾸기. */ aside?: ReactNode;
  line?: ReactNode; label?: string; className?: string; children?: ReactNode;
}) {
  return <section className={`card cover-card ${className}`} aria-label={label}>
    <div className="cover-picture" style={{ aspectRatio: `358 / ${height}` }}>
      {picture ?? <img src={src} alt="" />}
      {left}{right}
    </div>
    <div className="cover-body">
      <div className="cover-head"><h2>{title}</h2>{aside}</div>
      {line && <p className="cover-line">{line}</p>}
      {children}
    </div>
    {onOpen && <button type="button" className="cover-open" aria-label={openLabel} onClick={onOpen} />}
  </section>;
}
