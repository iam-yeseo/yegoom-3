import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The page's main button, pinned to the bottom of the viewport so it stays in
 * reach however far the page is scrolled. It is rendered outside the screen
 * container: a screen transition transforms that container, and a transformed
 * ancestor would un-pin a fixed child. The page leaves as much room at its end
 * as the bar takes (--bottom-bar), whatever is in it. */
export function BottomBar({ label, above, note, more, split = false, keyboard = false, className = "", children }: {
  label: string;
  /** Controls over the button, such as how many tickets to use. */
  above?: ReactNode;
  /** One line over the button. `split` sends its two parts to the edges. */
  note?: ReactNode;
  /** A quieter way on, under the button. */
  more?: ReactNode;
  split?: boolean;
  /** Has a text field: rides up on the software keyboard. */
  keyboard?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement, node = bar.current!;
    const measure = () => root.style.setProperty("--bottom-bar", `${node.offsetHeight}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => { watch.disconnect(); root.style.removeProperty("--bottom-bar"); };
  }, []);
  // Phones lay the keyboard over the page without telling a fixed element.
  useLayoutEffect(() => {
    const viewport = window.visualViewport, node = bar.current!;
    if (!keyboard || !viewport) return;
    const follow = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      node.style.setProperty("--keyboard-inset", `${inset}px`);
      node.classList.toggle("over-keyboard", inset > 80);
    };
    follow();
    viewport.addEventListener("resize", follow);
    viewport.addEventListener("scroll", follow);
    return () => { viewport.removeEventListener("resize", follow); viewport.removeEventListener("scroll", follow); };
  }, [keyboard]);
  return createPortal(<div ref={bar} className={`bottom-bar ${className}`} role="group" aria-label={label}>
    {above}
    {note && <div className={`bottom-bar-note${split ? " split" : ""}`}>{note}</div>}
    <div className="bottom-bar-actions">{children}</div>
    {more}
  </div>, document.body);
}
