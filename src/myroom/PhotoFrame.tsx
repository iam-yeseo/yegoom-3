import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { isPhoto, type SavedRoom } from '../../shared/myroom';
import { ApiFailure } from '../api';
import { formatDayAndTime } from '../format';
import type { DecodedPhoto } from '../image-processing';
import type { Sent } from './account';
import { spriteSrc } from './art';
import { hungName, usePicture, type FindPicture, type Picture } from './picture';
import { ACCEPT, develop, draw, enlarge, filled, LARGEST, open, RATIO, slide, type Crop, type Point } from './photo';
import { Ask, Window } from './Window';
import { object } from './words';

/** What the frame needs from the room for a photo. */
export interface PhotoWork {
  find: FindPicture;
  /** Sends the photo off without hanging it. Resolves with the id that it has from then on. */
  send: (photo: string, requestId: string, progress: (part: number) => void, signal: AbortSignal) => Promise<string>;
  /** Hangs it, or takes down what hangs there (null), and says how that went once the account has answered. */
  hang: (id: string | null, picture: Picture | null, over?: SavedRoom) => Promise<Sent>;
  /** Leaves in the frame what another device has put there. */
  follow: (saved: SavedRoom) => void;
  /** The wall of the room with this picture in the frame. */
  wall: (picture: Picture) => ReactNode;
}
/** `check` shows it on the wall. From there on it is `photo`, what everybody will see, that goes on. */
type Step = 'start' | 'unusable' | 'fit' | 'check' | 'sending' | 'hanging' | 'failed' | 'clash' | 'down' | 'taking' | 'stuck';

const lines = (text: string) => text.split('\n').map((line, i) => <span key={i}>{i > 0 && <br/>}{line}</span>);

export function PhotoFrame({ tabs, picture, work, close, hung }: {
  tabs: ReactNode;
  /** What hangs in the frame now. */
  picture: Picture | null;
  work: PhotoWork;
  close: () => void;
  hung: (text: string) => void;
}) {
  const [step, setStep] = useState<Step>('start');
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null), [opening, setOpening] = useState(false);
  const [crop, setCrop] = useState<Crop>({ fit: false, zoom: 1, x: 0, y: 0 });
  const [made, setMade] = useState<{ image: string; requestId: string } | null>(null);
  const [part, setPart] = useState(0), [said, setSaid] = useState('');
  const [other, setOther] = useState<SavedRoom | null>(null), [side, pick] = useState<'theirs' | 'mine' | null>(null);
  const theirs = usePicture(other?.room.frame ?? null, work.find);
  const their = other?.room.frame && isPhoto(other.room.frame) ? '다른 사진' : hungName(other?.room.frame ?? null, theirs);
  const input = useRef<HTMLInputElement>(null), sending = useRef<AbortController | null>(null), live = useRef(true);
  // The id is kept with the photo: sent once more, it is the same photo and not another one.
  const sent = useRef<{ requestId: string; id: string } | null>(null);
  useEffect(() => { live.current = true; return () => { live.current = false; sending.current?.abort(); }; }, []);
  useEffect(() => () => photo?.close(), [photo]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setOpening(true);
    try {
      const next = await open(file);
      if (!live.current) { next.close(); return; }
      setPhoto(next); setCrop(filled(next)); setOther(null); setStep('fit');
    } catch { if (live.current) setStep('unusable'); }
    if (live.current) setOpening(false);
  }
  const ask = () => input.current!.click();
  const chooser = <input ref={input} type="file" hidden accept={ACCEPT} aria-label="액자에 걸 사진" onChange={event => { void choose(event.target.files?.[0]); event.target.value = ''; }}/>;

  function look() {
    try { setMade({ image: develop(photo!, crop), requestId: crypto.randomUUID() }); setStep('check'); }
    catch { setStep('unusable'); }
  }
  async function hang(over?: SavedRoom) {
    const { image, requestId } = made!, control = sending.current = new AbortController();
    try {
      if (sent.current?.requestId !== requestId) {
        setPart(0); setStep('sending');
        const id = await work.send(image, requestId, value => { if (live.current) setPart(value); }, control.signal);
        sent.current = { requestId, id };
      }
      if (!live.current || control.signal.aborted) return;
      setPart(1); setStep('hanging');
      const { id } = sent.current!, result = await work.hang(id, { id, answer: '내 사진', image, photo: { at: Date.now() } }, over);
      if (!live.current) return;
      if (result.kind === 'kept') hung('사진을 걸었어요.');
      else if (result.kind === 'other') { setOther(result.saved); pick(null); setStep('clash'); }
      else { setSaid(result.kind === 'refused' ? result.message : ''); setStep('failed'); }
    } catch (error) {
      if (!live.current || control.signal.aborted) return;
      setSaid(error instanceof ApiFailure && error.status >= 400 && error.status < 500 ? error.message : '');
      setStep('failed');
    }
  }
  function stop() { sending.current?.abort(); setStep('check'); }
  async function takeDown() {
    setStep('taking');
    const result = await work.hang(null, null);
    if (!live.current) return;
    if (result.kind === 'kept') hung('사진을 내리고 기본 그림을 걸었어요.');
    else if (result.kind === 'other') { work.follow(result.saved); hung('다른 기기에서 액자를 먼저 바꿨어요.'); }
    else { setSaid(result.kind === 'refused' ? result.message : ''); setStep('stuck'); }
  }
  function decide() {
    if (side === 'mine') { void hang(other!); return; }
    work.follow(other!);
    hung(`${object(their)} 그대로 두었어요.`);
  }

  if (step === 'fit' && photo) return <Window key="photo" title="액자에 맞추기" kind="mr-photo" close={close} footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={() => setStep('start')}>취소</button>
    <button type="button" className="mr-button" onClick={look}>방에서 보기</button></div>}>
    <Fitting photo={photo} crop={crop} change={setCrop}/>
    <div className="mr-photo-side">
      <div className="mr-switch" role="group" aria-label="맞추는 방법">
        <button type="button" aria-pressed={!crop.fit} onClick={() => crop.fit && setCrop(filled(photo))}>채우기</button>
        <button type="button" aria-pressed={crop.fit} onClick={() => setCrop({ ...crop, fit: true })}>전체 맞춤</button>
      </div>
      <label className="mr-size"><span>작게</span>
        <input type="range" aria-label="사진 크기" min={100} max={100 * LARGEST} value={crop.fit ? 100 : Math.round(100 * crop.zoom)} disabled={crop.fit}
          style={{ '--so-far': crop.fit ? '0%' : 100 * (crop.zoom - 1) / (LARGEST - 1) + '%' } as CSSProperties}
          onChange={event => setCrop(enlarge(photo, crop, Number(event.target.value) / 100))}/><span>크게</span></label>
      <p className="mr-aside">{crop.fit ? '사진이 모두 보여요. 남는 자리는 크림색 종이로 채워요.'
        : <>사진을 끌어서 보일 곳을 정해요.<span className="mr-more"><br/>두 손가락으로 키우거나 줄일 수도 있어요.</span></>}</p>
    </div>
  </Window>;

  if ((step === 'check' || step === 'sending' || step === 'hanging') && made) {
    const under = step !== 'check', percent = Math.round(100 * part);
    return <Window key="photo" title="이렇게 걸려요" kind="mr-photo" busy={step === 'hanging'} close={close} footer={<div className="mr-pair">
      <button type="button" className="mr-button quiet" disabled={step === 'hanging'} onClick={under ? stop : () => setStep('fit')}>취소</button>
      <button type="button" className="mr-button" disabled={under} onClick={() => void hang()}>{under ? '거는 중…' : '액자에 걸기'}</button></div>}>
      <div className="mr-photo-wall">{work.wall({ id: 'made', answer: '고른 사진', image: made.image, photo: { at: null } })}</div>
      <div className="mr-photo-side">{under ? <>
        <div className="mr-going" role="progressbar" aria-label="사진을 거는 중이에요" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <strong>사진을 거는 중이에요</strong><b>{percent}%</b><i><span style={{ transform: `scaleX(${part})` }}/></i></div>
        <p className="mr-aside">끝날 때까지 지금 걸린 {picture?.photo ? '사진이' : '그림이'} 그대로 보여요.</p>
      </> : <div className="mr-heed"><strong>액자에 걸면 예굼방의 다른 플레이어도 이 사진을 볼 수 있어요.</strong>
        <p>다른 사람의 얼굴이나 개인정보가 담긴 사진은 허락 없이 올리지 말아 주세요.</p></div>}</div>
    </Window>;
  }

  if (step === 'failed') return <Ask key="failed" kind="mr-told" title="사진을 걸지 못했어요" back="취소" go="다시 걸기" onBack={() => setStep('check')} onGo={() => void hang(other ?? undefined)}>
    {said || <>지금 걸린 {picture?.photo ? '사진은' : '그림은'} 그대로예요. 고른 사진과 맞춘 자리도 남아 있어요.</>}</Ask>;
  if (step === 'stuck') return <Ask key="stuck" kind="mr-told" title="사진을 내리지 못했어요" back="닫기" go="다시 내리기" onBack={() => setStep('start')} onGo={() => void takeDown()}>
    {said || '아직 액자에 걸려 있어서 다른 플레이어도 볼 수 있어요. 인터넷 연결을 확인하고 다시 내려 주세요.'}</Ask>;

  if (step === 'clash' && other) {
    const [day, time] = formatDayAndTime(other.savedAt);
    const cards = [['theirs', their, theirs?.image ?? (other.room.frame === null ? spriteSrc('drawing-0') : null), <>{day}<br/>{time}</>],
      ['mine', '고른 사진', made!.image, '이 화면']] as const;
    return <Ask key="clash" kind="mr-told mr-clash" title="액자가 먼저 바뀌었어요" back="다른 사진 고르기" go="고른 쪽 걸기" ready={!!side} onBack={ask} onGo={decide}
      more={<ul className="mr-choices mr-two">{cards.map(([id, label, image, from]) => <li key={id}>
        <button type="button" aria-pressed={side === id} onClick={() => pick(id)}><span className="mr-two-art" data-photo={id === 'mine' || !!theirs?.photo}>{image && <img src={image} alt=""/>}</span>
          <strong>{label}</strong><small>{from}</small></button></li>)}{chooser}</ul>}>
      다른 기기에서 {object(their)} 먼저 걸었어요.<br/>어느 쪽을 걸까요?</Ask>;
  }

  if (step === 'unusable') return <Window key="unusable" title="이 사진은 열 수 없어요" kind="mr-ask mr-told" close={() => setStep('start')} footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={() => setStep('start')}>닫기</button>
    <button type="button" className="mr-button" disabled={opening} onClick={ask}>다른 사진 고르기</button></div>}>
    <p>{lines('JPEG · PNG · WebP 사진 한 장을 골라 주세요.\n크기는 10MB까지예요.')}</p>
    <div className="mr-hint"><strong>아이폰 사진(HEIC)이 열리지 않는다면</strong><p>JPEG로 저장한 사진이나 화면을 캡처한 사진을 골라 주세요.</p></div>
    {chooser}
  </Window>;

  if (step === 'down' || step === 'taking') return <Window key="down" title="사진을 내릴까요?" kind="mr-ask mr-told" busy={step === 'taking'} close={() => setStep('start')} footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" disabled={step === 'taking'} onClick={() => setStep('start')}>그대로 두기</button>
    <button type="button" className="mr-button" disabled={step === 'taking'} onClick={() => void takeDown()}>{step === 'taking' ? '내리는 중…' : '사진 내리기'}</button></div>}>
    <p>액자에는 기본 그림이 걸려요. 내 기기에 있는 사진은 그대로 있어요.</p>
    <p className="mr-small">다른 플레이어가 이미 화면을 저장했다면 그 그림까지 지울 수는 없어요.</p>
  </Window>;

  const mine = picture?.photo ? picture : null;
  return <Window key="list" title="액자" kind="mr-frame mr-photo-now" close={close} footer={mine ? <div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={() => setStep('down')}>사진 내리기</button>
    <button type="button" className="mr-button" disabled={opening} onClick={ask}>{opening ? '여는 중…' : '사진 바꾸기'}</button></div>
    : <><button type="button" className="mr-button" disabled={opening} onClick={ask}>{opening ? '사진을 여는 중…' : '사진 고르기'}</button>
      <p>JPEG · PNG · WebP 한 장, 10MB까지 고를 수 있어요.</p></>}>
    {tabs}
    {mine ? <figure className="mr-mine"><img src={mine.image} alt="액자에 걸어 둔 내 사진"/>
      <figcaption><i>전시 중</i>{mine.photo!.at !== null && `${formatDayAndTime(new Date(mine.photo!.at).toISOString())[0]}에 걸었어요`}</figcaption></figure>
      : <div className="mr-mine mr-none"><strong>좋아하는 사진 한 장을 걸어 보세요</strong><p>고른 다음 액자 크기에 맞추고,<br/>방에서 어떻게 보이는지 먼저 확인해요.</p></div>}
    {chooser}
  </Window>;
}

/** The paper of the frame with the photo on it, which can be pushed about, pinched and turned with the wheel. */
function Fitting({ photo, crop, change }: { photo: DecodedPhoto; crop: Crop; change: (crop: Crop) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), fingers = useRef(new Map<number, Point>());
  // Two moves can come before the screen is drawn again.
  const now = useRef(crop);
  now.current = crop;
  useEffect(() => draw(canvas.current!.getContext('2d')!, photo, crop), [photo, crop]);
  function set(next: Crop) { now.current = next; change(next); }
  const at = (event: { clientX: number; clientY: number }): Point => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.width };
  };
  useEffect(() => {
    const el = canvas.current!;
    const wheel = (event: WheelEvent) => { event.preventDefault(); set(enlarge(photo, now.current, now.current.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1), at(event))); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [photo]);
  const middle = ([a, b]: Point[]) => ({ x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }), apart = ([a, b]: Point[]) => Math.hypot(a!.x - b!.x, a!.y - b!.y);
  function move(event: PointerEvent) {
    const before = fingers.current.get(event.pointerId);
    if (!before) return;
    const old = [...fingers.current.values()], next = at(event);
    fingers.current.set(event.pointerId, next);
    if (old.length < 2) { set(slide(photo, now.current, { x: next.x - before.x, y: next.y - before.y })); return; }
    const fresh = [...fingers.current.values()], from = middle(old), to = middle(fresh);
    set(enlarge(photo, slide(photo, now.current, { x: to.x - from.x, y: to.y - from.y }), now.current.zoom * apart(fresh) / Math.max(.01, apart(old)), to));
  }
  const drop = (event: PointerEvent) => { fingers.current.delete(event.pointerId); };
  const arrows: Record<string, Point> = { ArrowLeft: { x: -.03, y: 0 }, ArrowRight: { x: .03, y: 0 }, ArrowUp: { x: 0, y: -.03 }, ArrowDown: { x: 0, y: .03 } };
  return <canvas ref={canvas} className="mr-photo-fit" width={956} height={Math.round(956 / RATIO)} role="img" tabIndex={0} data-notouchfx=""
    aria-label={crop.fit ? '사진 전체를 맞춘 액자' : '액자에 보일 곳. 방향키로 사진을 옮길 수 있어요.'}
    onPointerDown={event => {
      if (fingers.current.size >= 2 || event.button) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      fingers.current.set(event.pointerId, at(event));
    }} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}
    onKeyDown={event => { const by = arrows[event.key]; if (by) { event.preventDefault(); set(slide(photo, now.current, by)); } }}/>;
}
