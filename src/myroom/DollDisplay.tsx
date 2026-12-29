import { useEffect, useState } from 'react';
import { DOLL_TYPES } from '../../shared/claw-physics';
import type { ClawCollection } from '../../shared/types';
import { api } from '../api';
import { dollImage } from '../../shared/dolls';
import { placeDoll, placeNames, tidy, type Display } from './dolls';
import { Icon } from './Icons';
import { isTrouble, KeptNote, type Kept } from './Kept';
import { Message, Waiting, Window } from './Window';

export type CollectionSource = { kind: 'account'; userId: string } | ({ kind: 'preview' } & ClawCollection);

const examples: ClawCollection['counts'] = { 1: 4, 2: 2, 3: 8, 5: 1, 6: 3, 7: 6, 9: 1, 10: 4, 11: 2, 13: 3, 14: 5, 15: 1 };
const types = Array.from({ length: DOLL_TYPES }, (_, index) => index + 1);
const number = (n: number) => n.toLocaleString('ko-KR');
const two = (n: number) => String(n).padStart(2, '0');

const words = { saving: '고른 인형을 저장하고 있어요.', kept: '저장했어요. 방문한 사람도 이 진열장을 봐요.',
  here: '아직 저장하지 못했어요. 창을 닫아도 다시 시도해요.', nowhere: '아직 저장하지 못했어요. 창을 닫거나 새로고침하면 고른 인형이 사라질 수 있어요.' };

export function DollDisplay({ source, display, show, kept, retry, example, onExample, close, play }: {
  source: CollectionSource;
  display: Display;
  /** What now stands in the cabinet in the room. Answers whether that could be kept. */
  show: (display: Display) => boolean;
  /** Whether the account of a signed-in player has it. */
  kept: Kept | null;
  retry: () => void;
  /** The preview's sample dolls are on show, in places of their own. */
  example: boolean;
  onExample: (example: boolean) => void;
  close: () => void;
  play: () => void;
}) {
  const [remote, setRemote] = useState<ClawCollection | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [place, setPlace] = useState(0);
  const [lost, setLost] = useState(false), [chose, setChose] = useState(false);
  const owner = source.kind === 'account' ? source.userId : null;
  // Only read private records after arrival. Never fall back to sample data
  // on a network failure, or let an old response update a reopened cabinet.
  useEffect(() => {
    if (owner === null) return;
    let active = true;
    setRemote(null);
    api.clawCollection(owner).then(result => {
      if (active) setRemote(result?.counts ? result : 'error');
    }, () => { if (active) setRemote('error'); });
    return () => { active = false; };
  }, [owner, attempt]);

  const counts = source.kind === 'account' ? remote && remote !== 'error' ? remote.counts : null : example ? examples : source.counts;
  const owned = types.filter(type => (counts?.[type] ?? 0) > 0);
  const total = counts ? owned.reduce((sum, type) => sum + counts[type]!, 0) : 0;
  // Dolls caught since the last visit take their places before anything is chosen.
  useEffect(() => { if (counts) show(tidy(display, counts)); }, [!!counts, example]);

  function choose(doll: number | null) {
    if (!counts) return;
    setChose(true);
    setLost(!show(placeDoll(display, place, doll, counts)));
  }

  return <Window title="인형 진열장" close={close} kind="mr-dolls" side={example && <span className="mr-example">예시 기록</span>}
    footer={counts ? <>
      {source.kind === 'preview' && (example || !total) && <button type="button" className="mr-text-button wide" onClick={() => onExample(!example)}>
        {example ? '내 기록 보기' : '예시 보기'}</button>}
      <button type="button" className="mr-button" onClick={play}>인형 뽑으러 가기</button>
    </> : remote === 'error' && <button type="button" className="mr-button" onClick={() => setAttempt(n => n + 1)}>다시 불러오기</button>}>
    {counts ? <>
      {!!total && <>
        <ol className="mr-places" aria-label="진열장 여섯 자리">
          {display.dolls.map((doll, i) => <li key={i}>
            <button type="button" aria-pressed={place === i} aria-label={`${placeNames[i]} 자리, ${doll ? doll + '번 인형' : '비어 있음'}`} onClick={() => setPlace(i)}>
              {doll ? <img src={dollImage(doll)} alt="" draggable={false}/> : <Icon name="plus" size={20}/>}
            </button>
          </li>)}
        </ol>
        {/* Dolls that took their places by themselves are nothing to report, unless they were not kept. */}
        {owner !== null && kept && (chose || isTrouble(kept)) && <KeptNote kept={kept} words={words} retry={retry}/>}
        <div className="mr-place-now">
          <p aria-live="polite">{display.dolls[place] ? `${placeNames[place]} 자리예요.` : '인형을 눌러 빈 자리에 놓아요.'}</p>
          <button type="button" className="mr-text-button" disabled={!display.dolls[place]} onClick={() => choose(null)}>비우기</button>
        </div>
        {lost && !example && <p className="mr-aside" role="status">저장 공간이 부족해 바꾼 자리는 이 화면에서만 보여요.</p>}
      </>}
      <p className="mr-summary">
        <span>모은 인형 <b>{owned.length} / {DOLL_TYPES}종</b></span><strong>모두 {number(total)}개</strong>
      </p>
      {!total && <p className="mr-aside">뽑은 인형은 진열장에 바로 놓여요.</p>}
      <ol className="mr-doll-grid" aria-label="인형별 개수">
        {types.map(type => {
          const count = counts[type] ?? 0, placed = display.dolls.includes(type);
          const inside = <>
            <img src={dollImage(type)} alt="" draggable={false} decoding="async"/>
            <span aria-hidden="true"><b>{two(type)}</b> · {count ? number(count) + '개' : '아직'}</span>
          </>;
          const label = `${type}번 인형 ${count ? number(count) + '개' : '아직 없음'}`;
          return <li key={type} data-doll={type} data-collected={count > 0} data-placed={placed} aria-label={count ? undefined : label}>
            {count ? <button type="button" aria-label={`${label}${placed ? ', 진열 중' : ''}. ${placeNames[place]} 자리에 놓기`} onClick={() => choose(type)}>{inside}</button> : inside}
          </li>;
        })}
      </ol>
    </> : remote === 'error' ? <Message alert title="인형을 불러오지 못했어요">모은 인형은 그대로 있어요.<br/>다시 불러와 주세요.</Message>
      : <Waiting>인형을 불러오는 중…</Waiting>}
  </Window>;
}
