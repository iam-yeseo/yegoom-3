import { useCallback, useEffect, useRef, useState } from 'react';
import { useCatchmind } from '../catchmind';
import { Coin } from '../components/UI';
import { art, everyPose, everyTurn, isLoaded, load, loadQuietly, shadow, spriteSrc, type Looks } from './art';
import { Cabinet, Thumbnail } from './Cabinet';
import { DollDisplay, type CollectionSource } from './DollDisplay';
import { Icon } from './Icons';
import { distance, ids, loadRoom, misplaced, move, piece, position, putBack, restore, rotate, storageKey, storePiece, type Id, type Layout } from './layout';
import { trapped } from './navigation';
import { PictureFrame, useFrame, type Gallery } from './PictureFrame';
import { camera, homeCamera, Scene, type Draft } from './Scene';
import { planSeat } from './seating';
import { StockBoard, type BoardMarket } from './StockBoard';
import { useBackKey } from './useBackKey';
import { places, useWalk, type Tone, type Visit } from './useWalk';
import { WalkStick } from './WalkStick';
import { Ask } from './Window';
import { object, toward } from './words';
import './myroom.css';

interface RoomProps {
  /** Shown in the corner; the room itself never changes it. */
  gold?: number;
  onBack?: () => void;
  onClaw: () => void;
  collection: CollectionSource;
  market: BoardMarket;
}

export default function GameRoom(props: RoomProps) {
  const { myGallery } = useCatchmind();
  return <MyRoom {...props} gallery={myGallery}/>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const TIGHT = '여긴 자리가 좁아요. 조금 옮겨 볼까요?';
/** She turns to what she came for, and only then does its window open. */
const ARRIVAL = 420;

function read(key: string) { try { return localStorage.getItem(key); } catch { return null; } }

/** Everything the room needs before it can be shown whole. */
function needed(layout: Layout, looks: Looks) {
  const names = ['room', 'girl-s', 'girl.shadow'];
  for (const id of ids) if (id !== 'girl' && !layout[id].stored) names.push(art(id, layout[id].turn, looks), shadow(id, layout[id]).name);
  return names;
}

export function MyRoom({ gold, onBack, onClaw, collection, gallery, market }: RoomProps & { gallery?: Gallery }) {
  const roomKey = collection.kind === 'account' ? 'yegoom:myroom:user:' + collection.userId : storageKey;
  const [layout, setLayout] = useState(() => loadRoom(roomKey));
  const [fresh] = useState(() => read(roomKey) === null);
  const room = useRef(layout);
  // What the room was before decorating began; null while living in it.
  const [before, setBefore] = useState<Layout | null>(null);
  const [past, setPast] = useState<Layout[]>([]);
  const [future, setFuture] = useState<Layout[]>([]);
  const [selected, setSelected] = useState<Id | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [covered, setCovered] = useState(false);
  const [tip, setTip] = useState<{ text: string; bad?: boolean } | null>(null);
  const [asking, setAsking] = useState<'undo' | 'unsaved' | null>(null);
  const [cabinet, setCabinet] = useState(false);
  const [visit, setVisit] = useState<{ id: Visit; open: boolean } | null>(null);
  const [view, setView] = useState(homeCamera);
  const [notice, setNotice] = useState<{ text: string; tone: Tone } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const edit = before !== null;

  const frame = useFrame(roomKey, gallery, collection.kind !== 'account');
  // The cabinet in the room fills up once the player has seen their dolls in it.
  const [dolls, setDolls] = useState(() => collection.kind === 'account' ? read(roomKey + ':dolls') === '1' : Object.keys(collection.counts).length > 0);
  const looks: Looks = { framed: !!frame.picture, emptyShelf: !dolls };

  const say = useCallback((text: string, tone: Tone, ms = tone === 'blocked' ? 2600 : 2100) => {
    window.clearTimeout(timer.current);
    setNotice({ text, tone });
    timer.current = window.setTimeout(() => setNotice(null), ms);
  }, []);
  const hush = useCallback(() => { window.clearTimeout(timer.current); setNotice(null); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function put(next: Layout) { room.current = next; setLayout(next); }
  function keep(next: Layout) {
    try { localStorage.setItem(roomKey, JSON.stringify(next)); return true; } catch { return false; }
  }

  // ---------- 불러오기 ----------
  const names = needed(layout, looks), names0 = names.join();
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>(() => names.every(name => isLoaded(spriteSrc(name))) ? 'ready' : 'loading');
  const [attempt, setAttempt] = useState(0), [slow, setSlow] = useState(false), [, arrived] = useState(0);
  const ready = phase === 'ready';
  useEffect(() => {
    if (phase !== 'loading') return;
    let live = true;
    const late = window.setTimeout(() => setSlow(true), 250);
    Promise.all(names.map(name => load(spriteSrc(name)).then(() => { if (live) arrived(n => n + 1); })))
      .then(() => { if (live) setPhase('ready'); }, () => { if (live) setPhase('error'); });
    return () => { live = false; window.clearTimeout(late); };
  }, [phase, attempt]);
  useEffect(() => {
    if (!ready) return;
    if (fresh) say('내 방이 생겼어요. 기본 물건은 모두 무료예요.', 'done', 4200);
    // Directions she may walk in first, then the sides that furniture can be turned to.
    let live = true;
    loadQuietly([...everyPose, ...everyTurn], () => live).then(() => { if (live) arrived(n => n + 1); });
    return () => { live = false; };
  }, [ready]);
  useEffect(() => { if (ready) loadQuietly(names, () => true).then(() => arrived(n => n + 1)); }, [ready, names0]);

  // ---------- 걷기와 쓰기 ----------
  const walk = useWalk(ready && !edit && !visit?.open, layout, (p, seat) => {
    const next = { ...room.current, girl: { x: p.x, y: p.y, turn: room.current.girl.turn, seat: seat && { id: seat.id, slot: seat.slot } } };
    put(next);
    keep(next);
  }, say, id => { hush(); setVisit({ id, open: false }); });
  const moving = !!walk.frame || (!!walk.sit && walk.sit.phase !== 'seated');
  useEffect(() => {
    if (!visit || visit.open) return;
    if (moving) { setVisit(null); return; }
    const open = window.setTimeout(() => {
      // Closing the window brings the focus back to what it was opened from.
      document.querySelector<HTMLElement>(`[data-piece="${visit.id}"]`)?.focus({ preventScroll: true });
      setVisit({ id: visit.id, open: true });
    }, ARRIVAL);
    return () => window.clearTimeout(open);
  }, [visit, moving]);
  const target = walk.frame?.target;
  const shown = !ready ? null : notice ?? (edit ? null
    : visit && !visit.open ? { text: `${places[visit.id]}에 도착했어요.`, tone: 'done' as const }
    : target ? { text: `${toward(places[target.id])} 가는 중이에요.`, tone: 'going' as const }
    : walk.frame?.path.length ? { text: '누른 곳으로 가는 중이에요.', tone: 'going' as const } : null);
  const sitting = !!walk.sit && walk.sit.phase !== 'rising';

  // ---------- 꾸미기 ----------
  const over = misplaced(layout).filter(id => !before || !same(before[id], layout[id]));
  const bad = edit ? over.length ? over : misplaced(layout) : [];
  const changed = edit && !same(before, layout);
  function select(id: Id | null) {
    if (id !== selected) { setTip(null); setCovered(false); }
    setSelected(id);
  }
  function commit(next: Layout) {
    // Read now: the updater below may only run once the room has already changed.
    const now = room.current;
    if (same(next, now)) return;
    setPast(list => [...list.slice(-49), now]);
    setFuture([]);
    setTip(null);
    if (selected && next[selected].stored) select(null);
    put(next);
  }
  function step(from: Layout[], to: Layout[], setFrom: typeof setPast, setTo: typeof setPast, text: string) {
    const next = from.at(-1);
    if (!next) return;
    setTo([...to, room.current]);
    setFrom(from.slice(0, -1));
    setTip(null);
    if (selected && next[selected].stored) select(null);
    put(next);
    say(text, 'info');
  }
  const undo = () => step(past, future, setPast, setFuture, '한 단계 되돌렸어요.');
  const redo = () => step(future, past, setFuture, setPast, '한 단계 다시 했어요.');

  function start() {
    hush();
    setVisit(null);
    walk.enterEdit();
    setPast([]); setFuture([]); select(null); setView(homeCamera);
    setBefore(room.current);
  }
  function leave() { setBefore(null); setAsking(null); setCabinet(false); setDraft(null); select(null); setView(homeCamera); }
  function cancel() {
    if (changed) { setAsking('undo'); return; }
    leave();
  }
  function done() {
    setAsking(null);
    if (bad.length) return;
    if (trapped(layout)) {
      select('girl');
      setTip({ text: '물건에 둘러싸여 걸을 수 없어요. 한쪽을 조금 비워 주세요.', bad: true });
      return;
    }
    if (!keep(layout)) { setAsking('unsaved'); return; }
    // The room is kept as it is. She only has to be told what she cannot use in it.
    const blocked = (['sofa', 'stool'] as const).find(id => !layout[id].stored && !planSeat(layout, layout.girl, id, position(layout, id)));
    leave();
    if (blocked && changed) say(`저장했어요. ${places[blocked]}에 앉으려면 앞쪽을 비워 주세요.`, 'info', 3600);
    else say('꾸민 방을 저장했어요.', 'done');
  }
  function turn() {
    if (!selected) return;
    const next = rotate(layout, selected), { name, kind } = piece(selected), p = layout[selected];
    if (!next) {
      const size = position(layout, selected);
      say(size.y < 620 ? '벽에 닿아서 여기서는 돌릴 수 없어요.' : '이 자리에서는 돌릴 수 없어요.', 'blocked');
      setTip({ text: '돌려도 자리가 좁아요. 빈 바닥으로 옮겨 볼까요?', bad: true });
      return;
    }
    commit(next);
    if (kind === 'wall') {
      say(ids.some(id => id !== selected && next[id] !== layout[id]) ? '벽이 가득 차서 겹치는 장식과 자리를 바꿨어요.'
        : `${object(name)} 맞은편 벽에 걸었어요.`, 'done');
    } else if (!p.parent && distance(next[selected], p) > 12) say('벽이나 물건에 닿지 않게 조금 옮겨서 돌렸어요.', 'done');
    else say(`${object(name)} 돌렸어요.`, 'done');
  }
  function store() {
    if (!selected || selected === 'girl') return;
    const { name } = piece(selected), props = ids.filter(id => layout[id].parent === selected).length;
    commit(storePiece(layout, selected));
    select(null);
    if (props) setTip({ text: '되돌리면 한 번에 모두 돌아와요.' });
    say(props ? `${name}${/[가-힣]$/.test(name) && (name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '과' : '와'} 위에 둔 물건 ${props}개를 넣었어요.` : `${object(name)} 가구함에 넣었어요.`, 'done');
  }
  const origin = selected && before ? before[selected] : null;
  const unmoved = !origin || !!origin.stored || same(origin, layout[selected!]);
  function home() {
    if (!selected || !before || unmoved) return;
    const next = putBack(layout, before, selected);
    if (!next) { setTip({ text: '처음 자리에 다른 물건이 있어요. 그 물건부터 옮겨 주세요.', bad: true }); return; }
    commit(next);
    say(ids.some(id => id !== selected && piece(id).kind === 'wall' && next[id] !== layout[id]) ? '겹치는 장식과 함께 처음 자리로 돌려놨어요.'
      : '처음 자리로 돌려놨어요.', 'done');
  }
  function choose(id: Id) {
    setCabinet(false);
    if (layout[id].stored) {
      const next = restore(layout, id);
      if (!next) { say('빈자리가 부족해요. 다른 물건을 조금 옮겨 주세요.', 'blocked'); return; }
      commit(next);
      say(`${object(piece(id).name)} 빈자리에 꺼냈어요.`, 'done');
    }
    select(id);
    setView(homeCamera);
  }
  function nudge(id: Id, dx: number, dy: number) {
    select(id);
    const pos = position(layout, id), far = layout[id].parent ? 98 : 18;
    const { pose, ok } = move(layout, id, { x: pos.x + dx * far, y: pos.y + dy * far });
    if (ok || bad.includes(id)) commit({ ...layout, [id]: pose });
    else setTip({ text: TIGHT, bad: true });
  }
  useEffect(() => {
    if (!edit || cabinet || asking) return;
    const keydown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
        return;
      }
      if (e.key === 'Escape') { select(null); return; }
      if (!selected) return;
      if (e.code === 'KeyR') turn();
      else if (e.key === 'Delete' || e.key === 'Backspace') store();
      else {
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
        if (!dx && !dy) return;
        nudge(selected, dx, dy);
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  const loaded = selected ? ids.filter(id => layout[id].parent === selected).length : 0;
  const wrong = draft ? !draft.ok : !!selected && bad.includes(selected);
  const help = wrong ? { text: TIGHT, bad: true } : tip ?? { text: covered ? '앞을 가리는 것은 흐리게 보여요.'
    : loaded ? `위에 둔 물건 ${loaded}개도 함께 움직여요.`
    : view.scale > 1 ? '크게 보면 칸을 더 정확히 고를 수 있어요.'
    : '끌어서 옮겨요. 민트색 칸이 놓일 자리예요.' };
  const hint = bad.length ? { text: `겹쳐 놓은 ${object(piece(bad[0]!).name)} 옮겨 주세요.`, bad: true }
    : tip ?? { text: past.length ? '옮길 물건을 눌러 주세요.' : '옮길 물건을 눌러 주세요. 가린 물건은 가구함에서 골라요.' };

  // ---------- 창과 뒤로 가기 ----------
  const afterLayers = useBackKey((edit ? 1 : 0) + (cabinet || asking || visit?.open ? 1 : 0), () => {
    if (asking) setAsking(null);
    else if (cabinet) setCabinet(false);
    else if (visit?.open) setVisit(null);
    else if (edit) cancel();
  });
  const closeWindow = () => setVisit(null);

  function zoom(by: number) {
    setView(camera(Math.round((view.scale + by) * 100) / 100, view.x, view.y));
    if (!edit && by > 0 && view.scale === 1) say('두 손가락으로도 크고 작게 볼 수 있어요.', 'info');
  }

  return <main className="myroom" aria-label="내 방" data-nopress="" data-notouchfx="" data-phase={phase} data-edit={edit} data-picked={!!selected}>
    <span className="mr-hill" aria-hidden="true"/>
    <Scene layout={layout} selected={selected} edit={edit} still={!ready} view={view} onView={setView}
      walk={walk.frame} sit={walk.sit} visit={visit?.id ?? null} looks={looks} picture={frame.picture}
      stopWalk={walk.stand} onWalk={(point, id) => { if (notice?.tone !== 'going') hush(); walk.walkTo(point, id); }}
      onGreet={() => say('안녕! 손을 흔들었어요.', 'info')} bad={bad}
      onSelect={select} onDraft={setDraft} onCovered={setCovered} onCommit={commit} onSteps={nudge}/>
    <header className="mr-top">
      {(edit || onBack) && <button type="button" className="mr-icon" aria-label={edit ? '꾸미기 그만하기' : '홈으로'} onClick={edit ? cancel : onBack}><Icon name="back"/></button>}
      <h1>{edit ? '꾸미기' : '내 방'}</h1>
      {edit ? <div className="mr-history">
        <button type="button" className="mr-icon" aria-label="실행 취소" disabled={!past.length} onClick={undo}><Icon name="undo"/></button>
        <button type="button" className="mr-icon" aria-label="다시 실행" disabled={!future.length} onClick={redo}><Icon name="redo"/></button>
      </div> : ready && gold !== undefined && <span className="mr-gold"><Coin/><span className="sr-only">보유 골드 </span>{gold.toLocaleString('ko-KR')}</span>}
    </header>
    {ready && <div className="mr-bottom">
      <div className="mr-tools">
        <div className="mr-zoom" role="group" aria-label="방 크기">
          <button type="button" aria-label="축소" disabled={view.scale <= .75} onClick={() => zoom(-.25)}><Icon name="minus" size={18}/></button>
          <button type="button" aria-label="기본 크기" onClick={() => setView(homeCamera)}>{Math.round(view.scale * 100)}%</button>
          <button type="button" aria-label="확대" disabled={view.scale >= 2.5} onClick={() => zoom(.25)}><Icon name="plus" size={18}/></button>
        </div>
        {edit ? <button type="button" className="mr-pill" onClick={() => setCabinet(true)}><Icon name="drawers" size={22}/>가구함</button>
          : <WalkStick onMove={walk.steer}/>}
      </div>
      {!edit ? <div className="mr-sheet">
        <p>{sitting ? '다른 곳을 누르면 일어나서 걸어가요.' : '바닥을 누르면 걸어가고, 물건을 누르면 써요.'}</p>
        {sitting ? <button type="button" className="mr-button" onClick={walk.stand}>일어나기</button>
          : <button type="button" className="mr-button" onClick={start}>꾸미기</button>}
      </div> : <div className="mr-sheet">
        {selected ? <>
          <div className="mr-picked">
            <Thumbnail id={selected}/>
            <div><strong>{piece(selected).name}</strong><p data-bad={!!help.bad} role={help.bad ? 'status' : undefined}>{help.text}</p></div>
          </div>
          <div className="mr-do">
            <button type="button" onClick={turn}>회전</button>
            {selected !== 'girl' && <button type="button" onClick={store}>보관</button>}
            <button type="button" disabled={unmoved} onClick={home}>제자리로</button>
          </div>
        </> : <p data-bad={!!hint.bad}>{hint.text}</p>}
        <div className="mr-finish">
          <button type="button" className="mr-button quiet" onClick={cancel}>취소</button>
          <button type="button" className="mr-button" disabled={!!bad.length || (!!draft && !draft.ok)} onClick={done}>완료</button>
        </div>
      </div>}
    </div>}
    <div className="mr-notice" role="status" data-shown={!!shown || (phase === 'loading' && slow)}>
      {phase === 'loading' && slow ? <span data-tone="going">방을 불러오는 중이에요.</span>
        : shown && <span data-tone={shown.tone} key={shown.text}>{shown.text}</span>}
    </div>
    {phase === 'error' && <section className="mr-failed" role="alert">
      <h2>방을 불러오지 못했어요</h2>
      <p>꾸며 둔 방은 그대로 있어요.<br/>잠시 후 다시 불러와 주세요.</p>
      <button type="button" className="mr-button" onClick={() => { setPhase('loading'); setAttempt(attempt + 1); }}>다시 불러오기</button>
      {onBack && <button type="button" className="mr-button quiet" onClick={onBack}>홈으로</button>}
    </section>}
    {visit?.open && visit.id === 'stocks' && <StockBoard market={market} close={closeWindow}/>}
    {visit?.open && visit.id === 'shelf' && <DollDisplay source={collection} close={closeWindow}
      play={() => { afterLayers(onClaw); setVisit(null); }}
      seen={any => { setDolls(any); try { localStorage.setItem(roomKey + ':dolls', any ? '1' : '0'); } catch { /* Shown again next time. */ } }}/>}
    {visit?.open && visit.id === 'drawing' && <PictureFrame frame={frame} close={closeWindow} hung={text => { setVisit(null); say(text, 'done'); }}/>}
    {cabinet && <Cabinet layout={layout} choose={choose} close={() => setCabinet(false)}/>}
    {asking === 'undo' && <Ask title="바꾼 배치를 되돌릴까요?" back="계속 꾸미기" go="되돌리기" onBack={() => setAsking(null)}
      onGo={() => { put(before!); leave(); }}>꾸미기를 시작한 때로 돌아가요.<br/>지금 바꾼 것은 남지 않아요.</Ask>}
    {asking === 'unsaved' && <Ask title="저장하지 못했어요" back="계속 꾸미기" go="다시 저장" onBack={() => setAsking(null)} onGo={done}>
      방은 저장하기 전 그대로예요.<br/>지금 바꾼 배치는 이 화면에 남아 있어요.</Ask>}
  </main>;
}
