import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PLAY_RULES } from '../../shared/balance';
import type { ChatPage } from '../../shared/chat';
import type { VisitCard } from '../../shared/myroom';
import { api } from '../api';
import { previewChat, serverChat } from '../chat/client';
import { Avatar, Character, Chevron, useDisplayNameLookup } from '../components/UI';
import { gameIdOf } from '../home-status';
import { useCountUp } from '../motion';
import { VISITS_PATH, visitPath } from '../myroom/invite';
import { standings, standingLine } from '../ranking';
import { GameGrid, RankingCard, TodoCard, type HomeData } from '../screens/Home';
import { Section, TileIcon, openSoloGames, takeSoloFirst, useGames } from '../screens/GameTiles';
import { OlympicsHomeCard } from '../olympics/HomeCard';

const MyRoomPreview = lazy(() => import('../myroom/RoomPreview').then(m => ({ default: m.MyRoomPreview })));
const RoomPreview = lazy(() => import('../myroom/RoomPreview').then(m => ({ default: m.RoomPreview })));

type Go = (to: string) => void;
export type DesktopProps = { data: HomeData; go: Go; demo: boolean; mystery: boolean };
const Arrow = () => <Chevron direction="right" size={16} width={2.8}/>;
function More({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="pc-more" onClick={onClick}>{children}<Arrow/></button>;
}

function ChatPreview({ data: { userId, username, chatVersion }, demo, go }: DesktopProps) {
  const [page, setPage] = useState<ChatPage>();
  const [failed, setFailed] = useState(false);
  const display = useDisplayNameLookup();
  // Read again only when the home's own poll says the room has changed (chatVersion), so the card costs no polling of its own.
  useEffect(() => {
    let active = true;
    const client = demo ? previewChat({ id: userId, username }) : serverChat(userId);
    client.read({}).then(update => {
      if (active && 'messages' in update) { setPage(update); setFailed(false); }
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId, username, demo, chatVersion]);
  const enter = () => go('/chat');
  return <Section title="수다방" more={<More onClick={enter}>들어가기</More>}>
    <button className="pc-messages" onClick={enter}>
      {page?.messages.length ? page.messages.slice(-2).map(m => {
        const person = page.people.find(p => p.id === m.userId);
        return <span key={m.id}><Avatar username={person?.username} userId={m.userId} size={32}/>
          <strong>{person ? display(person.username, person.displayName) : '친구'}</strong>
          <span>{m.text ?? '사진'}</span></span>;
      }) : failed ? '수다방에서 대화를 확인해 보세요.' : page ? '첫 번째 인사를 건네 보세요.' : '대화를 불러오는 중이에요.'}
    </button>
  </Section>;
}

function FriendRoom({ data: { userId }, demo, go }: DesktopProps) {
  const [friend, setFriend] = useState<VisitCard>();
  useEffect(() => {
    if (demo) return;
    let active = true;
    api.roomVisits(userId).then(({ rooms }) => { if (active) setFriend(rooms[0]); }, () => {});
    return () => { active = false; };
  }, [userId, demo]);
  const list = () => go(demo ? '/myroom' : VISITS_PATH);
  const enter = () => friend ? go(visitPath(friend.roomId)) : list();
  return <Section title={demo ? '마이룸' : '친구 방 구경'} more={<More onClick={list}>전체 보기</More>}>
    <div className="pc-friend">
      <div><Suspense fallback={null}>{friend ? <RoomPreview userId={userId} room={friend}/> : <RoomPreview/>}</Suspense></div>
      <button className="primary-button" onClick={enter}>{friend ? friend.name + '님 방 구경하기' : demo ? '내 방 들어가기' : '방 구경'}</button>
    </div>
  </Section>;
}

function useTable(data: HomeData) {
  const display = useDisplayNameLookup();
  return standings(data.players.map(p => ({ ...p, displayName: display(p.username, p.displayName) })));
}

export function SideCards({ section, ...props }: DesktopProps & { section: string }) {
  const { data, go, mystery } = props;
  const table = useTable(data);
  const { todos, rows } = useGames(data, mystery);
  const todo = <TodoCard data={data} todos={todos} tiles={new Map(rows.map(r => [gameIdOf(r.path), r]))}
    go={go} desktop/>;
  const rank = <Section title="이번 주 랭킹" more={<More onClick={() => go('/ranking')}>전체 보기</More>}>
    <RankingCard me={data.username} table={table.slice(0, 4)} go={go}/>
  </Section>;
  const chat = <ChatPreview key={data.userId} {...props}/>;
  if (section === '/chat') return <><FriendRoom key={data.userId} {...props}/>{todo}</>;
  if (section === '/ranking') return <>{todo}{chat}</>;
  return section === '/profile' || section === '/shop' ? <>{rank}{todo}{chat}</> : <>{todo}{rank}{chat}</>;
}

export function DesktopHome(props: DesktopProps) {
  const { data, demo, go, mystery } = props;
  const { together, alone, closed } = useGames(data, mystery);
  const table = useTable(data);
  const me = table.find(p => p.username === data.username);
  const score = useCountUp(me?.weeklyScore ?? 0);
  const info = me && standingLine(table.map(p => ({ ...p, id: p.username })), me.username, { now: '이번 주', place: '이번 주' });
  const count = together.filter(tile => tile.todo).length;
  return <div className="pc-main-grid pc-home">
    <div className="pc-stack">
      <section className="pc-hero">
        <div>
          <h1>반가워요, {data.displayName}님!</h1>
          <div className="pc-score"><strong>{score.toLocaleString('ko-KR')}점</strong>
            {info?.place && <button onClick={() => go('/ranking')}>{info.place}</button>}
          </div>
          <div className="pc-meter"><i style={{ '--fill': Math.min(1, info?.share ?? 0) } as CSSProperties}/></div>
          <p>{info?.text ?? '이번 주 랭킹을 확인해 보세요.'}</p>
          <div className="pc-doors">
            <button className="primary-button" onClick={() => go('/myroom')}>내 방 들어가기</button>
            {!demo && <button onClick={() => go(VISITS_PATH)}>방 구경<Arrow/></button>}
          </div>
        </div>
        <div className="pc-home-room"><Suspense fallback={null}><MyRoomPreview key={data.userId} userId={data.userId} demo={demo}/></Suspense></div>
      </section>
      {closed && <p className="connection-banner" role="status">{PLAY_RULES.closedMessage}</p>}
      <OlympicsHomeCard userId={data.userId} summary={data.olympics} paused={data.gamesOff.includes('olympics')} go={go}/>
      <GameGrid title="같이 하기" tiles={together.slice(0, 10)} go={go} note={'지금 참여 가능 ' + count + '개'}
        more={<More onClick={() => go('/games')}>게임 전체</More>}/>
      <GameGrid title="혼자 하기" tiles={alone.slice(0, 5)} go={go}
        more={<More onClick={() => openSoloGames(go)}>전체 보기</More>}/>
    </div>
    <aside className="pc-rail"><SideCards {...props} section="/"/></aside>
  </div>;
}

export function DesktopGames({ data, go, mystery, achievements }: DesktopProps & { achievements: () => void }) {
  const { together, alone, todos, closed } = useGames(data, mystery);
  const solo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeSoloFirst()) solo.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, []);
  const snack = together.find(t => t.id === 'snack');
  const ready = todos.flatMap(todo => {
    const game = together.find(t => t.id === todo.id && t !== snack);
    return game ? [{ ...game, status: todo.sub }] : [];
  });
  return <div className="pc-main-grid pc-games">
    <div className="pc-stack">
      {closed && <p className="connection-banner">{PLAY_RULES.closedMessage}</p>}
      <GameGrid title="같이 하기" tiles={together} go={go} showStatus note={together.length + '개'}
        more={<More onClick={achievements}>도전과제</More>}/>
      <div ref={solo}><GameGrid title="혼자 하기" tiles={alone} go={go} showStatus note={alone.length + '개'}/></div>
    </div>
    <aside className="pc-rail">
      {snack && <section className="pc-snack-card"><h2>오늘 야식은 뭐 먹지?</h2>
        <img src="/snack/rider.webp" alt=""/>
        <button className="primary-button" onClick={() => go(snack.tile.path)}>{snack.paused ? '예기요 · 점검 중' : snack.todo ? '예기요 주문하기' : '예기요 보기'}</button>
      </section>}
      <Section title="지금 할 수 있어요">
        {ready.length ? ready.slice(0, 2).map(game => <button className="pc-quick" key={game.id} onClick={() => go(game.tile.path)}>
          <TileIcon tile={game.tile}/>
          <span><strong>{game.name}</strong><small>{game.status}</small></span><Arrow/>
        </button>) : <p className="play-none">지금은 차례를 기다리고 있어요.</p>}
      </Section>
      <button className="pc-talk" onClick={() => go('/chat')}><Character artKey="axolotl"/>
        <span><strong>수다방</strong>친구들과 같이 할 게임을 골라요.</span><Arrow/></button>
    </aside>
  </div>;
}
