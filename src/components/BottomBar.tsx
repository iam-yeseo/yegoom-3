import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDesktop } from "../desktop/viewport";

const TEXT_FIELD = 'textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])';
/** Between a field and the bar: room for the focus ring, as in the page's scroll padding. */
const CLEAR = 8;
/** The text field being typed in, unless a window over the page has it. */
function typingIn() {
  const focused = document.activeElement;
  return focused?.matches(TEXT_FIELD) && !focused.closest("dialog") ? focused : null;
}

/** The page's main button, pinned to the bottom of the viewport so it stays in
 * reach however far the page is scrolled. It is rendered outside the screen
 * container: a screen transition transforms that container, and a transformed
 * ancestor would un-pin a fixed child. The page leaves as much room at its end
 * as the bar takes (--bottom-bar), whatever is in it. While a field is being
 * typed in, the bar stands on the software keyboard and the field over the bar,
 * also when a longer line makes the bar taller. */
export function BottomBar({ label, above, note, more, split = false, keep, desktopInline, className = "", children }: {
  label: string;
  /** Keep the controls beside their game on wide screens. */
  desktopInline?: boolean;
  /** Controls over the button, such as how many tickets to use. */
  above?: ReactNode;
  /** One line over the button. `split` sends its two parts to the edges. */
  note?: ReactNode;
  /** A quieter way on, under the button. */
  more?: ReactNode;
  split?: boolean;
  /** What else on the page (a selector) a taller bar must not cover, such as the option chosen. */
  keep?: string;
  className?: string;
  children: ReactNode;
}) {
  const inline = useDesktop() && desktopInline;
  const bar = useRef<HTMLDivElement>(null);
  const kept = useRef(keep);
  kept.current = keep;
  useLayoutEffect(() => {
    if (inline) return;
    const root = document.documentElement, node = bar.current!, viewport = window.visualViewport;
    let lift = 0;
    const measure = () => root.style.setProperty("--bottom-bar", `${node.offsetHeight + lift}px`);
    // The bar grows upwards, over whatever is being typed in or is chosen: move
    // the page by what it covers, and by nothing when there is room or it was
    // out of sight already.
    let height = node.offsetHeight;
    const grown = () => {
      const more = node.offsetHeight - height;
      height = node.offsetHeight;
      measure();
      if (more <= 0) return;
      const field = typingIn() ?? (kept.current ? document.querySelector(kept.current) : null);
      if (!field || node.contains(field)) return;
      const covered = field.getBoundingClientRect().bottom + CLEAR - node.getBoundingClientRect().top;
      if (covered > 0 && covered <= more + CLEAR) window.scrollBy(0, covered);
    };
    // Some phones lay the keyboard over the page without telling a fixed element.
    const follow = () => {
      const covered = viewport && typingIn() ? Math.round(window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      lift = covered > 80 ? covered : 0;
      node.style.setProperty("--keyboard-inset", `${lift}px`);
      node.classList.toggle("over-keyboard", lift > 0);
      measure();
    };
    // A browser brings only the caret of a field into view. Show the whole field:
    // the page's scroll padding (styles.css) keeps it off the bar.
    const reveal = () => {
      const field = typingIn();
      if (field && !node.contains(field)) field.scrollIntoView({ block: "nearest" });
    };
    const resized = () => { follow(); reveal(); };
    follow();
    const watch = new ResizeObserver(grown);
    watch.observe(node);
    document.addEventListener("focusin", reveal);
    viewport?.addEventListener("resize", resized);
    viewport?.addEventListener("scroll", follow);
    return () => {
      watch.disconnect();
      document.removeEventListener("focusin", reveal);
      viewport?.removeEventListener("resize", resized);
      viewport?.removeEventListener("scroll", follow);
      root.style.removeProperty("--bottom-bar");
    };
  }, [inline]);
  const controls = <div ref={bar} className={`bottom-bar ${inline ? "pc-game-actions " : ""}${className}`} role="group" aria-label={label}>
    {above}
    {note && <div className={`bottom-bar-note${split ? " split" : ""}`}>{note}</div>}
    <div className="bottom-bar-actions">{children}</div>
    {more}
  </div>;
  return inline ? controls : createPortal(controls, document.body);
}
