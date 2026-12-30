import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { isPhoto, type SavedRoom } from '../../shared/myroom';
import { ApiFailure } from '../api';
import { formatDayAndTime } from '../format';
import type { DecodedPhoto } from '../image-processing';
import type { Hung } from './account';
import { spriteSrc } from './art';
import { hungName, usePicture, type FindPicture, type Picture } from './picture';
import { ACCEPT, develop, draw, enlarge, filled, LARGEST, open, RATIO, slide, type Crop, type Point } from './photo';
import type { SayHung, useFrame } from './PictureFrame';
import { Ask, Window } from './Window';
import { object, PUT_AWAY, toward } from './words';

/** What the frame needs from the room for a photo. */
export interface PhotoWork {
  find: FindPicture;
  /** Sends the photo off without hanging it. Resolves with the id that it has from then on. */
  send: (photo: string, requestId: string, progress: (part: number) => void, signal: AbortSignal) => Promise<string>;
  /** What hangs in the frame of the account, as far as it is known here. */
  known: () => string | null;
  /** What was sent there while no answer came. The others may see it already. undefined: there is no such doubt. */
  doubt: () => string | null | undefined;
  /** Whether the frame waits in the cabinet of the room that the account has, so that nobody else sees what is in it. */
  putAway: () => boolean;
  /** Whether there is space to write down what is sent. Without it nothing is hung, and a photo need not go up. */
  ready: () => boolean;
  /** Hangs it, or takes down what hangs there (null), and says how that went once the account has answered. `seen`
   * is what the player was shown to hang there when they decided. */
  hang: (id: string | null, picture: Picture | null, seen: string | null) => Promise<Hung>;
  /** Asks the account what became of `wanted`. `forGood`: what can still arrive is given up, so that it can say. Should
   * another window have sent it, it is `other` here: the player has not been shown that yet. */
  check: (wanted: string | null, seen: string | null, forGood?: boolean) => Promise<Hung>;
  /** Leaves in the frame what the player was shown to hang there. */
  letHang: (shown: string | null) => Promise<Hung>;
  /** What another device has put there hangs here as well. */
  follow: (saved: SavedRoom) => void;
  /** The wall of the room with this picture in the frame. */
  wall: (picture: Picture) => ReactNode;
}
/** `check` shows it on the wall. From there on it is `photo`, what everybody will see, that goes on.
 * `unsure`: nobody has said whether it hangs there. `changed`: what was to be taken down is not what hangs there now.
 * `still`: neither is it, but what the player has hung there before that. */
type Step = 'start' | 'unusable' | 'fit' | 'check' | 'sending' | 'hanging' | 'failed' | 'clash' | 'down' | 'taking' | 'stuck' | 'unsure' | 'changed' | 'still';

const lines = (text: string) => text.split('\n').map((line, i) => <span key={i}>{i > 0 && <br/>}{line}</span>);

export function PhotoFrame({ tabs, frame, stored, work, lost, close, hung }: {
  tabs: ReactNode;
  frame: ReturnType<typeof useFrame>;
  /** The frame itself is in the cabinet, and nobody else can see what is in it. */
  stored: boolean;
  work: PhotoWork;
  /** A drawing was chosen just now in place of `seen`, and no answer came. */
  lost?: { wanted: string | null; seen: string | null };
  close: () => void;
  hung: SayHung;
}) {
  // Whether a photo hangs there does not depend on whether it could be brought here to be looked at.
  const { picture, savedId } = frame, up = isPhoto(savedId ?? ''), now = up ? '사진' : '그림';
  // What the player was shown to hang there when they decided, and what they wanted there while there is no answer.
  const seen = useRef(lost ? lost.seen : work.known()), asked = useRef(false), wanted = useRef(lost ? lost.wanted : work.doubt());
  const [step, setStep] = useState<Step>(wanted.current === undefined ? 'start' : 'unsure');
  const [busy, setBusy] = useState(false), [again, setAgain] = useState(false);
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null), [opening, setOpening] = useState(false);
  const [crop, setCrop] = useState<Crop>({ fit: false, zoom: 1, x: 0, y: 0 });
  const [made, setMade] = useState<{ image: string; requestId: string } | null>(null);
  const [part, setPart] = useState(0), [said, setSaid] = useState('');
  const [other, setOther] = useState<SavedRoom | null>(null), [side, pick] = useState<'theirs' | 'mine' | null>(null);
  const theirs = usePicture(other?.room.frame ?? null, work.find);
  const theirsIsPhoto = isPhoto(other?.room.frame ?? ''), their = theirsIsPhoto ? '다른 사진' : hungName(other?.room.frame ?? null, theirs);
  const input = useRef<HTMLInputElement>(null), sending = useRef<AbortController | null>(null), live = useRef(true);
  // The id is kept with the photo: sent once more, it is the same photo and not another one.
  const sent = useRef<{ requestId: string; id: string } | null>(null);
  useEffect(() => { live.current = true; return () => { live.current = false; sending.current?.abort(); }; }, []);
  useEffect(() => () => photo?.close(), [photo]);

  /** What hangs there now, on the screen as well. Another window can have changed it since the last time it was drawn. */
  const shown = () => up ? savedId : work.known();
  async function choose(file: File | undefined) {
    if (!file) return;
    if (!asked.current) seen.current = shown();
    asked.current = false;
    setOpening(true);
    try {
      const next = await open(file);
      if (!live.current) { next.close(); return; }
      setPhoto(next); setCrop(filled(next)); setOther(null); setAgain(false); setStep('fit');
    } catch { if (live.current) setStep('unusable'); }
    if (live.current) setOpening(false);
  }
  // Another device can change the frame while the photos of this one are open.
  const ask = () => { seen.current = shown(); asked.current = true; input.current!.click(); };
  const chooser = <input ref={input} type="file" hidden accept={ACCEPT} aria-label="액자에 걸 사진" onChange={event => { void choose(event.target.files?.[0]); event.target.value = ''; }}/>;

  function look() {
    try { setMade({ image: develop(photo!, crop), requestId: crypto.randomUUID() }); setStep('check'); }
    catch { setStep('unusable'); }
  }
  function unsure(frame: string | null) { wanted.current = frame; setSaid(''); setStep('unsure'); }
  /** The frame was changed again before the player could choose, or for the first time. */
  function clash(saved: SavedRoom) { setAgain(!!other); setOther(saved); pick(null); setSaid(''); setStep('clash'); }
  /** Not what was to be taken down hangs there now. It stays until the player has seen it and says so once more. */
  function changed(saved: SavedRoom) {
    work.follow(saved);
    seen.current = saved.room.frame;
    setAgain(step === 'changed' || step === 'still'); setOther(saved); setSaid(''); setStep('changed');
  }
  /** Nothing has gone out. It can be tried again as soon as there is space. */
  function full() {
    setSaid(`이 기기의 저장 공간이 부족해요. 공간을 비우고 다시 걸어 주세요. ${work.doubt() === undefined ? `지금 걸린 ${now}은 그대로예요. ` : ''}고른 사진과 맞춘 자리도 남아 있어요.`);
    setStep('failed');
  }
  async function hang() {
    if (!work.ready()) { full(); return; }
    const { image, requestId } = made!, control = sending.current = new AbortController();
    try {
      if (sent.current?.requestId !== requestId) {
        setPart(0); setStep('sending');
        const id = await work.send(image, requestId, value => { if (live.current) setPart(value); }, control.signal);
        sent.current = { requestId, id };
      }
      if (!live.current || control.signal.aborted) return;
      setPart(1); setStep('hanging');
      const { id } = sent.current!, result = await work.hang(id, { id, answer: '내 사진', image, photo: { at: Date.now() } }, seen.current);
      if (!live.current) return;
      if (result.kind === 'kept') hung(work.putAway() ? PUT_AWAY : '사진을 걸었어요.', 'account');
      else if (result.kind === 'other') clash(result.saved);
      else if (result.kind === 'unknown') unsure(id);
      else if (result.kind === 'full') full();
      else { setSaid(result.kind === 'refused' ? result.message : ''); setStep('failed'); }
    } catch (error) {
      if (!live.current || control.signal.aborted) return;
      setSaid(error instanceof ApiFailure && error.status >= 400 && error.status < 500 ? error.message : '');
      setStep('failed');
    }
  }
  function stop() { sending.current?.abort(); setStep('check'); }
  function sure() { seen.current = shown(); setStep('down'); }
  async function takeDown() {
    const was = seen.current;
    setStep('taking');
    const result = await work.hang(null, null, was);
    if (!live.current) return;
    if (result.kind === 'kept') hung(`${was === null || isPhoto(was) ? '사진을' : '그림을'} 내리고 기본 그림을 걸었어요.`, 'account');
    else if (result.kind === 'other') changed(result.saved);
    else if (result.kind === 'unknown') unsure(null);
    else { setSaid(result.kind === 'refused' ? result.message : ''); setStep('stuck'); }
  }
  /** Asks what became of it, and has it settled: it hangs there, or it never will. `down`: a photo that hangs there
   * comes down, but only the one that this was about. The player has not been told of any other yet. */
  async function ascertain(down: boolean) {
    const frame = wanted.current!, was = seen.current;
    setBusy(true); setSaid('');
    const result = await work.check(frame, was, true);
    if (!live.current) return;
    setBusy(false);
    if (result.kind === 'unknown') { setSaid('아직 확인하지 못했어요. 잠시 뒤에 다시 눌러 주세요.'); return; }
    if (result.kind === 'refused') { setSaid(result.message); return; }
    if (result.kind === 'rival') return;
    const there = seen.current = work.known(), photo = isPhoto(there ?? '');
    if (down && photo) {
      if (result.kind === 'other') changed(result.saved);
      else if (result.kind === 'kept' || !isPhoto(frame ?? '')) void takeDown();
      else setStep('still');
      return;
    }
    const hangs = result.kind === 'kept' || (result.kind === 'other' && there === frame);
    if (result.kind === 'other' && !hangs) hung('다른 기기에서 액자를 먼저 바꿨어요.');
    else if (hangs) hung(photo ? work.putAway() ? PUT_AWAY : '사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.' : frame === null ? '사진을 내리고 기본 그림을 걸었어요.' : '고른 그림을 걸었어요.');
    else if (frame === null && photo) setStep('stuck');
    else if (!down && made && sent.current?.id === frame) setStep('failed');
    else hung(photo ? work.putAway() ? PUT_AWAY : '전에 걸어 둔 사진이 그대로 걸려 있어요.' : '사진은 걸려 있지 않아요.');
  }
  /** Leaves in the frame what the player was shown to hang there, and says so once the account has. */
  async function letHang(shown: string | null, name: string, moved: (saved: SavedRoom) => void) {
    setBusy(true); setSaid('');
    const result = await work.letHang(shown);
    if (!live.current) return;
    setBusy(false);
    if (result.kind === 'kept') hung(`${object(name)} 그대로 두었어요.`);
    else if (result.kind === 'other') moved(result.saved);
    else if (result.kind !== 'rival') setSaid(result.kind === 'refused' ? result.message : '액자를 확인하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
  }
  function leave() {
    void letHang(seen.current, step === 'still' ? '전에 건 사진' : their, saved => {
      if (saved.room.frame !== null) { changed(saved); return; }
      // Nothing is left that could be taken down.
      work.follow(saved);
      hung('다른 기기에서 액자를 먼저 바꿨어요.');
    });
  }
  function decide() {
    const shown = other!.room.frame;
    if (side === 'mine') { seen.current = shown; void hang(); } else void letHang(shown, their, clash);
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
        <p className="mr-aside">끝날 때까지 지금 걸린 {now}이 그대로 보여요.</p>
      </> : <div className="mr-heed"><strong>액자에 걸면 예굼방의 다른 플레이어도 이 사진을 볼 수 있어요.</strong>
        <p>다른 사람의 얼굴이나 개인정보가 담긴 사진은 허락 없이 올리지 말아 주세요.</p></div>}</div>
    </Window>;
  }

  if (step === 'failed') return <Ask key="failed" kind="mr-told" title="사진을 걸지 못했어요" back="취소" go="다시 걸기" onBack={() => setStep('check')} onGo={() => void hang()}>
    {said || <>지금 걸린 {now}은 그대로예요. 고른 사진과 맞춘 자리도 남아 있어요.</>}</Ask>;
  if (step === 'stuck') return <Ask key="stuck" kind="mr-told" title="사진을 내리지 못했어요" back="닫기" go="다시 내리기" onBack={() => setStep('start')} onGo={() => void takeDown()}>
    {said || (work.putAway() ? '사진이 아직 액자에 있어요. 액자를 보관하는 동안에는 다른 플레이어에게 보이지 않아요.' : '아직 액자에 걸려 있어서 다른 플레이어도 볼 수 있어요.') + ' 인터넷 연결을 확인하고 다시 내려 주세요.'}</Ask>;

  if (step === 'unsure') return <Window key="unsure" title={wanted.current === null ? '내려갔는지 확인하지 못했어요' : isPhoto(wanted.current!) ? '걸렸는지 확인하지 못했어요' : '바뀌었는지 확인하지 못했어요'}
    kind="mr-ask mr-told" busy={busy} close={close} footer={<div className="mr-pair">
      <button type="button" className="mr-button quiet" disabled={busy} onClick={() => void ascertain(true)}>사진 내리기</button>
      <button type="button" className="mr-button" disabled={busy} onClick={() => void ascertain(false)}>{busy ? '확인하는 중…' : '다시 확인'}</button></div>}>
    <p>{isPhoto(wanted.current ?? '') ? '걸렸다면' : '걸려 있다면'} 다른 플레이어에게 보일 수 있어요. 인터넷 연결을 확인하고 다시 확인해 주세요.</p>
    <p className="mr-small mr-bad" role="alert">{said}</p>
  </Window>;

  if (step === 'still' || (step === 'changed' && other)) {
    const still = step === 'still', shown = still ? picture : theirs, at = still ? picture?.photo?.at ?? null : Date.parse(other!.savedAt);
    const [day, time] = at === null ? [] : formatDayAndTime(new Date(at).toISOString()), name = still ? '전에 건 사진' : their, one = still || theirsIsPhoto ? '사진' : '그림';
    return <Ask key={'changed-' + seen.current} kind="mr-told mr-clash" title={still ? '전에 건 사진이 걸려 있어요' : '액자가 먼저 바뀌었어요'} back="그대로 두기" go={one + ' 내리기'}
      busy={busy} close={close} onBack={leave} onGo={() => void takeDown()}
      more={<><div className="mr-instead"><span className="mr-two-art" data-photo={one === '사진'}>{shown && <img src={shown.image} alt=""/>}</span>
        <strong>{name}</strong>{day && <small>{day}<br/>{time}</small>}</div>{said && <p className="mr-small mr-bad" role="alert">{said}</p>}</>}>
      {still ? '방금 고른 사진은 걸리지 않았어요.' : again ? `그사이 다른 기기에서 ${toward(their)} 또 바꿨어요.` : `다른 기기에서 ${object(their)} 먼저 걸었어요.`}<br/>
      이 {object(one)} 내리고 기본 그림을 걸까요?</Ask>;
  }
  if (step === 'clash' && other) {
    const [day, time] = formatDayAndTime(other.savedAt), art = theirs?.image ?? (other.room.frame === null ? spriteSrc('drawing-0') : null);
    const cards = [['theirs', their, art, <>{day}<br/>{time}</>], ['mine', '고른 사진', made!.image, '이 화면']] as const;
    // One that has changed again is another question, also for whoever hears it.
    return <Ask key={'clash-' + other.revision} kind="mr-told mr-clash" title="액자가 먼저 바뀌었어요" back="다른 사진 고르기" go="고른 쪽 걸기" ready={!!side} busy={busy} onBack={ask} onGo={decide}
      more={<><ul className="mr-choices mr-two">{cards.map(([id, label, image, from]) => <li key={id}>
        <button type="button" aria-pressed={side === id} disabled={busy} onClick={() => pick(id)}><span className="mr-two-art" data-photo={id === 'mine' || theirsIsPhoto}>{image && <img src={image} alt=""/>}</span>
          <strong>{label}</strong><small>{from}</small></button></li>)}{chooser}</ul>{said && <p className="mr-small mr-bad" role="alert">{said}</p>}</>}>
      {again ? <>그사이 다른 기기에서 {toward(their)} 또 바꿨어요.</> : <>다른 기기에서 {object(their)} 먼저 걸었어요.</>}<br/>어느 쪽을 걸까요?</Ask>;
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

  const image = up && picture?.photo ? picture : null, at = image?.photo?.at ?? null;
  return <Window key="list" title="액자" kind="mr-frame mr-photo-now" close={close} footer={up ? <div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={sure}>사진 내리기</button>
    <button type="button" className="mr-button" disabled={opening} onClick={ask}>{opening ? '여는 중…' : '사진 바꾸기'}</button></div>
    : <><button type="button" className="mr-button" disabled={opening} onClick={ask}>{opening ? '사진을 여는 중…' : '사진 고르기'}</button>
      <p>JPEG · PNG · WebP 한 장, 10MB까지 고를 수 있어요.</p></>}>
    {tabs}
    {up ? <figure className="mr-mine">{image ? <img src={image.image} alt="액자에 걸어 둔 내 사진"/>
      : frame.lost ? <div className="mr-missing" role="alert"><strong>사진을 불러오지 못했어요</strong>
        <p>사진은 그대로 {stored ? '있어요. 지금은 나만 볼 수 있어요.' : <>걸려 있어요.<br/>다른 플레이어에게는 보일 수 있어요.</>}</p>
        <button type="button" onClick={frame.reload}>다시 불러오기</button></div>
      : <div className="mr-missing" role="status"><p>사진을 불러오는 중이에요</p></div>}
      <figcaption>{stored ? <><i data-stored="true">보관 중</i>지금은 나만 볼 수 있어요</> : <><i>전시 중</i>{!image ? '내 사진이 걸려 있어요' : at !== null && `${formatDayAndTime(new Date(at).toISOString())[0]}에 걸었어요`}</>}</figcaption></figure>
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
