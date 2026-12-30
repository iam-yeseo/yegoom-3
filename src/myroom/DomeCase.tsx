import { useState, type ReactNode } from 'react';
import { DOLLS, dollImage, dollName, gradeOf } from '../../shared/dolls';
import { forDome } from '../../shared/myroom';
import { COMPACT, GradeChip, useMedia } from '../claw/Grade';
import { art, spriteSrc } from './art';
import { placedText, placeInDome, placeNames, spare, type Counts, type Display, type Doll } from './dolls';
import { NOT_LOADED } from './DollDisplay';
import { Dome } from './Scene';
import { Ask, Waiting, Window } from './Window';
import { object, subject, topic } from './words';
import './dolls.css';

const CASE = '유리 진열대';
/** The glass case by itself, large, with what is in it. */
export const CasePicture = ({ doll, small = false }: { doll: Doll; small?: boolean }) =>
  <span className="mr-case" data-holds={!!doll} data-small={small || undefined} aria-hidden="true"><span className="mr-dome"><Dome doll={doll} sharp/></span></span>;
const Furniture = ({ id }: { id: 'shelf' | 'dome' }) => <img src={spriteSrc(art(id), true)} alt="" draggable={false}/>;
/** A doll with its grade, as everybody can see them. */
export const DollTitle = ({ doll }: { doll: number }) => {
  const grade = gradeOf(doll);
  return <div className="mr-doll-title">{grade && <GradeChip grade={grade}/>}<strong>{dollName(doll)}</strong></div>;
};

interface Records { counts: Counts | null; failed: boolean; again: () => void }

/** 유리 진열대: what is in it, or what could be. */
export function DomeCase({ counts, failed, again, display, brought, done, onMove, close, book, play }: Records & {
  display: Display;
  /** The doll that somebody has come here with. */
  brought: number | null;
  done: (display: Display, text: string) => void;
  /** All of this doll stand in the cabinet: one would have to come from there. */
  onMove: (doll: number) => void;
  close: () => void;
  book?: () => void; play: () => void;
}) {
  const legends = counts ? DOLLS.filter(({ id }) => forDome(id) && counts[id]).map(({ id }) => id) : [];
  const [picked, setPicked] = useState<number | null>(brought);
  // Alone or not: the first one that is not on show anywhere yet is what most will want.
  const doll = picked && legends.includes(picked) ? picked : legends.find(id => counts && spare(display, id, counts)) ?? legends[0] ?? null;
  if (!counts) return <Window title={CASE} close={close} kind="mr-dome-window" footer={failed && <button type="button" className="mr-button" onClick={again}>다시 불러오기</button>}>
    {failed ? NOT_LOADED : <Waiting>인형을 불러오는 중…</Waiting>}</Window>;
  if (display.dome && (!brought || brought === display.dome)) {
    const inside = display.dome, all = counts[inside] ?? 1, others = display.dolls.filter(other => other === inside).length;
    return <Window title={CASE} close={close} kind="mr-dome-window" footer={<div className="mr-pair">
      <button type="button" className="mr-button quiet" onClick={() => done(placeInDome(display, null, counts), '전시를 해제했어요. 다시 놓을 수 있어요.')}>전시 해제</button>
      <button type="button" className="mr-button" onClick={close}>확인</button></div>}>
      <CasePicture doll={inside}/>
      <DollTitle doll={inside}/>
      <p className="mr-aside">구경하는 사람에게는 그림과 이름, 등급만 보여요.{all > 1 && <><br/>진열대 한 곳당 1개예요. {others ? `다른 ${others}개는 진열장에 있어요.` : `${all - 1}개 남았어요.`}</>}</p>
    </Window>;
  }
  if (!doll) return <Window title={CASE} close={close} kind="mr-dome-window" footer={<div className="mr-pair">
    {book && <button type="button" className="mr-button lilac" onClick={book}>도감 보기</button>}
    <button type="button" className="mr-button" onClick={play}>인형 뽑으러 가기</button></div>}>
    <CasePicture doll={null}/>
    <div className="mr-doll-title"><strong>아직 전설 인형이 없어요</strong></div>
    <p className="mr-aside">빈 진열대도 방에 놓아둘 수 있어요.<br/>전설을 만나면 여기에 넣어 주세요.</p>
  </Window>;
  const next = placeInDome(display, doll, counts), all = counts[doll]!;
  return <Window title={CASE} close={close} kind="mr-dome-window" footer={
    <button type="button" className="mr-button" onClick={() => spare(display, doll, counts) ? done(next, placedText(next, doll, counts, 'dome')) : onMove(doll)}>전시하기</button>}>
    <CasePicture doll={display.dome ?? null}/>
    <h3>어떤 전설 인형을 넣을까요?</h3>
    <ul className="mr-legends" aria-label="뽑은 전설 인형">
      {legends.map(id => {
        const left = spare(display, id, counts);
        return <li key={id}><button type="button" data-doll={id} aria-pressed={doll === id} onClick={() => setPicked(id)}>
          <img src={dollImage(id)} alt="" draggable={false}/><strong>{dollName(id)}</strong><span>{left ? `남은 ${left.toLocaleString('ko-KR')}개` : '진열장에 있음'}</span></button></li>;
      })}
    </ul>
    {(display.dome || all > 1) && <p className="mr-aside">{display.dome ? `${topic(dollName(display.dome))} 빠지고 다시 놓을 수 있게 돼요.` : '진열대 한 곳당 1개만 넣을 수 있어요.'}</p>}
  </Window>;
}

/** How the player stands with the glass case: free in the trial or bought (`mine`), what it costs, that it is
 * not on sale (null), or that nobody could be asked yet (undefined). */
export type CaseSale = 'mine' | number | null | undefined;
export const priced = (gold: number) => `${gold.toLocaleString('ko-KR')}G`;

/** 어디에 전시할까요? Asked about a legendary doll, which can stand in either. */
export function Where({ counts, failed, again, doll, display, stored, sale, onCase, onShelf, close }: Records & {
  doll: number; display: Display;
  /** Which of the two wait in the cabinet for furniture. */
  stored: { shelf: boolean; dome: boolean };
  sale: CaseSale; onCase: () => void; onShelf: () => void; close: () => void;
}) {
  const compact = useMedia(COMPACT), name = dollName(doll);
  if (!counts) return <Window title="어디에 전시할까요?" close={close} kind="mr-where"
    footer={<button type="button" className={failed ? 'mr-button' : 'mr-button quiet'} onClick={failed ? again : close}>{failed ? '다시 불러오기' : '나중에 할게요'}</button>}>
    {failed ? NOT_LOADED : <Waiting>인형을 불러오는 중…</Waiting>}</Window>;
  const left = spare(display, doll, counts), free = display.dolls.indexOf(null), empty = display.dolls.filter(other => !other).length;
  const sold = sale === 'mine';
  const about = {
    dome: sale === undefined ? '살 수 있는지 확인하고 있어요.' : sale === null ? '아직 살 수 없어요. 그동안 인형 진열장에 놓아 주세요.'
      : !sold ? compact ? `${priced(sale)}에 살 수 있어요.` : `${priced(sale)}에 살 수 있어요. 전설 인형 하나를 크게 보여 주는 진열대예요.`
      : display.dome === doll ? '지금 여기에 전시하고 있어요.'
      : display.dome ? `지금은 ${subject(dollName(display.dome))} 들어 있어요.`
      : compact ? '전설 하나만 크게 보여 줘요.' : stored.dome ? '가구함에 있어요. 방에 놓으면 이 인형 하나만 크게 보여 줄 수 있어요.' : '비어 있어요. 이 인형 하나만 크게 보여 줄 수 있어요.',
    shelf: display.dolls.includes(doll) && !left ? stored.shelf ? '가구함에 있어요. 이 인형도 그 안에 있어요.' : '지금 여기에 전시하고 있어요.'
      : stored.shelf ? compact ? '가구함에 있어요.' : '가구함에 있어요. 꺼내 놓으면 모든 등급을 놓을 수 있어요.'
      : free < 0 ? compact ? '자리를 바꿔서 놓아요.' : '여섯 자리가 모두 찼어요. 바꿀 자리를 고를 수 있어요.'
      : compact ? `빈자리가 ${['', '한', '두', '세', '네', '다섯', '여섯'][empty]} 칸 있어요.` : `${placeNames[free]} 자리가 비어 있어요. 모든 등급을 놓을 수 있어요.`,
  };
  return <Window title="어디에 전시할까요?" close={close} kind="mr-where" footer={<button type="button" className="mr-button quiet" onClick={close}>나중에 할게요</button>}>
    <div className="mr-brought">
      <span className="mr-gold-tile"><img src={dollImage(doll)} alt="" draggable={false}/></span>
      <div><strong>{name}</strong><p><GradeChip grade={gradeOf(doll)!}/>{left ? `${compact ? '남은' : '전시할 수 있어요'} ${left.toLocaleString('ko-KR')}개` : '모두 전시하고 있어요'}</p></div>
    </div>
    {counts[doll]! > 1 && <p className="mr-aside">진열대 한 곳당 1개까지 전시할 수 있어요.</p>}
    <div className="mr-options">
      <button type="button" disabled={sale === null || sale === undefined} onClick={onCase}>
        <span className="mr-gold-tile"><Furniture id="dome"/></span>
        <span><strong>{CASE}{!compact && <i>{sale === null ? '판매 준비 중' : '전설 전용'}</i>}{compact && sale === null && <i>준비 중</i>}</strong><small>{about.dome}</small></span></button>
      <button type="button" onClick={onShelf}>
        <span className="mr-gold-tile"><Furniture id="shelf"/></span>
        <span><strong>인형 진열장</strong><small>{about.shelf}</small></span></button>
    </div>
  </Window>;
}

/** The only one of a doll stands in the cabinet, and is wanted in the glass case. */
export function MoveOver({ doll, counts, onKeep, onMove }: { doll: number; counts: Counts; onKeep: () => void; onMove: () => void }) {
  return <Ask title="유리 진열대로 옮길까요?" kind="mr-told" back="그대로 두기" go="옮기기" onBack={onKeep} onGo={onMove}
    art={<span className="mr-case mr-case-move" aria-hidden="true"><Furniture id="shelf"/>
      <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M2 7h15M12 2l5 5-5 5"/></svg>
      <span className="mr-dome"><Dome doll={doll} sharp/></span></span>}>
    진열장에 있는 인형을 유리 진열대로 옮길까요?<br/>{(counts[doll] ?? 1) > 1 ? '남은 인형이 없어서' : '인형은 1개라서'} 진열장 자리는 비게 돼요.</Ask>;
}
/** The doll cabinet waits in the cabinet for furniture. */
export const ShelfAway = ({ dolls, onBack, onOpen }: { dolls: number; onBack: () => void; onOpen: () => void }) =>
  <Ask title="진열장이 가구함에 있어요" kind="mr-told" back="취소" go="가구함 열기" onBack={onBack} onGo={onOpen}
    art={<span className="mr-case mr-case-shelf" aria-hidden="true"><Furniture id="shelf"/></span>}>
    {dolls ? <>꺼내 놓으면 진열한 인형 {dolls}개도 돌아와요.<br/>가구함에 있어도 전시 중으로 세요.</> : <>꺼내 놓으면 이 인형을 놓을 수 있어요.</>}</Ask>;

/** The glass case in the cabinet for furniture, with a doll in it. */
export const CaseAway = ({ doll, onRelease, onTakeOut, close }: { doll: number; onRelease: () => void; onTakeOut: () => void; close: () => void }) =>
  <Window title={CASE} close={close} kind="mr-dome-window" footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={onRelease}>전시 해제</button>
    <button type="button" className="mr-button" onClick={onTakeOut}>다시 꺼내기</button></div>}>
    <p className="mr-inside"><span>보관 중</span>{subject(dollName(doll))} 들어 있어요</p>
    <CasePicture doll={doll} small/>
    <p className="mr-aside mr-left">가구함에 있어도 전시 중으로 세요. 다른 곳에 놓으려면 먼저 전시를 해제해 주세요.</p>
  </Window>;

export type Bought = 'bought' | 'had' | 'short' | 'unsure' | 'no' | { message: string };
/** 유리 진열대를 살까요? From the question to what became of it. */
export function DomeShop({ gold, price, brought, order, check, busy, onBack, onLater, onPlace, onCabinet, onShelf }: {
  /** What the player has, and what it costs. */
  gold: number; price: number;
  brought: number | null;
  /** Buys it. However often it is pressed it is bought once. */
  order: () => Promise<Bought>;
  /** Only asks what became of it. */
  check: () => Promise<Bought>;
  busy: (busy: boolean) => void;
  onBack: () => void; onLater: () => void; onPlace: () => void; onCabinet: () => void;
  /** Where a doll that was brought can stand in the meantime. */
  onShelf?: () => void;
}) {
  const [step, setStep] = useState<'offer' | 'short' | 'buying' | 'asking' | 'bought' | 'had' | 'unsure'>(gold < price ? 'short' : 'offer');
  const compact = useMedia(COMPACT);
  // What it was about when it was ordered: afterwards the gold is less already.
  const [had, setHad] = useState(gold), [trouble, setTrouble] = useState('');
  async function run(going: 'buying' | 'asking', job: () => Promise<Bought>) {
    if (going === 'buying') setHad(gold);
    setTrouble(''); setStep(going); busy(true);
    const became = await job();
    busy(false);
    if (typeof became === 'object') { setTrouble(became.message); setStep('offer'); }
    else if (became === 'no') { setTrouble('아직 사지 않았어요. 골드도 그대로 있어요.'); setStep('offer'); }
    else setStep(became);
  }
  const name = brought && dollName(brought), have = step === 'buying' ? had : gold;
  const sums = (last: string, value: number, short = false) => <dl className="mr-bill">
    <div><dt>가격</dt><dd>{priced(price)}</dd></div><div><dt>내 골드</dt><dd>{priced(have)}</dd></div><div data-short={short}><dt>{last}</dt><dd>{priced(value)}</dd></div></dl>;
  const picture = <CasePicture doll={null} small/>;
  if (step === 'offer' || step === 'buying') return <Ask title="유리 진열대를 살까요?" kind="mr-told mr-shop" back={step === 'offer' ? '취소' : undefined} go={step === 'offer' ? '구매하기' : '사는 중…'} busy={step === 'buying'}
    onBack={onBack} onGo={() => void run('buying', order)} art={<>{picture}{sums('사고 나면', have - price)}</>}
    more={trouble && <p className="mr-trouble" role="alert">{trouble}</p>}>
    {step === 'buying' ? '사는 중이에요. 여러 번 눌러도 한 번만 사요.' : `한 계정에 하나만 살 수 있어요. 사면 가구함에 들어가${compact ? '' : '고 계속 쓸 수 있어'}요.`}</Ask>;
  if (step === 'short') return <Ask title="골드가 조금 모자라요" kind="mr-told mr-shop" back={onShelf && '닫기'} go={onShelf ? '진열장에 놓기' : '닫기'} onBack={onLater} onGo={onShelf ?? onLater}
    art={<>{picture}{sums('더 필요해요', Math.max(0, price - have), true)}</>}>{name ? `${topic(name)} 그대로 있어요. 먼저 인형 진열장에 놓아 둘 수 있어요.` : '골드를 모은 뒤에 다시 와 주세요.'}</Ask>;
  if (step === 'bought') return <Ask title="유리 진열대를 샀어요!" kind="mr-told mr-shop" back="나중에" go="방에 놓기" onBack={onLater} onGo={onPlace} art={picture}>
    가구함에 넣어 두었어요. {name ? `지금 방에 놓고 ${object(name)} 전시해 볼까요?` : '지금 방에 놓아 볼까요?'}</Ask>;
  if (step === 'had') return <Ask title="이미 가지고 있어요" kind="mr-told mr-shop" back="닫기" go="가구함 열기" onBack={onLater} onGo={onCabinet} art={picture}>
    다른 기기에서 먼저 샀어요. 골드는 한 번만 나갔고, 진열대는 가구함에 있어요.</Ask>;
  return <Ask title="샀는지 확인하지 못했어요" kind="mr-told mr-shop" back="나중에" go={step === 'asking' ? '확인하는 중…' : '결과 확인'} busy={step === 'asking'} onBack={onLater} onGo={() => void run('asking', check)}>
    연결이 끊겨서 결과를 받지 못했어요. 골드는 두 번 나가지 않으니 결과를 다시 확인해 주세요.</Ask>;
}
