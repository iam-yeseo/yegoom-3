import { useEffect, useRef, useState } from 'react';
import { isPhoto } from '../../shared/myroom';
import { DrawingCanvas } from '../components/DrawingCanvas';
import { asset, spriteSrc } from './art';
import { PhotoFrame, type PhotoWork } from './PhotoFrame';
import { release, type FindPicture, type Gallery, type Picture } from './picture';
import { read, write } from './storage';
import { Message, Waiting, Window } from './Window';

const examples: Picture[] = ['당근을 안은 토끼', '잠자는 강아지', '물 뿜는 고래', '딸기 케이크', '해 질 녘 바다', '해바라기']
  .map((answer, i) => ({ id: 'sample-' + i, answer, image: asset('sketch-' + (i + 1) + '.svg') }));

function loadSketches(key: string): Picture[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(list)) return list.filter(row => typeof row?.id === 'string' && row.id.startsWith('sketch-')
      && typeof row.answer === 'string' && typeof row.image === 'string' && /^data:image\/(png|webp);base64,/.test(row.image));
  } catch { /* Storage can be disabled. */ }
  return [];
}

// Only the ID of the round or the photo is stored for a player. Revalidate it with the
// current account before displaying an image, even if the local record was changed.
export function useFrame(roomKey: string, gallery: Gallery | undefined, find: FindPicture | undefined, demo: boolean) {
  const key = roomKey + ':frame';
  const [sketches, setSketches] = useState(() => demo ? loadSketches(key + ':sketches') : []);
  const [savedId, setSavedId] = useState(() => read(key));
  const [picture, setPicture] = useState<Picture | null>(() => demo
    ? [...sketches, ...examples].find(row => row.id === savedId) ?? null : null);
  // The drawing is no longer this account's to show: the first picture hangs again.
  const [gone, setGone] = useState(() => demo && !!savedId && !picture);
  const [temporary, setTemporary] = useState(false);
  // It hangs there, only what it looks like could not be brought here.
  const [lost, setLost] = useState(false), [attempt, setAttempt] = useState(0);
  const reload = () => setAttempt(n => n + 1);

  useEffect(() => {
    if (!savedId || picture || !find) return;
    let active = true;
    setLost(false);
    find(savedId).then(row => {
      if (!active) { release(row); return; }
      setPicture(row);
      setGone(!row);
    }, () => { if (active) setLost(true); });
    return () => { active = false; };
  }, [find, savedId, picture, attempt]);
  useEffect(() => {
    if (!lost || picture) return;
    const again = () => { if (document.visibilityState === 'visible') reload(); };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => { window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again); };
  }, [lost, picture]);
  useEffect(() => () => release(picture), [picture]);

  function hang(next: Picture | null) {
    setSavedId(next?.id ?? null);
    setPicture(next);
    setGone(false);
    const kept = write(key, next?.id ?? null);
    // A player's choice goes to the account as well. The preview has only this browser.
    return !demo || (kept && !(temporary && next?.id.startsWith('sketch-')));
  }
  /** What hangs here now has been kept already. It may be known what it looks like. */
  function settle(id: string | null, next: Picture | null) {
    setSavedId(id);
    setPicture(next);
    setGone(false);
  }
  /** Whether another picture was chosen, in another window or on another device. Then it hangs here too. */
  function follow(): boolean {
    const id = read(key);
    if (demo || id === savedId) return false;
    settle(id, null);
    return true;
  }

  // Only the preview offers a local sketchbook. These drawings never enter
  // the game gallery or a signed-in player's collection.
  function draw(image: string, name: string) {
    const row = { id: 'sketch-' + Date.now(), image, answer: name.trim() || '내 그림 ' + (sketches.length + 1) };
    const next = [row, ...sketches];
    setSketches(next);
    try {
      localStorage.setItem(key + ':sketches', JSON.stringify(next));
      setTemporary(false);
    } catch { setTemporary(true); }
    return row;
  }
  const own = !!savedId && !gone;
  /** The drawing could not be asked for by itself, but here it is among the player's own. */
  function among(rows: readonly Picture[]) {
    const row = own && !picture && rows.find(({ id }) => id === savedId);
    if (row) setPicture(row);
  }
  return { picture, savedId: own ? savedId : null, lost: own && !picture && lost, reload, gallery, hang, settle, follow, find: among, demo, sketches, draw, temporary };
}

/** What can be read under a drawing: which round it was and whether it was guessed. */
const roundOf = ({ number, endReason }: Picture) => number === undefined ? null : `${number}판 · ${endReason === 'correct' ? '맞힘' : '못 맞힘'}`;

export type SayHung = (text: string, kept?: 'account' | 'device') => void;
export function PictureFrame({ frame, stored, work, close, hung }: {
  frame: ReturnType<typeof useFrame>;
  /** The frame itself is in the cabinet, and nobody else can see what is in it. */
  stored: boolean;
  /** What it takes to hang a photo. The preview has only drawings. */
  work?: PhotoWork;
  close: () => void;
  /** Called with what to say about it once the frame has changed, and where it has been kept so far:
   * what is only on this device goes to the account later. */
  hung: SayHung;
}) {
  const { gallery, demo, savedId } = frame, photo = isPhoto(savedId ?? '');
  const [rows, setRows] = useState<Picture[]>([]);
  const [total, setTotal] = useState<number | undefined>();
  const [next, setNext] = useState<number | null>(null);
  const [request, setRequest] = useState<{ before?: number }>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(gallery ? 'loading' : 'ready');
  const [choice, select] = useState<Picture | 'first' | null>(null);
  const [hanging, setHanging] = useState<'busy' | 'failed' | 'full' | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [title, setTitle] = useState('');
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const [tab, setTab] = useState<'drawing' | 'photo'>(work && (photo || work.doubt() !== undefined) ? 'photo' : 'drawing');
  // What hung there when the player chose something else for it.
  const seen = useRef<string | null>(null);
  function choose(next: Picture | 'first' | null) { seen.current = photo ? savedId : work?.known() ?? null; select(next); }
  const [lost, setLost] = useState<{ wanted: string | null; seen: string | null }>();
  function turn(to: 'drawing' | 'photo') { setLost(undefined); setTab(to); }
  const tabs = work && <div className="mr-switch" role="group" aria-label="걸 것 고르기">
    <button type="button" aria-pressed={tab === 'drawing'} disabled={hanging === 'busy'} onClick={() => turn('drawing')}>내 그림</button>
    <button type="button" aria-pressed={tab === 'photo'} disabled={hanging === 'busy'} onClick={() => turn('photo')}>내 사진</button>
  </div>;

  useEffect(() => {
    if (!gallery) return;
    let active = true;
    setStatus('loading');
    gallery(request.before).then(page => {
      if (!active) return;
      setRows(previous => request.before ? previous.concat(page.rounds) : page.rounds);
      if (page.total !== undefined) setTotal(page.total);
      setNext(page.nextBefore);
      setStatus('ready');
    }, () => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [gallery, request]);

  useEffect(() => { frame.find(rows); }, [rows, savedId]);

  const mine = [...frame.sketches, ...rows];
  const chosen = choice === 'first' ? null : choice;

  async function hang() {
    if (!choice || hanging === 'busy') return;
    setHanging('busy');
    try {
      // A drawing that cannot be fetched is not put on the wall in place of the old one.
      if (chosen) {
        const image = new Image();
        image.src = chosen.image;
        await image.decode();
      }
      if (!live.current) return;
      // A photo is only down once the account knows of it. Until then the others can see it.
      if (work && (photo || work.doubt() !== undefined)) {
        const sent = await work.hang(chosen?.id ?? null, chosen, seen.current);
        if (!live.current) return;
        if (sent.kind === 'other') { work.follow(sent.saved); hung('다른 기기에서 액자를 먼저 바꿨어요.'); return; }
        if (sent.kind === 'unknown') { setHanging(null); select(null); setLost({ wanted: chosen?.id ?? null, seen: seen.current }); setTab('photo'); return; }
        if (sent.kind !== 'kept') { setHanging(sent.kind === 'full' ? 'full' : 'failed'); return; }
        hung(chosen ? `${chosen.answer} 그림을 걸었어요.` : '사진을 내리고 기본 그림을 걸었어요.', 'account');
        return;
      }
      const kept = frame.hang(chosen);
      hung(!kept ? '이 창에서만 그림을 걸어 둘 수 있어요.' : chosen ? `${chosen.answer} 그림을 걸었어요.` : '기본 그림으로 바꿨어요.', kept ? 'device' : undefined);
    } catch {
      if (live.current) setHanging('failed');
    }
  }

  function tile(id: string, on: boolean, name: string, sub: string | null, pick: Picture | 'first', art: string) {
    const now = id === (savedId ?? 'first') && (stored ? '보관 중' : '전시 중');
    return <li key={id}><button type="button" aria-label={[name, sub, now].filter(Boolean).join(', ')} aria-pressed={on}
      data-first={pick === 'first'} disabled={hanging === 'busy'} onClick={() => choose(now || on ? null : pick)}>
      <span className="mr-tile"><img src={art} alt="" draggable={false} loading="lazy"/>{now && !choice && <i>{now}</i>}</span>
      <strong>{name}</strong>{sub && <small>{sub}</small>}
    </button></li>;
  }
  const tiles = (items: Picture[]) => items.map(item => tile(item.id, chosen?.id === item.id, item.answer, roundOf(item), item, item.image));

  if (work && tab === 'photo') return <PhotoFrame tabs={tabs} frame={frame} stored={stored} work={work} lost={lost} close={close} hung={hung}/>;

  if (drawing) return <Window title="그림 그리기" kind="mr-frame mr-sketching" close={() => setDrawing(false)}>
    <div className="mr-sketch">
      <input type="text" maxLength={20} aria-label="그림 제목" placeholder="그림 제목 (선택)" value={title} onChange={e => setTitle(e.target.value)}/>
      <DrawingCanvas inWindow submitLabel="내 그림에 저장" onPublish={async image => {
        select(frame.draw(image, title));
        setTitle('');
        setDrawing(false);
      }}/>
    </div>
  </Window>;

  if (hanging === 'failed' || hanging === 'full') return <Window key="list" title="액자" close={close} kind="mr-frame" footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={() => { setHanging(null); select(null); }}>다른 그림 고르기</button>
    <button type="button" className="mr-button" onClick={hang}>다시 걸기</button>
  </div>}><Message alert title="그림을 걸지 못했어요">{hanging === 'full'
      ? <>이 기기의 저장 공간이 부족해요.<br/>공간을 비우고 다시 걸어 주세요.<br/>기본 그림을 고르면 사진은 지금 내릴 수 있어요.</>
      : <>벽에는 전에 걸어 둔 {photo ? '사진이' : '그림이'}<br/>그대로 있어요.</>}</Message></Window>;

  const first = !request.before && status !== 'ready';
  if (first && !demo) return <Window key="list" title="액자" close={close} kind="mr-frame" footer={status === 'error' &&
    <button type="button" className="mr-button" onClick={() => setRequest({ ...request })}>다시 불러오기</button>}>
    {tabs}{status === 'error' ? <Message alert title="그림을 불러오지 못했어요">걸어 둔 그림은 그대로예요.<br/>다시 불러와 주세요.</Message>
      : <Waiting>그림을 불러오는 중…</Waiting>}
  </Window>;

  if (!mine.length && !demo && !savedId) return <Window key="list" title="액자" close={close} kind="mr-frame"
    footer={<button type="button" className="mr-button" onClick={close}>방으로 돌아가기</button>}>
    {tabs}<Message icon={<img src={spriteSrc('drawing-0')} alt=""/>} title="아직 내가 그린 그림이 없어요">캐치마인드에서 그린 그림이 여기에 모여요.<br/>지금은 기본 그림이 걸려 있어요.</Message>
  </Window>;

  const busy = hanging === 'busy';
  return <Window key="list" title="액자" close={close} busy={busy} kind="mr-frame" footer={<>
    {busy ? <p role="status">{chosen ? `${chosen.answer} 그림을 거는 중이에요.` : '기본 그림으로 바꾸는 중이에요.'}</p>
      : choice === 'first' && (photo || frame.picture) ? <p>{photo ? '걸어 둔 사진은 내려가요. 내 기기에 있는 사진은 그대로 있어요.' : `${frame.picture!.answer} 그림은 목록에 그대로 남아요.`}</p>
      : chosen && !demo && <p>액자에 걸면 예굼방의 다른 플레이어도<br/>이 그림을 볼 수 있어요.</p>}
    <button type="button" className="mr-button" disabled={!choice || busy} onClick={hang}>
      {!choice ? '걸 그림을 골라 주세요' : chosen ? busy ? '거는 중…' : '액자에 걸기' : busy ? '바꾸는 중…' : '기본 그림으로 되돌리기'}</button>
  </>}>
    {tabs}
    <div className="mr-list-head"><span>완성한 그림</span>
      {demo ? <button type="button" className="mr-text-button" onClick={() => setDrawing(true)}>직접 그리기</button>
        : <strong>{(total ?? mine.length).toLocaleString('ko-KR')}장</strong>}</div>
    {frame.temporary && <p className="mr-aside">저장 공간이 부족해 새 그림은 이 창에서만 보여요.</p>}
    <div className="mr-scroll" tabIndex={-1}>
      <ul className="mr-picture-grid">
        {tile('first', choice === 'first', '기본 그림', '처음부터 있어요', 'first', spriteSrc('drawing-0'))}
        {tiles(mine)}
      </ul>
      {status === 'loading' ? <p className="mr-aside" role="status">그림을 불러오는 중…</p>
        : status === 'error' ? <div className="mr-aside" role="alert">그림을 불러오지 못했어요.
          <button type="button" className="mr-text-button" onClick={() => setRequest({ ...request })}>다시 불러오기</button></div>
        : next !== null ? <button type="button" className="mr-text-button wide" onClick={() => setRequest({ before: next })}>그림 더 펼치기</button>
        : request.before !== undefined && <p className="mr-aside">모두 불러왔어요.</p>}
      {demo && <><h3>예시 그림</h3><ul className="mr-picture-grid">{tiles(examples)}</ul></>}
    </div>
  </Window>;
}
