import { useState, type ReactNode } from 'react';
import type { Clue, EscapeRun, Names } from '../../shared/escape';
import type { Sound } from './audio';
import { Icon } from './Icon';
import { scopeOpen, spotOf, visited, workshopOpen, type Spot } from './model';

const labels: Record<string, string> = { star: '별', moon: '달', cloud: '구름', heart: '하트' };
const symbols = Object.keys(labels);
const symbol = (key: string, i: number) => <Icon key={i} name={key} label={labels[key]} size={38} />;
const delivery = ['cloud', 'heart', 'moon'];

export function ClueView({ clue, names }: { clue: Clue; names: Names }) {
  switch (clue) {
    case 'desk': return <>
      <p>도장이 뒤죽박죽 찍혀 있어.<br />“그림마다 몇 번 찍었는지 세어 봐!”</p>
      <div className="eg-count">{['cloud', 'star', 'moon', 'star', 'cloud', 'star'].map(symbol)}</div>
      <p className="eg-caption">파란 상자의 다이얼에 같은 그림이 그려져 있다.</p>
    </>;
    case 'post': return <>
      <p>제일 밑에 편지 한 통이 붙어 있었다. 여백 가득 익숙한 글씨가 빼곡하다.</p>
      <blockquote>받는 이　가장 늦게 퇴근하는 배달부<br />보낸 이　어제의 나</blockquote>
      <p>“이 글씨… 내 거잖아?” 우표가 붙을 자리만 텅 비어 있다.</p>
    </>;
    case 'slip': return <>
      <p>세 사람이 붙여 둔 송장이다. 빨간 기계에 이 순서대로 소포의 무늬를 입력하라고 쓰여 있다.</p>
      <div className="eg-order">{[2, 0, 1].map(i => <span key={i}>{names[i]}</span>)}</div>
      <p className="eg-caption">무늬가 있는 소포는 초록 문 너머 작업실에 있다.</p>
    </>;
    case 'parcels': return <>
      <p>소포마다 다른 모양의 봉인이 찍혀 있다. 리본 끝에 보낸 사람의 이름도 보인다.</p>
      <div className="eg-labels">{names.map((name, i) => <span key={i}>{symbol(delivery[i]!, i)}{name}</span>)}</div>
      <p className="eg-caption">접수실 창가 소포에서 순서를 확인하자.</p>
    </>;
    case 'atlas': return <>
      <p>별이 보이는 시각에 밑줄이 그어져 있다. 아래쪽은 누가 뜯어 갔다.</p>
      <blockquote>오늘의 별길이 열리는 시각<br /><b>밤 아홉 시</b>　□□분</blockquote>
      <p className="eg-caption">뜯긴 종이를 접은 흔적이 남아 있다.</p>
    </>;
    case 'plane': return <>
      <p>가장 멀리 날아온 종이비행기를 펼쳤다. 가장자리가 찢어진 책 한 쪽이다.</p>
      <blockquote>□□시　<b>이십 분</b><br />늦었다고 생각할 때도 별은 기다려 준다.</blockquote>
    </>;
    case 'scope': return <>
      <p>첫 별부터 하트까지, 선을 따라 네 번 움직이면 별 문이 열린다.</p>
      <div className="eg-sky" role="img" aria-label="아래 왼쪽 첫 별에서 위로 한 칸, 오른쪽으로 두 칸, 아래로 한 칸에 하트">
        <div />{['star', 'star', 'star', 'star', '', 'heart'].map((s, i) =>
          <span key={i}>{s && <Icon name={s} size={35} />}{i === 3 && <b>출발</b>}</span>)}
      </div>
    </>;
  }
}

type Play = { solve: (answer: string) => void; play: (s: Sound) => void };
function Wheel({ name, value, delta, children }: { name: string; value: string; delta: (n: number) => void; children: ReactNode }) {
  return <div className="eg-wheel">
    {children}
    <button type="button" aria-label={name + ' 올리기'} onClick={() => delta(1)}>⌃</button>
    <button type="button" aria-label={name + ' ' + value} onClick={() => delta(1)}><b key={value}>{value}</b></button>
    <button type="button" aria-label={name + ' 내리기'} onClick={() => delta(-1)}>⌄</button>
  </div>;
}
function Dial({ play, solve }: Play) {
  const [digits, setDigits] = useState([0, 0, 0]);
  return <>
    <p>수첩 속 도장 수에 맞춰 다이얼을 돌려 보자.</p>
    <div className="eg-dials">{digits.map((d, i) => {
      const s = symbols[i]!;
      return <Wheel key={s} name={labels[s]!} value={String(d)} delta={n => {
        setDigits(digits.map((v, j) => j === i ? (10 + v + n) % 10 : v)); play('turn');
      }}>{symbol(s, i)}</Wheel>;
    })}</div>
    <button className="primary-button" onClick={() => solve(digits.join(''))}><Icon name="lock" size={24} />자물쇠 열기</button>
  </>;
}
function ClockPuzzle({ play, solve }: Play) {
  const [hour, setHour] = useState(12), [minute, setMinute] = useState(0);
  return <>
    <p>오늘의 별길이 열리는 시각으로 바꿔 보자.</p>
    <div className="eg-clock-set">
      <div className="eg-clock">
        <Icon name="clock" size={126} />
        <i style={{ transform: 'rotate(' + (hour * 30 + minute / 2) + 'deg)' }} />
        <i style={{ transform: 'rotate(' + minute * 6 + 'deg)' }} />
      </div>
      <div className="eg-dials">
        <Wheel name="시" value={String(hour).padStart(2, '0')} delta={n => { setHour((hour + 11 + n) % 12 + 1); play('turn'); }}>시</Wheel>
        <Wheel name="분" value={String(minute).padStart(2, '0')} delta={n => { setMinute((minute + n * 5 + 60) % 60); play('turn'); }}>분</Wheel>
      </div>
    </div>
    <button className="primary-button" onClick={() => solve(hour + ':' + minute)}>시계 맞추기</button>
  </>;
}

const arrows: Record<string, [string, string]> = { L: ['←', '왼쪽'], U: ['↑', '위'], D: ['↓', '아래'], R: ['→', '오른쪽'] };
function Sequence({ directions, play, solve }: Play & { directions: boolean }) {
  const [code, setCode] = useState<string[]>([]);
  const keys = directions ? Object.keys(arrows) : symbols;
  const length = directions ? 4 : 3;
  function face(key: string) {
    return directions ? arrows[key]![0] : <Icon name={key} label={labels[key]} size={34} />;
  }
  return <>
    <p>{directions ? '망원경으로 본 별길을 한 칸씩 입력하자.' : '송장에 적힌 이름 순서대로 무늬를 눌러 보자.'}</p>
    <div className="eg-slots">{Array.from({ length }, (_, i) => <span key={i}>{code[i] ? face(code[i]) : '·'}</span>)}</div>
    <div className="eg-pads">{keys.map(k => <button type="button" key={k} disabled={code.length === length}
      aria-label={directions ? arrows[k]![1] : labels[k]} onClick={() => { setCode([...code, k]); play('turn'); }}>{face(k)}</button>)}</div>
    <div className="eg-pair">
      <button className="secondary-button" disabled={!code.length} onClick={() => { setCode(code.slice(0, -1)); play('tap'); }}>하나 지우기</button>
      <button className="primary-button" disabled={code.length !== length} onClick={() => solve(code.join(directions ? '' : ','))}>{directions ? '별 문 열기' : '우표 찍기'}</button>
    </div>
  </>;
}

export function Inspection({ spot, run, names, play, solve, goBack, notebook }: Play & {
  spot: Spot; run: EscapeRun; names: Names; goBack: () => void; notebook: (c: Clue) => void;
}) {
  const active = run.phase === spot.id;
  const picture = spot.id === 'chest' && !active ? 'opened' : spot.art;
  const related: Clue[] = spot.id === 'chest' ? ['desk'] : spot.id === 'press' ? ['slip', 'parcels'] :
    spot.id === 'clock' ? ['atlas', 'plane'] : spot.id === 'exit' ? ['scope'] : [];
  return <>
    {(!active || spot.id !== 'clock') && <Icon name={picture} size={active ? 78 : 112} />}
    {spot.clue && (spot.id === 'scope' && !scopeOpen(run)
      ? <p>구름만 가득해. 시계가 돌아가야 별을 볼 수 있을 것 같아.</p>
      : <ClueView clue={spot.clue} names={names} />)}
    {spot.id === 'plant' && <p>화분에 꽂힌 작은 팻말이다.<br />“바쁜 날에도 물 한 잔은 꼭. 화분도, 너도.”</p>}
    {spot.id === 'basket' && <p>돌돌 말아 둔 옛 근무표다. 모루의 이름 옆에만 퇴근 도장이 하나도 없다.</p>}
    {spot.id === 'chest' && (active ? <Dial play={play} solve={solve} /> : <p>상자는 비었다. 뚜껑 안쪽엔 작은 발자국이 남아 있다.</p>)}
    {spot.id === 'gate' && (workshopOpen(run) ? <button className="primary-button" onClick={goBack}>작업실로 이동</button>
      : active ? <><p>마지막 편지와 별 모양 열쇠가 있어야 출발할 수 있다.</p>
        <button className="primary-button" onClick={() => solve('key')}><Icon name="key" size={27} />별 열쇠 쓰기</button></>
        : <p>별 모양 열쇠가 있어야 열 수 있다. 파란 상자에도 같은 별이 보인다.</p>)}
    {spot.id === 'press' && (active ? <Sequence directions={false} play={play} solve={solve} /> : <p>파란 우표 한 장을 찍어 낸 기계가 따뜻하다.</p>)}
    {spot.id === 'clock' && (active ? <ClockPuzzle play={play} solve={solve} />
      : <p>{scopeOpen(run) ? '별이 뜨자 초침이 다시 움직이기 시작했다.' : '태엽이 잠겨 있다. 먼저 빨간 기계에서 우표를 찍어야 해.'}</p>)}
    {spot.id === 'exit' && (active ? <Sequence directions play={play} solve={solve} /> : <p>“우표를 붙인 마지막 편지를 들고 와 주세요.”</p>)}
    {active && related.some(c => run.found.includes(c)) && <div className="eg-reference">
      {related.filter(c => run.found.includes(c)).map(c =>
        <button key={c} onClick={() => notebook(c)}><Icon name="journal" size={22} />{spotOf(c).label} 다시 보기</button>)}
    </div>}
    {spot.clue && visited(spot, run) && <small className="eg-saved">가방에 보관한 단서</small>}
  </>;
}
