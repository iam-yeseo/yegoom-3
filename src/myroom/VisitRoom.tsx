import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PHOTO_REPORTS, type PhotoReport, type VisitedRoom } from '../../shared/myroom';
import { api, ApiFailure, accountChanged as isAccountChanged } from '../api';
import { dollImage, dollName, gradeOf, isDoll } from '../../shared/dolls';
import { RoomName } from './accents';
import { inRoom, load, spriteSrc } from './art';
import { placeNames, type Doll } from './dolls';
import { CasePicture, DollTitle } from './DomeCase';
import { Icon } from './Icons';
import { cardOf } from './invite';
import { RoomDesk, RoomOwner, roomTheme } from './RoomDesk';
import { readOutside, type Layout } from './layout';
import { needed } from './needs';
import { Card, Page } from './Page';
import { DollPicture } from '../claw/Grade';
import { useDesktop } from '../desktop/viewport';
import { photoOf, release, type Picture } from './picture';
import { camera, homeCamera, Scene } from './Scene';
import { RoomSoundButton, useRoomSound } from './sound';
import { savedPose, type Tone, type Visit } from './useWalk';
import { Guestbook, GuestButton, useGuestbook } from './Guestbook';
import { useBackKey } from './useBackKey';
import { Window } from './Window';
import './myroom.css';

interface Seen { room: VisitedRoom; layout: Layout; picture: Picture | null }
const nothing = () => { /* A guest moves nothing and goes nowhere. */ };
const signedOut = (error: unknown) => isAccountChanged(error) || (error instanceof ApiFailure && error.status === 401);

/** What hangs in the frame. A photo may have been taken down since the room was sent. */
async function hung(viewer: string, { picture }: VisitedRoom): Promise<Picture | null> {
  if (!picture) return null;
  return picture.kind === 'drawing' ? { id: 'drawing', answer: picture.answer, image: picture.image } : photoOf(viewer, picture.id, '');
}

/** The room of another player as it was last kept. Guestbook notes are independent of that saved layout. */
export default function VisitRoom({ userId, displayName, onChat, roomId, canWrite, onList, onHome, onMine, onAccountChanged }: {
  userId: string; roomId: string; canWrite: boolean; displayName: string; onChat?: () => void;
  onList: () => void; onHome: () => void;
  /** It is the reader's own room after all. */
  onMine: () => void;
  onAccountChanged: () => void;
}) {
  const book = useGuestbook();
  const desktop = useDesktop();
  const [card] = useState(() => cardOf(userId, roomId));
  const [seen, setSeen] = useState<Seen | null>(null), [phase, setPhase] = useState<'loading' | 'ready' | 'gone' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0), [slow, setSlow] = useState(false);
  const sound = useRoomSound(), [sounds, setSounds] = useState(false);
  const [view, setView] = useState(homeCamera), [open, setOpen] = useState<'dolls' | 'dome' | 'doll' | 'picture' | 'report' | null>(null);
  /** The one from the cabinet that is looked at closely. */
  const [near, setNear] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: Tone } | null>(null), timer = useRef<number | undefined>(undefined);
  const say = useCallback((text: string, tone: Tone, ms = 2100) => {
    window.clearTimeout(timer.current);
    setNotice({ text, tone });
    timer.current = window.setTimeout(() => setNotice(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // A photo is gone from this page as soon as it is not shown any more.
  const picture = seen?.picture ?? null, now = useRef(seen);
  now.current = seen;
  useEffect(() => () => release(picture), [picture]);

  const last = useRef(0);
  async function enter(quiet: boolean) {
    const turn = ++last.current, current = () => turn === last.current;
    try {
      const answer = await api.visitRoom(userId, roomId);
      if (!current()) return;
      if ('mine' in answer) { onMine(); return; }
      const { room } = answer;
      if (quiet && JSON.stringify(room) === JSON.stringify(now.current?.room)) return;
      const layout = readOutside(room.layout);
      if (!quiet) setSeen({ room, layout, picture: null });
      const [pictures, found] = await Promise.allSettled([
        Promise.all(needed(layout, { framed: !!room.picture }).map(name => load(spriteSrc(name)))), hung(userId, room)]);
      const picture = found.status === 'fulfilled' ? found.value : null;
      if (!current() || pictures.status === 'rejected') {
        release(picture);
        if (current()) throw (pictures as PromiseRejectedResult).reason;
        return;
      }
      // Without the photo the frame has the picture in it that it began with.
      if (room.picture && !picture) await load(spriteSrc(inRoom('drawing', layout.drawing.turn, {}))).catch(nothing);
      if (!current()) { release(picture); return; }
      setSeen({ room, layout, picture });
      if (quiet) setOpen(null);
      setPhase('ready');
      // Chosen from the list, and here. Whoever followed a link has not been anywhere else before.
      if (!quiet && card) sound?.play('visit');
    } catch (error) {
      if (!current()) return;
      if (signedOut(error)) onAccountChanged();
      else if (error instanceof ApiFailure && error.status === 404) { setSeen(null); setOpen(null); book.show(null); setSounds(false); setPhase('gone'); }
      else if (!quiet) { setSeen(null); setSounds(false); setPhase('error'); }
    }
  }
  useEffect(() => {
    const late = window.setTimeout(() => setSlow(true), 250);
    void enter(false);
    return () => { last.current++; window.clearTimeout(late); };
  }, [attempt]);
  // Looked at again later, it is the room as it is by then.
  useEffect(() => {
    if (phase !== 'ready') return;
    const again = () => { if (document.visibilityState === 'visible') void enter(true); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [phase]);

  const layout = seen?.layout, dolls = seen?.room.dolls ?? null, name = seen?.room.name ?? card?.name;
  const title = name ? `${name}의 방` : '방 구경', ready = phase === 'ready';
  const sit = useMemo(() => layout ? savedPose(layout) : null, [layout]);
  const dome: Doll = isDoll(seen?.room.dome) ? seen.room.dome : null, shelved = !!dolls?.some(doll => doll !== null), anyDoll = shelved || !!dome;
  // A glass case with nothing in it can be pressed as well, and says so.
  const see: Visit[] = [...shelved ? ['shelf' as const] : [], ...layout && !layout.dome.stored ? ['dome' as const] : [], ...picture ? ['drawing' as const] : []];
  useEffect(() => { if (ready) for (const doll of [...dolls ?? [], dome]) if (doll) void load(dollImage(doll)).catch(nothing); }, [ready, dolls, dome]);
  useBackKey(book.depth + (open ? 1 : 0) + (sounds ? 1 : 0), () => book.page ? book.back() : sounds ? setSounds(false) : setOpen(open === 'report' ? 'picture' : open === 'doll' ? 'dolls' : null));

  if (phase === 'gone') return <Page title="방 구경" onBack={onList}><Card alert title="지금은 들어갈 수 없는 방이에요"
    actions={[{ name: '다른 방 구경하기', go: onList }, { name: '내 방으로 돌아가기', go: onHome }]}>링크가 오래됐거나 없는 방이에요. 주소를 다시 확인하거나 다른 방을 구경해 보세요.</Card></Page>;
  if (phase === 'error') return <Page title="방 구경" onBack={onList}><Card alert title="방을 불러오지 못했어요"
    actions={[{ name: '다시 들어가기', go: () => { setPhase('loading'); setAttempt(attempt + 1); } }, { name: '방 목록으로', go: onList }]}>인터넷 연결을 확인하고 다시 들어가 보세요.</Card></Page>;
  return <main className="myroom mr-guest" aria-label={title} aria-busy={!ready || undefined} data-nopress="" data-notouchfx="" data-phase={phase} data-edit={false} data-shows={anyDoll || !!picture}>
    <span className="mr-hill" aria-hidden="true"/>
    {seen && layout && <Scene layout={layout} selected={null} edit={false} still={!ready} view={view} onView={setView} walk={null} sit={sit} visit={null}
      looks={{ framed: !!picture }} dolls={(dolls ?? []) as Doll[]} dome={dome} picture={picture} bad={[]} guest={{ name: seen.room.name, see }}
      onWalk={(_, id) => { if (id === 'shelf') setOpen('dolls'); else if (id === 'dome') { if (dome) setOpen('dome'); else say('아직 비어 있는 진열대예요.', 'info'); } else if (id === 'drawing') setOpen('picture'); }}
      onGreet={() => say(`${seen.room.name} 님이 손을 흔들어요!`, 'done')}
      stopWalk={nothing} onSelect={nothing} onDraft={nothing} onCovered={nothing} onCommit={nothing} onSteps={nothing}/>}
    <header className="mr-top">
      <div className="mr-left">
        <button type="button" className="mr-icon" aria-label="방 목록으로" onClick={onList}><Icon name="back"/></button>
        <RoomSoundButton open={sounds} setOpen={setSounds}/>
      </div>
      <h1>{title}</h1>
      {desktop && layout && <><small>{roomTheme(layout.look)}</small><span className="mr-example">구경 중</span></>}
    </header>
    {desktop && ready && seen && <>
      <RoomOwner name={seen.room.name} look={seen.layout.look}/>
      <RoomDesk guest name={seen.room.name} look={seen.layout.look} onChat={onChat}
        intro={canWrite ? '방명록에 인사를 남겨 보세요.' : '방 안을 눌러 구경해 보세요.'}>
        {canWrite && <GuestButton open={() => book.show('list')}/>}
        <button type="button" className="mr-button" onClick={onList}>다른 방 구경하기</button>
        <button type="button" className="mr-button lilac" aria-label="내 방으로 돌아가기" onClick={onHome}>내 방으로</button>
      </RoomDesk>
    </>}
    {!desktop && ready && canWrite && <div className="mr-doors mr-guest-doors"><GuestButton open={() => book.show('list')}/></div>}
    {book.page && seen && <Guestbook book={book} user={userId} roomId={roomId} visiting={seen.room.name} displayName={desktop ? displayName : undefined} onAccountChanged={onAccountChanged}/>}
    {ready && card && <RoomName>{title}</RoomName>}
    {ready && <div className="mr-bottom">
      <div className="mr-tools">
        <div className="mr-zoom" role="group" aria-label="방 크기">
          <button type="button" aria-label="축소" disabled={view.scale <= .75} onClick={() => setView(camera(Math.round((view.scale - .25) * 100) / 100, view.x, view.y))}><Icon name="minus" size={18}/></button>
          <button type="button" aria-label="기본 크기" onClick={() => setView(homeCamera)}>{Math.round(view.scale * 100)}%</button>
          <button type="button" aria-label="확대" disabled={view.scale >= 2.5} onClick={() => setView(camera(Math.round((view.scale + .25) * 100) / 100, view.x, view.y))}><Icon name="plus" size={18}/></button>
        </div>
      </div>
      <div className="mr-sheet">
        {anyDoll || picture ? <div className="mr-pair mr-looks">
          {anyDoll && <button type="button" onClick={() => setOpen('dolls')}>진열한 인형 보기</button>}
          {picture && <button type="button" onClick={() => setOpen('picture')}>{picture.photo ? '걸어 둔 사진 보기' : '걸어 둔 그림 보기'}</button>}
        </div> : <p>방 안을 눌러 구경해 보세요. <span className="mr-tall">두 손가락으로 크게 볼 수 있어요.</span></p>}
        {!desktop && <button type="button" className="mr-button" onClick={onHome}>내 방으로 돌아가기</button>}
      </div>
    </div>}
    <div className="mr-notice" role="status">
      {!ready ? slow && <span data-tone="going">{name ? title : '방'}에 들어가는 중이에요.</span> : notice && <span data-tone={notice.tone} key={notice.text}>{notice.text}</span>}
    </div>
    {open === 'dolls' && anyDoll && <Window title="진열한 인형" close={() => setOpen(null)} kind="mr-look"
      footer={<button type="button" className="mr-button" onClick={() => setOpen(null)}>방으로 돌아가기</button>}>
      {dome && <button type="button" className="mr-cased" onClick={() => setOpen('dome')}><CasePicture doll={dome} small/><span><small>유리 진열대</small><DollTitle doll={dome}/></span></button>}
      {shelved && <ol className="mr-places" aria-label="진열장 여섯 자리">
        {dolls!.map((doll, i) => <li key={i}>{doll ? <button type="button" aria-label={`${placeNames[i]} 자리, ${dollName(doll)}`} onClick={() => { setNear(doll); setOpen('doll'); }}>
          <img src={dollImage(doll)} alt="" draggable={false}/></button> : <span role="img" aria-label={`${placeNames[i]} 자리, 비어 있음`}/>}</li>)}
      </ol>}
    </Window>}
    {open === 'dome' && dome && <Window title={`${name}의 유리 진열대`} close={() => setOpen(null)} kind="mr-look mr-dome-window"
      footer={<button type="button" className="mr-button" onClick={() => setOpen(null)}>방으로 돌아가기</button>}>
      <CasePicture doll={dome}/><DollTitle doll={dome}/></Window>}
    {open === 'doll' && near && <Window title={`${name}의 인형 진열장`} close={() => setOpen(null)} kind="mr-look mr-dome-window" footer={<div className="mr-pair">
      <button type="button" className="mr-button lilac" onClick={() => setOpen('dolls')}>다른 인형 보기</button>
      <button type="button" className="mr-button" onClick={() => setOpen(null)}>방으로 돌아가기</button></div>}>
      <span className="mr-case" data-grade={gradeOf(near) ?? undefined}><DollPicture id={near} eager/></span><DollTitle doll={near}/></Window>}
    {open === 'picture' && picture && <Window title={picture.photo ? '걸어 둔 사진' : '걸어 둔 그림'} close={() => setOpen(null)} kind="mr-look" footer={<>
      <button type="button" className="mr-button" onClick={() => setOpen(null)}>방으로 돌아가기</button>
      {picture.photo && <button type="button" className="mr-text-button wide" onClick={() => setOpen('report')}>이 사진을 운영자에게 알리기</button>}</>}>
      <figure className="mr-mine">
        <img src={picture.image} alt={picture.photo ? `${name} 님이 건 사진` : picture.answer} draggable={false}/>
        <figcaption>{picture.photo ? `${name} 님이 건 사진이에요.` : <><strong>{picture.answer}</strong><span>캐치마인드에서 그린 그림이에요.</span></>}</figcaption>
      </figure>
    </Window>}
    {open === 'report' && picture && seen && <Report viewer={userId} id={picture.id} back={() => setOpen('picture')} onAccountChanged={onAccountChanged} done={text => {
      // Whoever has told about it does not have to see it again, and the server does not send it again either.
      void load(spriteSrc(inRoom('drawing', seen.layout.drawing.turn, {}))).catch(nothing).then(() => {
        setSeen(had => had && { ...had, room: { ...had.room, picture: null }, picture: null });
        setOpen(null);
        say(text, 'done', 3600);
      });
    }}/>}
  </main>;
}

function Report({ viewer, id, back, done, onAccountChanged }: { viewer: string; id: string; back: () => void; done: (text: string) => void; onAccountChanged: () => void }) {
  const [reason, setReason] = useState<PhotoReport>('privacy'), [busy, setBusy] = useState(false), [trouble, setTrouble] = useState('');
  async function tell() {
    setBusy(true); setTrouble('');
    try { await api.reportRoomPhoto(viewer, id, reason); }
    catch (error) {
      if (signedOut(error)) { onAccountChanged(); return; }
      if (error instanceof ApiFailure && error.status === 404) { done('이미 내려간 사진이에요.'); return; }
      setTrouble('알리지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      setBusy(false);
      return;
    }
    done('알렸어요. 이 사진은 나에게 보이지 않게 했어요.');
  }
  return <Window title="어떤 점이 걱정되나요?" close={back} busy={busy} kind="mr-look mr-report" footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" disabled={busy} onClick={back}>취소</button>
    <button type="button" className="mr-button" disabled={busy} onClick={() => void tell()}>{busy ? '알리는 중…' : '알리기'}</button></div>}>
    <p>운영자가 사진을 확인하고, 문제가 있으면 사진만 내려요. 누가 알렸는지는 방 주인에게 보이지 않아요.</p>
    <div className="mr-reasons" role="radiogroup" aria-label="알리는 까닭">
      {(Object.keys(PHOTO_REPORTS) as PhotoReport[]).map(key => <label key={key}>
        <input type="radio" name="reason" checked={reason === key} disabled={busy} onChange={() => setReason(key)}/><span>{PHOTO_REPORTS[key]}</span></label>)}
    </div>
    {trouble && <p className="mr-trouble" role="alert">{trouble}</p>}
  </Window>;
}
