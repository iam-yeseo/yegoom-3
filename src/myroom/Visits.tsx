import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { VisitCard } from '../../shared/myroom';
import { api, ApiFailure, accountChanged as isAccountChanged } from '../api';
import { formatDaysAgo } from '../format';
import { SMALLEST } from '../../shared/room-layout';
import { useDesktop } from '../desktop/viewport';
import { RoomPicture } from './Choice';
import { useMyRoomView, RoomPreview } from './RoomPreview';
import { roomTheme } from './RoomDesk';
import { readLook } from '../../shared/room-looks';
import { Portrait } from './Dress';
import { Icon } from './Icons';
import { copy, leaveList, returnToList, roomLink } from './invite';
import { LinkWindow } from './Link';
import { Card, CardsComing, Page } from './Page';

/** The rooms of the other players, those that were changed last first. */
export default function Visits({ userId, displayName, onVisit, onHome, onAccountChanged }: {
  userId: string; displayName: string; onVisit: (roomId: string) => void; onHome: () => void; onAccountChanged: () => void;
}) {
  const desktop = useDesktop();
  const [left] = useState(() => returnToList(userId));
  const [rooms, setRooms] = useState<VisitCard[] | 'error' | null>(left?.rooms ?? null), [attempt, setAttempt] = useState(0);
  const [own, setOwn] = useState<string | null>(null), [link, setLink] = useState<string | null>(null), [said, setSaid] = useState('');
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (left) list.current!.scrollTop = left.top; }, []);
  useEffect(() => {
    let active = true;
    // Back from a room the list is there already, and only brought up to date.
    if (!left || attempt) setRooms(null);
    api.roomVisits(userId).then(answer => { if (active) setRooms(answer.rooms); }, error => {
      if (isAccountChanged(error) || (error instanceof ApiFailure && error.status === 401)) onAccountChanged();
      else if (active) setRooms(had => Array.isArray(had) ? had : 'error');
    });
    return () => { active = false; };
  }, [userId, attempt]);
  // Copying has to follow the press at once, so the address is asked for before.
  const empty = Array.isArray(rooms) && !rooms.length;
  useEffect(() => {
    if (!empty) return;
    let active = true;
    api.room(userId).then(({ roomId }) => { if (active) setOwn(roomId ?? null); }, () => { /* Then only the way back is offered. */ });
    return () => { active = false; };
  }, [empty, userId]);
  useEffect(() => {
    if (!said) return;
    const over = window.setTimeout(() => setSaid(''), 2600);
    return () => window.clearTimeout(over);
  }, [said]);
  const copied = () => { setLink(null); setSaid('초대 링크를 복사했어요.'); };
  const home = { name: '내 방으로 돌아가기', go: onHome };

  return <Page title="방 구경" hint={desktop ? '친구들이 공개한 방을 둘러보세요.' : undefined} back="내 방으로" onBack={onHome} busy={rooms === null} scroll={list} said={said}>
    {rooms === null ? <CardsComing>방 목록을 불러오는 중이에요.</CardsComing>
      : rooms === 'error' ? <Card alert title="방 목록을 불러오지 못했어요" actions={[{ name: '다시 불러오기', go: () => setAttempt(attempt + 1) }, home]}>인터넷 연결을 확인하고 다시 불러와 주세요.</Card>
      : empty ? <Card title="아직 구경할 다른 방이 없어요" actions={[...own ? [{ name: '초대 링크 복사', go: () => void copy(roomLink(own)).then(done => { if (done) copied(); else setLink(roomLink(own)); }) }] : [], home]}>
        다른 플레이어가 예굼방에 들어오면 여기에서 만나요.{own && ' 초대 링크를 먼저 보내 볼까요?'}</Card>
      : <>
        <p className="mr-count">구경할 수 있는 방 {rooms.length}곳 · 최근에 바꾼 순서</p>
        <ul className="mr-cards mr-visit-list">{rooms.map(room => {
          const look = readLook(room.look);
          const description = room.savedAt ? `${room.size}×${room.size}칸 · ${formatDaysAgo(room.savedAt)} 바꿨어요` : `${SMALLEST}×${SMALLEST}칸 · 아직 꾸미지 않았어요`;
          return <li key={room.roomId}>
            <button type="button" className="mr-visit" onClick={() => { leaveList(userId, rooms, list.current!.scrollTop); onVisit(room.roomId); }}>
              <Portrait person={look} close className="mr-face"/>
              <span><strong>{room.name}</strong>{!desktop && <small>{description}</small>}</span>
              {desktop ? <>
                <span className="mr-room-image"><RoomPreview userId={userId} room={room}/></span>
                <strong>{roomTheme(look)}</strong><small>{description}</small>
                <span className="mr-enter">구경하기</span>
              </> : <Icon name="next" size={20}/>}
            </button>
          </li>;
        })}
        {desktop && <OwnCard userId={userId} displayName={displayName} onHome={onHome}/>}</ul>
      </>}
    {link && <LinkWindow link={link} close={() => setLink(null)} copied={copied}/>}
  </Page>;
}

function OwnCard({ userId, displayName, onHome }: { userId: string; displayName: string; onHome: () => void }) {
  const view = useMyRoomView(userId, false);
  return <li className="mr-own-card">
    <button type="button" className="mr-visit" onClick={onHome}>
      <Portrait person={view.layout.look} close className="mr-face"/>
      <strong>{displayName}</strong><span className="mr-example">내 방</span>
      <span className="mr-room-image"><RoomPicture {...view} frame={null} picture={null}/></span>
      <strong>{roomTheme(view.layout.look)}</strong><small>내가 꾸미고 있는 방이에요.</small>
      <span className="mr-enter">내 방으로</span>
    </button>
  </li>;
}
