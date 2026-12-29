import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { DOLL_GRADES, type DollGrade } from '../../shared/balance';
import { DOLLS, dollImage, dollName, GRADED, gradeOf, GRADES } from '../../shared/dolls';
import { Stars } from '../claw/Grade';
import { bare, displaced, onShow, placedText, placeDoll, placeNames, spare, tidy, type Counts, type Display } from './dolls';
import { Icon } from './Icons';
import { isTrouble, KeptNote, type Kept } from './Kept';
import { Ask, Message, Waiting, Window } from './Window';
import { and, object, subject, topic } from './words';
import './dolls.css';

const words = { saving: '고른 인형을 저장하고 있어요.', kept: '저장했어요. 방문한 사람도 이 진열장을 봐요.',
  here: '아직 저장하지 못했어요. 창을 닫아도 다시 시도해요.', nowhere: '아직 저장하지 못했어요. 창을 닫거나 새로고침하면 고른 인형이 사라질 수 있어요.' };
export const NOT_LOADED = <Message alert title="인형을 불러오지 못했어요">모은 인형은 그대로 있어요.<br/>다시 불러와 주세요.</Message>;

interface ShelfProps {
  display: Display;
  /** What now stands in the cabinet in the room. Answers whether that could be kept. */
  show: (display: Display) => boolean;
  /** Whether the account of a signed-in player has it. null in the preview as well. */
  kept: Kept | null;
  retry: () => void;
  /** What the account had last, for as long as it does not have what is on show here (null: nothing was chosen there yet). The preview has none. */
  last?: () => Display | null;
  /** Goes back to that. */
  takeBack: (display: Display) => void;
  /** Leaves the question that is asked in here, and not the window with it. */
  question: MutableRefObject<(() => void) | null>;
  /** The doll that somebody has come here with, to put it on show. */
  brought: number | null;
  /** It stands in its place, and there is nothing more to do here. */
  done: (display: Display, text: string) => void;
  play: () => void;
}
export function DollDisplay({ counts, failed, again, example, onExample, close, ...rest }: ShelfProps & {
  counts: Counts | null; failed: boolean; again: () => void;
  /** The preview's sample dolls are on show, in places of their own. */
  example: boolean;
  /** Only the preview has any. */
  onExample?: (example: boolean) => void;
  close: () => void;
}) {
  const { play } = rest;
  if (counts && DOLLS.some(({ id }) => counts[id])) return <Shelf key={String(example)} counts={counts} example={example} onExample={onExample} close={close} {...rest}/>;
  return <Window title="인형 진열장" close={close} kind="mr-dolls"
    footer={counts ? <>
      {onExample && <button type="button" className="mr-text-button wide" onClick={() => onExample(!example)}>{example ? '내 기록 보기' : '예시 보기'}</button>}
      <button type="button" className="mr-button" onClick={play}>인형 뽑으러 가기</button>
    </> : failed && <button type="button" className="mr-button" onClick={again}>다시 불러오기</button>}>
    {counts ? <Message title="아직 뽑은 인형이 없어요">뽑은 인형은 진열장에 바로 놓여요.</Message> : failed ? NOT_LOADED : <Waiting>인형을 불러오는 중…</Waiting>}
  </Window>;
}

const Arrow = () => <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M2 7h15M12 2l5 5-5 5"/></svg>;
const Spot = ({ doll }: { doll: number | null }) => <span className="mr-spot" data-free={!doll}>{doll ? <img src={dollImage(doll)} alt="" draggable={false}/> : <Icon name="plus" size={20}/>}</span>;
const same = (a: Display, b: Display) => JSON.stringify(a) === JSON.stringify(b);

function Shelf({ counts, display, show, kept, retry, last, takeBack, question, brought, done, play, example, onExample, close }: ShelfProps & {
  counts: Counts; example: boolean; onExample?: (example: boolean) => void; close: () => void;
}) {
  // Dolls caught since the last visit take their places in this very moment. The first one that is free after that.
  const [place, setPlace] = useState(() => {
    const now = tidy(display, counts), had = brought ? now.dolls.indexOf(brought) : -1;
    return had >= 0 && !spare(now, brought!, counts) ? had : Math.max(0, now.dolls.indexOf(null));
  });
  const [picked, setPicked] = useState(brought);
  const [grade, setGrade] = useState<DollGrade | null>(brought && GRADED ? gradeOf(brought) : null);
  const [lost, setLost] = useState(false), [chose, setChose] = useState(false), places = useRef<HTMLOListElement>(null);
  const here = display.dolls[place] ?? null, left = picked ? spare(display, picked, counts) : 0;
  const elsewhere = !!picked && display.dolls.includes(picked), locked = !!picked && here !== picked && !left && !elsewhere;
  // What the player has just taken out, until something else changes.
  const [emptied, setEmptied] = useState<{ doll: number; place: number; before: Display; after: Display } | null>(null);
  const undone = !!emptied && emptied.place === place && same(display, emptied.after) ? emptied : null;
  const [reverted, setReverted] = useState(false);
  const back = isTrouble(kept) && last ? tidy(last() ?? bare, counts) : null, revert = !!back && !same(back, display);
  // A confirmation only applies to the arrangement that the player saw. Another device can change it while the question is open.
  const [asked, setAsked] = useState<Display | null>(null), focused = useRef<number | null>(null);
  const moved = asked && picked && same(asked, display) ? displaced(display, place, picked, counts) : null;
  useEffect(() => {
    question.current = moved ? () => setAsked(null) : null;
    if (asked && !moved) setAsked(null);
    return () => { question.current = null; };
  });
  // Out of the question the keyboard is at the place that it was about, or at the next one that is free.
  useEffect(() => {
    if (moved || focused.current === null) return;
    places.current?.querySelectorAll('button')[focused.current]?.focus({ preventScroll: true });
    focused.current = null;
  });

  function put(doll: number | null) {
    const next = placeDoll(display, place, doll, counts);
    setAsked(null); setReverted(false);
    if (brought && doll) { done(next, placedText(next, doll, counts, 'shelf')); return; }
    setChose(true);
    setLost(!show(next));
    setEmptied(!doll && here ? { doll: here, place, before: display, after: next } : null);
    if (!doll) return;
    setPicked(null);
    const free = next.dolls.indexOf(null), at = free < 0 ? place : free;
    setPlace(at);
    focused.current = at;
  }
  function restore(before: Display) { setEmptied(null); setReverted(true); setLost(!show(before)); }
  function ask() {
    if (displaced(display, place, picked!, counts)) { focused.current = place; setAsked(display); } else put(picked);
  }
  function filter(next: DollGrade | null) {
    setGrade(next);
    // What cannot be seen any more is not chosen any more either.
    if (picked && next && gradeOf(picked) !== next) setPicked(null);
  }
  if (moved && picked) {
    const { out, from } = moved, name = dollName(picked);
    return <Ask key="ask" title={from === null ? '이 자리의 인형을 바꿀까요?' : out ? '두 인형의 자리를 바꿀까요?' : '이 자리로 옮길까요?'} kind="mr-told"
      back="그대로 두기" go={out ? '바꾸기' : '옮기기'} onBack={() => setAsked(null)} onGo={() => put(picked)}
      art={<span className="mr-case mr-case-spots" aria-hidden="true"><Spot doll={from === null ? out : picked}/><Arrow/><Spot doll={from === null ? picked : out}/></span>}>
      {from === null ? <>{subject(dollName(out!))} 빠지고 {subject(name)} 들어가요.<br/>빠진 인형은 다시 놓을 수 있어요.</>
        : <>{topic(name)} 남은 인형이 없어요.<br/>{out ? `${placeNames[place]}의 ${and(dollName(out))} 자리를 바꿔요.` : `옮기면 ${placeNames[from]} 자리는 비게 돼요.`}</>}</Ask>;
  }
  return <Window title="인형 진열장" close={close} kind="mr-dolls" side={example && <span className="mr-example">예시 기록</span>}
    footer={<>
      {onExample && example && <button type="button" className="mr-text-button wide" onClick={() => onExample(false)}>내 기록 보기</button>}
      <div className={brought ? undefined : 'mr-pair'}>
        {!brought && <button type="button" className="mr-button lilac" onClick={play}>인형 뽑으러 가기</button>}
        <button type="button" className="mr-button" disabled={!picked || here === picked || locked} onClick={ask}>
          {picked && here === picked ? '여기에 있어요' : picked && !left && elsewhere ? '여기로 옮기기' : '여기에 놓기'}</button>
      </div>
    </>}>
    <ol className="mr-places" aria-label="진열장 여섯 자리" ref={places}>
      {display.dolls.map((doll, i) => <li key={i}>
        <button type="button" aria-pressed={place === i} aria-label={`${placeNames[i]} 자리, ${doll ? dollName(doll) : '비어 있음'}`} onClick={() => { setPlace(i); setReverted(false); }}>
          {doll ? <img src={dollImage(doll)} alt="" draggable={false}/> : <Icon name="plus" size={20}/>}
        </button>
      </li>)}
    </ol>
    {locked && <p className="mr-taken" role="status">{dollName(picked!)} {counts[picked!]}개는 유리 진열대에 있어요. 그 전시를 해제하면 여기에 놓을 수 있어요.</p>}
    {/* Dolls that took their places by themselves are nothing to report, unless they were not kept. */}
    {kept && (chose || isTrouble(kept)) && <KeptNote kept={kept} words={words} retry={retry}
      undo={revert ? () => { setEmptied(null); setPicked(null); setReverted(true); takeBack(back); } : undefined}/>}
    <div className="mr-place-now">
      <p aria-live="polite">{undone ? `${object(dollName(undone.doll))} 뺐어요.` : reverted ? '전 자리로 되돌렸어요.' : !here && !picked ? '자리를 고르고 인형을 눌러 주세요.' : `${placeNames[place]} 자리예요.`}</p>
      {here ? <button type="button" className="mr-text-button" onClick={() => put(null)}>비우기</button>
        : undone && !revert && <button type="button" className="mr-text-button" onClick={() => restore(undone.before)}>되돌리기</button>}
    </div>
    {lost && !example && <p className="mr-aside" role="status">저장 공간이 부족해 바꾼 자리는 이 화면에서만 보여요.</p>}
    {GRADED && <div className="mr-grades" role="group" aria-label="등급으로 골라 보기">
      {([null, ...GRADES] as const).map(each => <button type="button" key={each ?? 0} aria-pressed={grade === each} onClick={() => filter(each)}>{each ? DOLL_GRADES[each].name : '전체'}</button>)}
    </div>}
    <DollCards counts={counts} display={display} picked={picked} grade={grade} onPick={doll => { setPicked(doll); setReverted(false); }}/>
    <p className="mr-aside mr-counting">{picked && !left && elsewhere && here !== picked ? '남은 인형이 없어서 다른 자리와 바꿔요.'
      : picked && counts[picked]! > 1 ? '한 칸에 1개씩, 남은 수만큼 놓을 수 있어요.' : '뽑은 수에서 전시 중인 수를 뺀 만큼 놓을 수 있어요.'}</p>
  </Window>;
}

/** The dolls that the player has, and how many of each are not on show yet. */
export function DollCards({ counts, display, picked, grade, onPick }: {
  counts: Counts; display: Display; picked: number | null; grade: DollGrade | null; onPick: (doll: number) => void;
}) {
  const dolls = DOLLS.filter(doll => counts[doll.id] && (!grade || doll.grade === grade));
  if (!dolls.length) return <p className="mr-none-yet">아직 뽑은 {grade && DOLL_GRADES[grade].name} 인형이 없어요.</p>;
  return <ul className="mr-doll-grid" aria-label="뽑은 인형">
    {dolls.map(({ id, grade }) => {
      const all = counts[id]!, left = spare(display, id, counts), number = (n: number) => n.toLocaleString('ko-KR');
      return <li key={id}><button type="button" data-doll={id} data-grade={grade ?? undefined} data-placed={onShow(display, id) > 0} aria-pressed={picked === id}
        aria-label={`${dollName(id)}${grade ? `, ${DOLL_GRADES[grade].name}` : ''}, ${number(all)}개 중 ${left ? `남은 ${number(left)}개` : '모두 전시'}`} onClick={() => onPick(id)}>
        <img src={dollImage(id)} alt="" draggable={false} decoding="async"/>
        {grade && <Stars grade={grade} size={9}/>}
        <span aria-hidden="true">{left ? `남은 ${number(left)}개` : '모두 전시'}</span>
      </button></li>;
    })}
  </ul>;
}
