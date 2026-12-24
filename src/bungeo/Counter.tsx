import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DURATION, FLAVORS, GRACE, HEATS, REGULARS, freshness, materialCost, progress, waveEnd,
  type Action, type Customer, type Fish, type Mold, type Profile, type Run,
} from '../../shared/bungeo';
import { PlayShell } from '../components/PlayShell';
import { playBungeoSound, sizzleBungeo } from '../bungeoSound';
import { sparkle } from '../motion';

type Props = {
  now: number; run: Run; profile: Profile; nickname: string; play: (action: Action) => Run | undefined;
  pause: () => void; sound: ReactNode; badge: ReactNode; error: string;
};
const bun = '/bungeo/icon.webp';
const ingredient = (id: number) => '/bungeo/flavor-' + id + '.webp';
const taste = (id: number) => FLAVORS[id].name;
const pct = (value: number) => Math.max(0, Math.min(1, value)) * 100 + '%';
const over = (run: Run, m: Mold) => run.elapsed - m.started > HEATS[run.heat].seconds * 1000 + GRACE;
const ready = (run: Run, m: Mold) => progress(run, m) >= 1;
const cooked = (run: Run, flavor: number) =>
  run.molds.findIndex(m => m?.flavor === flavor && m.side === 2 && ready(run, m));

function Meter({ratio, warn = false}: {ratio: number; warn?: boolean}) {
  return <span className="bun-meter" data-warn={warn}><i style={{width:pct(ratio)}} /></span>;
}

function CustomerOrder({run, guest, index, onTap}: {
  run: Run; guest: Customer; index: number; onTap: (el: HTMLElement) => void;
}) {
  const {flavor, id, regular, extra} = guest;
  const patience = 1 - (run.elapsed - guest.arrived) / guest.patience;
  const character = regular >= 0 ? regular : 5 + ((id + run.seed) % 4);
  const matching = run.rack.some(f => f.flavor === flavor) || cooked(run, flavor) !== -1;
  // One matching mold covers one guest, including when tastes repeat.
  const ahead = run.customers.slice(0,index).filter(c => c.flavor === flavor).length;
  const underway = run.molds.filter(m => m?.flavor === flavor).length > ahead;
  const name = regular >= 0 ? REGULARS[regular].name : (index + 1) + '번 손님';
  return <button className="bun-order" data-urgent={patience < .25} data-match={matching}
    aria-label={name + ' ' + taste(flavor) + (matching ? ' 전달' : ' 주문 굽기')}
    onClick={e => onTap(e.currentTarget)}>
    <img className="bun-guest" src={'/bungeo/guest-' + character + '.webp'} alt="" draggable={false}
      style={{animationDelay: (id % 5) * -.37 + 's'}}/>
    <span className="bun-bubble">
      <span><img src={ingredient(flavor)} alt="" />{taste(flavor)}</span>
      <Meter ratio={patience} warn={patience < .25}/>
      {(matching || extra || underway || regular >= 0) &&
        <b>{matching ? '전달!' : extra ? '추가' : regular >= 0 ? name : '굽는 중'}</b>}
    </span>
  </button>;
}

// Flight paths follow actual tap targets, including when the rack changes size.
function fly(from: Element | null, to: Element | null, src: string) {
  if (!from || !to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const center = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x:r.x + r.width / 2, y:r.y + r.height / 2 };
  };
  const a = center(from), b = center(to);
  const img = document.createElement('img');
  img.className = 'bun-fly';
  img.alt = '';
  img.src = src;
  document.body.appendChild(img);
  const pose = (x:number, y:number, angle:number, scale:number) =>
    ({transform:'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg) scale(' + scale + ')'});
  const path = img.animate([pose(a.x,a.y,-10,.75), pose((a.x+b.x)/2,(a.y+b.y)/2-36,16,1.3),
    {...pose(b.x,b.y,0,.5),opacity:0}], {duration:380,easing:'ease-out'});
  path.onfinish = path.oncancel = () => img.remove();
}

function saleLabel(target: Element | null, before: Run, after: Run) {
  if (!target) return;
  const {x,y,width,height} = target.getBoundingClientRect();
  const grade = (['S','A','B','C'] as const).find(g => after.stats.grades[g] > before.stats.grades[g]);
  const pill = document.createElement('span');
  pill.className = 'bun-sale';
  pill.style.left = x + width/2 + 'px';
  pill.style.top = y + height/2 + 'px';
  pill.textContent = grade + '등급 · +' + (after.stats.revenue - before.stats.revenue) + 'G';
  document.body.appendChild(pill);
  window.setTimeout(() => pill.remove(), 970);
}

function GrillCell({run, mold, index, onTap}: {
  run: Run; mold: Mold | null; index: number; onTap: (el: HTMLElement) => void;
}) {
  const label = (index+1) + '번 틀 ';
  if (!mold) return <button className="bun-cell" aria-label={label+'비어 있음'} onClick={e=>onTap(e.currentTarget)}>
    <img src={bun} className="bun-imprint" alt=""/><span className="bun-plus">+</span>
  </button>;
  const ratio = progress(run, mold);
  const alarm = over(run, mold);
  const stage = ratio < 1 ? (mold.side === 1 ? '앞면' : '뒷면') : mold.side === 1 ? '뒤집기' : '꺼내기';
  const color = alarm ? Math.max(.22, 1 - (run.elapsed - mold.started - HEATS[run.heat].seconds*1000 - GRACE)/9500)
    : 1 + (1 - Math.min(ratio, 1)) * (mold.side === 1 ? .65 : .22);
  return <button className="bun-cell" data-ready={ratio >= 1} data-over={alarm}
    aria-label={label + taste(mold.flavor) + ' ' + stage} onClick={e=>onTap(e.currentTarget)}>
    <img key={mold.side} className={'bun-cooking side-' + mold.side} src={bun} alt=""
      style={{ filter:'brightness(' + color + ') saturate(' + (color > 1 ? 1-(color-1) : color) + ')' }} />
    <img className="bun-filling" src={ingredient(mold.flavor)} alt=""/>
    <span className="bun-steam"><i/><i/><i/></span>
    <span className="bun-phase">{alarm ? '타요! ' : ''}{stage}</span>
    <Meter ratio={ratio} warn={alarm}/>
  </button>;
}

export default function Counter({now, run, profile, nickname, play, pause, sound, badge, error}: Props) {
  const [flavor, pick] = useState<number | null>(null);
  const [discard, mark] = useState<number>();
  /** Said in the play view itself, for a moment; `tray` points at the fillings under it. */
  const [notice, setNotice] = useState<{ text: string; tray?: boolean }>();
  const say = (text: string, tray = false) => setNotice({ text, tray });
  const stage = useRef<HTMLDivElement>(null);
  const before = useRef(run);
  useEffect(() => {
    const prev = before.current;
    run.molds.forEach((m, i) => {
      const old = prev.molds[i];
      if (!m || !old || m.side !== old.side) return;
      if (ready(run,m) && !ready(prev,old)) playBungeoSound('ready');
      if (over(run,m) && !over(prev,old)) playBungeoSound('burn');
    });
    before.current = run;
  }, [run]);
  const frying = run.molds.some(Boolean);
  useEffect(() => { sizzleBungeo(frying); return () => sizzleBungeo(false); }, [frying]);
  useEffect(() => {
    if (discard === undefined) return;
    const timer = window.setTimeout(() => mark(undefined), 2400);
    return () => window.clearTimeout(timer);
  }, [discard]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const all = (selector:string, index:number) => stage.current?.querySelectorAll(selector)[index] ?? null;
  const bake = (i: number, f: number, source: Element | null) => {
    if (i < 0) return say('빈 틀이 없어요. 먼저 구운 빵을 꺼내 주세요.');
    if (materialCost(run.mix, f) > run.budget + run.stats.profit) return say('가게 자금이 부족해요. 구운 빵부터 팔아 보세요.');
    if (!play({type:'bake', mold:i, flavor:f})) return;
    fly(source, all('.bun-cell',i), ingredient(f));
    playBungeoSound('pour');
    mark(undefined);
  };
  const serve = (guest:Customer, fish?:Fish) => {
    const i = cooked(run, guest.flavor);
    const source = fish ? all('.bun-shelf button',run.rack.indexOf(fish)) : all('.bun-cell',i);
    const destination = all('.bun-order',run.customers.indexOf(guest));
    const next = play(fish ? {type:'serve',fish:fish.id,customer:guest.id} : {type:'take',mold:i,customer:guest.id});
    if (!next || next.stats.sold === run.stats.sold) return;
    fly(source, destination, bun);
    saleLabel(destination,run,next);
    sparkle(destination, {n:8, r:24, color:'#ffdf7d'});
    playBungeoSound('sell');
    mark(undefined);
  };
  const order = (guest:Customer, el:HTMLElement) => {
    const fish = run.rack.find(f => f.flavor === guest.flavor);
    if (fish || cooked(run,guest.flavor) !== -1) serve(guest,fish);
    else if (run.molds.filter(m=>m?.flavor === guest.flavor).length >= run.customers.filter(c=>c.flavor === guest.flavor).length)
      say(taste(guest.flavor) + ' 주문은 이미 굽고 있어요.');
    else bake(run.molds.indexOf(null), guest.flavor, el);
  };
  const rack = (fish:Fish) => {
    const guest = run.customers.find(c => c.flavor === fish.flavor);
    if (guest) serve(guest,fish);
    else if (discard === fish.id) {
      play({type:'discard',fish:fish.id});
      mark(undefined);
    } else mark(fish.id);
  };
  const griddle = (i:number, el:HTMLElement) => {
    const m = run.molds[i];
    if (!m) return flavor === null ? say('아래에서 소를 골라 주세요.', true) :
      bake(i, flavor, document.querySelector('.bun-tastes [aria-pressed="true"]'));
    if (!ready(run,m)) return say('게이지가 가득 차면 눌러 주세요.');
    if (m.side === 2 && run.rack.length >= run.rackSize) return say('진열대가 가득 찼어요. 손님을 눌러 바로 팔아 보세요.');
    if (!play({type:m.side === 1 ? 'flip' : 'take',mold:i})) return;
    playBungeoSound(m.side === 1 ? 'flip' : 'bag');
    if (m.side === 2) fly(el,all('.bun-shelf button',run.rack.length),bun);
  };
  const hasServing = run.customers.some(c=>cooked(run,c.flavor)!==-1 || run.rack.some(f=>f.flavor===c.flavor));
  const hint = run.molds.some(m => m?.side === 1 && ready(run,m)) ? '지금이에요! 틀을 눌러 뒤집어요'
    : hasServing ? '초록색 주문을 누르면 바로 팔 수 있어요'
    : run.molds.some(m => m && ready(run,m)) ? '노릇한 빵을 꺼내 진열해요'
    : flavor !== null && run.molds.includes(null) ? taste(flavor)+' 선택 중 · 빈 틀을 눌러 미리 구워요'
    : !frying ? '손님을 누르면 주문한 맛으로 구워요'
    : run.molds.includes(null) ? '다른 주문도 함께 구워 보세요'
    : '게이지가 차면 틀을 한 번 뒤집어요';
  const remaining = Math.max(0, Math.min(DURATION - run.elapsed, (run.endsAt ?? waveEnd(run.slot)) - now)) / DURATION;
  const equip = profile.equipped;
  const gift = REGULARS.findIndex((_,i)=>equip.includes('gift'+i));
  const sign = gift >= 0 ? REGULARS[gift].symbol : equip.includes('star') ? '★' : '';
  const name = profile.name || nickname+'붕어빵';

  return <PlayShell label="붕어빵 타이쿤 영업" theme={{background:'#312431'}}
    onClose={pause} right={<>{badge}{sound}</>}
    top={<div className="bun-hud">
      <strong>{sign} {name}</strong>
      <span>판매 <b>{run.stats.sold}</b>개</span>
      <div role="progressbar" aria-label="영업 시간" aria-valuenow={Math.round(100*remaining)}>
        <Meter ratio={remaining} warn={remaining < .1}/>
      </div>
    </div>}
    stage={{width:380,height:512,content:<div ref={stage} className="bun-scene" data-mint={equip.includes('mint')} data-wood={equip.includes('wood')}>
      <div className="bun-street">
        <div className="bun-snow" aria-hidden="true">{Array.from({length:24},(_,i)=>
          <i key={i} style={{left:(i*37%100)+'%',animationDelay:-i*.91+'s',animationDuration:4+i%7+'s'}} />)}</div>
        <div className="bun-awning" />
        <div className="bun-guests">{run.customers.map((guest,i)=>
          <CustomerOrder key={guest.id+':'+guest.extra} guest={guest} index={i} run={run} onTap={el=>order(guest,el)}/>)}</div>
      </div>
      <div className="bun-shelf" aria-label="진열대" style={{'--slots':run.rackSize} as CSSProperties}>
        {Array.from({length:run.rackSize}, (_,i)=>{
          const fish = run.rack[i];
          return fish ? <button key={fish.id} onClick={()=>rack(fish)} data-cold={freshness(run,fish)<100}
            aria-label={taste(fish.flavor)+' '+fish.grade+'등급 '+(discard===fish.id?'버리기':'진열된 빵')}>
            <img src={bun} className="bun-racked" alt=""/>
            <img className="bun-filling" src={ingredient(fish.flavor)} alt=""/>
            <b>{fish.grade}</b>
            {discard===fish.id ? <em>버릴까요?</em> : freshness(run,fish)<100 && <em>{freshness(run,fish)}%</em>}
          </button> : <button disabled key={'blank'+i} aria-label="빈 진열대"><img src={bun} className="bun-imprint" alt=""/></button>;
        })}
      </div>
      <div className="bun-strip"><span>{HEATS[run.heat].name.replace(' 화력','')}</span>
        <span>손님 {run.stats.served}/{run.total}</span>
        <span>모의 자금 {(run.budget+run.stats.profit).toLocaleString()}</span>
      </div>
      <div className="bun-iron" style={{'--cols':Math.ceil(run.molds.length/2)} as CSSProperties}>
        {run.molds.map((m,i)=><GrillCell key={i} run={run} mold={m} index={i} onTap={el=>griddle(i,el)} />)}
      </div>
    </div>}}
    bottom={<div className="bun-tray">
      <p className="bun-guidance" role="status" data-error={!!error} data-notice={!error && !!notice}>{error ? '저장 대기 중 · 다시 연결되면 자동으로 저장해요' : notice?.text ?? hint}</p>
      <div className="bun-tastes" data-call={!!notice?.tray}>{FLAVORS.map(({name},i)=>
        <button key={name} onClick={()=>{ pick(flavor===i ? null : i); setNotice(undefined); }} aria-pressed={flavor===i} aria-label={name+' 소'}>
          <img src={ingredient(i)} alt="" draggable={false}/><span>{name}</span>{run.menu === i && <b>인기</b>}
        </button>)}</div>
    </div>}/>
}
