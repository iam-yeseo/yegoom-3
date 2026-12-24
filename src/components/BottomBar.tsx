import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

const TEXT_FIELD = 'textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])';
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
 * typed in, the bar stands on the software keyboard and the field over the bar. */
export function BottomBar({ label, above, note, more, split = false, className = "", children }: {
  label: string;
  /** Controls over the button, such as how many tickets to use. */
  above?: ReactNode;
  /** One line over the button. `split` sends its two parts to the edges. */
  note?: ReactNode;
  /** A quieter way on, under the button. */
  more?: ReactNode;
  split?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement, node = bar.current!, viewport = window.visualViewport;
    let lift = 0;
    const measure = () => root.style.setProperty("--bottom-bar", `${node.offsetHeight + lift}px`);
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
    const watch = new ResizeObserver(measure);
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
  }, []);
  return createPortal(<div ref={bar} className={`bottom-bar ${className}`} role="group" aria-label={label}>
    {above}
    {note && <div className={`bottom-bar-note${split ? " split" : ""}`}>{note}</div>}
    <div className="bottom-bar-actions">{children}</div>
    {more}
  </div>, document.body);
}
