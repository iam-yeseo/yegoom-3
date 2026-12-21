import { useState } from 'react';
import { finalClueAvailable, type Adventure, type Clue, type EscapeRun, type Names, type Phase } from '../../shared/escape';
import type { Sound } from './audio';
import { catalog, scripts } from './episodes';
import { Icon } from './Icon';
import { spotOf, visited, workshopOpen, type Spot } from './model';

type Play = { solve: (answer: string) => void; play: (key: Sound, rate?: number) => void };
const labels: Record<string, string> = {
  sprout: '새싹', bud: '꽃봉오리', tulip: '튤립', sunflower: '해바라기', leaf: '잎', drop: '이슬',
  shell: '조개', fish: '물고기', pearl: '진주', low: '낮게', mid: '중간', high: '높게', short: '짧게', long: '길게',
  star: '별', pine: '나무', peak: '산', sun: '해', snow: '눈꽃',
};
const notes = ['low', 'mid', 'high'];
const pitches: Record<string, number> = { low: .8, mid: 1, high: 1.2, short: 1.5, long: .66 };
function Face({ value }: { value: string }) {
  if (notes.includes(value)) return <span className={'eg-tone ' + value}>{labels[value]}</span>;
  if (value === 'short' || value === 'long') return <span className="eg-beat">{value === 'short' ? '●' : '━'} {labels[value]}</span>;
  return <Icon name={value} label={labels[value]} size={38} />;
}

function Strip({ values, captions }: { values: string[]; captions?: string[] }) {
  return <div className="eg-strip">{values.map((v, i) => <span key={i}>
    {labels[v] ? <Face value={v} /> : v}
    {captions?.[i] && <b>{captions[i]}</b>}
  </span>)}</div>;
}
function Rail({ turn }: { turn?: number }) {
  const path = turn === undefined ? 'M0 32H64' : 'M32 64V52Q32 32 52 32H64';
  return <svg viewBox="0 0 64 64" aria-hidden="true" style={{ transform: 'rotate(' + ((turn ?? 0) * 90) + 'deg)' }}>
    <path d={path} fill="none" stroke="#ffe19b" strokeWidth="14" />
    <path d={path} fill="none" stroke="#844934" strokeWidth="7" strokeDasharray="6 3" />
  </svg>;
}
function Pattern({ cells, size, icon }: { cells: number[]; size: number; icon: string }) {
  return <div className="eg-grid" role="img" aria-label={labels[icon] + ' 표시가 있는 칸 ' + cells.join(', ')}>
    {Array.from({ length: size }, (_, i) => <span key={i} className={cells.includes(i + 1) ? 'marked' : ''}>
      {cells.includes(i + 1) && <Icon name={icon} size={29} />}{i + 1}
    </span>)}
  </div>;
}

export function FieldNote({ episode, clue, names }: { episode: Adventure; clue: Clue; names: Names }) {
  const [a, b, c] = names;
  if (episode === 2) {
    switch (clue) {
      case 'desk': return <><p>온실에서 자란 튤립의 성장 기록이다.</p>
        <Strip values={['sprout', 'bud', 'tulip']} captions={['첫날', '사흘째', '닷새째']} /><p>씨앗 상자에 이 순서대로 새겨 보자.</p></>;
      case 'post': return <><p>작은 물뿌리개를 챙겼다. 안쪽에 딱 한 방울 들어갈 홈이 있다.</p><blockquote>물은 구름방에서 받아 가세요.</blockquote></>;
      case 'slip': return <><p>구름 기계의 물통을 맡은 세 사람. 이 순서로 물을 채우라고 한다.</p>
        <Strip values={[b, a, c]} captions={['왼쪽', '가운데', '오른쪽']} /><p>각자 필요한 양은 구름방 꽃 선반에 있다.</p></>;
      case 'parcels': return <><p>이름표마다 필요한 물의 양이 적혀 있다.</p><Strip values={[a, b, c]} captions={['3칸', '2칸', '1칸']} />
        <p>물통의 순서는 온실의 창가 화분에 있다.</p></>;
      case 'atlas': return <><p>풍차의 세 화살표가 맡은 식물이다.</p><Strip values={['tulip', 'leaf', 'sunflower']} captions={['첫째', '둘째', '셋째']} /><p>바람 자루에 그려진 방향과 짝지어 보자.</p></>;
      case 'plane': return <><p>꽃과 잎이 좋아하는 바람의 방향이다.</p><Strip values={['sunflower', 'tulip', 'leaf']} captions={['← 왼쪽', '→ 오른쪽', '↑ 위']} /></>;
      case 'scope': return <><p>유리에 이슬 자국이 생겼다. 이슬이 맺힌 칸만 무지개 문에서 밝혀 보자.</p><Pattern cells={[2,4,5,6,8]} size={9} icon="drop" /></>;
    }
  }
  if (episode === 3) {
    switch (clue) {
      case 'desk': return <><p>조개등 아래 방송 편성표가 펼쳐져 있다.</p><blockquote>다시 듣기　95.8 MHz<br /><b>오늘의 생방송　96.4 MHz</b><br />내일의 날씨　97.2 MHz</blockquote><p>오른쪽 라디오로 생방송을 찾아보자.</p></>;
      case 'post': return <><p>손바닥만 한 금빛 마이크를 챙겼다. 손잡이에 열쇠 대신 꽂는 단자가 달려 있다.</p><blockquote>헤드폰을 끼고 잠수함 문에 연결하세요.</blockquote></>;
      case 'slip': return <><p>조개 표본 밑면에 붙은 믹서 배선표다.</p><Strip values={[c,b,a]} captions={['1번 선', '2번 선', '3번 선']} /><p>세 사람이 맡은 그림은 녹음실 소리 선반에서 찾을 수 있다.</p></>;
      case 'parcels': return <><p>소리마다 주인이 있다. 방송국 조개 표본의 순서대로 연결해 보자.</p><Strip values={['shell','pearl','fish']} captions={[a,c,b]} /></>;
      case 'atlas': return <><p>앞의 두 음은 악보에, 뒤의 두 음은 녹음기에 남겨 뒀어.</p><Strip values={['low','high']} captions={['첫 음', '둘째 음']} /></>;
      case 'plane': return <><p>테이프가 돌아가며 마지막 두 음이 화면에 떴다.</p><Strip values={['mid','low']} captions={['셋째 음', '넷째 음']} /></>;
      case 'scope': return <><p>고래가 보낸 답장이 유리창에 찍혔다. 짧은 점과 긴 선을 차례로 보내자.</p><Strip values={['short','long','long','short']} /></>;
    }
  }
  switch (clue) {
    case 'desk': return <><p>눈꽃 표시는 이미 예약된 좌석이다. 가방의 잠금판에서 <b>빈자리만</b> 눌러 보자.</p><Pattern cells={[2,4,5]} size={6} icon="snow" /></>;
    case 'post': return <><p>가는 표가 쏙 튀어나왔다. 표를 차례로 포개니 모서리의 반쪽 눈꽃이 꼭 맞는다.</p><blockquote>운전실 입장 시 확인합니다.</blockquote></>;
    case 'slip': return <><p>가방 주인들이 타는 객차 순서다. 운전실 짐표의 그림과 짝지어 보자.</p><Strip values={[a,c,b]} captions={['1호차','2호차','3호차']} /></>;
    case 'parcels': return <><p>짐표에 객차의 그림과 주인 이름이 적혀 있다.</p><Strip values={['star','pine','peak']} captions={[c,b,a]} /></>;
    case 'atlas': return <><p>열차가 지나는 세 곳. 제어대에서도 이 순서대로 신호를 맞춘다.</p><Strip values={['pine','peak','star']} captions={['왼쪽','가운데','오른쪽']} /></>;
    case 'plane': return <><p>신호등에 손잡이 방향이 적혀 있다. 노선도 순서대로 읽자.</p><Strip values={['peak','star','pine']} captions={['↓ 내림','↑ 올림','↑ 올림']} /></>;
    case 'scope': return <><p>눈이 녹자 선로가 드러났다. 열차에서 출발해 위쪽 다리를 건너 눈꽃으로 가는 길이다.</p>
      <div className="eg-track map" role="img" aria-label="열차에서 오른쪽, 위, 오른쪽으로 두 칸, 아래로 눈꽃까지">
        <i /><Rail turn={0} /><Rail /><Rail turn={1} /><Icon name="train" size={44} /><Rail turn={2} /><i /><Icon name="snow" size={42} />
      </div></>;
  }
}

function Pads({ keys, count, prompt, action, sound, play, solve }: Play & {
  keys: string[]; count: number; prompt: string; action: string; sound: Sound;
}) {
  const [code, set] = useState<string[]>([]);
  return <>
    <p>{prompt}</p>
    <div className="eg-strip eg-combo" aria-live="polite">{Array.from({ length: count }, (_, i) =>
      <span key={i}>{code[i] ? <Face value={code[i]} /> : i + 1}</span>)}</div>
    <div className="eg-keys">{keys.map(v => <button key={v} aria-label={labels[v]} disabled={code.length >= count}
      onClick={() => { play(sound, pitches[v]); set([...code, v]); }}><Face value={v} /></button>)}</div>
    <div className="eg-pair">
      <button className="secondary-button" disabled={!code.length} onClick={() => set(code.slice(0, -1))}>하나 지우기</button>
      <button className="primary-button" disabled={code.length !== count} onClick={() => solve(code.join(','))}>{action}</button>
    </div>
  </>;
}
function GridLock({ dew, play, solve }: Play & { dew: boolean }) {
  const [cells, set] = useState<number[]>([]);
  return <>
    <p>{dew ? '유리 종에 맺힌 이슬 자리만 켜자.' : '좌석표의 빈자리만 눌러 보자.'}</p>
    <div className={'eg-grid' + (dew ? '' : ' seats')}>{Array.from({ length: dew ? 9 : 6 }, (_, i) => i + 1).map(n => {
      const on = cells.includes(n);
      return <button key={n} aria-label={n + '번 칸'} aria-pressed={on}
        onClick={() => { play(dew ? 'drip' : 'punch'); set(on ? cells.filter(v => v !== n) : [...cells, n]); }}>
        {on && <Icon name={dew ? 'drop' : 'ticket'} size={26} />}{n}</button>;
    })}</div>
    <button className="primary-button" onClick={() => solve([...cells].sort().join(''))}>{dew ? '무지개 문 열기' : '가방 열기'}</button>
  </>;
}
function Tanks({ play, solve }: Play) {
  const [levels, set] = useState([0, 0, 0]);
  return <>
    <p>창가 화분 순서로 물을 채우자. 세 칸에서 한 번 더 누르면 비워져.</p>
    <div className="eg-tanks">{levels.map((level, i) =>
      <button key={i} aria-label={(i + 1) + '번 물통 ' + level + '칸'} onClick={() => {
        play('drip', .82 + .13 * level); set(levels.map((v,j) => j === i ? (v + 1) % 4 : v));
      }}>
        <span>{[3,2,1].map(n => <i className={n <= level ? 'filled' : ''} key={n} />)}</span>
        {level}칸
      </button>)}</div>
    <button className="primary-button" onClick={() => solve(levels.join(''))}>빗방울 만들기</button>
  </>;
}
function Vane({ play, solve }: Play) {
  const [dials, set] = useState([0,0,0]);
  return <>
    <p>식물 도감 순서로 바람을 맞추자.<br />한 번 누르면 오른쪽으로 한 칸 돌아가.</p>
    <div className="eg-vanes">{dials.map((d,i) =>
      <button key={i} aria-label={(i+1) + '번 화살표 ' + ['위','오른쪽','아래','왼쪽'][d]} onClick={() => {
        set(dials.map((v,j) => i === j ? (v+1)%4 : v)); play('turn');
      }}><span style={{transform: 'rotate(' + (90*d) + 'deg)'}}>↑</span></button>)}</div>
    <button className="primary-button" onClick={() => solve(dials.map(v => 'URDL'[v]).join(''))}>풍차 돌리기</button>
  </>;
}
function Radio({ play, solve }: Play) {
  const [value, set] = useState(958);
  function tune(n: number) { play('turn'); set(n); }
  return <>
    <p>생방송 주파수에 맞춰 보자.</p>
    <div className="eg-radio">
      <output aria-live="polite">{(value/10).toFixed(1)} MHz</output>
      <input type="range" aria-label="주파수" min="950" max="980" value={value} step="1"
        aria-valuetext={(value/10).toFixed(1) + ' MHz'} onChange={e => tune(Number(e.target.value))} />
      <div className="eg-pair"><button disabled={value === 950} onClick={() => tune(value - 1)}>− 0.1</button>
        <button disabled={value === 980} onClick={() => tune(value + 1)}>+ 0.1</button></div>
    </div>
    <button className="primary-button" onClick={() => solve(String(value))}>생방송 듣기</button>
  </>;
}
function Cars({ play, solve }: Play) {
  const [order, set] = useState(['pine','peak','star']);
  const [first, pick] = useState<number | null>(null);
  function swap(i: number) {
    play('turn');
    if (first === null) return pick(i);
    set(order.map((val,j) => j === i ? order[first]! : j === first ? order[i]! : val));
    pick(null);
  }
  return <>
    <p>줄무늬 가방 순서로 객차를 놓자.<br />두 칸을 차례로 누르면 자리가 바뀌어.</p>
    <div className="eg-cars">{order.map((val,i) =>
      <button key={val} aria-pressed={first === i} onClick={() => swap(i)}><Face value={val} />{i+1}호차</button>)}</div>
    <button className="primary-button" onClick={() => solve(order.join(','))}>객차 연결하기</button>
  </>;
}
function Levers({ play, solve }: Play) {
  const [up, set] = useState([false,false,false]);
  return <>
    <p>노선도의 순서대로 손잡이를 맞춰 보자.</p>
    <div className="eg-levers">{up.map((v,i) =>
      <button key={i} aria-label={(i+1)+'번 손잡이'} aria-pressed={v} onClick={() => {
        play('punch'); set(up.map((n,j) => j === i ? !n : n));
      }}><span><i /></span>{v ? '올림' : '내림'}</button>)}</div>
    <button className="primary-button" onClick={() => solve(up.map(v => v ? 'U' : 'D').join(''))}>신호 보내기</button>
  </>;
}
function Track({ play, solve }: Play) {
  const [tiles, set] = useState([1,2,3]);
  function turn(i: number) {
    return <button aria-label={i+1 + '번 선로 돌리기'} aria-description={['오른쪽과 아래','아래와 왼쪽','왼쪽과 위','위와 오른쪽'][tiles[i]!]} onClick={() => {
      play('turn'); set(tiles.map((v,j) => i === j ? (v+1)%4 : v));
    }}><small>{i+1}</small><Rail turn={tiles[i]} /></button>;
  }
  return <>
    <p>굽은 선로를 눌러 돌려 보자.<br />열차부터 눈꽃까지 이어지면 출발이야.</p>
    <div className="eg-track"><i />{turn(1)}<Rail />{turn(2)}
      <Icon name="train" size={44} />{turn(0)}<i /><Icon name="snow" size={42} /></div>
    <button className="primary-button" onClick={() => solve(tiles.join(''))}>막차 출발</button>
  </>;
}

function Puzzle({ episode, phase, ...play }: Play & { episode: Adventure; phase: Phase }) {
  if (phase === 'gate') return <>
    <p>{['', '', '잎사귀 문 안으로 씨앗과 물뿌리개를 같이 옮겨야 해.', '헤드폰과 마이크를 연결하면 녹음실로 들어갈 수 있어.', '가는 표와 돌아오는 표 두 장 모두 필요해.'][episode]}</p>
    <button className="primary-button" onClick={() => play.solve('carry')}>
      {['', '', '씨앗 옮기기', '마이크 연결하기', '승차권 보여 주기'][episode]}
    </button>
  </>;
  if (episode === 2) {
    if (phase === 'chest') return <Pads {...play} keys={['tulip','sunflower','sprout','bud']} count={3} prompt="관찰 일지에 나타난 순서대로 눌러 보자." action="상자 열기" sound="turn" />;
    if (phase === 'press') return <Tanks {...play} />;
    if (phase === 'clock') return <Vane {...play} />;
    return <GridLock {...play} dew />;
  }
  if (episode === 3) {
    if (phase === 'chest') return <Radio {...play} />;
    if (phase === 'press') return <Pads {...play} keys={['shell','pearl','fish']} count={3} prompt="조개 표본의 이름 순서로 세 선을 연결하자." action="선 연결하기" sound="turn" />;
    if (phase === 'clock') return <Pads {...play} keys={notes} count={4} prompt="악보부터 녹음기까지 네 음을 연주하자." action="연주 마치기" sound="bell" />;
    return <Pads {...play} keys={['short','long']} count={4} prompt="짧은 점과 긴 선에 맞춰 한 번씩 눌러 보자." action="신호 보내기" sound="bell" />;
  }
  if (phase === 'chest') return <GridLock {...play} dew={false} />;
  if (phase === 'press') return <Cars {...play} />;
  if (phase === 'clock') return <Levers {...play} />;
  return <Track {...play} />;
}
const references: Partial<Record<Phase, Clue[]>> = {
  chest: ['desk'], gate: ['post'], press: ['slip','parcels'], clock: ['atlas','plane'], exit: ['scope'],
};
export function Explore({ episode, spot, run, names, play, solve, goBack, notebook }: Play & {
  episode: Adventure; spot: Spot; run: EscapeRun; names: Names; goBack: () => void; notebook: (c: Clue) => void;
}) {
  const script = scripts[episode];
  const active = spot.id === run.phase;
  const found = (references[run.phase] ?? []).filter(c => run.found.includes(c));
  const done = visited(spot, run);
  return <>
    <Icon name={spot.art} size={active ? 71 : 100} />
    {spot.clue ? spot.clue === 'scope' && !finalClueAvailable(episode, run.phase) ? <p>{script.pending}</p>
      : <FieldNote episode={episode} clue={spot.clue} names={names} />
      : spot.id === 'plant' || spot.id === 'basket' ? <p>{script.extra[spot.id === 'plant' ? 0 : 1]}</p>
      : active ? <Puzzle episode={episode} phase={run.phase} play={play} solve={solve} />
      : spot.id === 'gate' && workshopOpen(run) ? <button className="primary-button" onClick={goBack}>{catalog[episode].rooms.back} 이동</button>
      : done ? <p>여기는 조사를 마쳤어.<br />{script.tasks[run.phase]}</p>
      : <><small className="pill lavender">아직 잠겨 있어요</small><p>{script.tasks[run.phase]}</p></>}
    {active && found.length > 0 && <div className="eg-reference">{found.map(c =>
      <button key={c} onClick={() => notebook(c)}><Icon name="journal" size={20} />{spotOf(c, episode).label} 다시 보기</button>)}</div>}
    {spot.clue && done && <small className="eg-saved">가방에 보관한 단서</small>}
  </>;
}

export function Pack({ episode, run, solve }: { episode: Adventure; run: EscapeRun; solve: Play['solve'] }) {
  const script = scripts[episode];
  const items: [string, string][] = [];
  if (run.phase === 'exit') items.push(script.finished);
  else {
    if (run.phase !== 'chest') items.push([script.rewards.chest[0], {2: '새싹', 3: '헤드폰', 4: '오는 표'}[episode]]);
    if (run.found.includes('post')) items.push(script.collected);
    if (run.phase === 'clock' || run.phase === 'stamp') items.push([script.rewards.press[0], {2: '빗방울', 3: '빈 테이프', 4: '신호등'}[episode]]);
  }
  return <>
    <div className="eg-items">{items.length ? items.map(([image, name]) =>
      <span key={name}><Icon name={image} size={50} />{name}</span>) : <p>아직 챙긴 물건이 없어.</p>}</div>
    {run.phase === 'stamp' ? <button className="primary-button" onClick={() => solve(script.combine[1])}>{script.combine[0]}</button>
      : <p className="eg-caption">{script.tasks[run.phase]}</p>}
  </>;
}
