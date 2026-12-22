import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { episodes, type Adventure, type Episode, finalClueAvailable, formatClock, score, type Clue, type EscapeAction, type EscapeRun, type EscapeState, type Phase } from '../../shared/escape';
import { useSounds, type Sounds } from './audio';
import { loadArt, usePictures } from './pictures';
import { layouts, visited, saveKey, spotOf, tasks, workshopOpen, type RoomId, type Spot } from './model';
import { Bag, FrontPage, Hints, Intro, Modal, Ranking, Result, rewards } from './Panels';
import { ClueView, Inspection } from './Puzzles';
import { Icon } from './Icon';
import { Explore, FieldNote } from './Adventure';
import { catalog, scripts } from './episodes';
import { Room } from './Room';
import { WorkshopPlay } from './Workshop';
import { scenes } from '../../shared/season';
import { coverApp } from '../motion';
import './escape.css';
import './season.css';

const titles = { intro: '첫 번째 밤', ranking: '시간 랭킹', settings: '설정', bag: '우편 가방', hint: '힌트',
  prize: '조사 완료', inspect: '', restart: '처음부터 시작할까?' };
type Panel = keyof typeof titles;
type Screen = 'home' | 'play' | 'end';

// Drawn once a second, as the second turns. The result shows the exact time.
function Timer({ run, offset }: { run: EscapeRun; offset: number }) {
  const [shown, show] = useState(() => score(run, Date.now() + offset));
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const ms = score(run, Date.now() + offset);
      show(ms);
      timer = window.setTimeout(tick, 1000 - ms % 1000);
    };
    tick();
    return () => clearTimeout(timer);
  }, [run, offset]);
  return <time className="eg-time"><Icon name="time" size={24} />{formatClock(shown)}</time>;
}

const sprites = Array.from({ length: 9 }, (_, i) => 'courier' + i);
/** The server answered, and said no. */
class Refusal extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}
/** A request that never answers must give the screen back, not freeze it. */
const ANSWER_MS = 12_000;
/** Staying on an episode this long starts fetching its room; flicking past does not. */
const DWELL_MS = 900;
function rememberRoom(id: string, room: RoomId, episode: Episode) {
  try { sessionStorage.setItem(saveKey('room', episode), id + ':' + room); } catch { /* optional */ }
}
function savedRoom(run: EscapeRun, episode: Episode): RoomId {
  if(run.workshop){
    const gate=scenes[episode].find(s=>s.kind==='door');
    if(!gate||!run.workshop.completed.includes(gate.id))return 'front';
    try{if(sessionStorage.getItem(saveKey('room',episode))===run.id+':front')return 'front';}catch{/* optional */}
    return 'back';
  }
  if (!workshopOpen(run)) return 'front';
  try { if (sessionStorage.getItem(saveKey('room', episode)) === run.id + ':front') return 'front'; } catch { /* optional */ }
  return 'back';
}
interface Entry { account?: string; onBack?: () => void; gameTitle?: string; onAccountChanged?: () => void }
export default function EscapeGame(props: Entry) {
  const key = 'escape.last.' + (props.account ?? 'guest');
  const [episode, setEpisode] = useState<Episode>(() => {
    try { return episodes.find(id => String(id) === localStorage.getItem(key)) ?? 1; }
    catch { return 1; }
  });
  const choose = useCallback((id: Episode) => {
    try { localStorage.setItem(key, String(id)); } catch { /* optional */ }
    setEpisode(id);
  }, [key]);
  const sounds = useSounds(episode);
  // Remount to cancel outstanding network requests and close sheets.
  return <EpisodeGame key={episode} {...props} episode={episode} choose={choose} sounds={sounds} />;
}

function EpisodeGame({ account, onBack, onAccountChanged, gameTitle = '방탈출', episode, choose, sounds }: Entry & {
  episode: Episode; choose: (id: Episode) => void; sounds: Sounds;
}) {
  const guest = account === undefined;
  const chapter = catalog[episode];
  const script = episode === 1 || episode>4 ? null : scripts[episode as Adventure];
  const prizes = script?.rewards ?? rewards;
  const endpoint = (guest ? '/api/escape/public' : '/api/escape/arcade') + (episode === 1 ? '' : '?episode=' + episode);
  const [screen, setScreen] = useState<Screen>('home');
  const [room, setRoom] = useState<RoomId>('front');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [spot, select] = useState<Spot>(()=>spotOf('desk'));
  const [reward, award] = useState<Phase>('chest');
  const [note, read] = useState<Clue | null>(null);
  const [state, setState] = useState<EscapeState | null>(null);
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState('');
  const [issue, setIssue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dwelt, setDwelt] = useState(false);
  const writing = useRef(false);
  const mounted = useRef(false);
  // The app does not poll during a run, so a changed or ended login shows up here first.
  const lostAccount = useRef<(e: unknown) => void>(() => {});
  lostAccount.current = e => {
    if (!guest && e instanceof Refusal && (e.status === 401 || e.code === 'ACCOUNT_CHANGED')) onAccountChanged?.();
  };
  const timeout = useRef(0);
  const run = state?.run;
  const legacySpots=useMemo(()=>run&&!run.workshop?(layouts[episode as keyof typeof layouts]?.[room]??[]).map(p=>({...p,seen:visited(p,run)})):[],[episode,run,room]);
  const say = (text: string) => {
    setMessage(text); clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => setMessage(''), 2200);
  };
  function open(p: Panel | null) {
    read(null); setMessage(''); setIssue(''); setPanel(p);
  }
  function leave() {
    open(null); sounds.setActive(false); setScreen('home');
  }
  function playRoom(r: EscapeRun) {
    scene.retry(); open(null); setRoom(savedRoom(r, episode)); setScreen('play'); sounds.setActive(true);
  }
  function changeRoom(r: RoomId, id: string) {
    rememberRoom(id, r, episode); setRoom(r); sounds.play('door'); open(null);
  }

  const request = useCallback(async (data?: object, signal?: AbortSignal) => {
    const cancel = new AbortController(), stop = () => cancel.abort();
    signal?.addEventListener('abort', stop);
    const timer = setTimeout(stop, ANSWER_MS);
    try {
      const response = await fetch(endpoint, {
        method: data ? 'POST' : 'GET', cache: 'no-store', signal: cancel.signal,
        headers: { ...(account ? { 'X-Expected-User-Id': account } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
        body: data ? JSON.stringify(data) : undefined,
      });
      const result = await response.json() as Partial<EscapeState> & { error?: { code?: string; message?: string } };
      if (!response.ok) throw new Refusal(result.error?.message ?? '게임을 불러오지 못했어요.', response.status, result.error?.code);
      return result as Pick<EscapeState, 'run' | 'now'> & Partial<EscapeState>;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
  }, [account, endpoint]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError('');
    try {
      const result = await request(undefined, signal);
      if (signal?.aborted || !mounted.current) return;
      // A remembered selection can predate sequential unlocking. Keep the old save intact.
      if (!guest && result.unlockedThrough != null && episode > result.unlockedThrough) {
        choose(result.unlockedThrough);
        return;
      }
      setState(result as EscapeState); setOffset(result.now - Date.now());
      return result;
    } catch (e) {
      if (signal?.aborted || !mounted.current) return;
      setError(e instanceof Refusal ? e.message : '연결을 확인하고 다시 불러와 주세요.');
      lostAccount.current(e);
    }
  }, [request, guest, episode, choose]);
  useEffect(() => {
    mounted.current = true;
    const cancel = new AbortController();
    void load(cancel.signal);
    return () => { mounted.current = false; cancel.abort(); clearTimeout(timeout.current); };
  }, [load]);

  const covering = screen !== 'home';
  useEffect(() => covering ? coverApp() : undefined, [covering]);

  // The save comes first, then the room about to be entered, then everything behind it.
  const active = run && run.phase !== 'done';
  const inside = screen === 'play' || panel === 'intro';
  const entrance = screen === 'play' ? room : active && panel !== 'intro' ? savedRoom(run, episode) : 'front';
  const scene = usePictures([chapter[entrance], 'courier0'], !!state && (dwelt || inside));
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setDwelt(true), DWELL_MS);
    return () => clearTimeout(timer);
  }, [!state]);
  useEffect(() => {
    if (state) sounds.load(inside && scene.ready ? 'room' : 'menu');
  }, [!state, inside, scene.ready]);
  useEffect(() => {
    if (!scene.ready) return;
    const rest = screen === 'play' ? [...sprites, chapter.front, chapter.back, ...(episode === 1 ? ['opened'] : [])] : sprites;
    for (const name of rest) void loadArt(name);
  }, [scene.ready, screen, chapter, episode]);

  async function send(action: EscapeAction) {
    if (writing.current || !state) return;
    writing.current = true; setBusy(true); setIssue('');
    try {
      const update = await request({ ...action, id: run?.id ?? null, revision: run?.revision ?? 0 });
      if (!mounted.current || !update.run) return;
      setState({ ...state, ...update, progress: update.progress ?? {
        ...state.progress, [episode]: { active: update.run.finished === null, best: state.best?.ms ?? null },
      } }); setOffset(update.now - Date.now());
      if (action.type === 'start') playRoom(update.run);
      if (action.type === 'operate') {
        if(update.run.finished!==null){sounds.setActive(false);sounds.play('clear');open(null);setScreen('end');}
        else sounds.play(action.moves.length?'glint':'paper');
      }
      if (action.type === 'hint' || action.type === 'advice') sounds.play('paper');
      if (action.type === 'find') sounds.play(action.clue === 'post' ? 'pickup' : 'paper');
      if (action.type === 'solve' && run) {
        if (update.run.finished !== null) {
          sounds.setActive(false); sounds.play('clear'); open(null); setScreen('end');
        } else {
          if (run.phase === 'gate') changeRoom('back', run.id);
          else sounds.play(run.phase === 'chest' ? 'unlock' : run.phase === 'stamp' ? 'paper' : 'pickup');
          award(run.phase); open('prize');
        }
      }
      return update.run;
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof Refusal && [400, 422, 429].includes(e.status)) {
        sounds.play('oops'); setIssue(e.message);
      } else {
        setError(e instanceof Refusal ? e.message : '저장 여부를 확인할 수 없어요. 최신 기록을 불러와 주세요.');
        lostAccount.current(e);
      }
    } finally { writing.current = false; if (mounted.current) setBusy(false); }
  }

  function inspect(next: Spot) {
    if (!run || busy) return;
    if (next.id === 'return') { changeRoom('front', run.id); return; }
    select(next); open('inspect');
    if (next.clue && !run.found.includes(next.clue) && (next.id !== 'scope' || finalClueAvailable(episode, run.phase))) {
      void send({ type: 'find', clue: next.clue });
    } else sounds.play(next.id === 'chest' ? 'drawer' : next.clue ? 'paper' : 'tap');
  }
  function close() {
    if (busy) return;
    if (note) { read(null); return; }
    if (panel === 'intro' && screen !== 'play') sounds.setActive(false);
    open(null);
  }
  async function ranking() {
    if (busy) return;
    setBusy(true);
    const result = await load();
    if (result) open('ranking');
    setBusy(false);
  }
  const begin = () => { if (!state?.canPlay) return; scene.retry(); open('intro'); sounds.setActive(true); };
  const solve = (answer: string) => void send({ type: 'solve', answer });
  const title = panel === 'intro' ? chapter.intro : panel === 'inspect' ? spot.label : panel === 'prize' ? prizes[reward][1] : panel ? titles[panel] : '';
  const restart = () => active ? open('restart') : begin();
  const failure = error && <div role="alert" className="eg-error">{error}
    <button onClick={async () => {
      const result = await load();
      if (result?.run?.finished != null) { open(null); setScreen('end'); sounds.setActive(false); }
      else if (result?.run && screen === 'play') playRoom(result.run);
      else if (result) leave();
    }}>다시 불러오기</button>
    {onBack && <button onClick={onBack}>아케이드로</button>}
  </div>;
  return createPortal(<section className="eg" aria-label={gameTitle} onPointerDown={sounds.unlock} onPointerUp={sounds.unlock} onKeyDown={sounds.unlock}
    onClickCapture={e => { if ((e.target as Element).closest('.primary-button, .secondary-button, .icon-button, .eg-tool')) sounds.play('tap'); }}>
    {screen === 'home' && !guest && !state && !error && episode !== 1
      ? <div className="eg-checking" role="status">진행 기록을 확인하고 있어요…</div>
      : screen === 'home' && <FrontPage episode={episode} choose={choose} gameTitle={gameTitle} guest={guest} state={state} onBack={onBack}
      settings={() => open('settings')} disabled={busy || (!state && !error)}>
      {!panel && failure}
      {!error && <div className="eg-actions">
        {state?.canPlay === false && <p>운영자는 랭킹만 확인할 수 있어요.</p>}
        <div className="eg-pair">
          {state?.canPlay !== false && <button disabled={!state || busy} className="primary-button"
            onClick={() => active ? playRoom(run) : begin()}>
            {!state ? '준비 중…' : active ? '이어하기' : run ? '다시 도전' : '게임 시작'}
          </button>}
          <button className="secondary-button" disabled={!state || busy} onClick={ranking}><Icon name="cup" size={25} />랭킹</button>
        </div>
        {state?.canPlay && active && <button className="eg-link" onClick={restart}>처음부터 시작</button>}
      </div>}
    </FrontPage>}
    {screen === 'end' && state && run && <Result episode={episode} choose={choose} key={run.id} gameTitle={gameTitle} state={state} again={begin} ranking={ranking} home={leave} />}
    {screen==='play' && active && run.workshop && state && <>
      <WorkshopPlay key={run.id} ep={episode} run={run} w={run.workshop} names={state.names} room={room} scene={scene}
        travel={r=>changeRoom(r,run.id)} blocked={!!panel||!!error} options={()=>open('settings')}
        busy={busy} error={failure} play={sounds.play} say={say} send={send} issue={issue} clear={()=>setIssue('')}
        timer={<Timer run={run} offset={offset}/>} />
      {message&&<div className="eg-toast" role="status">{message}</div>}
    </>}
    {screen === 'play' && active && !run.workshop && <div className="eg-play" data-notouchfx>
      <header className="eg-bar">
        <button className="eg-tool eg-place" aria-label="설정 및 나가기" onClick={() => open('settings')}>
          <Icon name="gear" size={31} /><span>{chapter.rooms[room]}</span>
        </button>
        <Timer run={run} offset={offset} />
        <div className="eg-tools">
          <button className="eg-tool" onClick={() => open('hint')}><Icon name="hint" size={33} />힌트</button>
          <button className={'eg-tool' + (run.phase === 'stamp' ? ' alert' : '')} onClick={() => open('bag')}><Icon name="bag" size={34} />가방</button>
        </div>
      </header>
      <div className="eg-objective" aria-live="polite"><Icon name="star" size={18} />{run.phase === 'chest' && !run.found.includes('desk') ? chapter.first : (script?.tasks ?? tasks)[run.phase]}</div>
      <Room scene={scene} spots={legacySpots} episode={episode} key={room + run.id} room={room} run={run} blocked={!!panel || busy || !!error}
        step={() => sounds.play('step')} inspect={inspect} say={say} />
      {message && <div className="eg-toast" role="status">{message}</div>}
    </div>}
    {screen !== 'home' && !panel && failure}
    {panel && state && <Modal title={note ? spotOf(note, episode).label : title} close={close} busy={busy}>
      {note && <>{episode === 1 ? <ClueView clue={note} names={state.names} />
        : <FieldNote episode={episode as Adventure} clue={note} names={state.names} />}<button className="primary-button" onClick={close}>돌아가기</button></>}
      <fieldset className="eg-content" hidden={!!note} disabled={busy || !!error}>
        {panel === 'intro' && <Intro episode={episode} guest={guest} previous={run?.name} scene={scene} start={name => void send({ type: 'start', name, season:1 })} busy={busy} />}
        {panel === 'restart' && <>
          <p>이 편을 처음부터 시작하면 이 편의 진행 기록만 사라져.<br />최고 기록은 계속 남아 있어.</p>
          <button className="primary-button" onClick={begin}>처음부터 시작</button>
          <button className="eg-link" onClick={close}>취소</button>
        </>}
        {panel === 'ranking' && <Ranking episode={episode} state={state} guest={guest} />}
        {panel === 'settings' && <>
          {(['music', 'effects'] as const).map(c => <button className="eg-switch" key={c} role="switch" aria-checked={sounds.prefs[c]}
            onClick={() => { sounds.toggle(c); if (c === 'effects') sounds.play('turn'); }}>
            {c === 'music' ? '배경음' : '효과음'}<span>{sounds.prefs[c] ? '켜짐' : '꺼짐'}</span>
          </button>)}
          <p className="eg-caption">WASD 또는 조이스틱으로 이동해요. 가까운 물건을 누르면 조사할 수 있어요.</p>
          {screen === 'play' && <>
            <p className="eg-caption">진행은 자동 저장돼요. 창을 닫아도 시간은 계속 흘러요.</p>
            <button className="secondary-button" onClick={leave}>첫 화면으로</button>
          </>}
          <button className="primary-button" onClick={close}>돌아가기</button>
        </>}
        {panel === 'bag' && run && <Bag episode={episode} run={run} read={s => read(s.clue!)} solve={solve} />}
        {panel === 'hint' && run && <Hints episode={episode} run={run} reveal={() => void send({ type: 'hint' })} busy={busy} />}
        {panel === 'inspect' && run && (episode !== 1
          ? <Explore episode={episode as Adventure} spot={spot} run={run} names={state.names} play={sounds.play} solve={solve}
            goBack={() => changeRoom('back', run.id)} notebook={read} />
          : <Inspection spot={spot} run={run} names={state.names} play={sounds.play} solve={solve}
          goBack={() => changeRoom('back', run.id)} notebook={read} />)}
        {panel === 'prize' && <>
          {episode === 1 && reward === 'chest' ? <div className="eg-unlocking" role="img" aria-label="잠금이 풀리고 열쇠가 나타났다">
            <Icon name="chest" size={124} /><Icon name="opened" size={124} />
            <Icon name="open" size={50} /><Icon name="key" size={88} />
          </div> : <div className="eg-reward"><Icon name={prizes[reward][0]} size={104} /></div>}
          <p>{prizes[reward][2]}</p>
          <button className="primary-button" onClick={close}>계속하기</button>
        </>}
      </fieldset>
      {issue && !note && <p role="alert" className="eg-issue">{issue}</p>}
      {failure}
    </Modal>}
  </section>, document.body);
}
