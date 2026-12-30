import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ROOM_RULES } from '../../shared/balance';
import { dollName } from '../../shared/dolls';
import { forDome, isPhoto, type SavedRoom } from '../../shared/myroom';
import type { RoomState } from '../../shared/types';
import { api, ApiFailure, refusedByServer } from '../api';
import { useCatchmind } from '../catchmind';
import { useDesktop } from '../desktop/viewport';
import { RoomDesk, RoomOwner, roomTheme } from './RoomDesk';
import { Coin } from '../components/UI';
import { Tick, type Accent, type Happening } from './accents';
import { ask, canHang, check as inquire, doubtOf, doubtsOf, hang, isLatest, isNew, isOnDevice, isPutAway, knownDolls, knownFrame, letHang, receive, send, take, unsent, type Hung } from './account';
import { art, everyTurn, floorOf, inRoom, isLoaded, load, loadQuietly, looksTheSame, shadow, spriteSrc, wallsOf, type Looks } from './art';
import { Cabinet, Thumbnail } from './Cabinet';
import { Choice, candidate, showing, Wall } from './Choice';
import { DollDisplay } from './DollDisplay';
import { bare, placedText, placeInDome, readDisplay, spare, tidy, type Display } from './dolls';
import { CaseAway, DomeCase, DomeShop, MoveOver, ShelfAway, Where, type Bought, type CaseSale } from './DomeCase';
import { Dress, isPerson, personTab, type Tab } from './Dress';
import { everyPose } from './figure';
import { Icon, type IconName } from './Icons';
import { isTrouble, KeptNote, type Kept } from './Kept';
import { distance, ids, loadRoom, misplaced, move, piece, position, putBack, readRoom, resize, restore, rotate, saveRoom, saveSteps, seats, stepsKey, roomKeyOf as keyOf, storePiece, type Id, type Layout } from './layout';
import { plain, type Look } from '../../shared/room-looks';
import { trapped } from './navigation';
import { gather, needed, pictures } from './needs';
import type { PhotoWork } from './PhotoFrame';
import { finder, usePicture, type FindPicture, type Gallery, type Picture } from './picture';
import { PictureFrame, useFrame } from './PictureFrame';
import { camera, homeCamera, Scene, type Draft } from './Scene';
import { planSeat } from './seating';
import { RoomSoundButton, useRoomSound } from './sound';
import { StockBoard, type BoardMarket } from './StockBoard';
import { read, write } from './storage';
import { Guestbook, GuestButton, useGuestbook } from './Guestbook';
import { useBackKey } from './useBackKey';
import { useCounts, type CollectionSource } from './useCounts';
import { places, useWalk, type Tone, type Visit } from './useWalk';
import { WalkStick } from './WalkStick';
import { copy, roomLink } from './invite';
import { LinkWindow } from './Link';
import { Ask, Window } from './Window';
import { and, object, PUT_AWAY, topic, toward } from './words';
import './myroom.css';

interface RoomProps {
  /** The desktop header can change tabs while the furniture editor is still open. */
  exitGuard?: React.RefObject<((navigate: () => void) => void) | null>;
  displayName: string;
  onChat?: () => void;
  /** Shown in the corner; the room itself never changes it. */
  gold?: number;
  /** Gold was spent here, so what the app shows has to be asked for again. */
  onSpent?: () => void;
  onBack?: () => void;
  onClaw: () => void;
  /** To the collection of dolls. */
  onBook?: () => void;
  /** To the rooms of the others, where there are any. */
  onVisits?: () => void;
  onVisit?: (id: string) => void;
  onAccountChanged?: () => void;
  /** A doll that the player wants to put on show here. They have come for that. */
  bring?: number;
  collection: CollectionSource;
  market: BoardMarket;
}

export default function GameRoom(props: RoomProps) {
  const { myGallery } = useCatchmind();
  const owner = props.collection.kind === 'account' ? props.collection.userId : null;
  const find = useMemo(() => finder(owner, myGallery), [owner, myGallery]);
  // Resolve the storage key before mounting a room. A returning player must
  // never see or update the trial layout while the launch state is in flight.
  const [entry, setEntry] = useState<RoomState | null>();
  // A room that another device has kept, where this one has a room of its own as well.
  const [rival, setRival] = useState<SavedRoom | null>(null), [greeting, setGreeting] = useState('');
  useEffect(() => {
    if (owner === null) return;
    let active = true;
    ask(owner, lab => keyOf(owner, lab)).catch(() => null).then(async state => {
      if (!active) return;
      const key = keyOf(owner, state?.lab ?? ROOM_RULES.lab), saved = state?.saved ?? null;
      // Without an answer the room of this browser opens, and is compared the next time.
      if (state && !receive(key, saved) && saved) {
        await pictures([readRoom(saved.room.layout), loadRoom(key)]);
        if (!active) return;
        setRival(saved);
      }
      setEntry(state);
    });
    return () => { active = false; };
  }, [owner]);
  const lab = owner === null || (entry?.lab ?? ROOM_RULES.lab), roomKey = keyOf(owner, lab);
  // Remembered here, and not in the address: coming back to this page later is not coming with a doll again.
  const [bring, setBring] = useState(props.bring);
  useEffect(() => {
    if (!props.bring) return;
    setBring(props.bring);
    window.location.replace(window.location.hash.replace(/\/dolls\/\d+$/, ''));
  }, [props.bring]);
  const [sounds, setSounds] = useState(false);
  if (owner !== null && (entry === undefined || rival)) return <main className="myroom" aria-label="내 방" aria-busy={!rival}>
    <span className="mr-hill" aria-hidden="true"/>
    <header className="mr-top">
      <div className="mr-left">
        {props.onBack && <button type="button" className="mr-icon" aria-label="홈으로" onClick={props.onBack}><Icon name="back"/></button>}
        <RoomSoundButton open={sounds} setOpen={setSounds}/>
      </div>
      <h1>내 방</h1>
    </header>
    {rival ? <Entrance owner={owner} roomKey={roomKey} lab={lab} saved={rival} find={find} onOther={setRival} onBack={props.onBack}
      enter={text => { setGreeting(text); setRival(null); }}/>
      : <div className="mr-notice" role="status"><span data-tone="going">방을 불러오는 중이에요.</span></div>}
  </main>;
  return <MyRoom key={roomKey} {...props} gallery={myGallery} find={find} roomKey={roomKey} lab={lab} paid={lab ? null : entry ?? null} takenDown={entry?.takenDown ?? null} roomId={entry ? entry.roomId ?? null : undefined}
    greeting={greeting} onRival={saved => { setSounds(false); setRival(saved); }} sounds={sounds} setSounds={setSounds} bring={bring} onBrought={() => setBring(undefined)}/>;
}

/** Before the room opens: this device and the account each have a room that was decorated. */
function Entrance({ owner, roomKey, lab, saved, find, onOther, onBack, enter }: {
  owner: string; roomKey: string; lab: boolean; saved: SavedRoom; find?: FindPicture;
  onOther: (saved: SavedRoom) => void; onBack?: () => void; enter: (text: string) => void;
}) {
  const [own] = useState(() => ({ layout: loadRoom(roomKey), ...showing(readDisplay(read(roomKey + ':dolls')) ?? bare), frame: read(roomKey + ':frame'),
    name: '이 기기의 방', from: '아직 저장 전' }));
  const theirs = candidate(saved, usePicture(saved.room.frame, find)), mine = { ...own, picture: usePicture(own.frame, find) };
  const [busy, setBusy] = useState(false), [trouble, setTrouble] = useState(''), [again, setAgain] = useState(false);
  async function choose(over: boolean) {
    setBusy(true); setTrouble('');
    const sent = await (over ? send({ owner, key: roomKey, lab, over: saved }) : take(owner, roomKey, lab, saved));
    if (sent.kind === 'other') await pictures([readRoom(sent.saved.room.layout)]);
    setBusy(false);
    if (sent.kind === 'kept') enter(over ? '이 기기의 방을 계정에 저장했어요.' : broughtIn(again));
    else if (sent.kind === 'other') { setAgain(true); onOther(sent.saved); }
    else setTrouble(sent.kind === 'refused' ? sent.message : sent.kind === 'unknown' ? NOT_KNOWN : over ? NOT_KEPT : NOT_FETCHED);
  }
  return <Choice theirs={theirs} mine={mine} revision={saved.revision} again={again} busy={busy} trouble={trouble}
    back="홈으로" onBack={() => onBack?.()} onMine={() => void choose(true)} onTheirs={() => void choose(false)}>
    계정에 저장한 방과 이 기기의 방이 달라요.<br/>고르지 않은 방은 사라져요.</Choice>;
}
const NOT_KEPT = '저장하지 못했어요. 두 방은 그대로 있어요.', NOT_FETCHED = '방을 불러오지 못했어요. 두 방은 그대로 있어요.',
  NOT_KNOWN = '저장됐는지 확인하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
const broughtIn = (again: boolean) => again ? '새로 바뀐 방을 불러왔어요.' : '먼저 저장한 방을 불러왔어요.';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const KEEPING = '진열을 저장하고 있어요…', TIGHT = '여긴 자리가 좁아요. 조금 옮겨 볼까요?';
/** She turns to what she came for, and only then does its window open. */
const ARRIVAL = 420;
/** How long the player has to leave the dolls alone before they are sent, and how long after a
 * failure they are sent again. */
const PAUSE = 700, AGAIN = 30_000;

/** What was sent to the frame of a room without an answer, as far as the player knows of it in this window: it went out
 * from here, or it was still open when the room was opened first. What another window sends after that is not among it. */
const sentHere = new Map<string, Set<string | null>>();
function ownDoubts(key: string) {
  const own = sentHere.get(key) ?? new Set(doubtsOf(key));
  sentHere.set(key, own);
  return own;
}

/** What was chosen while decorating and is not here yet. Only trials choose a size. */
interface Wish { look: Look; size?: number }
/** In the room itself only what went wrong is said. */
const unkept = { saving: '', kept: '', here: '바꾼 내용을 아직 저장하지 못했어요. 이 기기에는 남아 있어요.', nowhere: '바꾼 내용을 아직 저장하지 못했어요. 새로고침하면 사라질 수 있어요.' };
const menu: { tab: Tab | null; name: string; icon: IconName }[] = [
  { tab: null, name: '가구함', icon: 'drawers' }, { tab: 'paper', name: '방', icon: 'home' }, { tab: 'who', name: '캐릭터', icon: 'person' }];

function MyRoom({ exitGuard, displayName, onChat, gold, onSpent, onBack, onClaw, onBook, onVisits, onVisit, onAccountChanged, bring, onBrought, collection, gallery, find, market, roomKey, lab, paid, takenDown, roomId, greeting, onRival, sounds, setSounds }: RoomProps & {
  gallery?: Gallery; find?: FindPicture; roomKey: string; lab: boolean; paid: RoomState | null;
  /** The photo that an operator has taken out of the frame, if nothing hangs there since. */
  takenDown: string | null;
  /** Where others visit this room. null: nobody does. Without an answer from the server it is not known. */
  roomId: string | null | undefined;
  /** Said once the room is there. */
  greeting: string;
  /** The account turned out to have another room, and the player has to choose. */
  onRival: (saved: SavedRoom) => void;
  /** Whether 소리와 음악 is open. */
  sounds: boolean;
  setSounds: (open: boolean) => void;
  /** The doll that somebody came with has been asked about. */
  onBrought: () => void;
}) {
  const owner = collection.kind === 'account' ? collection.userId : null;
  const [layout, setLayout] = useState(() => loadRoom(roomKey));
  const [fresh] = useState(() => read(roomKey) === null && read(stepsKey(roomKey)) === null);
  const room = useRef(layout);
  // What the room was before decorating began; null while living in it.
  const [before, setBefore] = useState<Layout | null>(null);
  const [past, setPast] = useState<Layout[]>([]);
  const [future, setFuture] = useState<Layout[]>([]);
  const [selected, setSelected] = useState<Id | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [covered, setCovered] = useState(false);
  const [tip, setTip] = useState<{ text: string; bad?: boolean } | null>(null);
  const [asking, setAsking] = useState<'undo' | 'unsaved' | 'unsure' | 'newer' | 'rival' | 'expand' | 'taken' | 'opened'
    | 'where' | 'swap' | 'away' | 'unshown' | 'buy' | 'cased' | null>(null);
  const [cabinet, setCabinet] = useState(false);
  const [panel, setPanel] = useState<Tab | null>(null);
  const [visit, setVisit] = useState<{ id: Visit; open: boolean } | null>(null);
  const [view, setView] = useState(homeCamera);
  /** `kept`: what it is about has been saved, and that is ticked. */
  const [notice, setNotice] = useState<{ text: string; tone: Tone; kept?: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const edit = before !== null;
  const sound = useRoomSound(), [accent, setAccent] = useState<Accent | null>(null), accents = useRef(0);
  function show(what: Happening) { setAccent({ ...what, n: ++accents.current } as Accent); }

  const frame = useFrame(roomKey, gallery, find, owner === null);
  // What hangs there may still be on its way. The picture the frame began with would say that nothing does.
  const looks: Looks = { framed: !!frame.savedId };
  // The cabinet in the room fills up once the player has seen their dolls in it.
  const dollKey = roomKey + ':dolls';
  function keptDolls(): Display {
    const saved = readDisplay(read(dollKey)) ?? bare;
    return collection.kind === 'preview' ? tidy(saved, collection.counts) : saved;
  }
  const [display, setDisplay] = useState(keptDolls);
  // The preview's sample dolls stand in the room as well, but in places of their own.
  const [example, setExample] = useState(false), [sample, setSample] = useState<Display>(bare);
  /** Whether it was kept, and not only shown. */
  function showDolls(next: Display): boolean {
    if (example) { setSample(next); return true; }
    setDisplay(next);
    const text = JSON.stringify(next), kept = text === read(dollKey) || write(dollKey, text);
    seen.current[dollKey] = text;
    // A player's dolls go to the account as well. The preview has only this browser.
    return kept || owner !== null;
  }

  const say = useCallback((text: string, tone: Tone, ms = tone === 'blocked' ? 2600 : 2100, kept = false) => {
    window.clearTimeout(timer.current);
    setNotice({ text, tone, kept });
    timer.current = window.setTimeout(() => setNotice(null), ms);
  }, []);
  const hush = useCallback(() => { window.clearTimeout(timer.current); setNotice(null); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  /** Only for what the player asked to have kept, and only once it is. */
  function sayKept(text: string, tone: Tone = 'done', ms?: number) { say(text, tone, ms, true); sound?.play('saved'); }

  function put(next: Layout) { room.current = next; setLayout(next); }

  // ---------- 다른 창 ----------
  // The same room can be open in two windows. This is what was kept when this one last
  // looked: anything else there now is the other one's.
  const seen = useRef<Record<string, string | null>>({ [roomKey]: read(roomKey), [dollKey]: read(dollKey) });
  function newer(key: string) { const now = read(key); return now !== null && now !== seen.current[key]; }
  const [stale, setStale] = useState(false);
  function look() {
    if (newer(roomKey)) setStale(true);
    // The other window has heard what became of the photo.
    if (cleared()) say(...standing());
    if (newer(dollKey)) followSmall();
    else if (!frame.follow()) return;
    leaveToOther();
  }
  function followDolls() {
    seen.current[dollKey] = read(dollKey);
    setDisplay(keptDolls());
  }
  /** The dolls and the drawing as they are kept now. */
  function followSmall() { followDolls(); frame.follow(); }

  // ---------- 계정 ----------
  // The furniture goes to the account when decorating is finished. The dolls, the drawing and a
  // room from before accounts kept one are sent by themselves, once nothing is going on here.
  const alive = useRef(true), tried = useRef<string | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  /** What another window has changed is that window's to send. Seen between the room and the note
   * that the account has it, it would go out from here once more. Should the other one never send
   * it, it goes with the next change here, or when the app is next looked at. */
  function leaveToOther() { tried.current = unsent(roomKey); }
  /** What the account has now. It comes in like what another window has kept. */
  function meet(saved: SavedRoom | null): boolean {
    // While decorating nothing changes underneath. Saving will find the other room.
    if (now.current.edit || now.current.hanging || !alive.current) return false;
    const latest = !!saved && isLatest(roomKey, saved);
    if (!latest) {
      tried.current = null;
      if (!receive(roomKey, saved)) { onRival(saved!); return false; }
      if (newer(roomKey)) setStale(true);
      followSmall();
    }
    if (cleared()) say(...standing());
    return !latest;
  }
  // What became of the last change to the dolls or the drawing.
  const [kept, setKept] = useState<Kept | null>(null);
  /** What was said about a drawing that has just been hung. The account has not heard of it yet. */
  const drawingHung = useRef<string | null>(null);
  async function sync() {
    const waiting = owner === null || now.current.edit ? null : unsent(roomKey);
    // Whatever could not be sent is tried again with the next change, or when the app is next looked at.
    if (owner === null || !waiting || waiting === tried.current) return;
    tried.current = waiting;
    setKept({ state: 'saving' });
    const drawing = drawingHung.current;
    drawingHung.current = null;
    const moving = isNew(roomKey), sent = await send({ owner, key: roomKey, lab });
    if (!alive.current) return;
    if (cleared()) say(...standing());
    // Something else was chosen meanwhile. That is on its way next, and says how it went.
    const more = unsent(roomKey) !== null, furniture = read(roomKey);
    setKept(sent.kind === 'kept' ? { state: more ? 'saving' : 'kept' } : sent.kind === 'refused' ? { state: 'refused', message: sent.message }
      : sent.kind === 'other' ? null : { state: isOnDevice(roomKey) ? 'here' : 'nowhere' });
    if (sent.kind === 'kept' && moving) say('이 기기에서 꾸민 방을 계정에 저장했어요.', 'done', 3600);
    else if (sent.kind === 'kept' && !more && drawing) sayKept(drawing);
    else if (sent.kind === 'other' && meet(sent.saved)) {
      // What the account had was sent from here before. It has not heard yet what was chosen, or taken back, after that.
      const again = unsent(roomKey) !== null;
      if (again) void sync();
      if (!again || read(roomKey) !== furniture) say('다른 기기에서 꾸민 방을 불러왔어요.', 'info', 3600);
    }
  }
  // Dolls that were put somewhere, or taken out, with the window already closed. Whether they are kept is said in the room.
  const [putting, setPutting] = useState<{ before: Display; next: Display; text: string } | null>(null);
  function putDolls(next: Display, text: string) {
    const before = example ? sample : display;
    closeWindow(); setAsking(null);
    const here = showDolls(next), changed = !same(before, next);
    if (owner === null || !changed) { if (here && changed) sayKept(text, 'done', 3600); else say(text, 'done', 3600); return; }
    setKept(null);
    setPutting({ before, next, text });
    say(KEEPING, 'going', 60_000);
  }
  useEffect(() => {
    if (!putting || edit || kept?.state === 'saving') return;
    const settled = !same(display, putting.next) ? 'other' : unsent(roomKey) === null ? 'kept' : null;
    if (settled) {
      setPutting(null);
      setAsking(value => value === 'unshown' ? null : value);
      if (settled === 'kept') sayKept(putting.text, 'done', 3600);
    } else if (isTrouble(kept) && !asking) { hush(); setAsking('unshown'); }
  }, [putting, kept, display, edit, asking]);
  function putAgain() { setAsking(null); say(KEEPING, 'going', 60_000); retry(); }
  /** The account hears of it as well when nobody knows whether it had the change (`dollsSent` in account.ts), now or the next
   * time that the room is opened. */
  function takeBack(before: Display) {
    setPutting(null); setKept(null);
    setAsking(value => value === 'unshown' ? null : value);
    tried.current = null;
    showDolls(before);
    say('옮기기 전 자리로 되돌렸어요.', 'info');
  }
  /** What could not be sent goes out once more, with nothing changed. */
  function retry() { tried.current = null; void sync(); }
  // A photo goes up, and comes down, only once the account says so: others are looking at it.
  const [hanging, setHanging] = useState(false);
  // A photo was sent up or down and no answer came. The others may see one, so that stays in sight.
  const [doubt, setDoubt] = useState(() => owner === null ? undefined : doubtOf(roomKey));
  const [own] = useState(() => ownDoubts(roomKey));
  // Whether nobody else sees the frame, in the room that the account has. The one on the screen can be behind that: as
  // long as a window is open it waits. What the window says about it does not.
  const [putAway, setPutAway] = useState(() => owner !== null && isPutAway(roomKey));
  const unsure = doubt !== undefined && !hanging;
  /** Whether the account has answered meanwhile, whatever it was that was asked. The same room as before is no answer:
   * what was sent can still arrive. With a window open nobody could be told, so it waits until that is closed. */
  function cleared(): boolean {
    setPutAway(owner !== null && isPutAway(roomKey));
    if (now.current.open) return false;
    const left = doubtOf(roomKey);
    if (left === undefined) own.clear();
    setDoubt(left);
    return now.current.unsure && left === undefined;
  }
  /** What the others see in the frame, as the account has said last: also whether the frame itself is out in the room. */
  const standing = (): [string, Tone, number] => !isPhoto(knownFrame(roomKey) ?? '') ? ['사진은 걸려 있지 않아요.', 'info', 3600]
    : isPutAway(roomKey) ? [PUT_AWAY, 'info', 3600] : ['사진이 걸려 있어요. 다른 플레이어도 볼 수 있어요.', 'done', 3600];
  /** Whatever came into this browser along with the answer shows in the room as well. */
  async function settle(job: Promise<Hung>, put?: { id: string | null; picture: Picture | null }): Promise<Hung> {
    setHanging(true);
    const sent = await job;
    if (!alive.current) return sent;
    setHanging(false);
    // Another window may have had an answer. Nobody has told this one, so here it stays in sight until somebody has.
    const left = doubtOf(roomKey);
    if (left === undefined && sent.kind !== 'unknown') own.clear();
    setDoubt(last => left === undefined && sent.kind === 'unknown' ? put ? put.id : last : left);
    setPutAway(isPutAway(roomKey));
    if (sent.kind === 'rival') { onRival(sent.saved); return sent; }
    if (sent.kind === 'kept') setKept(null);
    if (newer(roomKey)) setStale(true);
    followDolls();
    if (sent.kind === 'kept' && put?.picture) frame.settle(put.id, put.picture); else frame.follow();
    return sent;
  }
  const work: PhotoWork | undefined = owner !== null && find ? {
    find,
    send: async (photo, requestId, progress, signal) => (await api.sendRoomPhoto(owner, { requestId, lab, photo }, progress, signal)).id,
    known: () => knownFrame(roomKey),
    doubt: () => doubtOf(roomKey),
    putAway: () => isPutAway(roomKey),
    ready: () => canHang(roomKey),
    hang: (id, picture, seen) => {
      const known = [seen, ...own] as const;
      own.add(id);
      return settle(hang(owner, roomKey, lab, id, known), { id, picture });
    },
    check: (wanted, seen, forGood) => settle(inquire(owner, roomKey, lab, wanted, [seen, ...own], forGood)),
    letHang: shown => settle(letHang(owner, roomKey, lab, shown)),
    follow(saved) {
      if (!receive(roomKey, saved)) { onRival(saved); return; }
      if (newer(roomKey)) setStale(true);
      followSmall();
      setDoubt(doubtOf(roomKey));
      setPutAway(isPutAway(roomKey));
      setKept(null);
    },
    wall: picture => <Wall layout={room.current} {...showing(display)} frame={picture.id} picture={picture}/>,
  } : undefined;

  const book = useGuestbook();
  const desktop = useDesktop();
  const open = !!visit?.open || !!book.page, now = useRef({ edit, hanging, unsure, open, look, meet, sync });
  now.current = { edit, hanging, unsure, open, look, meet, sync };
  // By itself this is asked again as well: when the connection is back, and now and then. It only looks. What is
  // on its way is not given up unless the player says so.
  const wasOpen = useRef(open);
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    if (!unsure || edit || open || !work) return;
    const again = async () => {
      if (document.visibilityState !== 'visible' || now.current.hanging) return;
      const { kind } = await work.check(doubt, knownFrame(roomKey));
      if (alive.current && kind !== 'unknown' && kind !== 'refused' && kind !== 'rival') say(...standing());
    };
    // Another window has heard of it while the one in here was open.
    if (closed && doubtOf(roomKey) === undefined) void again();
    const later = window.setInterval(again, AGAIN);
    window.addEventListener('online', again);
    return () => { window.clearInterval(later); window.removeEventListener('online', again); };
  }, [unsure, edit, open]);
  useEffect(() => {
    const changed = () => now.current.look();
    const seenAgain = () => {
      now.current.look();
      if (owner === null || document.visibilityState !== 'visible') return;
      ask(owner, lab => keyOf(owner, lab)).then(state => {
        if (!alive.current) return;
        tried.current = null;
        if (state?.lab === lab) now.current.meet(state.saved ?? null);
        void now.current.sync();
      }, () => { /* Without a connection the room stays as it is. */ });
    };
    window.addEventListener('storage', changed);
    document.addEventListener('visibilitychange', seenAgain);
    return () => { window.removeEventListener('storage', changed); document.removeEventListener('visibilitychange', seenAgain); };
  }, []);

  // ---------- 불러오기 ----------
  const names = needed(layout, looks), names0 = names.join();
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>(() => names.every(name => isLoaded(spriteSrc(name))) ? 'ready' : 'loading');
  const [attempt, setAttempt] = useState(0), [slow, setSlow] = useState(false), [, arrived] = useState(0);
  const ready = phase === 'ready';
  useEffect(() => {
    if (phase !== 'loading') return;
    let live = true;
    const late = window.setTimeout(() => setSlow(true), 250);
    Promise.all(names.map(name => load(spriteSrc(name)).then(() => { if (live) arrived(n => n + 1); })))
      .then(() => { if (live) setPhase('ready'); }, () => { if (live) setPhase('error'); });
    return () => { live = false; window.clearTimeout(late); };
  }, [phase, attempt]);
  useEffect(() => {
    if (!ready) return;
    if (greeting) say(greeting, 'done', 3600);
    else if (fresh && !lab) say('내 방이 생겼어요. 기본 물건은 모두 무료예요.', 'done', 4200);
    // A room from before places could be chosen only knows that there were dolls to see.
    if (owner !== null && read(dollKey) === '1') api.clawCollection(owner).then(({ counts }) => {
      if (read(dollKey) === '1') showDolls(tidy(bare, counts));
    }).catch(() => { /* Asked again next time. */ });
  }, [ready]);
  // An operator has taken a photo down while its owner was away. They are told once on every device.
  const takenKey = roomKey + ':taken', openedKey = roomKey + ':opened';
  // Nobody finds out by accident that the others can see their room.
  const untold = () => !!roomId && read(openedKey) === null;
  useEffect(() => {
    if (!ready) return;
    if (takenDown && read(takenKey) !== takenDown) setAsking('taken');
    else if (untold()) setAsking('opened');
  }, [ready, takenDown, roomId]);
  function noticed(open = false) {
    write(takenKey, takenDown);
    setAsking(!open && untold() ? 'opened' : null);
    if (open) setVisit({ id: 'drawing', open: true });
  }
  function told() { write(openedKey, '1'); setAsking(null); }

  // ---------- 초대 링크 ----------
  const [address, setAddress] = useState(roomId), [link, setLink] = useState<string | null>(null);
  const copied = () => { setLink(null); say('초대 링크를 복사했어요.', 'done'); };
  async function invite() {
    let id = address;
    if (!id && owner !== null) {
      // The room was opened without a connection.
      try { id = (await api.room(owner)).roomId; } catch { id = undefined; }
      if (!alive.current) return;
      if (!id) { say('초대 링크를 만들지 못했어요. 인터넷 연결을 확인해 주세요.', 'blocked', 3600); return; }
      setAddress(id);
    }
    const next = roomLink(id!);
    const done = await copy(next);
    if (!alive.current) return;
    if (done) copied(); else setLink(next);
  }
  // The directions she may walk in and the seats she may take. While she is being chosen, only the one she stands in.
  const poses = edit ? '' : everyPose(layout).join();
  useEffect(() => {
    if (!ready || !poses) return;
    let live = true;
    loadQuietly(poses.split(','), () => live).then(() => { if (live) arrived(n => n + 1); });
    return () => { live = false; };
  }, [ready, poses]);
  // What stands in the room, and then the sides it can be turned to.
  useEffect(() => {
    if (!ready) return;
    const around = ids.flatMap(id => id === 'girl' || layout[id].stored ? [] : everyTurn(id));
    loadQuietly([...names, ...around], () => true).then(() => arrived(n => n + 1));
  }, [ready, names0]);

  // ---------- 방 크기 ----------
  // Only purchased sizes are reconciled with the server. Trial sizes belong
  // to the saved layout, including when another window changes that layout.
  const [grown, setGrown] = useState(paid), known = useRef(paid);
  const levels = grown?.levels ?? ROOM_RULES.levels;
  const level = grown?.level ?? levels.findIndex(({ tiles }) => tiles === layout.size) + 1;
  const [asked, setAsked] = useState<'waiting' | 'failed' | null>(lab || paid ? null : 'failed');
  const [buying, setBuying] = useState(false);
  /** What the question on the screen is about. It never becomes a question about something else. */
  const [offer, setOffer] = useState<{ level: number; tiles: number; gold: number } | null>(null);
  function learn(state: RoomState) {
    if (lab || state.lab) return;
    const had = known.current;
    // Nothing that was paid for is ever taken back, so this answer is only an older one.
    if (had && (state.level < had.level || (had.dome?.receipt && !state.dome?.receipt))) return;
    known.current = state;
    setGrown(state);
    if (had && (state.level > had.level || (state.dome?.receipt && !had.dome?.receipt))) onSpent?.();
  }
  /** Whether the server has answered. */
  async function check(): Promise<boolean> {
    if (owner === null || lab) return false;
    setAsked('waiting');
    try {
      const state = await api.room(owner);
      if (state.lab) { setAsked('failed'); return false; }
      learn(state); setAsked(null); return true;
    } catch { setAsked('failed'); return false; }
  }
  useEffect(() => {
    const size = grown?.levels[grown.level - 1]?.tiles;
    if (!size || size === room.current.size) return;
    let live = true;
    gather(() => ({ ...room.current, size })).then(() => {
      if (!live) return;
      // Nothing of this can be undone, so every remembered step has the new size too.
      const wide = (one: Layout) => resize(one, size), all = (list: Layout[]) => list.map(wide);
      const larger = size > room.current.size;
      put(wide(room.current));
      setBefore(value => value && wide(value));
      setPast(all); setFuture(all);
      if (!larger) return;
      // The room as it was last kept grows as well, without what is being tried out now.
      const kept = read(roomKey);
      const text = saveRoom(roomKey, resize(loadRoom(roomKey), size));
      if (text && kept === seen.current[roomKey]) seen.current[roomKey] = text;
    }, () => { /* Tried again when the room is next opened. */ });
    return () => { live = false; };
  }, [grown]);
  function propose() {
    const next = levels[level];
    if (lab || !grown || asked || buying || !next?.gold) return;
    setOffer({ level: level + 1, tiles: next.tiles, gold: next.gold });
    setAsking('expand');
  }
  async function expand() {
    if (owner === null || lab || !grown || !offer || buying) return;
    const { level: to, tiles, gold: price } = offer;
    if (asked || level + 1 !== to || levels[level]?.gold !== price) {
      setAsking(null);
      say('방 넓히기 안내가 바뀌었어요. 다시 확인해 주세요.', 'blocked', 3600);
      return;
    }
    setBuying(true);
    let trouble = '';
    try { learn(await api.expandRoom(owner, to, price)); }
    catch (error) {
      // Refused, or perhaps done with the answer lost on its way. Only the server can tell.
      const refused = refusedByServer(error) && error instanceof Error ? error.message : null;
      setAsking(null);
      say(refused ?? '방이 넓어졌는지 확인하고 있어요.', refused ? 'blocked' : 'going', refused ? 3600 : 20_000);
      if (refused) onSpent?.();
      const answered = await check();
      trouble = refused ?? (answered ? '방을 넓히지 못했어요. 다시 시도해 주세요.' : '방이 넓어졌는지 확인하지 못했어요. 다시 확인해 주세요.');
    }
    setBuying(false);
    setAsking(null);
    if ((known.current?.level ?? 0) >= to) say(`방이 ${tiles}×${tiles}칸으로 넓어졌어요.`, 'done', 3600);
    else if (trouble) say(trouble, 'blocked', 3600);
  }

  // ---------- 유리 진열대 사기 ----------
  const caseSale: CaseSale = lab ? 'mine' : !grown ? undefined : grown.dome?.receipt ? 'mine' : grown.dome?.gold ?? null;
  const price = useRef(0), order = useRef<string | null>(null), [paying, setPaying] = useState(false);
  if (typeof caseSale === 'number') price.current = caseSale;
  /** What became of the order, as far as the server has said. */
  function outcome(): Bought {
    const receipt = known.current?.dome?.receipt, mine = order.current;
    if (!receipt) return 'no';
    order.current = null;
    return receipt === mine ? 'bought' : 'had';
  }
  async function buyCase(): Promise<Bought> {
    if (owner === null || lab) return 'no';
    // One order has one number, however often it is sent.
    order.current ??= crypto.randomUUID();
    try { learn(await api.buyDome(owner, order.current, price.current)); return outcome(); }
    catch (error) {
      const refused = refusedByServer(error) && error instanceof ApiFailure ? error : null;
      if (refused) onSpent?.();
      const answered = await check(), became = outcome();
      if (answered && became !== 'no') return became;
      if (!refused) return 'unsure';
      order.current = null;
      return refused.code === 'NOT_ENOUGH_GOLD' ? 'short' : { message: refused.message };
    }
  }
  const askAboutCase = async (): Promise<Bought> => await check() ? outcome() : 'unsure';

  // ---------- 걷기와 쓰기 ----------
  const walk = useWalk(ready && !edit && !open && !sounds, layout, (p, seat) => {
    const girl = { x: p.x, y: p.y, turn: room.current.girl.turn, seat: seat && { id: seat.id, slot: seat.slot } };
    put({ ...room.current, girl });
    saveSteps(roomKey, girl);
    // Only somebody who has just sat down arrives on a seat.
    if (seat) { show({ kind: 'sat', id: seat.id }); sound?.play('sit'); }
  }, say, id => { hush(); setVisit({ id, open: false }); }, () => sound?.play('step'));
  const moving = !!walk.frame || (!!walk.sit && walk.sit.phase !== 'seated');
  useEffect(() => {
    if (!visit || visit.open) return;
    if (moving) { setVisit(null); return; }
    const open = window.setTimeout(() => {
      // Closing the window brings the focus back to what it was opened from.
      document.querySelector<HTMLElement>(`[data-piece="${visit.id}"]`)?.focus({ preventScroll: true });
      setVisit({ id: visit.id, open: true });
      show({ kind: 'open', id: visit.id });
      sound?.play('inspect');
    }, ARRIVAL);
    return () => window.clearTimeout(open);
  }, [visit, moving]);
  const target = walk.frame?.target;
  const shown = !ready ? null : notice ?? (edit ? null
    : visit && !visit.open ? { text: `${places[visit.id]}에 도착했어요.`, tone: 'done' as const }
    : target ? { text: `${toward(places[target.id])} 가는 중이에요.`, tone: 'going' as const }
    : walk.frame?.path.length ? { text: '누른 곳으로 가는 중이에요.', tone: 'going' as const } : null);
  const sitting = !!walk.sit && walk.sit.phase !== 'rising';
  // What another window has kept comes in once nothing is going on here, and all at once.
  const resting = ready && !edit && !visit && !moving;
  useEffect(() => {
    if (!stale || !resting) return;
    let live = true;
    async function follow() {
      for (;;) {
        const text = read(roomKey), next = loadRoom(roomKey);
        await Promise.all(needed(next, looks).map(name => load(spriteSrc(name))));
        if (!live) return;
        // She may have set off in this very moment, before the screen shows it. Then it waits.
        if (walk.busy()) { await new Promise(resolve => setTimeout(resolve, 100)); continue; }
        if (read(roomKey) !== text) continue;
        const size = known.current?.levels[known.current.level - 1]?.tiles;
        // In one go: a key that is pressed next already belongs to the new room.
        flushSync(() => {
          put(size && size > next.size ? resize(next, size) : next);
          walk.settle(room.current);
          seen.current[roomKey] = text;
          setStale(false);
          leaveToOther();
        });
        // The other window has widened the room. How far, and what gold is left, the server knows.
        if (size && size < next.size) void check();
        return;
      }
    }
    follow().catch(() => { if (live) setStale(false); });
    return () => { live = false; };
  }, [stale, resting]);

  // The layout counts as well: a paid room is widened, and kept, without decorating.
  useEffect(() => { if (resting) void sync(); }, [resting, layout, display, frame.savedId]);
  // With the cabinet still open the dolls go out once the player has stopped choosing.
  const choosing = ready && !edit && !!visit?.open;
  useEffect(() => {
    if (!choosing) return;
    const pause = window.setTimeout(() => void sync(), PAUSE);
    return () => window.clearTimeout(pause);
  }, [choosing, display, frame.savedId]);
  // What was not kept is tried again by itself: when a window closes, when the connection is
  // back, and now and then.
  const troubled = isTrouble(kept);
  useEffect(() => {
    if (!troubled || edit) return;
    const again = () => { if (document.visibilityState === 'visible') { tried.current = null; void now.current.sync(); } };
    const later = window.setInterval(again, AGAIN);
    window.addEventListener('online', again);
    return () => { window.clearInterval(later); window.removeEventListener('online', again); };
  }, [troubled, edit]);

  // ---------- 꾸미기 ----------
  const [saving, setSaving] = useState(false), [rival, setRival] = useState<SavedRoom | null>(null);
  /** The player has been shown a room of another device before, and it has changed again. */
  const [again, setAgain] = useState(false), [trouble, setTrouble] = useState('');
  const theirs = usePicture(rival?.room.frame ?? null, find);
  const over = misplaced(layout).filter(id => !before || !same(before[id], layout[id]));
  const bad = edit ? over.length ? over : misplaced(layout) : [];
  const changed = edit && !same(before, layout);
  function select(id: Id | null) {
    if (id !== selected) { setTip(null); setCovered(false); }
    if (id) setPanel(null);
    setSelected(id);
  }
  /** Whether the room is another one now. */
  function commit(next: Layout): boolean {
    // Whatever was still on its way when decorating ended comes too late.
    if (!edit || saving) return false;
    // Read now: the updater below may only run once the room has already changed.
    const last = room.current;
    if (same(next, last)) return false;
    setPast(list => [...list.slice(-49), last]);
    setFuture([]);
    setTip(null);
    if (selected && next[selected].stored) select(null);
    put(next);
    return true;
  }
  const knocked = useRef(-Infinity);
  /** Furniture that now stands somewhere else settles there. Where there is no room for it, only that place is marked. */
  function set(id: Id, next: Layout) {
    const last = room.current;
    if (!commit(next) || id === 'girl' || (!last[id].stored && distance(position(last, id), position(next, id)) < .01)) return;
    if (misplaced(next).includes(id)) { show({ kind: 'tight', id }); return; }
    show({ kind: 'land', id });
    // An arrow key that is held down moves it many times a second.
    const now = performance.now();
    if (now - knocked.current > 120) sound?.play('place');
    knocked.current = now;
  }
  function step(from: Layout[], to: Layout[], setFrom: typeof setPast, setTo: typeof setPast, text: string) {
    const next = from.at(-1);
    if (!next) return;
    setTo([...to, room.current]);
    setFrom(from.slice(0, -1));
    setTip(null);
    if (selected && next[selected].stored) select(null);
    setAccent(null);
    put(next);
    say(text, 'info');
  }
  function undo() {
    // What is still on its way was the last thing done, so that is what is taken back.
    if (wanting.current) { want(null); say('한 단계 되돌렸어요.', 'info'); }
    else step(past, future, setPast, setFuture, '한 단계 되돌렸어요.');
  }
  function redo() { if (!wanting.current) step(future, past, setFuture, setPast, '한 단계 다시 했어요.'); }
  // What was pressed goes on only once its picture is here. Until then it is wanted, and
  // whatever is pressed meanwhile comes on top of it.
  const wanting = useRef<Wish | null>(null), [wanted, showWanted] = useState<Wish | null>(null);
  // Keep the starting arrangement for each preview in undo/redo history until
  // this picker closes. Trying smaller sizes must not strand items in the cabinet.
  const comparison = useRef<WeakMap<Layout, Layout> | null>(null);
  function want(wish: Wish | null) { wanting.current = wish; showWanted(wish); }
  async function wear(change: Partial<Look>, size = wanting.current?.size, done?: string) {
    const preview = comparison.current;
    const wish: Wish = { look: { ...(wanting.current?.look ?? room.current.look), ...change }, size };
    want(wish);
    try {
      await gather(() => ({ ...room.current, size: size ?? room.current.size, look: wish.look }));
      if (wanting.current !== wish) return;
      const now = room.current;
      const original = preview?.get(now) ?? now;
      const next = { ...resize(original, size ?? now.size), look: wish.look };
      if (commit(next)) { show({ kind: now.size === next.size ? 'style' : 'size', from: now }); sound?.play('style'); }
      preview?.set(room.current, original);
      if (done) say(done, 'done');
      if (now.size !== next.size) {
        const stored = ids.filter(id => !now[id].stored && next[id].stored).length;
        if (stored) say(`자리가 없는 물건 ${stored}개를 가구함에 넣었어요.`, 'info');
        else hush();
      }
    } catch { if (wanting.current === wish) say('그림을 불러오지 못했어요. 다시 눌러 주세요.', 'blocked', 3600); }
    if (wanting.current === wish) want(null);
  }
  function openPanel(tab: Tab) {
    comparison.current = lab && !isPerson(tab) ? new WeakMap() : null;
    select(null); hush(); setView(homeCamera); setPanel(tab);
  }
  function closePanel() {
    const name = panel && isPerson(panel) ? 'who' : 'paper';
    comparison.current = null;
    setPanel(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-menu=${name}]`)?.focus({ preventScroll: true }));
  }

  /** Whether decorating could begin. */
  function start(): boolean {
    if (stale) { say('다른 창에서 꾸민 방을 불러오고 있어요.', 'going'); return false; }
    hush();
    setVisit(null);
    setPutting(null);
    drawingHung.current = null;
    walk.enterEdit();
    setPast([]); setFuture([]); select(null); setView(homeCamera);
    setBefore(room.current);
    return true;
  }
  function leave() { next.current = null; setBrought(null); comparison.current = null; want(null); setPanel(null); setBefore(null); setAsking(null); setCabinet(false); setDraft(null); select(null); setView(homeCamera); }
  function cancel() {
    if (saving) return;
    if (changed) { setAsking('undo'); return; }
    leave();
  }
  /** `anyway` is the answer to being told that another window has kept a newer room. */
  function done(anyway = false) {
    setAsking(null);
    if (bad.length || wanting.current || saving) return;
    if (trapped(layout)) {
      select('girl');
      setTip({ text: '물건에 둘러싸여 걸을 수 없어요. 한쪽을 조금 비워 주세요.', bad: true });
      return;
    }
    if (!anyway && newer(roomKey)) { setStale(true); setAsking('newer'); return; }
    if (owner !== null) { void keep(); return; }
    const text = saveRoom(roomKey, layout);
    if (text) finish(text); else setAsking('unsaved');
  }
  /** Until the account has the room, decorating goes on and nothing is lost. `over` is the room
   * of another device that the player has chosen to give up for this one. */
  async function keep(over?: SavedRoom) {
    if (owner === null || saving) return;
    setSaving(true); setTrouble(''); select(null); setTip(null); hush();
    const sent = await send({ owner, key: roomKey, lab, layout, over });
    if (sent.kind === 'other') await pictures([readRoom(sent.saved.room.layout)]);
    if (!alive.current) return;
    setSaving(false);
    if (sent.kind === 'kept') {
      finish(read(roomKey)!); followSmall(); setKept(null);
      // Whatever was on its way to the frame has arrived by now or never will.
      if (cleared()) { const [text, ...how] = standing(); say(`저장했어요. ${text}`, ...how, true); }
    }
    else if (sent.kind === 'other') { setAgain(!!over); setRival(sent.saved); setAsking('rival'); }
    else if (over) setTrouble(sent.kind === 'refused' ? sent.message : sent.kind === 'unknown' ? NOT_KNOWN : NOT_KEPT);
    else if (sent.kind === 'refused') { setAsking(null); say(sent.message, 'blocked', 3600); }
    else setAsking(sent.kind === 'unknown' ? 'unsure' : 'unsaved');
  }
  function finish(text: string) {
    seen.current[roomKey] = text;
    setStale(false);
    // The room is kept as it is. She only has to be told what she cannot use in it.
    // Then to what it was put into the room for. An empty glass case that has just been put there wants a doll.
    const then = next.current ?? (before?.dome.stored && !display.dome ? 'dome' : null), doll = brought;
    const blocked = seats.find(id => !layout[id].stored && !planSeat(layout, layout.girl, id, position(layout, id)));
    leave();
    if (then && !layout[then].stored) { setBrought(doll); setVisit({ id: then, open: true }); sound?.play('saved'); }
    else if (blocked && changed) sayKept(`저장했어요. ${places[blocked]}에 앉으려면 앞쪽을 비워 주세요.`, 'info', 3600);
    else sayKept(owner === null ? '꾸민 방을 저장했어요.' : roomId === null ? '꾸민 방을 계정에 저장했어요.' : '저장했어요. 방문한 사람도 이 방을 봐요.');
  }
  async function giveUp(saved: SavedRoom) {
    if (owner === null || saving) return;
    setSaving(true); setTrouble('');
    const sent = await take(owner, roomKey, lab, saved);
    if (sent.kind === 'other') await pictures([readRoom(sent.saved.room.layout)]);
    if (!alive.current) return;
    setSaving(false);
    if (sent.kind === 'other') { setAgain(true); setRival(sent.saved); return; }
    if (sent.kind !== 'kept') { setTrouble(sent.kind === 'refused' ? sent.message : NOT_FETCHED); return; }
    leave();
    put(loadRoom(roomKey));
    walk.settle(room.current);
    seen.current[roomKey] = read(roomKey);
    setStale(false);
    followSmall();
    setKept(null);
    say(cleared() ? `${broughtIn(again)} ${standing()[0]}` : broughtIn(again), 'done', 3600);
  }
  function turn() {
    // She always looks out of the room when she stands still.
    if (!selected || selected === 'girl') return;
    const next = rotate(layout, selected), { name, kind } = piece(selected), p = layout[selected];
    if (!next) {
      const size = position(layout, selected);
      say(size.y < 620 ? '벽에 닿아서 여기서는 돌릴 수 없어요.' : '이 자리에서는 돌릴 수 없어요.', 'blocked');
      setTip({ text: '돌려도 자리가 좁아요. 빈 바닥으로 옮겨 볼까요?', bad: true });
      return;
    }
    // Nothing would move, so there is nothing to keep and nothing to take back either.
    if (looksTheSame(layout, next, selected)) { say(`${topic(name)} 돌려도 모습이 같아요.`, 'info'); return; }
    if (commit(next)) { show({ kind: 'turn', id: selected }); sound?.play('turn'); }
    if (kind === 'wall') {
      say(ids.some(id => id !== selected && next[id] !== layout[id]) ? '벽이 가득 차서 겹치는 장식과 자리를 바꿨어요.'
        : `${object(name)} 맞은편 벽에 걸었어요.`, 'done');
    } else if (!p.parent && distance(next[selected], p) > 12) say('벽이나 물건에 닿지 않게 조금 옮겨서 돌렸어요.', 'done');
    else say(`${object(name)} 돌렸어요.`, 'done');
  }
  function store() {
    if (!selected || selected === 'girl') return;
    const { name } = piece(selected), doll = selected === 'dome' ? display.dome : null, props = ids.filter(id => layout[id].parent === selected).length;
    const from = room.current;
    if (commit(storePiece(layout, selected))) show({ kind: 'away', id: selected, from });
    select(null);
    if (props) setTip({ text: '되돌리면 한 번에 모두 돌아와요.' });
    say(doll ? `진열대와 ${object(dollName(doll))} 함께 넣었어요.` : props ? `${and(name)} 위에 둔 물건 ${props}개를 넣었어요.` : `${object(name)} 가구함에 넣었어요.`, 'done');
  }
  const origin = selected && before ? before[selected] : null;
  const unmoved = !origin || !!origin.stored || same(origin, layout[selected!]);
  function home() {
    if (!selected || !before || unmoved) return;
    const next = putBack(layout, before, selected);
    if (!next) { setTip({ text: '처음 자리에 다른 물건이 있어요. 그 물건부터 옮겨 주세요.', bad: true }); return; }
    set(selected, next);
    say(ids.some(id => id !== selected && piece(id).kind === 'wall' && next[id] !== layout[id]) ? '겹치는 장식과 함께 처음 자리로 돌려놨어요.'
      : '처음 자리로 돌려놨어요.', 'done');
  }
  function choose(id: Id, sure = false) {
    setCabinet(false);
    if (id === 'dome' && layout.dome.stored && !sure) {
      if (caseSale !== 'mine') { openShop(); return; }
      if (display.dome) { setAsking('cased'); return; }
    }
    const inside = id === 'dome' && layout.dome.stored ? display.dome : null;
    if (layout[id].stored) {
      const next = restore(layout, id);
      if (!next) { say('빈자리가 부족해요. 다른 물건을 조금 옮겨 주세요.', 'blocked'); return; }
      set(id, next);
      say(`${object(piece(id).name)} 빈자리에 꺼냈어요.`, 'done');
    }
    select(id);
    if (inside) setTip({ text: `넣어 둔 ${dollName(inside)}도 함께 돌아왔어요.` });
    setView(homeCamera);
  }
  function nudge(id: Id, dx: number, dy: number) {
    select(id);
    const pos = position(layout, id), far = layout[id].parent ? 98 : 18;
    const { pose, ok } = move(layout, id, { x: pos.x + dx * far, y: pos.y + dy * far });
    if (ok || bad.includes(id)) set(id, { ...layout, [id]: pose });
    else setTip({ text: TIGHT, bad: true });
  }
  useEffect(() => {
    if (!edit || cabinet || asking || saving || sounds) return;
    const keydown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
        return;
      }
      if (e.key === 'Escape') { if (panel) closePanel(); else select(null); return; }
      if (!selected) return;
      if (e.code === 'KeyR') turn();
      else if (e.key === 'Delete' || e.key === 'Backspace') store();
      else {
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
        if (!dx && !dy) return;
        nudge(selected, dx, dy);
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  const loaded = selected ? ids.filter(id => layout[id].parent === selected).length : 0;
  const wrong = draft ? !draft.ok : !!selected && bad.includes(selected);
  const help = wrong ? { text: TIGHT, bad: true } : wanted ? { text: '고른 그림을 불러오고 있어요.' } : tip ?? { text: covered ? '앞을 가리는 것은 흐리게 보여요.'
    : loaded ? `위에 둔 물건 ${loaded}개도 함께 움직여요.`
    : view.scale > 1 ? '크게 보면 칸을 더 정확히 고를 수 있어요.'
    : selected === 'dome' && !draft ? display.dome ? `보관해도 넣어 둔 ${topic(dollName(display.dome))} 그대로 있어요.`
      : `${before?.dome.stored ? '민트색 칸에 놓을 수 있어요.' : '비어 있어요.'} 전설 인형 하나를 넣어 둘 수 있어요.`
    : selected && selected !== 'girl' && piece(selected).turns === 4 && art(selected, 0) !== art(selected, 1) ? '끌어서 옮겨요. 회전하면 네 방향으로 돌아가요.'
    : '끌어서 옮겨요. 민트색 칸이 놓일 자리예요.' };
  const coming = wanted && { text: '고른 그림을 불러오고 있어요.', bad: false };
  const hint = saving ? { text: '꾸민 방을 저장하는 중이에요.', bad: false } : coming ? coming : bad.length ? { text: `겹쳐 놓은 ${object(piece(bad[0]!).name)} 옮겨 주세요.`, bad: true }
    : tip ?? { text: past.length ? '옮길 물건을 눌러 주세요.' : '옮길 물건을 눌러 주세요. 가린 물건은 가구함에서 골라요.' };

  // ---------- 전시 ----------
  // The doll that the player has come here with, or has chosen, to put it on show.
  const [brought, setBrought] = useState<number | null>(null);
  /** Where it goes once the room has a place for it: decorating comes in between. */
  const next = useRef<'dome' | 'shelf' | null>(null);
  /** Leaves the question that is being asked inside of the open window. */
  const question = useRef<(() => void) | null>(null);
  const showcase = !!visit?.open && (visit.id === 'shelf' || visit.id === 'dome');
  const collected = useCounts(collection, example, showcase || asking === 'where' || asking === 'swap' || asking === 'away'), { counts } = collected;
  const counted = !!counts && (showcase || asking === 'where');
  // Dolls caught since the last visit take their places before anything is chosen.
  useEffect(() => {
    if (!counted) return;
    if (brought && !counts[brought]) { setAsking(null); closeWindow(); say('아직 뽑지 않은 인형이에요.', 'info', 3600); return; }
    showDolls(tidy(example ? sample : display, counts));
  }, [counted, example]);
  useEffect(() => {
    // What has to be told first is told first.
    if (!ready || !bring || asking || (takenDown && read(takenKey) !== takenDown) || untold()) return;
    onBrought();
    if (edit) return;
    setVisit(null); setBrought(bring);
    if (forDome(bring)) { setAsking('where'); if (caseSale === undefined) void check(); } else toShelf();
  }, [ready, bring, asking]);
  function openWindow(id: 'dome' | 'shelf') { setAsking(null); setVisit({ id, open: true }); }
  function toShelf() { if (layout.shelf.stored) { setVisit(null); setAsking('away'); } else openWindow('shelf'); }
  function toCase() {
    if (caseSale !== 'mine') openShop();
    else if (layout.dome.stored) decorate('dome');
    else if (brought && counts && !display.dome && !spare(display, brought, counts)) setAsking('swap');
    else openWindow('dome');
  }
  function openShop() { if (typeof caseSale === 'number') setAsking('buy'); else say(caseSale === null ? '유리 진열대는 아직 살 수 없어요.' : '살 수 있는지 확인하지 못했어요. 인터넷 연결을 확인해 주세요.', 'blocked', 3600); }
  /** Decorating begins with the cabinet open, for what is still in it. */
  function decorate(id: 'dome' | 'shelf') {
    setAsking(null);
    if (!edit && !start()) { setBrought(null); return; }
    next.current = id;
    setCabinet(true);
  }
  // The case that was just bought goes straight into the room, as soon as decorating has begun.
  const [placing, setPlacing] = useState(false);
  useEffect(() => { if (placing && edit) { setPlacing(false); choose('dome', true); } }, [placing, edit]);
  function placeCase() {
    setAsking(null);
    if (!edit && !start()) { setBrought(null); return; }
    next.current = 'dome';
    setPlacing(true);
  }
  /** Out of a question about dolls, back to where it was asked. */
  function stepBack() {
    if (asking === 'cased' || (asking === 'buy' && edit)) { setAsking(null); setCabinet(true); }
    else if ((asking === 'away' || asking === 'buy') && brought && forDome(brought)) setAsking('where');
    // The back button of the phone answers like Esc and ‘되돌리기’: a change that nobody wanted to keep never goes out by itself.
    else if (asking === 'unshown' && putting) takeBack(putting.before);
    else { setAsking(null); setBrought(null); }
  }

  // ---------- 창과 뒤로 가기 ----------
  const afterLayers = useBackKey(book.depth + (edit ? 1 : 0) + (panel ? 1 : 0) + (cabinet || asking || link || visit?.open ? 1 : 0) + (sounds ? 1 : 0), () => {
    if (book.page) return book.back();
    if (saving || hanging || paying) return;
    if (link) setLink(null);
    else if (asking === 'taken') noticed(); else if (asking === 'opened') told(); else if (asking) stepBack();
    else if (cabinet) setCabinet(false);
    else if (visit?.open) { if (question.current) question.current(); else closeWindow(); }
    else if (sounds) setSounds(false);
    else if (panel) closePanel();
    else if (edit) cancel();
  });
  // Finish the existing discard dialog and unwind room history before changing tabs.
  // On a phone the tabs are hidden while decorating, but a notification that comes up can still be tapped.
  const destination = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (asking !== 'undo') destination.current = null;
    if (!exitGuard || !edit) return;
    exitGuard.current = navigate => {
      if (saving || hanging || paying) return;
      if (changed) destination.current = navigate;
      else afterLayers(navigate);
      cancel();
    };
    return () => { exitGuard.current = null; };
  });
  function closeWindow() { if (isTrouble(kept)) tried.current = null; setVisit(null); setBrought(null); }

  const goPlay = () => { afterLayers(onClaw); closeWindow(); };

  function zoom(by: number) {
    setView(camera(Math.round((view.scale + by) * 100) / 100, view.x, view.y));
    if (!edit && by > 0 && view.scale === 1) say('두 손가락으로도 크고 작게 볼 수 있어요.', 'info');
  }

  return <main className="myroom" aria-label="내 방" data-nopress="" data-notouchfx="" data-phase={phase} data-lab={lab} data-edit={edit} data-picked={!!selected} data-dress={panel ?? undefined}>
    <span className="mr-hill" aria-hidden="true"/>
    <Scene layout={layout} selected={selected} edit={edit} still={!ready} held={saving} view={view} onView={setView}
      walk={walk.frame} sit={walk.sit} visit={visit?.id ?? null} looks={looks} dolls={(example ? sample : display).dolls} dome={(example ? sample : display).dome ?? null} picture={frame.picture}
      stopWalk={walk.stand} onWalk={(point, id) => {
        if (notice?.tone !== 'going') hush();
        // Pressed again before the window has opened: she was not going there after all.
        setVisit(null);
        walk.walkTo(point, id);
      }}
      onGreet={() => say('안녕! 손을 흔들었어요.', 'info')} bad={bad}
      onSelect={select} onDraft={setDraft} onCovered={setCovered} onCommit={(next, id) => set(id, next)} onSteps={nudge} accent={accent}/>
    <header className="mr-top">
      <div className="mr-left">
        {(edit || onBack) && <button type="button" className="mr-icon" aria-label={edit ? '꾸미기 그만하기' : '홈으로'} disabled={saving} onClick={edit ? cancel : onBack}><Icon name="back"/></button>}
        <RoomSoundButton open={sounds} setOpen={open => {
          // She was not going there after all.
          if (open && !visit?.open) setVisit(null);
          setSounds(open);
        }}/>
      </div>
      <h1>{edit ? '꾸미기' : '내 방'}</h1>
      {desktop && <><small>{roomTheme(layout.look)}</small>{lab && <span className="mr-example">실험실</span>}</>}
      {desktop && ready && !edit && onVisits && roomId !== null && <button type="button" className="mr-invite" onClick={() => void invite()}>초대 링크 복사</button>}
      {edit ? <div className="mr-history">
        <button type="button" className="mr-icon" aria-label="실행 취소" disabled={saving || (!past.length && !wanted)} onClick={undo}><Icon name="undo"/></button>
        <button type="button" className="mr-icon" aria-label="다시 실행" disabled={saving || !future.length || !!wanted} onClick={redo}><Icon name="redo"/></button>
      </div> : ready && gold !== undefined && <span className="mr-gold"><Coin/><span className="sr-only">보유 골드 </span>{gold.toLocaleString('ko-KR')}</span>}
    </header>
    {desktop && ready && <RoomOwner name={displayName} look={layout.look}/>}
    {desktop && ready && !edit && <RoomDesk name={displayName} look={layout.look} onChat={onChat}
      intro={owner && onVisits ? '친구들에게 공개한 방이에요.' : '가구를 놓고 내 방을 꾸며 보세요.'}>
      {owner && address && onAccountChanged && <GuestButton own={book.page ? undefined : { user: owner, room: address }}
        open={() => { setVisit(null); book.show('list'); }}/>}
      {sitting ? <button type="button" className="mr-button" onClick={walk.stand}>일어나기</button>
        : <button type="button" aria-label="꾸미기" className="mr-button" onClick={start}>내 방 꾸미기</button>}
      {onVisits && <button type="button" className="mr-button lilac" onClick={() => afterLayers(onVisits)}>방 구경</button>}
      {lab && <small>꾸미기는 무료예요. 정식 출시 때 방과 전시 사진이 초기화돼요.</small>}
    </RoomDesk>}
    {!desktop && ready && !edit && onVisits && <div className="mr-doors">
      <button type="button" onClick={() => afterLayers(onVisits)}>방 구경</button>
      {owner && address && onAccountChanged && <GuestButton own={book.page ? undefined : { user: owner, room: address }}
        open={() => { setVisit(null); book.show('list'); }}/>}
      {roomId !== null && <button type="button" onClick={() => void invite()}>초대 링크 복사</button>}
    </div>}
    {book.page && owner && address && onAccountChanged && <Guestbook book={book} user={owner} roomId={address} onAccountChanged={onAccountChanged}
      onVisit={onVisit && (id => { afterLayers(() => onVisit(id)); book.show(null); })}/>}
    {ready && desktop && edit && !panel && !cabinet && <Cabinet layout={layout} inside={display.dome ?? null} sale={caseSale}
      choose={id => choose(id)} inline={{ disabled: saving, onPanel: openPanel }} close={() => setCabinet(true)}/>}
    {ready && panel && <div className="mr-bottom">
      <Dress tab={panel} look={wanted?.look ?? layout.look} tiles={wanted?.size ?? layout.size} levels={levels} level={level}
        shop={lab ? 'trial' : buying ? 'waiting' : asked ?? 'open'} pending={!!wanted}
        onTab={setPanel} onLook={change => void wear(change)}
        onReset={() => void wear({ who: plain.who, parts: null }, undefined, '캐릭터만 처음 모습으로 돌렸어요.')}
        onTry={tiles => void wear({}, tiles)} onExpand={propose} onCheck={() => void check()} close={closePanel}/>
    </div>}
    {ready && !panel && <div className="mr-bottom">
      <div className="mr-tools">
        <div className="mr-zoom" role="group" aria-label="방 크기">
          <button type="button" aria-label="축소" disabled={view.scale <= .75} onClick={() => zoom(-.25)}><Icon name="minus" size={18}/></button>
          <button type="button" aria-label="기본 크기" onClick={() => setView(homeCamera)}>{Math.round(view.scale * 100)}%</button>
          <button type="button" aria-label="확대" disabled={view.scale >= 2.5} onClick={() => zoom(.25)}><Icon name="plus" size={18}/></button>
        </div>
        {edit ? <div className="mr-menu" role="group" aria-label="꾸밀 것 고르기">
          {menu.map(({ tab, name, icon }) => <button type="button" key={name} data-menu={tab ?? 'cabinet'} disabled={saving} onClick={() => tab ? openPanel(tab === 'who' ? personTab(layout.look) : tab) : setCabinet(true)}>
            <Icon name={icon} size={22}/>{name}</button>)}
        </div>
          : <WalkStick onMove={walk.steer}/>}
      </div>
      {!edit ? <div className="mr-sheet">
        {unsure ? <div className="mr-kept" role="alert" data-state="failed">
          <p>사진이 걸려 있는지 확인하지 못했어요.<br/>다른 플레이어에게 보일 수 있어요.</p>
          <button type="button" onClick={() => { hush(); setVisit({ id: 'drawing', open: true }); }}>확인하기</button></div>
        : isTrouble(kept) ? <KeptNote kept={kept} words={unkept} retry={retry}/> : lab ? owner === null ? <div className="mr-lab">
          <strong><span>실험실</span>지금은 방 확장과 꾸미기가 무료예요.</strong>
          <p>정식 출시 후엔 꾸민 방이 초기화돼요.<br/>그때부터 골드로 가구를 사고 방을 넓힐 수 있어요.</p>
        </div> : <div className="mr-lab">
          <strong><span>실험실</span>방 확장과 꾸미기가 무료예요.</strong>
          <p>저장한 방은 다른 플레이어도 구경할 수 있어요.<br/>정식 출시 때 꾸민 방과 전시 사진은 초기화돼요.</p>
        </div> : sitting ? <p>다른 곳을 누르면 일어나서 걸어가요.</p> : <div className="mr-lab"><strong>골드로 방을 넓히고 꾸며요.</strong><p>저장한 방은 다른 플레이어도 구경할 수 있어요.</p></div>}
        {!desktop && (sitting ? <button type="button" className="mr-button" onClick={walk.stand}>일어나기</button>
          : <button type="button" className="mr-button" onClick={start}>꾸미기</button>)}
      </div> : <div className="mr-sheet">
        {desktop && !selected && <small className="mr-shortcuts">방향키로 이동 · R 회전 · Del 보관</small>}
        {selected ? <>
          <div className="mr-picked">
            <Thumbnail id={selected} person={layout.look}/>
            <div><strong>{piece(selected).name}</strong><p data-bad={!!help.bad} role={help.bad ? 'status' : undefined}>{help.text}</p></div>
          </div>
          <div className="mr-do">
            {selected !== 'girl' && <>
              <button type="button" onClick={turn}>회전</button>
              <button type="button" onClick={store}>보관</button>
            </>}
            <button type="button" disabled={unmoved} onClick={home}>제자리로</button>
          </div>
        </> : <p data-bad={!!hint.bad} role={saving ? 'status' : undefined}>{hint.text}</p>}
        <div className="mr-finish">
          <button type="button" className="mr-button quiet" disabled={saving} onClick={cancel}>취소</button>
          <button type="button" className="mr-button" disabled={!!bad.length || (!!draft && !draft.ok) || !!wanted || saving} onClick={() => done()}>완료</button>
        </div>
      </div>}
    </div>}
    <div className="mr-notice" role="status" data-shown={!!shown || (phase === 'loading' && slow)}>
      {phase === 'loading' && slow ? <span data-tone="going">방을 불러오는 중이에요.</span>
        : shown && <span data-tone={shown.tone} key={shown.text}>{'kept' in shown && shown.kept && <Tick/>}{shown.text}</span>}
    </div>
    {phase === 'error' && <section className="mr-failed" role="alert">
      <h2>방을 불러오지 못했어요</h2>
      <p>꾸며 둔 방은 그대로 있어요.<br/>잠시 후 다시 불러와 주세요.</p>
      <button type="button" className="mr-button" onClick={() => { setPhase('loading'); setAttempt(attempt + 1); }}>다시 불러오기</button>
      {onBack && <button type="button" className="mr-button quiet" onClick={onBack}>홈으로</button>}
    </section>}
    {visit?.open && visit.id === 'stocks' && <StockBoard market={market} close={closeWindow}/>}
    {visit?.open && visit.id === 'shelf' && <DollDisplay {...collected} display={example ? sample : display} show={showDolls} kept={kept} retry={retry} last={owner === null || example ? undefined : () => knownDolls(roomKey)} takeBack={takeBack} question={question}
      example={example} onExample={collection.kind === 'preview' ? setExample : undefined} brought={brought} done={putDolls} close={closeWindow} play={goPlay}/>}
    {visit?.open && visit.id === 'dome' && <DomeCase {...collected} display={example ? sample : display} brought={brought} done={putDolls} close={closeWindow}
      onMove={doll => { setVisit(null); setBrought(doll); setAsking('swap'); }} play={goPlay} book={onBook && (() => { afterLayers(onBook); closeWindow(); })}/>}
    {asking === 'where' && brought && <Where {...collected} doll={brought} display={display} stored={{ shelf: !!layout.shelf.stored, dome: !!layout.dome.stored }} sale={caseSale}
      onCase={toCase} onShelf={toShelf} close={stepBack}/>}
    {asking === 'swap' && brought && counts && <MoveOver doll={brought} counts={counts} onKeep={stepBack}
      onMove={() => { const next = placeInDome(display, brought, counts); putDolls(next, placedText(next, brought, counts, 'dome')); }}/>}
    {asking === 'away' && <ShelfAway dolls={display.dolls.filter(Boolean).length} onBack={stepBack} onOpen={() => decorate('shelf')}/>}
    {asking === 'cased' && display.dome && <CaseAway doll={display.dome} close={stepBack} onTakeOut={() => { setAsking(null); choose('dome', true); }}
      onRelease={() => { showDolls(placeInDome(display, null, {})); stepBack(); say('전시를 해제했어요. 다시 놓을 수 있어요.', 'done'); }}/>}
    {asking === 'buy' && <DomeShop gold={gold ?? 0} price={price.current} brought={brought} order={buyCase} check={askAboutCase} busy={setPaying}
      onBack={stepBack} onLater={() => { setAsking(null); setBrought(null); }} onPlace={placeCase} onCabinet={() => decorate('dome')} onShelf={brought && !edit ? toShelf : undefined}/>}
    {asking === 'unshown' && putting && <Ask title="진열을 저장하지 못했어요" kind="mr-told" back="되돌리기" go="다시 저장" onBack={() => takeBack(putting.before)} onGo={putAgain}>
      {kept?.state === 'refused' ? kept.message : '바꾼 모습은 아직 이 화면에만 보여요.'}<br/>되돌리면 옮기기 전 자리로 돌아가요.</Ask>}
    {visit?.open && visit.id === 'drawing' && <PictureFrame frame={frame} stored={owner === null ? !!layout.drawing.stored : putAway} work={work} close={closeWindow} hung={(text, where) => {
      setVisit(null);
      if (where === 'account' || (where && owner === null)) { sayKept(text); return; }
      if (where) drawingHung.current = text;
      say(text, 'done');
    }}/>}
    {cabinet && <Cabinet layout={layout} inside={display.dome ?? null} sale={caseSale} choose={id => choose(id)} close={() => setCabinet(false)}/>}
    {asking === 'undo' && <Ask title="바꾼 배치를 되돌릴까요?" back="계속 꾸미기" go="되돌리기" onBack={() => setAsking(null)}
      onGo={() => { if (destination.current) afterLayers(destination.current); put(before!); leave(); }}>꾸미기를 시작한 때로 돌아가요.<br/>지금 바꾼 것은 남지 않아요.</Ask>}
    {asking === 'expand' && offer && <Ask title="방을 넓힐까요?" back="그만두기" go={buying ? '넓히는 중' : '넓히기'} onBack={() => { if (!buying) setAsking(null); }} onGo={() => void expand()}>
      {offer.tiles}×{offer.tiles}칸으로 넓어져요.<br/>{offer.gold.toLocaleString('ko-KR')}골드를 써요. 되돌릴 수 없어요.</Ask>}
    {asking === 'newer' && <Ask title="다른 창에서 방을 꾸몄어요" back="계속 꾸미기" go="이대로 저장" onBack={() => setAsking(null)} onGo={() => done(true)}>
      이대로 저장하면 그 창에서 꾸민 방은 사라져요.<br/>그 방을 보려면 꾸미기를 취소해 주세요.</Ask>}
    {asking === 'rival' && rival && <Choice theirs={candidate(rival, rival.room.frame === frame.savedId ? frame.picture : theirs)}
      mine={{ layout, ...showing(display), frame: frame.savedId, picture: frame.picture, name: '지금 꾸민 방', from: '이 화면' }}
      revision={rival.revision} again={again} busy={saving} trouble={trouble}
      back="계속 꾸미기" onBack={() => setAsking(null)} onTheirs={() => void giveUp(rival)} onMine={() => void keep(rival)}>
      다른 기기에서 먼저 저장한 방이 있어요.<br/>고르지 않은 방은 사라져요.</Choice>}
    {asking === 'taken' && <Ask title="운영자가 사진을 내렸어요" kind="mr-told" back="닫기" go="액자 열기" onBack={() => noticed()} onGo={() => noticed(true)}
      more={<p className="mr-small">액자에는 기본 그림을 걸어 두었어요. 내 그림이나 다른 사진을 새로 걸 수 있어요.</p>}>
      다른 플레이어가 불편할 수 있는 사진이라 액자에서 내렸어요. 방과 다른 전시는 그대로 보여요.</Ask>}
    {asking === 'opened' && <Window title="이제 서로의 방을 구경할 수 있어요" close={told} kind="mr-opened" footer={<button type="button" className="mr-button" onClick={told}>알겠어요</button>}>
      <p>{lab ? '전에 저장한 방도 이제' : '저장한 방은'} 다른 플레이어가 구경할 수 있어요. 진열한 인형과 액자에 건 그림·사진은 저장되면 함께 보여요.</p>
      <div className="mr-hint"><strong>감추고 싶은 전시가 있다면</strong><p>보여 주고 싶지 않은 전시는 내리거나 가구함에 넣어 주세요.</p></div>
      {lab && <div className="mr-hint mr-lilac"><strong>실험실에서 먼저 열었어요</strong>
        <p>방 확장과 꾸미기가 무료예요. 정식 출시 때 꾸민 방과 전시 사진은 초기화돼요. 그때부터 골드로 가구를 사고 방을 넓힐 수 있어요.</p></div>}
    </Window>}
    {link && <LinkWindow link={link} close={() => setLink(null)} copied={copied}/>}
    {asking === 'unsure' && <Ask title="저장됐는지 확인하지 못했어요" back="계속 꾸미기" go="다시 저장" onBack={() => setAsking(null)} onGo={() => done()}>
      인터넷 연결을 확인하고 다시 저장해 주세요.<br/>지금 바꾼 배치는 이 화면에 남아 있어요.</Ask>}
    {asking === 'unsaved' && <Ask title="저장하지 못했어요" back="계속 꾸미기" go="다시 저장" onBack={() => setAsking(null)} onGo={() => done()}>
      방은 저장하기 전 그대로예요.<br/>지금 바꾼 배치는 이 화면에 남아 있어요.</Ask>}
  </main>;
}
