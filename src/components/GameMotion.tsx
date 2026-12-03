import { useEffect, useRef } from 'react';
import './game-motion.css';

/** One-shot reactions hold their last pose. Ambient scenes can loop while visible. */
type GameMotionProps = {
  name: string;
  className?: string;
  loop?: boolean;
  still?: boolean;
  onDone?: () => void;
};
export function GameMotion({ name, className = '', loop = false, still = false, onDone }: GameMotionProps) {
  const stage = useRef<HTMLSpanElement>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    const container = stage.current;
    if (!container || still) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onScreen = 'IntersectionObserver' in window;
    let visible = !onScreen;
    let request: AbortController | undefined;
    let animation: ReturnType<typeof import('../vendor/lottie-light.js')['default']['loadAnimation']> | undefined;

    let finished = false;
    let posterTimer: number | undefined;
    function finish() {
      if (finished) return;
      finished = true;
      onDoneRef.current?.();
    }
    function showPoster() {
      reset();
      if (!loop && onDoneRef.current && posterTimer === undefined) {
        posterTimer = window.setTimeout(finish, 250);
      }
    }
    function reset() {
      request?.abort();
      request = undefined;
      animation?.destroy();
      animation = undefined;
      container!.removeAttribute('data-ready');
    }

    function update() {
      if (preference.matches) {
        showPoster();
        return;
      }
      window.clearTimeout(posterTimer);
      posterTimer = undefined;
      if (finished || !visible || document.hidden) {
        animation?.pause();
        return;
      }
      if (animation?.isLoaded) animation.play();
      if (request) return;
      const controller = new AbortController();
      request = controller;
      const data = fetch(`/motions/${name}.json`, { signal: controller.signal }).then(response => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      });
      Promise.all([import('../vendor/lottie-light.js'), data]).then(([{ default: player }, json]) => {
        if (controller.signal.aborted) return;
        animation = player.loadAnimation({ container: container!, renderer: 'svg', loop, autoplay: false, animationData: json });
        const ready = () => {
          if (controller.signal.aborted) return;
          container!.setAttribute('data-ready', '');
          if (visible && !document.hidden) animation?.play();
        };
        const failed = () => {
          if (!controller.signal.aborted) showPoster();
        };
        if (!loop && onDoneRef.current) animation.addEventListener('complete', finish);
        animation.addEventListener('DOMLoaded', ready);
        animation.addEventListener('data_failed', failed);
        animation.addEventListener('error', failed);
        if (animation.isLoaded) ready();
      }).catch(() => {
        if (!controller.signal.aborted) showPoster();
      });
    }

    const observer = onScreen ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }) : undefined;
    observer?.observe(container);
    preference.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      finished = true;
      window.clearTimeout(posterTimer);
      observer?.disconnect();
      preference.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      reset();
    };
  }, [name, loop, still]);

  return <span className={`game-motion ${className}`} aria-hidden="true" data-motion={name}>
    <span className="game-motion-stage" ref={stage} />
    <img className="game-motion-still" src={`/motions/stills/${name}.svg`} alt="" draggable={false} />
  </span>;
}
