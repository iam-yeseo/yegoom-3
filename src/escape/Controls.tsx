import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { arrows, beam, cars, dial, level, mod, shade, type Device } from '../../shared/machines';
import type { Sound } from './audio';
import { Icon } from './Icon';
import { art } from './pictures';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const legends: Record<string, string> = {
  moon: '달',
  cloud: '구름',
  heart: '하트',
  sprout: '새싹',
  bud: '꽃봉오리',
  tulip: '튤립',
  shell: '조개',
  pearl: '진주',
  fish: '물고기',
  star: '별',
  pine: '나무',
  peak: '산',
  's-cake': '빵집',
  's-beacon': '등대',
  's-balloon': '비행선',
  's-gearwheel': '시계탑',
};
export function Symbols({ items, order }: { items: string[]; order: number[] }) {
  return (
    <div className="ws-icons">
      {order.map((v, i) => (
        <span key={i}>
          <Icon name={items[v]} size={36} />
          {legends[items[v]]}
        </span>
      ))}
    </div>
  );
}
type Props = {
  d: Device;
  s: number[];
  act: (a: number, ...next: number[]) => void;
  play: (k: Sound, rate?: number) => void;
  ep: number;
};
/** A device answers only to the finger that touched it first. Until that finger leaves,
 * the events of any other are stopped on their way in, before a control can see them. */
export function useFirstFinger() {
  const first = useRef<number | null>(null);
  useEffect(() => {
    // After the controls have seen it, wherever the finger is lifted.
    const free = (e: globalThis.PointerEvent) => {
      if (e.pointerId === first.current) first.current = null;
    };
    window.addEventListener('pointerup', free);
    window.addEventListener('pointercancel', free);
    return () => {
      window.removeEventListener('pointerup', free);
      window.removeEventListener('pointercancel', free);
    };
  }, []);
  const others = (e: PointerEvent) => {
    if (e.pointerId !== first.current) e.stopPropagation();
  };
  return {
    onPointerDownCapture: (e: PointerEvent) => {
      // A primary pointer is alone on the screen, so nothing can still be holding the device.
      if (first.current === null || e.isPrimary)
        first.current = (e.target as Element).closest('button:enabled, input:enabled, .ws-grid') ? e.pointerId : null;
      others(e);
    },
    onPointerMoveCapture: others,
    onPointerUpCapture: others,
    onPointerCancelCapture: others,
    onClickCapture: (e: MouseEvent) => {
      if (e.detail && first.current !== null) e.stopPropagation();
    },
  };
}
const indexAt = (e: PointerEvent, tag: string) => {
  const h = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-' + tag + ']');
  return h && e.currentTarget.closest('.ws-machine')?.contains(h) ? Number(h.dataset[tag]) : -1;
};
// Drag with pointer capture, or pair two individual taps (also works with a keyboard).
function Tiles({ d, s, act }: Props) {
  const [first, pick] = useState(-1);
  const drag = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const skip = useRef(false);
  function pair(i: number, j: number) {
    pick(-1);
    if (d.kind === 'scale') {
      if (i < 10 && j >= 10) act(i * 10 + j - 10);
      else if (i < 10) act(i * 10 + ((s[i] + 1) % 3));
      return;
    }
    if (i === j) return;
    act(i * 10 + j);
  }
  function tile(i: number, title: string, child: ReactNode) {
    return (
      <button
        key={i}
        data-tile={i}
        aria-label={title}
        aria-pressed={first === i}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          skip.current = false;
          drag.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId };
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (start?.pointer !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y;
          if (Math.hypot(dx, dy) > 7 && i < 10) {
            skip.current = true;
            const elem = e.currentTarget.firstElementChild as HTMLElement | null;
            if (elem) {
              elem.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.06)';
              elem.style.zIndex = '5';
            }
          }
        }}
        onPointerCancel={(e) => {
          drag.current = null;
          e.currentTarget.firstElementChild?.removeAttribute('style');
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          drag.current = null;
          e.currentTarget.firstElementChild?.removeAttribute('style');
          if (skip.current) {
            const j = indexAt(e, 'tile');
            if (j !== -1 && i !== j) pair(i, j);
          }
        }}
        onClick={(e) => {
          if (e.detail && skip.current) {
            skip.current = false;
            return;
          }
          if (d.kind === 'scale') {
            if (i < 10) pair(i, i);
            return;
          }
          if (first === -1) pick(i);
          else pair(first, i);
        }}
      >
        {child}
      </button>
    );
  }
  if (d.kind === 'scale') {
    const diff = level(d, s) - d.goal[0];
    return (
      <>
        <p>
          오른쪽 기본 무게 <b>{d.goal[0]}</b> · 추가로 양쪽 합계 <b>{d.goal[1]}개</b>
        </p>
        <div className="ws-scale">
          <div
            className="ws-beam"
            style={{ transform: 'rotate(' + Math.max(-13, Math.min(13, -3 * diff)) + 'deg)' }}
          />
          {[1, 2].map((side) => (
            <button
              data-tile={10 + side}
              key={side}
              className="ws-pan"
              aria-label={side === 1 ? '왼쪽 접시' : '오른쪽 접시'}
              style={{
                transform: 'translateY(' + Math.max(-14, Math.min(14, (side === 1 ? 3 : -3) * diff)) + 'px)',
              }}
              onClick={() => {
                const k = s.lastIndexOf(side);
                if (k !== -1) act(k * 10);
              }}
            >
              {side === 2 && <b>{d.goal[0]}</b>}
              {s.map((v, k) => v === side && <i key={k}>{d.values[k]}</i>)}
            </button>
          ))}
        </div>
        <output>
          {diff === 0 ? '수평' : (diff > 0 ? '왼쪽' : '오른쪽') + '이 ' + Math.abs(diff) + '만큼 무거워'} ·{' '}
          {s.filter(Boolean).length}개
        </output>
        <div className="ws-row ws-weights">
          {s.map((v, i) =>
            tile(
              i,
              d.values[i] + ' 추 ' + ['받침', '왼쪽', '오른쪽'][v],
              <span>
                {d.values[i]}
                <small>{['놓기', '왼쪽', '오른쪽'][v]}</small>
              </span>,
            ),
          )}
        </div>
      </>
    );
  }
  if (d.kind === 'hanoi')
    return (
      <>
        <p>
          <b>{d.goal[0] + 1}번 기둥</b>에 원판 전부 옮기기
        </p>
        <div className="ws-row ws-tower">
          {range(3).map((i) =>
            tile(
              i,
              i + 1 + '번 기둥',
              <span>
                {s.map(
                  (rod, k) =>
                    rod === i && (
                      <i
                        key={k}
                        style={{
                          width: 40 + 18 * k + '%',
                          background: ['#e77262', '#ffbc59', '#65b3a1', '#8f77d6'][k],
                        }}
                      >
                        {k + 1}
                      </i>
                    ),
                )}
                <b>
                  {i + 1}
                  {i === d.goal[0] ? ' ★' : ''}
                </b>
              </span>,
            ),
          )}
        </div>
      </>
    );
  if (d.kind === 'pour')
    return (
      <>
        <div className="ws-row ws-jars">
          {s.map((v, i) =>
            tile(
              i,
              i + 1 + '번 통',
              <span>
                <b>{d.values[i]}칸</b>
                <i style={{ height: 55 + 6 * d.values[i] + 'px' }}>
                  <em style={{ height: (100 * v) / d.values[i] + '%' }} />
                </i>
                <strong>{v}</strong>
                <small>목표 {d.goal[i]}</small>
              </span>,
            ),
          )}
        </div>
        <small>{first < 0 ? '먼저 따를 통을 골라 줘.' : first + 1 + '번 통에서 어디로 부을까?'}</small>
      </>
    );
  return (
    <div className="ws-row ws-sort">
      {s.map((v, i) =>
        tile(
          i,
          i + 1 + '번 ' + legends[d.items[v]],
          <span>
            <Icon size={48} name={d.items[v]} />
            {legends[d.items[v]]}
            <small>{i + 1}번</small>
          </span>,
        ),
      )}
    </div>
  );
}

function Hands({ s, act }: Props) {
  const face = useRef<HTMLDivElement>(null);
  const [preview, show] = useState<number | null>(null);
  function angle(e: PointerEvent) {
    const box = face.current!.getBoundingClientRect();
    return mod(
      Math.round(
        (Math.atan2(e.clientX - box.left - box.width / 2, box.top + box.height / 2 - e.clientY) * 6) / Math.PI,
      ),
      12,
    );
  }
  return (
    <>
      <div className="ws-clock" ref={face}>
        {range(12).map((i) => (
          <i
            key={i}
            style={{ transform: 'rotate(' + i * 30 + 'deg) translateY(-78px) rotate(' + -i * 30 + 'deg)' }}
          >
            {i || 12}
          </i>
        ))}
        {s.map((v, i) => (
          <button
            key={i}
            aria-label={i ? '분침 끌기' : '시침 끌기'}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              show(i * 12 + v);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) show(i * 12 + angle(e));
            }}
            onPointerCancel={() => show(null)}
            onPointerUp={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              show(null);
              act(i * 12 + angle(e));
            }}
            style={{
              transform:
                'rotate(' + 30 * (preview !== null && Math.floor(preview / 12) === i ? preview % 12 : v) + 'deg)',
            }}
          />
        ))}
      </div>
      <div className="ws-row">
        {s.map((v, i) => (
          <div key={i} className="ws-step">
            <button aria-label={i ? '분 내리기' : '시 내리기'} onClick={() => act(i * 12 + mod(v - 1, 12))}>
              −
            </button>
            <b>{i ? v * 5 + '분' : dial(v)}</b>
            <button aria-label={i ? '분 올리기' : '시 올리기'} onClick={() => act(i * 12 + ((v + 1) % 12))}>
              ＋
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
function Hold({ s, d, act }: Props) {
  const [value, set] = useState<number | null>(null);
  const timer = useRef(0),
    began = useRef(0);
  const pulse = d.kind === 'pulse',
    target = pulse ? 6 : d.goal[0];
  useEffect(() => () => clearInterval(timer.current), []);
  const read = () =>
    pulse
      ? Math.min(12, Math.floor((performance.now() - began.current) / 80))
      : Math.min(12, s[0] + 1 + Math.floor((performance.now() - began.current) / 230));
  const current = value ?? (pulse ? 0 : s[0]);
  function stop() {
    clearInterval(timer.current);
    set(null);
  }
  return (
    <>
      {pulse && (
        <div className="ws-signs">
          {range(4).map((i) => (
            <b key={i}>{s[i] == null ? '·' : s[i] ? '━' : '●'}</b>
          ))}
        </div>
      )}
      <div className="ws-meter">
        {range(12).map((i) => (
          <i
            key={i}
            className={
              (i < current ? 'on ' : '') + (pulse ? (i >= 5 ? 'gold' : '') : i + 1 === target ? 'gold' : '')
            }
          />
        ))}
      </div>
      <div className="ws-row">
        {pulse && <button onClick={() => act(0)}>● 짧게</button>}
        <button
          className="ws-hold"
          disabled={pulse && s.length >= 4}
          aria-label={pulse ? '통신키' : '압력 올리기'}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            began.current = performance.now();
            set(read());
            clearInterval(timer.current);
            timer.current = window.setInterval(() => set(read()), 35);
          }}
          onPointerCancel={stop}
          onPointerUp={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const v = read();
            stop();
            act(pulse ? Number(v >= 6) : v);
          }}
          onClick={(e) => {
            if (!e.detail) act(pulse ? 0 : s[0] + 1);
          }}
        >
          {pulse ? (value === null ? '통신키' : current >= 6 ? '━' : '●') : '꾹 누르기 · ' + current}
        </button>
        {pulse && <button onClick={() => act(1)}>━ 길게</button>}
      </div>
      {!pulse && <small>목표 압력 {target}칸</small>}
    </>
  );
}
function RecordPlayer({ d, s, act, ep, play }: Props) {
  const [lit, set] = useState(-1),
    [playing, setPlaying] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  function listen() {
    setPlaying(true);
    const melody = ep === 9 ? [...d.goal].reverse() : d.goal;
    melody.forEach((v, i) => {
      timers.current.push(
        window.setTimeout(() => {
          set(v);
          play('bell', [0.78, 1, 1.28][v]);
        }, 630 * i),
      );
      timers.current.push(
        window.setTimeout(
          () => {
            set(-1);
            if (i === melody.length - 1) setPlaying(false);
          },
          630 * i + 470,
        ),
      );
    });
  }
  return (
    <>
      <button className="secondary-button" disabled={playing} onClick={listen}>
        ▶ {playing ? '연주 중' : '다시 듣기'}
      </button>
      <div className="ws-signs">
        {range(d.goal.length).map((i) => (
          <b key={i}>{d.items[s[i]] || '·'}</b>
        ))}
      </div>
      <div className="ws-row ws-keys">
        {d.items.map((n, i) => (
          <button key={n} disabled={playing} aria-pressed={lit === i} onClick={() => act(i)}>
            {n}
          </button>
        ))}
      </div>
    </>
  );
}
function Sliders({ d, s, act }: Props) {
  const [temp, show] = useState<number[]>(s);
  useEffect(() => show(s), [s]);
  // The browser slides a second range under a second finger by itself: hold that one still.
  const grip = useRef(-1);
  const light = d.kind === 'light';
  const error = Math.abs(temp[0] - d.goal[0]),
    gain = light ? 0 : Math.abs(temp[1] - d.goal[1]);
  const pct = Math.max(0, 100 - error * (light ? 15 : 3) - gain * 8);
  return (
    <>
      <div className={'ws-signal' + (pct === 100 ? ' tuned' : '')}>
        {light ? (
          <>
            <div className="ws-glow" style={{ left: 50 - error * 5 + '%' }} />
            <div className="ws-glow" style={{ left: 50 + error * 5 + '%' }} />
            <img src={art('s-beacon')} alt="" />
          </>
        ) : (
          range(39).map((i) => <i key={i} style={{ height: 4 + Math.abs(Math.cos(i * 0.48)) * pct * 0.5 + '%' }} />)
        )}
        <output>
          {light ? '초점' : '수신율'} {pct}%
        </output>
      </div>
      {temp.map((v, i) => {
        const min = light || i ? 0 : 950,
          max = light || i ? 8 : 980;
        const label = light ? '렌즈' : i ? '안테나' : '주파수';
        return (
          <div key={i} className="ws-range">
            <b>
              {label}　{min ? (v / 10).toFixed(1) + ' MHz' : v + '칸'}
            </b>
            <div className="ws-row">
              <button aria-label={label + ' 내리기'} disabled={v <= min} onClick={() => act(v - 1)}>
                −
              </button>
              <input
                type="range"
                aria-label={label}
                min={min}
                max={max}
                value={v}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  grip.current = i;
                }}
                onLostPointerCapture={() => {
                  if (grip.current === i) grip.current = -1;
                  // A finger the device did not follow leaves the value where it was.
                  if (grip.current === -1) show(s);
                }}
                onChange={(e) => {
                  if (grip.current !== -1 && grip.current !== i) return;
                  const val = +e.currentTarget.value;
                  show(temp.map((x, k) => (k === i ? val : x)));
                }}
                onKeyUp={(e) => act(+e.currentTarget.value)}
                onPointerUp={(e) => act(+e.currentTarget.value)}
                onPointerCancel={() => show(s)}
              />
              <button aria-label={label + ' 올리기'} disabled={v >= max} onClick={() => act(v + 1)}>
                ＋
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

function TrackYard({ d, s, act }: Props) {
  const [index, set] = useState(0),
    anchor = useRef([0, 0]);
  const slots = cars(d, s),
    labels = ['빨강', '파랑', '초록', '노랑', '보라'];
  const vertical = d.values[index] < 0;
  return (
    <>
      <div className="ws-yard">
        {slots.map((row, i) => {
          const cell = s[i],
            v = d.values[i] < 0;
          return (
            <button
              key={i}
              aria-label={labels[i] + ' 객차'}
              aria-pressed={i === index}
              onClick={() => set(i)}
              style={{
                left: (cell % 4) * 25 + '%',
                top: Math.floor(cell / 4) * 25 + '%',
                width: (v ? 1 : row.length) * 25 + '%',
                height: (v ? row.length : 1) * 25 + '%',
              }}
              onPointerDown={(e) => {
                anchor.current = [e.clientX, e.clientY];
                e.currentTarget.setPointerCapture(e.pointerId);
                set(i);
              }}
              onPointerUp={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const delta = v ? e.clientY - anchor.current[1] : e.clientX - anchor.current[0];
                if (Math.abs(delta) > 11) act(i * 10 + Number(delta > 0));
              }}
            >
              {i === 0 ? <Icon name="train" size={34} /> : v ? '↕' : '↔'}
            </button>
          );
        })}
      </div>
      <div className="ws-row">
        <button aria-label="뒤로 밀기" onClick={() => act(index * 10)}>
          {vertical ? '↑' : '←'}
        </button>
        <b>{labels[index]} 객차</b>
        <button aria-label="앞으로 밀기" onClick={() => act(index * 10 + 1)}>
          {vertical ? '↓' : '→'}
        </button>
      </div>
    </>
  );
}
function Field({ s, d, act, ep }: Props) {
  const drag = useRef<number | null>(null),
    anchor = useRef([0, 0]);
  const { kind, size: n } = d;
  const trace = kind === 'path',
    mirror = kind === 'mirror',
    route = kind === 'ice' || kind === 'wind';
  const ray = mirror ? beam(d, s) : null;
  const points = (ray?.path ?? s).map((i) => [(i % n) + 0.5, Math.floor(i / n) + 0.5].join(',')).join(' ');
  function dragPath(e: PointerEvent) {
    if (e.pointerId !== drag.current || !trace) return;
    const target = indexAt(e, 'cell'),
      from = s[s.length - 1];
    if (target < 0 || s.includes(target)) return;
    const delta = target - from;
    const stride = delta % n === 0 ? n : Math.floor(target / n) === Math.floor(from / n) ? 1 : 0;
    if (!stride) return;
    const line = range(Math.abs(delta) / stride).map((i) => from + Math.sign(delta) * stride * (i + 1));
    if (line.some((i) => s.includes(i) || d.map[i] === '#')) return;
    act(line[0], ...line.slice(1));
  }
  return (
    <>
      {mirror && (
        <small>
          빛을 모든 수정에 통과시켜.　{ray?.pins.filter((i) => ray.path.includes(i)).length} / {ray?.pins.length}
        </small>
      )}
      {kind === 'lamps' && (
        <small>
          켜진 조명　{s.filter(Boolean).length} / {s.length}
        </small>
      )}
      <div
        className={'ws-grid ' + kind}
        style={{ gridTemplateColumns: 'repeat(' + n + ',1fr)' }}
        onPointerDown={(e) => {
          if (!trace && !route) return;
          drag.current = e.pointerId;
          anchor.current = [e.clientX, e.clientY];
          const target = e.target as HTMLElement;
          target.setPointerCapture(e.pointerId);
          dragPath(e);
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerMove={dragPath}
        onPointerUp={(e) => {
          const pressed = drag.current === e.pointerId;
          drag.current = null;
          if (!route || !pressed) return;
          const dx = e.clientX - anchor.current[0],
            dy = e.clientY - anchor.current[1];
          if (Math.hypot(dx, dy) > 16) act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
        }}
      >
        {range(n * n).map((i) => {
          const tile = d.map[i],
            k = d.values.indexOf(i),
            pod = ray?.pins.includes(i);
          const lit = trace ? s.includes(i) : mirror ? ray?.path.includes(i) : route ? s[0] === i : !!s[i];
          const mark = mirror ? (
            k >= 0 ? (
              <i style={{ transform: 'rotate(' + (s[k] ? 45 : -45) + 'deg)' }} />
            ) : i === 10 ? (
              <Icon name="sun" size={29} />
            ) : pod ? (
              <Icon name="s-gem" size={28} />
            ) : null
          ) : trace || route ? (
            tile === 'S' ? (
              <Icon name="star" size={26} />
            ) : tile === 'E' ? (
              <Icon name="moon" size={29} />
            ) : tile === '#' ? (
              ''
            ) : tile === '.' ? (
              ''
            ) : (
              tile
            )
          ) : lit ? (
            <Icon name={kind === 'dew' ? 'drop' : 'hint'} size={30} />
          ) : (
            i + 1
          );
          const cls =
            (tile === '#' ? 'wall ' : '') +
            (lit ? 'lit ' : '') +
            (pod ? 'gem ' : '') +
            (trace && s.at(-1) === i ? 'tip' : '');
          return route || (mirror && k < 0) ? (
            <span key={i} className={cls}>
              {mark}
            </span>
          ) : (
            <button
              key={i}
              data-cell={i}
              className={cls}
              aria-pressed={!!lit}
              aria-label={i + 1 + (mirror ? '번 거울' : '번 칸')}
              onClick={(e) => {
                if (!trace || !e.detail) act(mirror ? k : i);
              }}
            >
              {mark}
            </button>
          );
        })}
        {(trace || mirror) && (
          <svg viewBox={'0 0 ' + n + ' ' + n} aria-hidden="true">
            <polyline points={points} fill="none" strokeWidth=".095" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {route && (
          <div
            className="ws-runner"
            style={{ transform: 'translate(' + (s[0] % n) * 100 + '%,' + Math.floor(s[0] / n) * 100 + '%)' }}
          >
            <Icon name={ep === 10 ? 's-globe' : ep === 7 ? 's-balloon' : 's-helm'} size={35} />
          </div>
        )}
      </div>
      {route && (
        <div className="ws-row">
          {arrows.map((a, i) => (
            <button key={a} aria-label={['위', '오른쪽', '아래', '왼쪽'][i]} onClick={() => act(i)}>
              {a}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
function Ropes({ d, s, act }: Props) {
  const pull = useRef<{ y: number; id: number; dragged: boolean } | null>(null);
  return (
    <div className="ws-row ws-rope">
      {s.map((v, i) => (
        <button
          key={i}
          aria-label={i + 1 + '번 줄'}
          aria-pressed={v === d.goal[i]}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pull.current = { y: e.clientY, id: e.pointerId, dragged: false };
          }}
          onPointerMove={(e) => {
            const grip = pull.current;
            if (!grip || grip.id !== e.pointerId || e.clientY - grip.y < 21) return;
            grip.dragged = true;
            grip.y = e.clientY;
            act(i);
          }}
          onPointerCancel={() => (pull.current = null)}
          onClick={(e) => {
            if (!e.detail || !pull.current?.dragged) act(i);
            pull.current = null;
          }}
        >
          <small>목표 {d.goal[i] + 1}</small>
          <span>
            <i style={{ top: v * 20 + '%' }} />
          </span>
          {v + 1}
        </button>
      ))}
    </div>
  );
}
function project(mask: number) {
  return (
    <span className="ws-mask">
      {range(16).map((i) => (
        <i key={i} className={mask & (1 << i) ? 'dark' : ''} />
      ))}
    </span>
  );
}
export function Controls(props: Props) {
  const { d, s, act, ep } = props;
  switch (d.kind) {
    case 'scale':
    case 'hanoi':
    case 'pour':
    case 'sort':
      return <Tiles {...props} />;
    case 'path':
    case 'dew':
    case 'lamps':
    case 'ice':
    case 'wind':
    case 'mirror':
      return <Field {...props} />;
    case 'clock':
      return <Hands {...props} />;
    case 'pulse':
    case 'pump':
      return <Hold {...props} />;
    case 'echo':
      return <RecordPlayer {...props} />;
    case 'light':
    case 'radio':
      return <Sliders {...props} />;
    case 'yard':
      return <TrackYard {...props} />;
    case 'shadow':
      return (
        <>
          <div className="ws-row ws-project">
            <div>{project(shade(d, s))}현재</div>
            <div>{project(shade(d, d.goal))}본</div>
          </div>
          <div className="ws-row">
            {s.map((v, i) => (
              <button aria-label={i + 1 + '번 필름'} key={i} onClick={() => act(i)}>
                {project(shade({ ...d, values: [d.values[i]] }, [v]))}
                {i + 1} ↻
              </button>
            ))}
          </div>
        </>
      );
    case 'ropes':
      return <Ropes {...props} />;
    case 'cogs':
      return (
        <>
          <div className="ws-row ws-cogs">
            {s.map((v, i) => (
              <button key={i} aria-label={i + 1 + '번 톱니'} aria-pressed={v === d.goal[i]} onClick={() => act(i)}>
                <small>목표 {d.goal[i] + 1}</small>
                <span>
                  <img src={art('s-gearwheel')} alt="" style={{ transform: 'rotate(' + v * 60 + 'deg)' }} />
                  <i style={{ transform: 'rotate(' + v * 60 + 'deg)' }} />
                  <em style={{ transform: 'rotate(' + d.goal[i] * 60 + 'deg)' }} />
                </span>
                {v + 1}
              </button>
            ))}
          </div>
        </>
      );
    case 'stack':
      return (
        <>
          <div className="ws-cake">
            {s.map((v, i) => (
              <b key={i} className={'layer' + v}>
                {d.items[v]}
              </b>
            ))}
          </div>
          <div className="ws-row">
            {d.items.map((key, i) => (
              <button className={'layer' + i} disabled={s.length >= 4} key={i} onClick={() => act(i)}>
                {key}
              </button>
            ))}
          </div>
        </>
      );
    case 'pipe': {
      const rail = (i: number) => (
        <button aria-label={i + 1 + '번 돌리기'} onClick={() => act(i)}>
          <small>{i + 1}</small>
          <svg viewBox="0 0 64 64" style={{ transform: 'rotate(' + s[i] * 90 + 'deg)' }}>
            <path d="M32 64V52Q32 32 52 32H64" strokeWidth="15" stroke="#f6ca7b" fill="none" />
            <path
              d="M32 64V52Q32 32 52 32H64"
              strokeWidth="7"
              stroke={ep === 2 ? '#6accfb' : '#874934'}
              strokeDasharray="6 3"
              fill="none"
            />
          </svg>
        </button>
      );
      return (
        <div className="eg-track">
          <i />
          {rail(1)}
          <svg viewBox="0 0 64 64">
            <path d="M0 32H64" stroke="#f6ca7b" strokeWidth="15" />
            <path d="M0 32H64" stroke={ep === 2 ? '#6accfb' : '#874934'} strokeWidth="7" strokeDasharray="6 3" />
          </svg>
          {rail(2)}
          <Icon name={ep === 2 ? 'can' : 'train'} size={40} />
          {rail(0)}
          <i />
          <Icon name={ep === 2 ? 'tulip' : 'snow'} size={40} />
        </div>
      );
    }
  }
}
