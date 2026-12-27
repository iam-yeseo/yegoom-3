import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Point } from './layout';

const center = { x: 0, y: 0 };

export function WalkStick({ onMove }: { onMove: (v: Point) => void }) {
  const [vector, setVector] = useState(center);
  const pointer = useRef<number | null>(null);
  const emit = useRef(onMove);
  useEffect(() => { emit.current = onMove; }, [onMove]);

  const stop = useCallback(() => {
    if (pointer.current === null) return;
    pointer.current = null;
    setVector(center);
    emit.current(center);
  }, []);

  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [stop]);

  function aim(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId !== pointer.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - box.left - box.width / 2;
    const dy = event.clientY - box.top - box.height / 2;
    const distance = Math.hypot(dx, dy);
    // Ramp speed from the central dead zone to full speed at the arrows.
    const dead = box.width * .06;
    const speed = Math.min(1, (distance - dead) / (box.width * .25));
    const v = speed <= 0 ? center : { x: dx / distance * speed, y: dy / distance * speed };
    setVector(v);
    onMove(v);
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId === pointer.current) stop();
  }

  return <div className="mr-stick" role="group" aria-label="캐릭터 이동" tabIndex={0}
    aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft"
    onPointerDown={event => {
      if (event.button !== 0 || pointer.current !== null) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pointer.current = event.pointerId;
      aim(event);
    }}
    onPointerMove={aim} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onBlur={stop} onContextMenu={event => event.preventDefault()}>
    <svg viewBox="0 0 92 92" aria-hidden="true">
      {[-vector.y, vector.x, vector.y, -vector.x].map((strength, i) =>
        <path key={i} transform={`rotate(${i * 90} 46 46)`} data-lit={strength > .35} d="m41 15 5-5 5 5"/>)}
    </svg>
    <span className="mr-stick-knob" aria-hidden="true"
      style={{ transform: `translate(${vector.x * 35}%, ${vector.y * 35}%)` }}/>
  </div>;
}
