import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { boardFor, castName, fill, holds, knows, pack, stageOf, unpack, type Friend, type Item, type Line } from '../../../shared/case';
import { HINT_MS, type EscapeRun } from '../../../shared/escape';
import type { Stage } from '../EscapeGame';
import { Icon } from '../Icon';
import { Failure, Finale, Modal, Settings } from '../Panels';
import { art, loadArt, usePictures } from '../pictures';
import { Timer } from '../Timer';
import { WallClock, Wires } from './Devices';
import { asides, fled, homes, looks, notes, opening, rooms, talks, type Place, type RoomId } from './ep01';
import { doorstep, HouseMap, returned, type Mark, type Walk } from './Map';
import { Talk, type Choice, type Script } from './Talk';
import './house.css';

const EPISODE = 101;
type Panel = 'settings' | 'hint' | 'bag' | 'show' | 'wires' | 'clock';
const friends: Friend[] = ['si', 'min', 'ye'];
const first = ['c1-map', 'courier0', 'c1-si0', 'c1-min0', 'c1-ye0'];
const later = [...Array.from({ length: 8 }, (_, i) => 'courier' + (i + 1)), ...['ye', 'si', 'min'].flatMap(w => [1, 2].map(n => `c1-${w}${n}`)), 'c1-goi0', 'c1-goi1', 'c1-goi2',
  ...['door', 'portrait', 'sofa', 'shoes', 'radio', 'book', 'clock', 'fuse', 'soup', 'awards', 'stairs', 'letter', 'butler', 'flee', 'cellar'].map(n => 'c1-' + n)];
const things: { id: Item; name: string; icon: string; note: string }[] = [
  { id: 'letter', name: '번진 봉투', icon: 'c1-i-letter', note: '오늘의 마지막 배달' },
  { id: 'coin', name: '500원', icon: 'c1-i-coin', note: '소파가 준 용돈' },
  { id: 'boots', name: '장화 사진', icon: 'c1-i-boots', note: '바닥까지 바짝 말랐음' },
  { id: 'book', name: '방명록 기록', icon: 'journal', note: '누가 언제 왔는지' },
  { id: 'rain', name: '비 온 시각', icon: 'radio', note: '라디오가 알려 줌' },
  { id: 'key', name: '시계 열쇠', icon: 'c1-i-key', note: '상주에게 받음' },
];
const titles: Record<Panel, string> = { settings: '설정', hint: '친구들의 힌트', bag: '우편 가방', show: '', wires: '배전반', clock: '벽시계' };
const voices: Friend[] = ['ye', 'si', 'min'];

export default function HouseGame({ save, sounds, names: cast, gameTitle, entry, onBack, leave, again, ranking, choose }: Stage) {
  const { state, offset, busy, error, issue, setIssue, send, wait } = save;
  const [screen, setScreen] = useState<'intro' | 'play' | 'end'>(entry ? 'intro' : 'play');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [script, setScript] = useState<Script | null>(null);
  const [tab, setTab] = useState<'things' | 'notes' | 'plan'>('things');
  const [partner, setPartner] = useState<Friend>('si');
  const [faces, setFaces] = useState<Partial<Record<Friend, 0 | 1 | 2>>>({});
  const [heard, hear] = useState<string[]>([]);
  const [hands, setHands] = useState<[number, number]>([0, 0]);
  const [demo, setDemo] = useState<number[][] | null>(null);
  const [room, setRoom] = useState<RoomId>('entrance');
  const [visited, visit] = useState<RoomId[]>([]);
  const [lift, setLift] = useState(0);
  // What the player has just learned, before the server has answered.
  const [fresh, setFresh] = useState<string[]>([]);
  const walk = useRef<Walk>(null);
  const play = sounds.play;

  const run = state!.run;
  const known = useMemo<EscapeRun | null>(() => run && { ...run, known: [...new Set([...run.known, ...fresh])] }, [run, fresh]);
  const has = (ids: string) => !!known && knows(known, ids);
  const names = useCallback((text: string) => fill(text, cast), [cast]);
  const scene = usePictures(first, true);
  const chasing = has('M') && !has('N'), dawn = has('L');

  useEffect(() => { void loadArt('c1-open'); }, []);
  useEffect(() => { if (scene.ready) for (const name of later) void loadArt(name); }, [scene.ready]);
  useEffect(() => { if (entry) say(opening, { done: () => void begin(), skip: () => void begin() }); }, []);

  /** Things read or heard are shown at once and saved behind the scenes. */
  function learn(id: string | undefined) {
    if (!id || has(id)) return;
    setFresh(list => [...list, id]);
    void send({ type: 'operate', station: id, moves: [] });
  }

  const say = (lines: Line | Line[], more: Omit<Script, 'lines'> = {}) => {
    // Copies, so hearing the same line twice types it twice.
    const list = [lines].flat().map(line => ({ ...line }));
    setScript({ lines: list, done: () => setScript(null), ...more });
    const mood: Partial<Record<Friend, 0 | 1 | 2>> = {};
    for (const l of list) if (l.who && l.who !== 'moru' && l.who !== 'goi') mood[l.who] = l.face ?? 0;
    setFaces(old => ({ ...old, ...mood }));
  };
  const quiet = () => { setScript(null); setFaces({}); };
  const open = (p: Panel | null) => { setIssue(''); setPanel(p); if (!p) setDemo(null); };

  async function begin() {
    const result = await wait({ type: 'start', name: entry?.name });
    if (result) { quiet(); setScreen('play'); play('door'); }
  }

  /** What can be asked now. Made while drawing, so what was just heard already looks heard. */
  const menu = (who: Friend): Choice[] => [
    ...talks[who].topics.filter(t => !t.needs || has(t.needs)).map(t => ({
      label: t.ask, heard: t.fact ? has(t.fact) : t.id === 'book' ? has('G') : heard.includes(who + t.id),
      act: () => {
        if (t.id === 'book') { guestBook(who); return; }
        hear(list => [...new Set([...list, who + t.id])]); learn(t.fact);
        say(t.lines, { menu: who });
      },
    })),
    { label: '물건 보여 주기', icon: 'bag', act: () => { setPartner(who); quiet(); open('show'); } },
    { label: '그만 이야기하기', quiet: true, act: quiet },
  ];
  function greet(who: Friend) {
    const talk = talks[who];
    if (chasing) say(talk.flee);
    else say(has('L') ? talk.dawn : has('J') ? talk.hired : talk.hello, { menu: who });
  }

  function guestBook(who?: Friend) {
    const after = { menu: who };
    if (has('G')) say(asides.book, after);
    else if (!has('F')) say(asides.noMoney, after);
    else say(asides.askMoney, { choices: [
      { label: '500원 내기', icon: 'c1-i-coin', act: () => { learn('G'); play('pickup'); say(asides.pay, after); } },
      { label: '다음에 낼게', quiet: true, act: quiet },
    ] });
  }
  async function door() {
    if (!has('L')) { look('door'); return; }
    if (has('M')) { say(asides.outside); return; }
    const result = await wait({ type: 'operate', station: 'M', moves: [] });
    if (result?.run) { walk.current?.put(doorstep); say(result.pages?.M ?? [], { done: quiet }); }
  }
  async function stairs() {
    if (!has('M')) { look('stairs'); return; }
    const result = await wait({ type: 'operate', station: 'N', moves: [] });
    if (!result?.run) return;
    sounds.setActive(false);
    say(result.pages?.N ?? [], { done: () => { quiet(); play('clear'); setScreen('end'); } });
  }
  function look(id: string) {
    const thing = looks[id]!, seen = has(thing.fact);
    say((seen ? thing.again : thing.lines).map(l => l.pic ? l : { ...l, pic: thing.pic }), { done: quiet });
    if (!seen) learn(thing.fact);
  }
  function clock() {
    hear(list => [...new Set([...list, 'clock'])]);
    if (has('L')) { say(asides.clockDone); return; }
    if (has('JK')) { say(asides.clockReady, { done: () => { quiet(); open('clock'); } }); return; }
    say([...asides.clock, ...(has('J') ? [] : [asides.clockLocked]), ...(has('K') ? [] : [asides.clockDead])]);
  }
  function inspect(place: Place) {
    if (busy || error) return;
    if (place.who) { greet(place.who); return; }
    play('tap');
    if (place.id === 'door') void door();
    else if (place.id === 'stairs') void stairs();
    else if (place.id === 'book') guestBook();
    else if (place.id === 'clock') clock();
    else if (place.id === 'fuse') {
      if (has('K')) say(asides.fuseDone);
      else if (!has('A')) say(asides.fuseEarly);
      else say(asides.fuseReady, { done: () => { quiet(); open('wires'); } });
    } else if (place.id === 'soup' && !has('K')) say(asides.soupDark);
    else if (place.id === 'portrait' && chasing) say(asides.portraitChase);
    else look(place.id);
  }
  async function show(item: Item) {
    const result = await wait({ type: 'show', who: partner, item });
    if (!result) return;
    open(null);
    const lines = result.reply ?? result.pages?.J ?? [];
    say(lines, { menu: partner });
  }
  async function connect(wires: number[][]) {
    const result = await wait({ type: 'operate', station: 'K', moves: pack(wires) });
    if (result?.run) { open(null); say(asides.fuseFixed); }
  }
  async function setClock() {
    const result = await wait({ type: 'operate', station: 'L', moves: hands });
    if (!result) return;
    open(null);
    if (result.reply) say(result.reply, { done: () => { quiet(); open('clock'); } });
    else say(result.pages?.L ?? [], { done: quiet });
  }
  async function advise(station: string) {
    const result = await wait({ type: 'advice', station });
    if (result) play('paper');
  }

  const mark = (place: Place): Mark => {
    if (place.who) return talks[place.who].topics.some(t => (!t.needs || has(t.needs)) && t.fact && !has(t.fact)) ? 'new' : 'seen';
    const ready: Record<string, boolean> = { book: has('F') && !has('G'), clock: has('JK') && !has('L'), door: has('L') && !has('M'), stairs: chasing, fuse: has('A') && !has('K'), soup: has('K') && !has('Q') };
    if (ready[place.id]) return 'ready';
    const fact = looks[place.id]?.fact ?? { book: 'G', clock: 'L', fuse: 'K' }[place.id];
    return fact && !has(fact) ? 'new' : 'seen';
  };
  const count = (ids: string) => [...ids].filter(id => has(id)).length;
  const goal = !known ? '' : !has('A') ? '일단 나가자. 현관문 살펴보기' : !has('CDE') && !heard.includes('clock') && !count('CDEJ') ? '문이 믿는다는 휴게실 벽시계 살펴보기' : !has('CDE') ? `시계 열쇠를 가진 상주 찾기 · 셋에게 묻기 ${count('CDE')}/3`
    : !has('GHI') ? `셋의 말이 맞는지 증거 찾기 ${count('GHI')}/3` : !has('J') ? '앞뒤가 안 맞는 친구에게 물건 보여 주기' : !has('K') ? '멈춘 벽시계에 전기 넣기'
      : !has('L') ? '벽시계를 나갈 수 있는 시각으로 맞추기' : !has('M') ? '열린 현관문으로 나가기' : '고이 실장보다 먼저 지하 계단으로!';

  const drawn = script && (script.menu ? { ...script, choices: menu(script.menu) } : script);
  const people = friends.map(id => ({ id, at: chasing ? fled[id] : homes[id].at, face: faces[id] ?? (chasing ? 1 as const : 0 as const), label: castName(id, cast) }));
  const lit = { office: visited.includes('office'), kitchen: has('K') };
  const station = panel === 'wires' ? 'K' : 'next';
  const tips = known?.tips[station === 'K' ? 'K' : 'next:' + stageOf(EPISODE, known)]?.lines ?? [];
  const wiresDemo = known?.tips.K?.demo;
  const failure = <Failure save={save} onBack={onBack} recovered={({ run }) => {
    setFresh([]); quiet(); open(null);
    // An unanswered start may or may not have gone through: the front page knows by now.
    if (!run || screen === 'intro') leave(); else if (run.finished !== null) setScreen('end');
  }} />;
  const hints = (label: string) => <>
    {tips.map((tip, i) => <div className="hs-tip" key={tip}><img src={art(`c1-${voices[i]!}0`)} alt="" /><p><b>{castName(voices[i]!, cast)}</b>{names(tip)}</p></div>)}
    {tips.length < 3 && <button className={panel === 'wires' ? 'secondary-button' : 'primary-button'} disabled={busy} onClick={() => void advise(station)}>
      <Icon name="hint" size={24} />{tips.length ? '한 번 더 물어보기' : label}　+{HINT_MS / 1000}초</button>}
  </>;

  return <>
    {screen === 'intro' && <div className="hs-play" data-notouchfx />}
    {screen === 'intro' && issue && <div role="alert" className="eg-error">{issue}<button onClick={leave}>첫 화면으로</button></div>}
    {screen === 'play' && known && <div className={'hs-play' + (script || panel ? ' talking' : '')} data-notouchfx>
      <HouseMap id={known.id} scene={scene} people={people} mark={mark} lit={lit} dawn={dawn} chasing={chasing} names={names} walk={walk} lift={lift}
        blocked={!!script || !!panel || busy || !!error || !scene.ready} step={() => play('step')} heels={volume => { play('heels', 1, volume); }}
        enter={r => { setRoom(r); visit(list => list.includes(r) ? list : [...list, r]); }} visit={inspect}
        caught={() => say(asides.caught, { done: () => { walk.current?.put(returned); quiet(); } })} key={known.id} />
      <header className="eg-bar">
        <button className="eg-tool eg-place" aria-label="설정 및 나가기" onClick={() => open('settings')}><Icon name="gear" size={28} /><span>{rooms.find(r => r.id === room)!.name}</span></button>
        <Timer run={known} offset={offset} />
        <div className="eg-tools">
          <button className="eg-tool" onClick={() => open('hint')}><Icon name="hint" size={30} />힌트</button>
          <button className="eg-tool" onClick={() => open('bag')}><Icon name="bag" size={30} />가방</button>
        </div>
      </header>
      <div className="eg-objective" aria-live="polite"><Icon name="star" size={18} />{goal}</div>
    </div>}
    {drawn && screen !== 'end' && <Talk script={drawn} names={names} who={id => castName(id, cast)} busy={busy} play={play} size={setLift} />}

    {screen === 'end' && <Finale episode={EPISODE} gameTitle={gameTitle} state={state!} picture="c1-cellar" alt="촛불 하나를 들고 서랍 가득한 지하실에 선 네 친구"
      title="발인 거부 성공!" soon="안치실에서는 조용히" again={again} ranking={ranking} home={leave} choose={choose}>
      고인이 빈소를 걸어서 빠져나갔다. 〈영영상조〉 업무 일지에는 ‘외출’로 적혔다.</Finale>}
    {!panel && failure}

    {panel && <Modal title={panel === 'show' ? names('{' + partner + '}에게 보여 주기') : titles[panel]} close={() => { if (!busy) open(null); }} busy={busy}>
      <fieldset className={'eg-content' + (panel === 'wires' || panel === 'clock' ? ' hs-side' : '')} disabled={!!error}>
        {panel === 'settings' && <Settings sounds={sounds} leave={leave} close={() => open(null)} />}
        {panel === 'hint' && <><p className="eg-caption">{goal}</p>{hints('친구들에게 물어보기')}<small>열어 본 힌트는 다시 봐도 무료예요.</small></>}
        {panel === 'show' && known && <><p>무엇을 보여 줄까?</p><div className="hs-things">{things.filter(t => holds(known, t.id)).map(t => <button key={t.id} type="button" disabled={busy} onClick={() => void show(t.id)}>
          <Icon name={t.icon} size={64} /><b>{t.name}</b><small>{t.note}</small></button>)}</div></>}
        {panel === 'bag' && known && <>
          <div className="hs-tabs" role="tablist">{([['things', '물건'], ['notes', '수첩'], ['plan', '약도']] as const).map(([id, label]) =>
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); play('paper'); }}>{label}</button>)}</div>
          {tab === 'things' && <><div className="hs-things">{things.filter(t => holds(known, t.id) && !['book', 'rain'].includes(t.id)).map(t => t.id === 'letter'
            ? <button key={t.id} type="button" onClick={() => { open(null); look('letter'); }}><Icon name={t.icon} size={64} /><b>{t.name}</b><small>눌러서 살펴보기</small></button>
            : <div key={t.id}><Icon name={t.icon} size={64} /><b>{t.name}</b><small>{t.note}</small></div>)}</div>
            <p className="eg-caption">친구와 이야기할 때 물건을 보여 줄 수 있어요.</p></>}
          {tab === 'notes' && <Notebook has={has} names={names} />}
          {tab === 'plan' && <div className="hs-plan"><img src={art('c1-plan')} alt="빈소 약도" />
            {rooms.map(r => <span key={r.id} className={r.id === room ? 'here' : visited.includes(r.id) ? '' : 'unseen'} style={{ left: r.pin[0] / 12.8 + '%', top: r.pin[1] / 9.6 + '%' }}>{visited.includes(r.id) ? r.name : '?'}</span>)}
            <Here at={walk.current?.at()} /></div>}
        </>}
        {panel === 'wires' && known && <><Wires board={boardFor(known.seed)} busy={busy} demo={demo} play={play} solve={wires => void connect(wires)} />
          {wiresDemo && <button className="primary-button" disabled={busy || !!demo} onClick={() => setDemo(unpack(wiresDemo))}>정답 시범 보기</button>}
          {hints('막혔어, 도와줘')}</>}
        {panel === 'clock' && <WallClock hands={hands} busy={busy} set={setHands} play={play} confirm={() => void setClock()} />}
      </fieldset>
      {issue && <p role="alert" className="eg-issue">{issue}</p>}
      {failure}
    </Modal>}
  </>;
}

const Here = ({ at }: { at?: [number, number] }) => at ? <img className="hs-here" src={art('courier0')} alt="지금 있는 곳" style={{ left: at[0] / 12.8 + '%', top: at[1] / 9.6 + '%' }} /> : null;

function Notebook({ has, names }: { has: (ids: string) => boolean; names: (text: string) => string }) {
  const times: [string, string, boolean][] = [
    ['23:10', '{si} 도착', has('J')], ['?', '{si} 도착', has('C') && !has('J')], ['23:20', '비가 쏟아지기 시작', has('I')],
    ['23:25', '{ye} 도착', has('G')], ['23:40', '{min} 도착', has('G')], ['23:50', '모루 도착', true],
  ];
  return <div className="hs-notes">
    <h3>그날 밤 시각</h3>
    <ol>{times.filter(t => t[2]).map(([time, text]) => <li key={time + text}><b>{time}</b>{names(text)}</li>)}</ol>
    {(['talk', 'thing'] as const).map(from => {
      const list = notes.filter(n => n.from === from && has(n.id));
      return <section key={from}><h3>{from === 'talk' ? '친구들이 말한 것' : '물건이 말한 것'}</h3>
        {list.length ? list.map(n => <p key={n.id} className={from}><b>{names(n.title)}</b>{names(n.text)}</p>) : <p className="eg-caption">아직 적은 것이 없어요.</p>}</section>;
    })}
  </div>;
}
