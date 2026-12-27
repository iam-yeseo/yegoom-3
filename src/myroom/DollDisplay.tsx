import { useEffect, useState } from 'react';
import { DOLL_TYPES } from '../../shared/claw-physics';
import type { ClawCollection } from '../../shared/types';
import { api } from '../api';
import { dollSrc } from '../claw/render';
import { Message, Waiting, Window } from './Window';

export type CollectionSource = { kind: 'account'; userId: string } | ({ kind: 'preview' } & ClawCollection);

const examples: ClawCollection['counts'] = { 1: 4, 2: 2, 3: 8, 5: 1, 6: 3, 7: 6, 9: 1, 10: 4, 11: 2, 13: 3, 14: 5, 15: 1 };
const types = Array.from({ length: DOLL_TYPES }, (_, index) => index + 1);
const number = (n: number) => n.toLocaleString('ko-KR');
const two = (n: number) => String(n).padStart(2, '0');

export function DollDisplay({ source, close, play, seen }: {
  source: CollectionSource;
  close: () => void;
  play: () => void;
  /** Whether there was a doll to see, so that the cabinet in the room looks the same. */
  seen: (any: boolean) => void;
}) {
  const [example, setExample] = useState(false);
  const [remote, setRemote] = useState<ClawCollection | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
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
  useEffect(() => { if (counts && !example) seen(total > 0); }, [!!counts, example, total]);

  return <Window title="인형 진열장" close={close} kind="mr-dolls" side={example && <span className="mr-example">예시 기록</span>}
    footer={counts ? <>
      {source.kind === 'preview' && (example || !total) && <button type="button" className="mr-text-button wide" onClick={() => setExample(!example)}>
        {example ? '내 기록 보기' : '예시 보기'}</button>}
      <button type="button" className="mr-button" onClick={play}>인형 뽑으러 가기</button>
    </> : remote === 'error' && <button type="button" className="mr-button" onClick={() => setAttempt(n => n + 1)}>다시 불러오기</button>}>
    {counts ? <>
      <p className="mr-summary">
        <span>모은 인형 <b>{owned.length} / {DOLL_TYPES}종</b></span><strong>모두 {number(total)}개</strong>
      </p>
      {!total && <p className="mr-aside">뽑은 인형은 진열장에 바로 놓여요.</p>}
      <ol className="mr-doll-grid" aria-label="인형별 개수">
        {types.map(type => {
          const count = counts[type] ?? 0;
          return <li key={type} data-doll={type} data-collected={count > 0} aria-label={`${type}번 인형 ${count ? number(count) + '개' : '아직 없음'}`}>
            <img src={dollSrc(type)} alt="" draggable={false} decoding="async"/>
            <span aria-hidden="true"><b>{two(type)}</b> · {count ? number(count) + '개' : '아직'}</span>
          </li>;
        })}
      </ol>
    </> : remote === 'error' ? <Message alert title="인형을 불러오지 못했어요">모은 인형은 그대로 있어요.<br/>다시 불러와 주세요.</Message>
      : <Waiting>인형을 불러오는 중…</Waiting>}
  </Window>;
}
