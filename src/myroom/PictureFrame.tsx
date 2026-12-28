import { useEffect, useRef, useState } from 'react';
import type { CatchmindGalleryRound, CatchmindGalleryResponse } from '../../shared/types';
import { DrawingCanvas } from '../components/DrawingCanvas';
import { asset, spriteSrc } from './art';
import { read, write } from './storage';
import { Message, Waiting, Window } from './Window';

export type Picture = Pick<CatchmindGalleryRound, 'id' | 'answer' | 'image'> & Partial<Pick<CatchmindGalleryRound, 'number' | 'endReason'>>;
export type Gallery = (before?: number, roundId?: string) => Promise<CatchmindGalleryResponse>;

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

/** What hangs in the frame, in words. The drawing may not be known here yet. */
export const hungName = (id: string | null, picture: Picture | null) => id === null ? '기본 그림' : picture ? `${picture.answer} 그림` : '내 그림';
/** A picture that is not hanging in the room on the screen, only in one of the rooms to choose from. */
export function usePicture(id: string | null, gallery: Gallery | undefined): Picture | null {
  const [found, setFound] = useState<Picture | null>(null);
  useEffect(() => {
    if (!id || !gallery) return;
    let active = true;
    gallery(undefined, id).then(page => { if (active) setFound(page.rounds.find(round => round.id === id) ?? null); }, () => { /* Then only its place is shown. */ });
    return () => { active = false; };
  }, [id, gallery]);
  return found?.id === id ? found : null;
}

// Only the round ID is stored for a player. Revalidate it with the current
// account before displaying an image, even if the local record was changed.
export function useFrame(roomKey: string, gallery: Gallery | undefined, demo: boolean) {
  const key = roomKey + ':frame';
  const [sketches, setSketches] = useState(() => demo ? loadSketches(key + ':sketches') : []);
  const [savedId, setSavedId] = useState(() => read(key));
  const [picture, setPicture] = useState<Picture | null>(() => demo
    ? [...sketches, ...examples].find(row => row.id === savedId) ?? null : null);
  // The drawing is no longer this account's to show: the first picture hangs again.
  const [gone, setGone] = useState(false);
  const [temporary, setTemporary] = useState(false);

  useEffect(() => {
    if (!savedId || picture || !gallery) return;
    let active = true;
    gallery(undefined, savedId).then(page => {
      if (!active) return;
      const row = page.rounds.find(round => round.id === savedId);
      setPicture(row ?? null);
      setGone(!row);
    }, () => { /* The frame stays empty. Coming back to the room tries again. */ });
    return () => { active = false; };
  }, [gallery, savedId, picture]);

  function hang(next: Picture | null) {
    setSavedId(next?.id ?? null);
    setPicture(next);
    setGone(false);
    const kept = write(key, next?.id ?? null);
    // A player's choice goes to the account as well. The preview has only this browser.
    return !demo || (kept && !(temporary && next?.id.startsWith('sketch-')));
  }
  /** Whether another drawing was chosen, in another window or on another device. Then it hangs here too. */
  function follow(): boolean {
    const id = read(key);
    if (demo || id === savedId) return false;
    setSavedId(id);
    setPicture(null);
    setGone(false);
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
  function find(rows: readonly Picture[]) {
    const row = own && !picture && rows.find(({ id }) => id === savedId);
    if (row) setPicture(row);
  }
  return { picture, savedId: own ? savedId : null, own, gallery, hang, follow, find, demo, sketches, draw, temporary };
}

/** What can be read under a drawing: which round it was and whether it was guessed. */
const roundOf = ({ number, endReason }: Picture) => number === undefined ? null : `${number}판 · ${endReason === 'correct' ? '맞힘' : '못 맞힘'}`;

export function PictureFrame({ frame, close, hung }: {
  frame: ReturnType<typeof useFrame>;
  close: () => void;
  /** Called with what to say about it once the frame has changed. */
  hung: (text: string) => void;
}) {
  const { gallery, demo, savedId } = frame;
  const [rows, setRows] = useState<Picture[]>([]);
  const [total, setTotal] = useState<number | undefined>();
  const [next, setNext] = useState<number | null>(null);
  const [request, setRequest] = useState<{ before?: number }>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(gallery ? 'loading' : 'ready');
  const [choice, select] = useState<Picture | 'first' | null>(null);
  const [hanging, setHanging] = useState<'busy' | 'failed' | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [title, setTitle] = useState('');
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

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
      const kept = frame.hang(chosen);
      hung(!kept ? '이 창에서만 그림을 걸어 둘 수 있어요.' : chosen ? `${chosen.answer} 그림을 걸었어요.` : '기본 그림으로 바꿨어요.');
    } catch {
      if (live.current) setHanging('failed');
    }
  }

  function tile(id: string, on: boolean, name: string, sub: string | null, pick: Picture | 'first', art: string) {
    // What hangs there, not what was meant to: an older drawing may not have been found yet.
    const now = id === (frame.picture?.id ?? 'first');
    return <li key={id}><button type="button" aria-label={[name, sub, now && '전시 중'].filter(Boolean).join(', ')} aria-pressed={on}
      data-first={pick === 'first'} disabled={hanging === 'busy'} onClick={() => select(now || on ? null : pick)}>
      <span className="mr-tile"><img src={art} alt="" draggable={false} loading="lazy"/>{now && !choice && <i>전시 중</i>}</span>
      <strong>{name}</strong>{sub && <small>{sub}</small>}
    </button></li>;
  }
  const tiles = (items: Picture[]) => items.map(item => tile(item.id, chosen?.id === item.id, item.answer, roundOf(item), item, item.image));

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

  if (hanging === 'failed') return <Window key="list" title="캐치마인드 액자" close={close} kind="mr-frame" footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={() => { setHanging(null); select(null); }}>다른 그림 고르기</button>
    <button type="button" className="mr-button" onClick={hang}>다시 걸기</button>
  </div>}><Message alert title="그림을 걸지 못했어요">벽에는 전에 걸어 둔 그림이<br/>그대로 있어요.</Message></Window>;

  const first = !request.before && status !== 'ready';
  if (first && !demo) return <Window key="list" title="캐치마인드 액자" close={close} kind="mr-frame" footer={status === 'error' &&
    <button type="button" className="mr-button" onClick={() => setRequest({ ...request })}>다시 불러오기</button>}>
    {status === 'error' ? <Message alert title="그림을 불러오지 못했어요">걸어 둔 그림은 그대로예요.<br/>다시 불러와 주세요.</Message>
      : <Waiting>그림을 불러오는 중…</Waiting>}
  </Window>;

  if (!mine.length && !demo && !savedId) return <Window key="list" title="캐치마인드 액자" close={close} kind="mr-frame"
    footer={<button type="button" className="mr-button" onClick={close}>방으로 돌아가기</button>}>
    <Message icon={<img src={spriteSrc('drawing-0')} alt=""/>} title="아직 내가 그린 그림이 없어요">캐치마인드에서 그린 그림이 여기에 모여요.<br/>지금은 기본 그림이 걸려 있어요.</Message>
  </Window>;

  const busy = hanging === 'busy';
  return <Window key="list" title="캐치마인드 액자" close={close} busy={busy} kind="mr-frame" footer={<>
    {busy ? <p role="status">{chosen ? `${chosen.answer} 그림을 거는 중이에요.` : '기본 그림으로 바꾸는 중이에요.'}</p>
      : choice === 'first' && frame.picture && <p>{frame.picture.answer} 그림은 목록에 그대로 남아요.</p>}
    <button type="button" className="mr-button" disabled={!choice || busy} onClick={hang}>
      {!choice ? '걸 그림을 골라 주세요' : chosen ? busy ? '거는 중…' : '액자에 걸기' : busy ? '바꾸는 중…' : '기본 그림으로 되돌리기'}</button>
  </>}>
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
