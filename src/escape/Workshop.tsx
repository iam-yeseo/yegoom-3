import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  HINT_MS,
  type Episode,
  type EscapeAction,
  type EscapeRun,
  type Names,
  type Workshop,
} from '../../shared/escape';
import { available, machineFor, scenes, stageLabel, type Site } from '../../shared/season';
import { move, replay, solved, type Device } from '../../shared/machines';
import { Room } from './Room';
import { Modal } from './Panels';
import { Controls, Symbols, useFirstFinger } from './Controls';
import { Icon } from './Icon';
import { catalog } from './episodes';
import type { RoomId } from './model';
import type { Sound } from './audio';
import type { Scene } from './pictures';
type Play = (k: Sound, rate?: number) => void;
type Info = { ep: Episode; w: Workshop; names: Names };
const getSite = (ep: Episode, id: string) => scenes[ep].find((p) => p.id === id)!;

function Note({ ep, w, names, p }: Info & { p: Site }) {
  const find = (k: string) => machineFor(ep, w, scenes[ep].find((x) => x.kind === k)!)!;
  let detail: ReactNode;
  if ((ep === 1 && p.id === 'B') || ep === 8) {
    const [h, m] = find('clock').goal;
    detail = (
      <b>
        기록된 시각　{h}시 {5 * m}분
      </b>
    );
  } else if (ep === 3 && p.id === 'A') {
    const [f, g] = find('radio').goal;
    detail = (
      <b>
        생방송　{(f / 10).toFixed(1)} MHz　·　안테나 {g}칸
      </b>
    );
  } else if (ep === 3 && p.id === 'G') {
    detail = (
      <div className="ws-signs">
        {find('pulse').goal.map((n, k) => (
          <b key={k}>{n ? '━' : '●'}</b>
        ))}
      </div>
    );
  } else if (ep === 4 && p.id === 'B') {
    detail = <b>출발 압력　{find('pump').goal[0]}칸</b>;
  } else if (ep === 5) {
    const d = find('stack');
    detail = (
      <b>
        아래부터　
        {d.goal
          .slice(0, 3)
          .map((i) => d.items[i])
          .join(' · ')}
      </b>
    );
  } else if (ep === 2 && p.id === 'F') {
    detail = (
      <div className="ws-dew">
        {find('dew').goal.map((n, i) => (
          <span key={i}>{n ? <Icon name="drop" size={27} /> : i + 1}</span>
        ))}
      </div>
    );
  } else if ([1, 2, 3, 4, 10].includes(ep)) {
    const d = find('sort');
    detail = (
      <>
        <small>{ep === 10 ? '소인이 찍힌 순서' : '왼쪽부터'}</small>
        <Symbols items={d.items} order={ep === 10 ? [...d.goal].reverse() : d.goal} />
      </>
    );
  }
  return (
    <div className="ws-note">
      <p>{stageLabel(ep, w, p, names)}</p>
      {detail}
    </div>
  );
}
function Feedback({
  ep,
  d,
  p,
  play,
  act,
  history,
  reset,
  undo,
  children,
  submit,
  busy,
  demo,
  issue,
}: {
  ep: Episode;
  d: Device;
  p: Site;
  play: Play;
  act: (a: number, ...next: number[]) => void;
  history: number[];
  reset: () => void;
  undo: () => void;
  children: ReactNode;
  submit: () => void;
  busy: boolean;
  demo: boolean;
  issue: string;
}) {
  const s = useMemo(() => replay(d, history) ?? d.start, [d, history]);
  const good = solved(d, s);
  const finger = useFirstFinger();
  return (
    <fieldset className={'ws-machine device-' + d.kind} disabled={busy || demo} {...finger}>
      <p className="ws-help">{d.help}</p>
      <div className="ws-panel">
        <Controls d={d} s={s} ep={ep} act={act} play={play} />
      </div>
      <div className="ws-side">
        <div className="ws-tools">
          <button className="eg-link" onClick={undo} disabled={!history.length}>
            ↶ 한 수 뒤로
          </button>
          <button className="eg-link" onClick={reset} disabled={!history.length}>
            처음 배치
          </button>
        </div>
        <button
          className={'primary-button' + (good ? ' good' : '')}
          aria-label={demo ? '정답 시범 중' : p.action}
          onClick={submit}
        >
          {demo ? '정답 시범 중…' : p.action}
        </button>
        {issue && (
          <p className="eg-issue" role="alert">
            {issue}
          </p>
        )}
        {children}
      </div>
    </fieldset>
  );
}

type Session = Info & {
  run: EscapeRun;
  busy: boolean;
  play: Play;
  send: (action: EscapeAction) => Promise<EscapeRun | undefined>;
  issue: string;
  clear: () => void;
};
function Station({
  ep,
  w,
  names,
  run,
  p,
  busy,
  play,
  send,
  issue,
  clear,
  helpOpen,
}: Session & { p: Site; helpOpen: boolean }) {
  const d = useMemo(() => machineFor(ep, w, p)!, [ep, w.seed, p]);
  const key = 'escape.machine.' + ep + '.' + p.id;
  const [history, save] = useState<number[]>(() => {
    try {
      const { id, moves } = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      return id === run.id && Array.isArray(moves) && moves.length <= 160 && replay(d, moves) ? moves : [];
    } catch {
      return [];
    }
  });
  const [cycle, bump] = useState(0),
    [demo, setDemo] = useState(false);
  const [help, openHelp] = useState(helpOpen);
  const [read, view] = useState(false);
  const [warning, warn] = useState('');
  const timers = useRef<number[]>([]);
  const advice = w.tips[p.id],
    lines = advice?.lines ?? [];
  const detail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (help || read) detail.current?.scrollIntoView({ block: 'nearest' });
    if (demo) detail.current?.closest('.eg-modal')?.scrollTo(0, 0);
  }, [read, help, lines.length, demo]);
  const refs = scenes[ep].filter((a) => a.kind === 'note' && w.completed.includes(a.id));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!demo)
      try {
        sessionStorage.setItem(key, JSON.stringify({ id: run.id, moves: history }));
      } catch {
        /* optional */
      }
  }, [key, history, demo, run.id]);
  function reset(h: number[]) {
    clear();
    warn('');
    save(h);
    bump((x) => x + 1);
  }
  function sound(a: number) {
    if (d.kind === 'echo' || d.kind === 'pulse') play('bell', [0.78, 1, 1.28][a]);
    else
      play(
        d.kind === 'pour' || d.kind === 'dew'
          ? 'drip'
          : d.kind === 'yard' || d.kind === 'hanoi' || d.kind === 'sort'
            ? 'slide'
            : d.kind === 'mirror' || d.kind === 'path'
              ? 'glint'
              : 'clack',
      );
  }
  function act(a: number, ...next: number[]) {
    if (demo || busy) return;
    clear();
    warn('');
    if (history.length + next.length >= 160) {
      warn('조작이 길어졌어. 처음 배치에서 다시 해 보자.');
      return;
    }
    const s = replay(d, history) ?? d.start;
    if (!move(d, s, a)) {
      if (d.kind === 'hanoi' || d.kind === 'pour' || d.kind === 'yard') warn('그쪽으로는 움직일 수 없어.');
      return;
    }
    save((prev) => {
      const after = [...prev, a, ...next];
      return after.length <= 160 && replay(d, after) ? after : prev;
    });
    sound(a);
  }
  function show() {
    if (!advice?.demo || demo || busy) return;
    const moves = advice.demo;
    reset([]);
    setDemo(true);
    openHelp(false);
    view(false);
    moves.forEach((a, i) =>
      timers.current.push(
        window.setTimeout(
          () => {
            save(moves.slice(0, i + 1));
            sound(a);
            if (i === moves.length - 1) setDemo(false);
          },
          400 + i * 470,
        ),
      ),
    );
  }
  return (
    <>
      <Feedback
        key={cycle}
        {...{ ep, d, p, play, act, history, busy, demo }}
        issue={warning || issue}
        reset={() => reset([])}
        undo={() => reset(history.slice(0, -1))}
        submit={() => {
          warn('');
          void send({ type: 'operate', station: p.id, moves: history });
        }}
      >
        <div className="eg-reference">
          {refs.length > 0 && (
            <button
              disabled={demo}
              aria-expanded={read}
              onClick={() => {
                view(!read);
                openHelp(false);
              }}
            >
              <Icon name="journal" size={20} />
              단서 {read ? '접기' : '다시 보기'}
            </button>
          )}
          <button
            disabled={demo}
            aria-expanded={help}
            onClick={() => {
              openHelp(!help);
              view(false);
            }}
          >
            <Icon name="hint" size={20} />
            장치 힌트
          </button>
        </div>
      </Feedback>
      <div ref={detail} className="ws-extra" hidden={!read && !help}>
        {read && refs.map((r) => <Note key={r.id} {...{ ep, w, names }} p={r} />)}
        {help && (
          <div className="ws-hints">
            {lines.map((t, i) => (
              <div className="eg-tip" key={i}>
                <b>{i === 2 ? '정답' : '힌트 ' + (i + 1)}</b>
                {t}
              </div>
            ))}
            {advice?.demo ? (
              <button className="primary-button" onClick={show}>
                정답 시범 재생
              </button>
            ) : (
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => void send({ type: 'advice', station: p.id })}
              >
                {lines.length === 2 ? '정답 보기' : lines.length + 1 + '단계 힌트 보기'}　+{HINT_MS / 1000}초
              </button>
            )}
            <small>이미 연 힌트는 다시 봐도 무료예요.　총 {run.hints}회</small>
          </div>
        )}
      </div>
    </>
  );
}

const effects: Record<Episode, [string, string]> = {
  1: ['E', 'spark'],
  2: ['E', 'rain'],
  3: ['C', 'bubbles'],
  4: ['E', 'flakes'],
  5: ['D', 'embers'],
  6: ['E', 'spark'],
  7: ['B', 'clouds'],
  8: ['D', 'spark'],
  9: ['B', 'embers'],
  10: ['C', 'spark'],
};
export function WorkshopPlay(
  props: Session & {
    room: RoomId;
    scene: Scene;
    travel: (room: RoomId) => void;
    blocked: boolean;
    options: () => void;
    say: (message: string) => void;
    timer: ReactNode;
    error: ReactNode;
  },
) {
  const { ep, w, run, room, scene, travel, blocked, options, busy, play, send, issue, clear, say, timer, names, error } =
    props;
  const [panel, set] = useState<'bag' | 'guide' | 'site' | null>(null);
  const [id, select] = useState('A');
  const [sub, show] = useState<Site | null>(null);
  const list = scenes[ep],
    area = catalog[ep].rooms;
  const done = (a: Site) => w.completed.includes(a.id);
  const p = getSite(ep, id);
  const spots = useMemo(() => {
    const hidden = ep === 6 ? 'F' : ep === 9 ? 'E' : ep === 10 ? 'I' : '';
    const current = list
      .filter((a) => a.room === room && (a.id !== hidden || available(a, w)))
      .map((a) => ({ ...a, seen: w.completed.includes(a.id), ready: available(a, w) }));
    if (room === 'back')
      current.push({
        ...list[0],
        room: 'back',
        id: 'return',
        label: area.front + '로',
        x: 50,
        y: 92,
        art: 'gate',
        seen: false,
        ready: true,
      });
    return current;
  }, [ep, w, room, area, list]);
  const todos = list.filter((a) => !done(a) && available(a, w));
  const first = todos.find((a) => a.room === room) ?? todos[0];
  const [effectSite, fx] = effects[ep];
  const blockedBy = (p: Site) => [...p.needs].map((k) => getSite(ep, k)).filter((a) => !done(a));
  function close() {
    clear();
    set(null);
    show(null);
  }
  async function inspect(a: Site) {
    if (busy) return;
    if (a.id === 'return') {
      travel('front');
      return;
    }
    if (a.kind === 'door' && available(a, w)) {
      if (!done(a) && !(await send({ type: 'operate', station: a.id, moves: [] }))) return;
      travel('back');
      return;
    }
    select(a.id);
    set('site');
    clear();
    if (!done(a) && a.kind === 'note' && available(a, w)) await send({ type: 'operate', station: a.id, moves: [] });
    else play('tap');
  }
  useEffect(() => {
    if (error) close();
  }, [!!error]);
  return (
    <div className="eg-play" data-notouchfx>
      <header className="eg-bar">
        <button className="eg-tool eg-place" aria-label="설정 및 나가기" onClick={options}>
          <Icon name="gear" size={31} />
          <span>{area[room]}</span>
        </button>
        {timer}
        <div className="eg-tools">
          <button className="eg-tool" onClick={() => set('guide')}>
            <Icon name="hint" size={33} />
            힌트
          </button>
          <button className="eg-tool" onClick={() => set('bag')}>
            <Icon name="bag" size={34} />
            가방
          </button>
        </div>
      </header>
      <button className="eg-objective ws-goal" onClick={() => set('guide')}>
        <Icon name="star" size={18} />
        {first?.room !== room
          ? area[first?.room] + '로 이동하기'
          : ep <= 4
            ? first?.label + ' 살펴보기'
            : catalog[ep].first}{' '}
        <small>
          {w.completed.length}/{list.length}
        </small>
      </button>
      <Room
        episode={ep}
        key={room + run.id}
        room={room}
        scene={scene}
        run={run}
        blocked={blocked || !!panel || busy}
        spots={spots}
        effect={w.completed.includes(effectSite) ? fx : undefined}
        step={() => play('step')}
        inspect={inspect}
        say={say}
      />
      {panel && (
        <Modal
          key={panel + id}
          title={panel === 'bag' ? '배달 가방' : panel === 'guide' ? '지금 할 수 있는 일' : p.label}
          busy={busy}
          close={close}
        >
          {panel === 'guide' ? (
            <>
              <p>
                금빛으로 반짝이는 곳을 조사해 봐.
                <br />
                장치 안에서 정답까지 볼 수 있어.
              </p>
              {todos.map((a) => (
                <div className="ws-task" key={a.id}>
                  <Icon name={a.art} size={36} />
                  <span>
                    <small>
                      {area[a.room]} · {a.x < 33 ? '왼쪽' : a.x > 66 ? '오른쪽' : '가운데'}{' '}
                      {a.y < 34 ? '위' : a.y > 65 ? '아래' : ''}
                    </small>
                    <b>{a.label}</b>
                  </span>
                  {a.kind === 'note' ? '조사' : a.kind === 'door' ? '이동' : '조작'}
                </div>
              ))}
              <small>새 힌트 한 단계마다 30초가 더해져요. 지금까지 {run.hints}회</small>
              <button className="primary-button" onClick={close}>
                탐색 계속하기
              </button>
            </>
          ) : panel === 'bag' ? (
            <>
              <h3>모은 단서와 장치</h3>
              {!w.completed.length && <p>아직 조사한 물건이 없어.</p>}
              <div className="eg-list">
                {w.completed
                  .map((k) => getSite(ep, k))
                  .map((a) => (
                    <button
                      key={a.id}
                      onClick={() => {
                        show(a);
                        play('paper');
                      }}
                    >
                      <Icon name={a.art} size={36} />
                      {a.label}
                    </button>
                  ))}
              </div>
              {sub && (sub.kind === 'note' ? <Note {...props} p={sub} /> : <p className="ws-note">{sub.story}</p>)}
            </>
          ) : !available(p, w) ? (
            <>
              <Icon name={p.art} size={88} />
              <b>아직 잠겨 있어</b>
              {blockedBy(p).map((a) => (
                <p key={a.id}>
                  {area[a.room]} · {a.label}부터 확인해 봐.
                </p>
              ))}
            </>
          ) : done(p) || p.kind === 'note' ? (
            <>
              <Icon name={p.art} size={94} />
              {p.kind === 'note' ? <Note {...props} p={p} /> : <p>{p.story}</p>}
              {done(p) && (
                <small className="eg-saved">{p.kind === 'note' ? '가방에 보관한 단서' : '장치 작동 완료'}</small>
              )}
              <button className="primary-button" disabled={busy} onClick={close}>
                계속하기
              </button>
            </>
          ) : (
            <Station key={p.id} {...props} p={p} helpOpen={false} />
          )}
          {issue && panel !== 'site' && <p className="eg-issue">{issue}</p>}
        </Modal>
      )}
    </div>
  );
}
