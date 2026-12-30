import type { ReactNode } from 'react';
import { wallpapers, type Look } from '../../shared/room-looks';
import { Portrait } from './Dress';
import { Icon } from './Icons';

export const roomTheme = ({ paper }: Look) => {
  if (paper === 'cherry' || paper === 'tile') return '체리 다방';
  if (paper === 'moonarch' || paper === 'starpanel') return '한밤의 작업실';
  if (paper === 'glass' || paper === 'sage') return '유리 온실';
  return wallpapers[paper] + ' 방';
};

export function RoomOwner({ name, look }: { name: string; look: Look }) {
  return <span className="mr-owner"><Portrait person={look} close className="mr-face"/>{name}</span>;
}

/** A visitor looks at an owner's saved pose. Only the owner can walk around. */
export function RoomDesk({ name, look, guest, intro, onChat, children }: {
  name: string; look: Look; guest?: boolean; intro: ReactNode; onChat?: () => void; children: ReactNode;
}) {
  return <aside className="mr-desk">
    <section>
      <h2>{name}님의 {roomTheme(look)}</h2>
      <div className="mr-intro">{intro}</div>
      {children}
    </section>
    <section>
      <h2>{guest ? 'PC에서 구경하기' : 'PC에서 움직이기'}</h2>
      <dl>
        <dt>마우스 클릭</dt><dd>{guest ? '인형과 액자 살펴보기' : '원하는 곳으로 이동'}</dd>
        {guest ? <>
          <dt>마우스 휠</dt><dd>확대 또는 축소</dd>
          <dt>드래그</dt><dd>확대한 방 둘러보기</dd>
        </> : <>
          <dt>W A S D</dt><dd>캐릭터 이동</dd>
          <dt>방향키</dt><dd>캐릭터 이동</dd>
        </>}
        <dt>Esc</dt><dd>열린 창 닫기</dd>
      </dl>
      {onChat && <button type="button" className="mr-chat" onClick={onChat}>
        <Icon name="guestbook" size={20}/>수다방으로 가기<Icon name="next" size={16}/>
      </button>}
    </section>
  </aside>;
}
