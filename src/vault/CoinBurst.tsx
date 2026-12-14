import { useEffect, useRef } from "react";
import { Coin } from "../components/UI";
import { reduced } from "../motion";

// Keep the coins in the scene (or the open dialog) instead of the app's global
// FX layer. Each follows a short arc under gravity and turns as it falls.
const speeds = [-156, 124, -84, 162, -127, 68];
export function CoinBurst() {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!host.current || reduced() || !host.current.animate) return;
    const animations = Array.from(host.current.children, (coin, i) => {
      const vx = speeds[i], vy = -260 - (i % 3) * 43;
      const frames = Array.from({ length: 31 }, (_, index) => {
        const t = index / 30 * .87;
        const x = vx * t, y = vy * t + 520 * t * t;
        return { transform: `translate(${x}px, ${y}px) rotate(${vx * t}deg) rotateY(${600 * t}deg)`,
          opacity: Math.min(1, index / 3, (30 - index) / 8) };
      });
      return coin.animate(frames, { duration: 870, delay: 85 + i * 50, easing: "linear" });
    });
    return () => animations.forEach(animation => animation.cancel());
  }, []);
  return <span className="vault-burst" ref={host} aria-hidden="true">
    {speeds.map((v, i) => <Coin key={v} size={i % 2 ? 15 : 19} />)}
  </span>;
}
