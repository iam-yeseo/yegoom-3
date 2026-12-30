import { useLayoutEffect, useState } from "react";
import { useDesktop } from "../desktop/viewport";

/** From the top of the page to the bottom of `node` as laid out, whatever is
 * sliding or popping in at the moment. */
function below(node: HTMLElement): number {
  let y = node.offsetHeight;
  for (let at: HTMLElement | null = node; at; at = at.offsetParent as HTMLElement | null) y += at.offsetTop;
  return y;
}
/** Room for the focus ring. */
const GAP = 8;

/** Packs a quiz page tighter, one step at a time, until `target` ends over the
 * button bar on a page that has not been scrolled. It is measured and not
 * guessed from the window's width: the header, the safe areas, the strip round
 * the app on a computer, the size of the letters and the length of the question
 * all take their part. quiz.css says what each step gives up. Returns whether
 * the page still has to scroll after the last step. */
export function useFit(target: string, steps: number, key: string): boolean {
  const [scrolls, setScrolls] = useState(false);
  const desktop = useDesktop();
  useLayoutEffect(() => {
    // On desktop the controls sit alongside the question and never cover it.
    if (desktop) return;
    const page = document.querySelector<HTMLElement>(".quiz-page"), bar = document.querySelector<HTMLElement>(".bottom-bar");
    if (!page || !bar) return;
    let frame = 0, done = false;
    const fit = () => {
      const over = () => {
        const last = page.querySelector<HTMLElement>(target);
        // A fixed box measures from the window, without its own slide-in.
        return !!last && below(last) + GAP > bar.offsetTop;
      };
      delete page.dataset.tight;
      for (let step = 1; step <= steps && over(); step++) page.dataset.tight = String(step);
      setScrolls(over());
    };
    const again = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    fit();
    void document.fonts.ready.then(() => { if (!done) again(); });
    const watch = new ResizeObserver(again);
    watch.observe(bar);
    window.addEventListener("resize", again);
    return () => {
      done = true;
      cancelAnimationFrame(frame);
      watch.disconnect();
      window.removeEventListener("resize", again);
      delete page.dataset.tight;
    };
  }, [target, steps, key, desktop]);
  return !desktop && scrolls;
}
