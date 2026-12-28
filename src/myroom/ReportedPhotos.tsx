import { useCallback, useEffect, useState } from 'react';
import type { PhotoReport, ReportedPhoto } from '../../shared/myroom';
import { accountChanged as isAccountChanged, api } from '../api';
import { formatDay, formatDayAndTime } from '../format';
import { Card, CardsComing, Page } from './Page';
import { photoOf, usePicture } from './picture';
import { Ask } from './Window';

const reasons: Record<PhotoReport, string> = { privacy: '얼굴이나 개인정보', upsetting: '보기 불편함', other: '다른 문제' };

/** For an operator: the photos in frames that somebody has told them about, and nothing else of those rooms. */
export default function ReportedPhotos({ userId, onBack, onAccountChanged }: { userId: string; onBack: () => void; onAccountChanged: () => void }) {
  const [photos, setPhotos] = useState<ReportedPhoto[] | 'error' | null>(null), [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState<ReportedPhoto | null>(null), [busy, setBusy] = useState<string | null>(null), [trouble, setTrouble] = useState('');
  const find = useCallback((id: string) => photoOf(userId, id, ''), [userId]);
  useEffect(() => {
    let active = true;
    setPhotos(null);
    api.reportedPhotos(userId).then(answer => { if (active) setPhotos(answer.photos); }, error => {
      if (isAccountChanged(error)) onAccountChanged();
      else if (active) setPhotos('error');
    });
    return () => { active = false; };
  }, [userId, attempt]);
  async function settle({ id }: ReportedPhoto, remove: boolean) {
    setBusy(id); setTrouble('');
    try { setPhotos((await api.settlePhoto(userId, id, remove)).photos); }
    catch (error) {
      if (isAccountChanged(error)) { onAccountChanged(); return; }
      setTrouble(remove ? '사진을 내리지 못했어요. 아직 다른 플레이어에게 보여요.' : '저장하지 못했어요. 다시 눌러 주세요.');
    }
    setBusy(null); setAsking(null);
  }
  return <Page title="알린 사진" onBack={onBack} busy={photos === null}>
    {photos === null ? <CardsComing>알린 사진을 불러오는 중이에요.</CardsComing>
      : photos === 'error' ? <Card alert title="알린 사진을 불러오지 못했어요" actions={[{ name: '다시 불러오기', go: () => setAttempt(attempt + 1) }]}>인터넷 연결을 확인하고 다시 불러와 주세요.</Card>
      : !photos.length ? <Card title="확인할 사진이 없어요" actions={[{ name: '돌아가기', go: onBack }]}>누가 액자 사진을 알리면 여기에서 볼 수 있어요.</Card>
      : <>
        <p className="mr-count">확인할 사진 {photos.length}장 · 먼저 알린 순서</p>
        <ul className="mr-cards">{photos.map(photo => <Reported key={photo.id} photo={photo} find={find} busy={busy !== null}
          onFine={() => void settle(photo, false)} onRemove={() => { setTrouble(''); setAsking(photo); }}/>)}</ul>
        {trouble && <p className="mr-count mr-bad" role="alert">{trouble}</p>}
        <p className="mr-count mr-foot">운영자에게만 보이는 화면이에요. 알린 사람의 이름은 보여 주지 않아요.</p>
      </>}
    {asking && <Ask title="이 사진만 내릴까요?" kind="mr-told" back="취소" go={busy ? '내리는 중…' : '사진만 내리기'} busy={!!busy} onBack={() => setAsking(null)} onGo={() => void settle(asking, true)}>
      {asking.name}의 방은 계속 구경할 수 있고, 액자에는 기본 그림이 걸려요. 사진 주소는 바로 닫히고 {asking.name} 님에게 알림이 가요.</Ask>}
  </Page>;
}

function Reported({ photo, find, busy, onFine, onRemove }: { photo: ReportedPhoto; find: (id: string) => ReturnType<typeof photoOf>; busy: boolean; onFine: () => void; onRemove: () => void }) {
  const picture = usePicture(photo.id, find), first = new Date(photo.firstAt).toISOString();
  return <li className="mr-reported">
    <div><span className="mr-reported-photo">{picture && <img src={picture.image} alt={`${photo.name} 님이 액자에 건 사진`}/>}</span>
      <div><h2>{photo.name}의 방</h2>
        <p>{photo.people}명이 알림 · {formatDay(first)} {formatDayAndTime(first)[1]}</p>
        <p>{photo.reasons.map(reason => <i key={reason}>{reasons[reason]}</i>)}</p></div></div>
    <div className="mr-pair">
      <button type="button" className="mr-button quiet" disabled={busy} onClick={onFine}>문제없음</button>
      <button type="button" className="mr-button" disabled={busy} onClick={onRemove}>사진만 내리기</button>
    </div>
  </li>;
}
