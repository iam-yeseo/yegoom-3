import { useRef, useState } from 'react';
import { DOLL_GRADES, type DollGrade } from '../../shared/balance';
import { DOLLS, dollImage, dollName, GRADED, gradeOf, GRADES } from '../../shared/dolls';
import { Stars } from '../claw/Grade';
import { onShow, placedText, placeDoll, placeNames, spare, tidy, type Counts, type Display } from './dolls';
import { Icon } from './Icons';
import { isTrouble, KeptNote, type Kept } from './Kept';
import { Message, Waiting, Window } from './Window';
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

function Shelf({ counts, display, show, kept, retry, brought, done, play, example, onExample, close }: ShelfProps & {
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

  function put(doll: number | null) {
    const next = placeDoll(display, place, doll, counts);
    if (brought && doll) { done(next, placedText(next, doll, counts, 'shelf')); return; }
    setChose(true);
    setLost(!show(next));
    if (!doll) return;
    setPicked(null);
    const free = next.dolls.indexOf(null), at = free < 0 ? place : free;
    setPlace(at);
    places.current?.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }
  return <Window title="인형 진열장" close={close} kind="mr-dolls" side={example && <span className="mr-example">예시 기록</span>}
    footer={<>
      {onExample && example && <button type="button" className="mr-text-button wide" onClick={() => onExample(false)}>내 기록 보기</button>}
      <div className={brought ? undefined : 'mr-pair'}>
        {!brought && <button type="button" className="mr-button lilac" onClick={play}>인형 뽑으러 가기</button>}
        <button type="button" className="mr-button" disabled={!picked || here === picked || locked} onClick={() => put(picked)}>
          {picked && here === picked ? '여기에 있어요' : picked && !left && elsewhere ? '여기로 옮기기' : '여기에 놓기'}</button>
      </div>
    </>}>
    <ol className="mr-places" aria-label="진열장 여섯 자리" ref={places}>
      {display.dolls.map((doll, i) => <li key={i}>
        <button type="button" aria-pressed={place === i} aria-label={`${placeNames[i]} 자리, ${doll ? dollName(doll) : '비어 있음'}`} onClick={() => setPlace(i)}>
          {doll ? <img src={dollImage(doll)} alt="" draggable={false}/> : <Icon name="plus" size={20}/>}
        </button>
      </li>)}
    </ol>
    {locked && <p className="mr-taken" role="status">{dollName(picked!)} {counts[picked!]}개는 유리 진열대에 있어요. 그 전시를 해제하면 여기에 놓을 수 있어요.</p>}
    {/* Dolls that took their places by themselves are nothing to report, unless they were not kept. */}
    {kept && (chose || isTrouble(kept)) && <KeptNote kept={kept} words={words} retry={retry}/>}
    <div className="mr-place-now">
      <p aria-live="polite">{!here && !picked ? '자리를 고르고 인형을 눌러 주세요.' : `${placeNames[place]} 자리예요.`}</p>
      {here && <button type="button" className="mr-text-button" onClick={() => put(null)}>비우기</button>}
    </div>
    {lost && !example && <p className="mr-aside" role="status">저장 공간이 부족해 바꾼 자리는 이 화면에서만 보여요.</p>}
    {GRADED && <div className="mr-grades" role="group" aria-label="등급으로 골라 보기">
      {([null, ...GRADES] as const).map(each => <button type="button" key={each ?? 0} aria-pressed={grade === each} onClick={() => setGrade(each)}>{each ? DOLL_GRADES[each].name : '전체'}</button>)}
    </div>}
    <DollCards counts={counts} display={display} picked={picked} grade={grade} onPick={setPicked}/>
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
