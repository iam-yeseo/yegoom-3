import { useEffect, useRef } from 'react';
import './game-motion.css';

/** Decorative, one-shot game feedback. Remount with a new key to replay for a new event. */
export function GameMotion({ name, className = '' }: { name: string; className?: string }) {
  const stage = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const container = stage.current;
    if (!container) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onScreen = 'IntersectionObserver' in window;
    let visible = !onScreen;
    let request: AbortController | undefined;
    let animation: ReturnType<typeof import('../vendor/lottie-light.js')['default']['loadAnimation']> | undefined;

    function reset() {
      request?.abort();
      request = undefined;
      animation?.destroy();
      animation = undefined;
      container!.removeAttribute('data-ready');
    }

    function update() {
      if (preference.matches) {
        reset();
        return;
      }
      if (!visible || document.hidden) {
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
        animation = player.loadAnimation({ container: container!, renderer: 'svg', loop: false, autoplay: false, animationData: json });
        const ready = () => {
          if (controller.signal.aborted) return;
          container!.setAttribute('data-ready', '');
          if (visible && !document.hidden) animation?.play();
        };
        const failed = () => {
          if (!controller.signal.aborted) reset();
        };
        animation.addEventListener('DOMLoaded', ready);
        animation.addEventListener('data_failed', failed);
        animation.addEventListener('error', failed);
        if (animation.isLoaded) ready();
      }).catch(() => {
        if (!controller.signal.aborted) reset();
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
      observer?.disconnect();
      preference.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      reset();
    };
  }, [name]);

  return <span className={`game-motion ${className}`} aria-hidden="true">
    <span className="game-motion-stage" ref={stage} />
    <img className="game-motion-still" src={`/motions/stills/${name}.svg`} alt="" draggable={false} />
  </span>;
}
