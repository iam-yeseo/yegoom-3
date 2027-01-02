import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject, type TouchEvent } from "react";
import { CHAT_REACTIONS, CHAT_OFF_MESSAGE, CHAT_RULES, chatLength, chatText, type ChatMessage, type ChatReaction } from "../../shared/chat";
import { HIDDEN_MESSAGE, HIDDEN_QUOTE, REPORT_REASONS, type ReportReason } from "../../shared/reports";
import { accountChanged, ApiFailure, refusedByServer } from "../api";
import { offsetFromAnswer } from "../clock";
import { previewChat, serverChat, type ChatClient } from "../chat/client";
import { clockOf, dateOf, daysOf, merge, partsOf, photoSize, reactionsOf, whenOf, withMessages, type Entry, type Outgoing, type Room } from "../chat/room";
import { Avatar, Character, Toolbar, useNicknameLookup } from "../components/UI";
import { arrived, buzz, FLIGHT_MS, fly, launch, look, newLines, useSwipe, welcome, type Look } from "../chat/lively";
import { shrinkPhoto } from "../image-processing";
import { onReturn, pollEvery } from "../attention";
import { isIos } from "../input-zoom";
import { anim, pop, popIn, reduced, shake, sparkle, toast, useOnChange } from "../motion";
import "../chat/chat.css";

/** The room as it was left, so that coming back does not start from an empty screen. */
let left: { userId: string; room: Room } | null = null;
const label = (kind: ChatReaction) => CHAT_REACTIONS.find(reaction => reaction.kind === kind)!.label;
const art = (kind: ChatReaction) => `/chat/${kind}.webp`;
const signedOut = (error: unknown) => accountChanged(error) || error instanceof ApiFailure && error.status === 401;
const reasonOf = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

const Icon = ({ d, size = 24, width = 2 }: { d: string; size?: number; width?: number }) =>
  <svg width={size} height={size} viewBox={size === 20 || size === 18 ? "0 0 20 20" : "0 0 24 24"} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const CROSS = "M6 6L18 18M18 6L6 18";
const DOWN = "M12 5V18.5M6 12.8L12 18.8L18 12.8";
const REPLY = "M7.92 5L3.75 9.17L7.92 13.33M4.17 9.17H11.25C12.58 9.17 13.85 9.69 14.79 10.63C15.72 11.57 16.25 12.84 16.25 14.17V15.42";
const TELL = "M5 16.67V3.75M5 4.17H14.17L12.5 7.5L14.17 10.83H5";
const COPY = "M5.42 12.08H4.58V3.75H12.08V4.58M7.92 7.92H15.42V16.25H7.92V7.92Z";
const PICTURE = "M4.5 16.5L8.7 12.3L12 15.6L14.7 12.9L19.7 17.7M15 9.2H15.01M5.5 5H18.5A1.5 1.5 0 0 1 20 6.5V17.5A1.5 1.5 0 0 1 18.5 19H5.5A1.5 1.5 0 0 1 4 17.5V6.5A1.5 1.5 0 0 1 5.5 5Z";

/** The room, asked for again every few seconds while it is on screen. */
function useRoom(client: ChatClient, userId: string, onSignedOut: () => void) {
  const [room, setRoom] = useState<Room | null>(() => left?.userId === userId ? left.room : null);
  const [error, setError] = useState("");
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const version = useRef(room?.version);
  // Photos last seven days by the server's clock, whatever this device's own says.
  const offset = useRef<number | null>(null);
  const clock = useCallback(() => Date.now() + (offset.current ?? 0), []);
  const poll = useRef(() => {});
  const leave = useRef(onSignedOut);
  leave.current = onSignedOut;
  useEffect(() => { if (room) left = { userId, room }; }, [room, userId]);
  useEffect(() => {
    let timer = 0, reading = false, stopped = false, news = Date.now();
    poll.current = async () => {
      clearTimeout(timer);
      if (stopped || reading || document.hidden) return;
      reading = true;
      const asked = Date.now();
      try {
        const update = await client.read({ since: version.current });
        if (stopped) return;
        offset.current = offsetFromAnswer(offset.current, new Date(update.serverNow).toISOString(), asked, Date.now());
        if (!("unchanged" in update)) {
          news = Date.now();
          version.current = update.version;
          setRoom(current => merge(current, update));
        }
        setError("");
      } catch (failure) {
        if (stopped) return;
        if (signedOut(failure)) return leave.current();
        setError(reasonOf(failure, "대화를 불러오지 못했어요."));
      } finally { reading = false; }
      // A room left open with nobody at the screen asks every half minute, then every minute (src/attention.ts).
      timer = window.setTimeout(poll.current, pollEvery(Date.now() - news > CHAT_RULES.quietAfterMs ? CHAT_RULES.quietPollMs : CHAT_RULES.pollMs,
        CHAT_RULES.idlePollMs, CHAT_RULES.awayPollMs));
    };
    const wake = () => poll.current();
    wake();
    const back = onReturn(wake);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      back();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [client]);

  const digging = useRef(false);
  const loadOlder = async () => {
    if (digging.current || !room?.older) return;
    digging.current = true;
    try {
      const page = await client.read({ before: room.messages[0]!.id });
      if (!("unchanged" in page)) setRoom(current => merge(current, page, true));
    } catch { /* Scrolling up again asks again. */ } finally { digging.current = false; }
  };

  // One at a time, so that messages arrive in the order they were written.
  const queue = useRef(Promise.resolve());
  const send = (item: Outgoing, onRefused: (reason: string) => void) => {
    const change = (values: Partial<Outgoing>) => setOutbox(list => list.map(other => other.requestId === item.requestId ? { ...other, ...values } : other));
    setOutbox(list => [...list.filter(other => other.requestId !== item.requestId), { ...item, failed: false, progress: 0 }]);
    queue.current = queue.current.then(async () => {
      try {
        const { message } = await client.send({ requestId: item.requestId,
          ...(item.image ? { image: item.image } : { text: item.text!, ...(item.replyTo ? { replyTo: item.replyTo.id } : {}) }) }, progress => change({ progress }));
        setRoom(current => current && withMessages(current, [message]));
        setOutbox(list => list.filter(other => other.requestId !== item.requestId));
      } catch (failure) {
        if (signedOut(failure)) return leave.current();
        change({ failed: true });
        if (refusedByServer(failure)) onRefused(reasonOf(failure, "보내지 못했어요."));
      }
    });
  };
  const react = async (message: ChatMessage, kind: ChatReaction, onRefused: (reason: string) => void) => {
    const mine = message.reactions.find(reaction => reaction.userId === userId)?.kind;
    const next = mine === kind ? null : kind;
    setRoom(current => current && withMessages(current, [{ ...message,
      reactions: [...message.reactions.filter(reaction => reaction.userId !== userId), ...(next ? [{ userId, kind: next }] : [])] }]));
    try {
      const { message: saved } = await client.react(message.id, next);
      setRoom(current => current && withMessages(current, [saved]));
    } catch (failure) {
      if (signedOut(failure)) return leave.current();
      setRoom(current => current && withMessages(current, [message]));
      onRefused("반응을 남기지 못했어요. 다시 눌러 주세요.");
    }
  };
  return { room, error, outbox, clock, loadOlder, send, react, retry: () => poll.current() };
}

/** Less than this in view has no room for the title, the conversation and the field: a phone on its side with its keyboard open. */
const LOW = 220;
/** A phone has the same short side however it is held, unlike a small window. */
const onPhone = () => Math.min(window.screen.width, window.screen.height) < 600;
const heldNow = () => window.innerWidth > Math.min(window.screen.width, window.screen.height) ? "sideways" : "upright";
/** How much of an iPhone the keyboard and the bar over it take: as measured on iOS 27, then as last told. */
const keyboards = { upright: 396, sideways: 292 };
/** An app on the home screen that has been turned with the keyboard open may be told only of the bar over
 * the keyboard until it starts again. How much more is covered than the part it is told of. */
function untold(part: number) {
  if (!isIos(navigator) || !onPhone() || !("standalone" in navigator && navigator.standalone)) return 0;
  if (part > 120) keyboards[heldNow()] = part;
  return part > 40 && part <= 120 ? keyboards[heldNow()] - part : 0;
}
/** iPhones lay the keyboard over the page and push the page up under it, and some
 * leave it pushed up once the keyboard has gone. The room takes the part in view,
 * whichever that is, so its title and its field stay at the two ends of the screen.
 * From iOS 27 on the page shrinks to that part by itself (interactive-widget). */
function useKeyboard(screen: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const view = window.visualViewport, node = screen.current!;
    if (!view) return;
    const typing = () => node.contains(document.activeElement) && document.activeElement!.tagName === "TEXTAREA";
    // What is in view, however far it is zoomed in, and what was before the keyboard opened.
    const inView = () => view.height * view.scale;
    let before = inView(), held = heldNow();
    const fit = () => {
      if (!typing()) { before = inView(); held = heldNow(); }
      const more = held === heldNow() ? untold(before - inView()) : 0;
      node.classList.toggle("keyboard-open", before - inView() + more > 80);
      node.classList.toggle("is-low", inView() - more < LOW);
      // innerHeight may leave the keyboard out as well; the page keeps its own height.
      const page = Math.max(window.innerHeight, document.documentElement.clientHeight);
      const zoomed = view.scale >= 1.01, covered = !zoomed && page - view.height + more > 80;
      // The room is all there is: nothing further down to stay pushed up for.
      if (!zoomed && view.pageTop > 0) window.scrollTo(0, 0);
      const start = node.parentElement!.getBoundingClientRect().top + window.scrollY, top = Math.max(0, view.pageTop - start);
      const moved = covered || !zoomed && top >= 1;
      node.classList.toggle("over-keyboard", covered);
      node.style.setProperty("--chat-top", moved ? `${top}px` : "");
      node.style.setProperty("--chat-height", moved ? `${Math.max(0, view.pageTop + view.height - more - start - top)}px` : "");
    };
    // By then the screen left behind has given its place in the page back.
    const first = requestAnimationFrame(fit);
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    // The page itself may be what was pushed up, which the view does not report.
    window.addEventListener("scroll", fit);
    // An iPhone turned with the keyboard open tells of a height that is wrong: too low in an app, and
    // at times almost all of the page in Safari. Closing the keyboard puts the page right, but not
    // while the screen still turns: it then stays too low.
    let turn = 0;
    const turned = () => {
      if (!isIos(navigator) || !onPhone()) return;
      clearTimeout(turn);
      turn = window.setTimeout(() => { if (typing()) (document.activeElement as HTMLElement).blur(); }, 700);
    };
    window.addEventListener("orientationchange", turned);
    return () => {
      cancelAnimationFrame(first); clearTimeout(turn);
      view.removeEventListener("resize", fit); view.removeEventListener("scroll", fit);
      window.removeEventListener("scroll", fit); window.removeEventListener("orientationchange", turned);
    };
  }, [screen]);
}
/** An iPhone pushes the page up unless the field it focuses is near the top of
 * the screen, so for that moment (never painted) the field is moved there. */
function focusInPlace(field: HTMLElement) {
  if (isIos(navigator)) {
    field.style.transform = "translateY(-2000px)";
    requestAnimationFrame(() => { field.style.transform = ""; });
  }
  field.focus({ preventScroll: true });
}
/** A tap has to focus the field here, before the iPhone does it by itself. A drag or a long press is not a tap. */
let touched = { x: 0, y: 0, at: 0 };
function touchStarted({ touches, timeStamp }: TouchEvent<HTMLElement>) {
  touched = { x: touches[0]!.clientX, y: touches[0]!.clientY, at: timeStamp };
}
function focusByTouch(event: TouchEvent<HTMLElement>) {
  const touch = event.changedTouches[0]!;
  if (!isIos(navigator) || !event.cancelable || document.activeElement === event.currentTarget) return;
  if (Math.hypot(touch.clientX - touched.x, touch.clientY - touched.y) > 10 || event.timeStamp - touched.at > 500) return;
  event.preventDefault();
  focusInPlace(event.currentTarget);
}

/** The menu opens under the finger that is still down: lifting it must not press what has come up there. */
function skipClickOfThisTouch() {
  const skip = (event: Event) => { event.preventDefault(); event.stopPropagation(); }, made = ["mousedown", "mouseup", "click"];
  const lifted = () => window.setTimeout(done, 400);
  const done = () => {
    for (const type of made) window.removeEventListener(type, skip, true);
    window.removeEventListener("pointerdown", done, true);
    window.removeEventListener("pointerup", lifted, true);
    window.removeEventListener("pointercancel", lifted, true);
  };
  for (const type of made) window.addEventListener(type, skip, true);
  window.addEventListener("pointerdown", done, true);
  window.addEventListener("pointerup", lifted, true);
  window.addEventListener("pointercancel", lifted, true);
}

/** Holding a bubble offers reactions and a reply. */
function useHold(onHold?: (bubble: HTMLElement) => void) {
  const timer = useRef(0), start = useRef({ x: 0, y: 0 });
  const cancel = (node?: HTMLElement) => { clearTimeout(timer.current); node?.removeAttribute("data-held"); };
  useEffect(() => cancel, []);
  if (!onHold) return {};
  const lift = (event: PointerEvent<HTMLElement>) => cancel(event.currentTarget);
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      cancel(event.currentTarget);
      if (event.pointerType === "mouse" || !event.isPrimary) return;
      const node = event.currentTarget;
      // It gives way under the finger until the menu opens.
      node.toggleAttribute("data-held", true);
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => { skipClickOfThisTouch(); buzz(); cancel(node); onHold(node); }, 380);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => { if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) cancel(event.currentTarget); },
    onPointerUp: lift, onPointerCancel: lift,
  };
}

function Bubble({ entry, mine, tail, found, nameOf, src, now, onHold, onPhoto, onQuote, style }: {
  entry: Entry; mine: boolean; tail?: boolean; found?: boolean; nameOf: (id: string) => string; src: string; now: number;
  onHold?: (bubble: HTMLElement) => void; onPhoto?: (bubble: HTMLElement) => void; onQuote?: () => void; style?: CSSProperties;
}) {
  const props = { ...useHold(onHold), "data-found": found || undefined };
  const { photo, outgoing, replyTo } = entry;
  if (photo && photo.until > now) {
    const size = photoSize(photo);
    return <button type="button" className={`chat-bubble chat-photo${outgoing ? " sending" : ""}`} style={{ ...size, ...(outgoing ? { "--sent": outgoing.progress } as CSSProperties : {}), ...style }}
      disabled={!!outgoing || !onPhoto} onClick={event => onPhoto?.(event.currentTarget)} {...props}
      aria-label={outgoing ? "보내는 사진" : "사진 크게 보기"}>
      <img src={src} alt="" draggable={false} />
      {outgoing && !outgoing.failed && <span className="chat-progress">보내는 중 {Math.round(outgoing.progress * 100)}%</span>}
    </button>;
  }
  if (entry.hidden) return <div className="chat-bubble chat-gone" style={style} {...props}>{HIDDEN_MESSAGE}</div>;
  if (photo) return <div className="chat-bubble chat-gone" style={style} {...props}><Icon d={PICTURE} size={20} />{CHAT_RULES.photoDays}일이 지나 사라진 사진이에요</div>;
  return <div className={`chat-bubble${mine ? " mine" : ""}${outgoing?.failed ? " failed" : ""}`} style={style} {...props}>
    {tail && <svg className="chat-tail" width="12" height="15" viewBox="0 0 12 15" fill="currentColor" aria-hidden="true">
      <path d={mine ? "M0 1C2.5 2.6 6.5 3.2 11.1 2.3C11.6 2.2 11.9 2.7 11.7 3.1C9.8 8 5.5 12.5 0 14V1Z" : "M12 1C9.5 2.6 5.5 3.2 0.9 2.3C0.4 2.2 0.1 2.7 0.3 3.1C2.2 8 6.5 12.5 12 14V1Z"} />
    </svg>}
    {replyTo && <button type="button" className="chat-quote" title="답장한 말로 가기" onClick={onQuote} data-nopress><b>{nameOf(replyTo.userId)}에게 답장</b><span>{replyTo.text ?? (replyTo.hidden ? HIDDEN_QUOTE : "사진")}</span></button>}
    <span className="chat-text">{partsOf(entry.text ?? "").map((part, index) => part.link
      ? <a key={index} href={part.text} target="_blank" rel="noopener noreferrer">{part.text}</a> : part.text)}</span>
  </div>;
}

/** Closes from the outside, and gives the focus back by itself. `children` get the way out that fades. */
function Overlay({ className, label: name, onClose, children }: { className: string; label: string; onClose: () => void; children: (leave: () => void) => ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null), pressed = useRef(false), leaving = useRef(false);
  const leave = () => {
    if (leaving.current) return;
    leaving.current = true;
    const fade = anim(dialog.current, [{ opacity: 1 }, { opacity: 0 }], { dur: 140 });
    try { dialog.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "both", pseudoElement: "::backdrop" }); } catch { /* It goes with the window. */ }
    if (fade) fade.finished.then(onClose, onClose); else onClose();
  };
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    // The window itself, or its first button would look picked.
    node.focus();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} tabIndex={-1} className={`chat-overlay ${className}`} aria-label={name}
    onCancel={event => { event.preventDefault(); leave(); }}
    onPointerDown={event => { pressed.current = event.target === event.currentTarget; }}
    onClick={event => { if (pressed.current && event.target === event.currentTarget) leave(); }}>{children(leave)}</dialog>;
}

const BAR = { width: 276, height: 52 }, ROW = 48, GAP = 10, EDGE = 12;
/** The bubble stays lit where it is, unless the bar and the menu need the room. */
function MessageMenu({ mine, bubble, column, own, children, onClose, onReact, onReply, onCopy, onReport }: {
  mine: boolean; bubble: DOMRect; column: DOMRect; own?: ChatReaction; children: (style: CSSProperties) => ReactNode;
  onClose: () => void; onReact: (kind: ChatReaction, from: DOMRect) => void; onReply: () => void; onCopy?: () => void; onReport?: () => void;
}) {
  const menuHeight = 8 + ROW * (1 + Number(!!onCopy) + Number(!!onReport)), screenHeight = window.innerHeight;
  const height = Math.min(bubble.height, screenHeight - BAR.height - menuHeight - 2 * GAP - 2 * EDGE);
  const top = Math.min(Math.max(bubble.top, EDGE + BAR.height + GAP), screenHeight - EDGE - menuHeight - GAP - height);
  const side = (width: number) => Math.min(Math.max(mine ? bubble.right - width : bubble.left, column.left + EDGE), column.right - EDGE - width);
  return <Overlay className={`chat-menu${mine ? " mine" : ""}`} label="메시지 메뉴" onClose={onClose}>{() => <>
    <div className="chat-react-bar" role="group" aria-label="반응 고르기" style={{ left: side(BAR.width), top: top - GAP - BAR.height }}>
      {CHAT_REACTIONS.map(({ kind, label: name }, index) => <button key={kind} type="button" aria-label={name} aria-pressed={own === kind} style={{ "--i": index } as CSSProperties}
        onClick={event => onReact(kind, event.currentTarget.firstElementChild!.getBoundingClientRect())}>
        <img src={art(kind)} alt="" width="34" height="34" draggable={false} /></button>)}
    </div>
    <div className="chat-lit" inert>{children({ position: "absolute", left: bubble.left, top, width: bubble.width, height, maxWidth: "none", overflow: height < bubble.height ? "hidden" : undefined })}</div>
    <div className="chat-menu-list" style={{ left: side(180), top: top + height + GAP }}>
      <button type="button" onClick={onReply}>답장<Icon d={REPLY} size={20} /></button>
      {onCopy && <button type="button" onClick={onCopy}>복사<Icon d={COPY} size={20} /></button>}
      {onReport && <button type="button" onClick={onReport}>알리기<Icon d={TELL} size={20} /></button>}
    </div>
  </>}</Overlay>;
}

/** Tells the operators about a message. Who told is shown to nobody. */
function TellWindow({ onClose, onTell }: { onClose: () => void; onTell: (reason: ReportReason) => Promise<unknown> }) {
  const [reason, setReason] = useState<ReportReason>("privacy"), [busy, setBusy] = useState(false), [trouble, setTrouble] = useState("");
  async function tell() {
    setBusy(true); setTrouble("");
    try { await onTell(reason); } catch (failure) { setTrouble(reasonOf(failure, "알리지 못했어요. 다시 눌러 주세요.")); setBusy(false); }
  }
  return <Overlay className="chat-tell" label="이 메시지를 알릴까요?" onClose={onClose}>{leave => <div>
    <h2>어떤 점이 걱정되나요?</h2>
    <p>운영자가 읽어 보고, 문제가 있으면 메시지를 가려요. 누가 알렸는지는 아무에게도 보이지 않아요.</p>
    <div role="radiogroup" aria-label="알리는 까닭">{(Object.keys(REPORT_REASONS) as ReportReason[]).map(key => <label key={key}><input type="radio" name="reason" checked={reason === key} disabled={busy} onChange={() => setReason(key)} /><span>{REPORT_REASONS[key]}</span></label>)}</div>
    {trouble && <p className="chat-tell-trouble" role="alert">{trouble}</p>}
    <div><button type="button" disabled={busy} onClick={leave}>취소</button><button type="button" disabled={busy} onClick={() => void tell()}>{busy ? "알리는 중…" : "알리기"}</button></div>
  </div>}</Overlay>;
}

/** A photo comes up out of its bubble, and is put away by the button or by pulling it down. */
function PhotoViewer({ entry, from, src, name, now, onClose }: { entry: Entry; from: DOMRect; src: string; name: string; now: number; onClose: () => void }) {
  const picture = useRef<HTMLImageElement>(null), drag = useRef<number | null>(null), photo = entry.photo!;
  const pull = (by: number) => { picture.current!.style.translate = by ? `0 ${by}px` : ""; picture.current!.closest("dialog")!.style.setProperty("--pull", String(Math.min(1, by / 240))); };
  const restore = () => {
    drag.current = null;
    picture.current!.removeAttribute("data-pulling");
    pull(0);
  };
  useLayoutEffect(() => {
    const box = picture.current!.getBoundingClientRect(), width = photo.width * Math.min(box.width / photo.width, box.height / photo.height);
    anim(picture.current, [
      { translate: `${from.left + from.width / 2 - box.left - box.width / 2}px ${from.top + from.height / 2 - box.top - box.height / 2}px`, scale: String(from.width / width) },
      { translate: "0 0", scale: "1" },
    ], { dur: 320, fill: "none" });
    // Once zoomed in, dragging pans the photo instead of closing the viewer.
    const view = window.visualViewport;
    const zoom = () => {
      const zoomed = (view?.scale ?? 1) > 1;
      picture.current!.toggleAttribute("data-zoomed", zoomed);
      if (zoomed) restore();
    };
    zoom();
    view?.addEventListener("resize", zoom);
    return () => view?.removeEventListener("resize", zoom);
  }, []);
  return <Overlay className="chat-viewer" label={`${name}의 사진`} onClose={onClose}>{leave => <>
    <header><button type="button" aria-label="닫기" onClick={leave}><Icon d={CROSS} /></button>
      <p><b>{name}</b>{whenOf(entry.createdAt, now)}</p></header>
    <img ref={picture} src={src} alt={`${name}의 사진`} draggable={false}
      onTouchStart={({ touches }) => {
        if (touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1) return restore();
        drag.current = touches[0]!.clientY;
      }}
      onTouchMove={({ touches, currentTarget }) => {
        if (drag.current === null) return;
        if (touches.length !== 1) return restore();
        currentTarget.toggleAttribute("data-pulling", true);
        pull(Math.max(0, touches[0]!.clientY - drag.current));
      }}
      onTouchCancel={restore}
      onTouchEnd={({ changedTouches, touches }) => {
        if (!touches.length && drag.current !== null && changedTouches[0]!.clientY - drag.current > 90) leave();
        else restore();
      }} />
    <footer>{dateOf(photo.until)}에 사라져요</footer>
  </>}</Overlay>;
}

interface Flight { key: string; kind: ChatReaction; from: DOMRect }
/** One kind of reaction under a message. */
function Reaction({ kind, who, own, names, moving, landing, onPress }: {
  kind: ChatReaction; who: number; own: boolean; names: string; /** Not while the room is being opened. */ moving: RefObject<boolean>; landing: () => boolean; onPress: () => void;
}) {
  const chip = useRef<HTMLButtonElement>(null), picture = useRef<HTMLImageElement>(null), count = useRef<HTMLSpanElement>(null);
  const cheer = () => sparkle(picture.current, { n: 6, r: 18, delay: landing() ? FLIGHT_MS : 0 });
  useLayoutEffect(() => {
    if (!moving.current) return;
    popIn(chip.current, { fill: "backwards", delay: landing() ? FLIGHT_MS - 60 : 0 });
    if (own) cheer();
  }, []);
  useOnChange(who, before => {
    anim(count.current, [{ translate: who > before ? "0 9px" : "0 -9px", opacity: 0 }, { translate: "0 0", opacity: 1 }], { fill: "none" });
    if (who > before) pop(picture.current, 1.4, { fill: "none", delay: landing() ? FLIGHT_MS - 60 : 0 });
    if (own && who > before) cheer();
  });
  return <button ref={chip} type="button" data-kind={kind} aria-pressed={own} title={names} aria-label={`${label(kind)} ${who}명, ${names}`} onClick={onPress}>
    <img ref={picture} src={art(kind)} alt="" width="18" height="18" /><span ref={count}>{who}</span></button>;
}

/** Only then does a drag on it scroll what has been written (chat.css). */
const markLong = (node: HTMLTextAreaElement) => node.toggleAttribute("data-long", node.scrollHeight > node.clientHeight);
function fitDraft(node: HTMLTextAreaElement) {
  // One line high while it is measured, it would leave the conversation taller for that moment
  // and off its end from then on: its row stays as high as it was.
  const row = node.parentElement!;
  row.style.minHeight = `${row.offsetHeight}px`;
  node.style.height = "auto";
  node.style.height = `${node.scrollHeight}px`;
  markLong(node);
  row.style.minHeight = "";
}
/** Where a bubble is while nothing presses it: the finger that holds it has made it smaller (chat.css), towards its tail. */
function boxAtRest(bubble: HTMLElement, mine: boolean) {
  const box = bubble.getBoundingClientRect(), style = getComputedStyle(bubble), width = parseFloat(style.width), height = parseFloat(style.height);
  const tail = parseFloat(style.transformOrigin.split(" ")[1]!);
  return new DOMRect(mine ? box.right - width : box.left, box.top - tail * (1 - box.width / width), width, height);
}

export function Chat({ user, demo, onBack, onAccountChanged, pcSide }: {
  pcSide?: React.ReactNode;
  user: { id: string; username: string; chatOff?: true }; demo: boolean; onBack: () => void; onAccountChanged: () => void;
}) {
  const client = useMemo(() => demo ? previewChat(user) : serverChat(user.id), [demo, user.id, user.username]);
  const { room, error, outbox, clock, loadOlder, send, react, retry } = useRoom(client, user.id, onAccountChanged);
  const screen = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null);
  useKeyboard(screen);
  const nickname = useNicknameLookup();
  const people = useMemo(() => new Map(room?.people.map(person => [person.id, person])), [room?.people]);
  const nameOf = (id: string) => { const person = people.get(id); return person ? nickname(person.username, person.displayName) : "알 수 없음"; };
  const days = useMemo(() => room ? daysOf(room, outbox, user.id) : [], [room, outbox, user.id]);
  const now = clock();

  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [picked, setPicked] = useState<{ url: string; width: number; height: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [telling, setTelling] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ entry: Entry; mine: boolean; bubble: DOMRect; column: DOMRect; onCopy?: () => void } | null>(null);
  const [viewed, setViewed] = useState<{ entry: Entry; from: DOMRect } | null>(null);
  /** Reading further up: the way back down, and who has written in the meantime. */
  const [away, setAway] = useState(false);
  const [unread, setUnread] = useState<Entry | null>(null);
  // Photos sent just now are shown from this device, not fetched back.
  const [ownPhotos] = useState(() => new Map<string, string>());
  const srcOf = (entry: Entry) => entry.outgoing?.image ?? ownPhotos.get(entry.requestId ?? "") ?? client.photo(entry.id);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Stay at the newest message, or where the reader has scrolled to.
  const atEnd = useRef(true), fromEnd = useRef(0), first = useRef<number | undefined>(undefined);
  const jumpingTo = useRef<number | "end" | null>(null);
  const stopJump = () => { jumpingTo.current = null; };
  const bubbleOf = (id: number) => list.current!.querySelector<HTMLElement>(`[data-id="${id}"] .chat-bubble`);
  // What was there at the last look, and whether anything has been yet: a room that opens does not dance.
  const log = useRef<HTMLDivElement>(null), seen = useRef<Look | null>(null), moving = useRef(false), flight = useRef<Flight | null>(null);
  const settle = useCallback(() => {
    const node = list.current;
    if (node && atEnd.current) node.scrollTop = node.scrollHeight;
  }, []);
  useLayoutEffect(() => {
    const node = list.current!, top = room?.messages[0]?.id;
    if (jumpingTo.current === "end") {
      atEnd.current = true;
      stopJump();
    } else if (!atEnd.current && top !== first.current) {
      // Prepending history interrupts a smooth scroll. Finish at its destination,
      // not at the intermediate position where the older page happened to arrive.
      const target = jumpingTo.current !== null && bubbleOf(jumpingTo.current);
      if (target) target.scrollIntoView({ block: "center", behavior: "instant" });
      else node.scrollTop = node.scrollHeight - fromEnd.current;
      stopJump();
    }
    first.current = top;
    settle();
    if (!room) return;
    const before = seen.current;
    seen.current = look(log.current!);
    moving.current = true;
    if (!before) return;
    const fresh = newLines(log.current!, before);
    welcome(log.current!, fresh, atEnd.current);
    arrived(log.current!, before);
    if (!atEnd.current) {
      const keys = new Set(fresh.map(line => line.dataset.key)), news = room.messages.filter(message => message.userId !== user.id && keys.has(String(message.id))).at(-1);
      if (news) setUnread({ ...news, key: String(news.id) });
    }
    const flying = flight.current;
    const chip = flying && log.current!.querySelector(`[data-key="${CSS.escape(flying.key)}"] [data-kind="${flying.kind}"] img`);
    if (chip) fly(art(flying.kind), flying.from, chip.getBoundingClientRect());
  }, [days, room, settle, user.id]);
  // Kept until the reactions have seen that one is on its way to them.
  useEffect(() => { flight.current = null; }, [days]);
  /** How the list stood when it was last looked at. */
  const stood = useRef({ width: 0, height: 0, top: 0 });
  const place = useCallback(() => {
    // The log's own height: one that is gliding up reaches further down than it is long.
    // The last resize/scroll event can arrive after navigating away.
    const node = list.current;
    if (!node || !log.current) return;
    const below = log.current.offsetHeight - node.scrollTop - node.clientHeight;
    stood.current = { width: node.clientWidth, height: node.clientHeight, top: node.scrollTop };
    fromEnd.current = below + node.clientHeight;
    atEnd.current = below < 48;
    setAway(below > 200);
    if (atEnd.current) setUnread(null);
  }, []);
  useEffect(() => {
    const node = list.current!;
    let frame = 0;
    const fit = () => { settle(); place(); };
    const watch = new ResizeObserver(() => {
      const stay = atEnd.current;
      fit();
      if (!stay || !isIos(navigator)) return;
      // An iPhone goes on with a glide or a bounce from where it was, over what has just
      // been set, unless the list cannot be scrolled for a moment.
      cancelAnimationFrame(frame);
      node.style.overflowY = "hidden";
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          node.style.overflowY = "";
          atEnd.current = true;
          fit();
        });
      });
    });
    watch.observe(node);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [settle, place]);
  const scrolled = () => {
    // The keyboard makes the list shorter, and a scroll can be told of before the observer above
    // has put it back at its end. The reader has left the end only by going up, further than the
    // list goes by itself at any height it may have had since, which is never more than the window's.
    // Nobody goes anywhere in the moment the screen turns.
    const node = list.current, { width, height, top } = stood.current;
    if (!node || !log.current) return;
    if (node.clientWidth !== width || node.clientHeight !== height
      && (node.scrollTop >= top || log.current.offsetHeight - node.scrollTop - Math.max(window.innerHeight, height) < 48)) return;
    place();
    if (node.scrollTop < 400) void loadOlder();
  };

  const glide = (): ScrollBehavior => reduced() ? "auto" : "smooth";
  const toEnd = () => {
    jumpingTo.current = "end";
    list.current!.scrollTo({ top: list.current!.scrollHeight, behavior: glide() });
  };
  // Prepending messages can move the original into a different group and replace its DOM node.
  const [found, setFound] = useState<{ id: number } | null>(null);
  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(() => setFound(null), 1600);
    return () => clearTimeout(timer);
  }, [found]);
  const find = (id: number) => {
    const bubble = bubbleOf(id);
    if (!bubble) return toast("더 위로 올리면 있는 말이에요.");
    jumpingTo.current = id;
    bubble.scrollIntoView({ block: "center", behavior: glide() });
    setFound({ id });
    pop(bubble, 1.05, { delay: 280, fill: "none" });
  };

  useLayoutEffect(() => {
    if (field.current) fitDraft(field.current);
  }, [draft, picked]);
  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    let width = node.clientWidth;
    const watch = new ResizeObserver(() => {
      if (node.clientWidth === width) markLong(node);
      else {
        width = node.clientWidth;
        fitDraft(node);
      }
      // A field that became lower keeps its first lines in view: show the one being written.
      if (document.activeElement === node && node.selectionEnd === node.value.length) node.scrollTop = node.scrollHeight;
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, [picked]);
  const text = chatText(draft), tooLong = chatLength(text) > CHAT_RULES.textMax;
  const post = (item: Pick<Outgoing, "text" | "image" | "width" | "height" | "replyTo">) => {
    const requestId = crypto.randomUUID();
    if (item.image) ownPhotos.set(requestId, item.image);
    atEnd.current = true;
    setNotice("");
    send({ ...item, requestId, at: clock(), failed: false, progress: 0 }, setNotice);
  };
  const submit = () => {
    if (!room) return;
    if (picked) {
      post({ text: null, image: picked.url, width: picked.width, height: picked.height, replyTo: null });
      setPicked(null);
    } else if (tooLong) {
      shake(field.current);
      setNotice(`한 번에 ${CHAT_RULES.textMax}자까지 보낼 수 있어요`);
    } else if (text) {
      launch(screen.current!.querySelector(".chat-send svg"));
      post({ text, image: null, width: 0, height: 0, replyTo: reply && { id: reply.id, userId: reply.userId, text: reply.text } });
      setDraft("");
      setReply(null);
    }
  };
  const typed = (event: KeyboardEvent) => {
    // Enter also finishes a Korean syllable; on a phone it only starts a new line.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    event.preventDefault();
    submit();
  };
  const pick = async (photo?: File) => {
    if (!photo) return;
    setNotice("");
    if (photo.size > CHAT_RULES.pickMaxBytes) return setNotice(`사진은 ${CHAT_RULES.pickMaxBytes / 1024 / 1024}MB까지 보낼 수 있어요`);
    try { setPicked(await shrinkPhoto(photo, CHAT_RULES.photo)); }
    catch (failure) { setNotice(reasonOf(failure, "사진을 읽지 못했어요. 다른 사진을 골라 주세요.")); }
  };
  const answer = (message: ChatMessage) => {
    setMenu(null);
    setPicked(null);
    setReply(message);
    // The field is out of reach until the menu, a modal window, has closed.
    document.querySelector<HTMLDialogElement>(".chat-menu")?.close();
    if (field.current) focusInPlace(field.current);
  };
  const copy = async (words: string) => {
    setMenu(null);
    try { await navigator.clipboard.writeText(words); toast("복사했어요."); } catch { setNotice("복사하지 못했어요. 다시 눌러 주세요."); }
  };
  const { release, ...swipe } = useSwipe(id => {
    const message = room?.messages.find(item => item.id === id);
    if (message && !message.hidden && !user.chatOff) answer(message);
  });
  const openMenu = (via: "hold" | "tools", entry: Entry, mine: boolean, bubble: HTMLElement) => {
    release();
    const words = entry.text;
    setMenu({ entry, mine, bubble: boxAtRest(bubble, mine), column: screen.current!.getBoundingClientRect(),
      onCopy: via === "tools" && words ? () => void copy(words) : undefined });
  };

  return <div className={pcSide ? "pc-main-grid pc-chat" : "chat-wrap"}>
    <div className={onPhone() ? "chat on-phone" : "chat"} ref={screen} {...swipe}>
    {pcSide && <h1>수다방</h1>}
    <Toolbar title="수다방" onBack={onBack} />
    <div className="chat-list" ref={list} onScroll={scrolled} onScrollEnd={stopJump} onPointerDown={stopJump} onWheel={stopJump} onKeyDown={stopJump}>
      <div className="chat-log" ref={log} role="log" aria-label="수다방 대화" aria-busy={!room}>
        {room && !days.length && <div className="chat-empty"><Character username={user.username} large /><b>아직 아무 말도 없어요</b><p>먼저 인사를 건네 보세요</p></div>}
        {!room && error && <div className="chat-empty"><b>{error}</b><button type="button" className="chat-again" onClick={retry}>다시 불러오기</button></div>}
        {days.map(day => <section key={day.key} className="chat-day-group">
          <p className="chat-day"><span>{day.label}</span></p>
          {day.groups.map(group => <div key={group.key} className={`chat-group${group.mine ? " mine" : ""}`} role="group" aria-label={group.mine ? "내 말" : `${nameOf(group.userId)}의 말`}>
            {!group.mine && <Avatar username={people.get(group.userId)?.username} userId={group.userId} size={40} />}
            <div className="chat-lines">
              {!group.mine && <span className="chat-name">{nameOf(group.userId)}</span>}
              {group.entries.map((entry, index) => {
                const last = index === group.entries.length - 1, real = !entry.outgoing, live = real && !entry.hidden && !user.chatOff;
                return <div key={entry.key} className="chat-line" data-key={entry.key} data-id={entry.id || undefined} data-waiting={entry.outgoing ? "" : undefined}>
                  {real && <span className="chat-pull" aria-hidden="true"><Icon d={REPLY} size={18} /></span>}
                  <div className="chat-row">
                    <Bubble entry={entry} mine={group.mine} tail={index === 0} found={found?.id === entry.id} nameOf={nameOf} src={srcOf(entry)} now={now}
                      onHold={live ? node => openMenu("hold", entry, group.mine, node) : undefined} onPhoto={bubble => setViewed({ entry, from: bubble.getBoundingClientRect() })}
                      onQuote={() => find(entry.replyTo!.id)} />
                    {real && last && <time className="chat-time" dateTime={new Date(entry.createdAt).toISOString()}>{clockOf(entry.createdAt)}</time>}
                    {live && <span className="chat-tools">
                      <button type="button" aria-label="반응 남기기" onClick={event => openMenu("tools", entry, group.mine, event.currentTarget.closest(".chat-row")!.querySelector<HTMLElement>(".chat-bubble")!)}><img src={art("laugh")} alt="" width="20" height="20" /></button>
                      <button type="button" aria-label="답장하기" onClick={() => answer(entry)}><Icon d={REPLY} size={18} /></button>
                      {!group.mine && <button type="button" aria-label="운영자에게 알리기" onClick={() => setTelling(entry.id)}><Icon d={TELL} size={18} /></button>}
                    </span>}
                    {entry.outgoing?.failed && <button type="button" className="chat-again" onClick={() => send(entry.outgoing!, setNotice)}>다시 보내기</button>}
                  </div>
                  {entry.reactions.length > 0 && <div className="chat-reactions">
                    {reactionsOf(entry).map(([kind, who]) => <Reaction key={kind} kind={kind} who={who.length} own={who.includes(user.id)} names={who.map(nameOf).join(", ")}
                      moving={moving} landing={() => flight.current?.key === entry.key && flight.current.kind === kind} onPress={() => { if (!user.chatOff) void react(entry, kind, setNotice); }} />)}
                  </div>}
                </div>;
              })}
            </div>
          </div>)}
        </section>)}
      </div>
    </div>
    <div className="chat-below">
      <button type="button" className={`chat-down${unread ? " news" : ""}`} data-on={away || !!unread || undefined} inert={!away && !unread} aria-label={unread ? `${nameOf(unread.userId)}의 새 메시지 보기` : "맨 아래로"} onClick={toEnd}>
        {unread && <><Avatar username={people.get(unread.userId)?.username} userId={unread.userId} size={28} /><b>{nameOf(unread.userId)}</b><span>{unread.text ?? (unread.hidden ? HIDDEN_QUOTE : "사진")}</span></>}
        <Icon d={DOWN} size={unread ? 22 : 24} width={2.4} />
      </button>
    </div>
    {user.chatOff ? <p className="chat-input chat-read-only">{CHAT_OFF_MESSAGE}</p> : <form className="chat-input" onSubmit={event => { event.preventDefault(); submit(); }}>
      {notice && <p className="chat-notice" role="alert">{notice}</p>}
      {picked ? <div className="chat-picked">
        <button type="button" className="chat-key" aria-label="사진 빼기" onClick={() => setPicked(null)}><Icon d={CROSS} /></button>
        <img src={picked.url} alt="고른 사진" />
        <span><b>사진 1장</b>{CHAT_RULES.photoDays}일 뒤에 사라져요</span>
        <button className="chat-send ready" aria-label="사진 보내기"><Icon d="M12 19V5.5M6 11.2L12 5.2L18 11.2" /></button>
      </div> : <>
        {reply && <div key={reply.id} className="chat-replying">
          <span><b>{nameOf(reply.userId)}에게 답장</b><span>{reply.text ?? "사진"}</span></span>
          <button type="button" className="chat-key" aria-label="답장 그만두기" onClick={() => setReply(null)}><Icon d={CROSS} /></button>
        </div>}
        <div className="chat-write">
          <button type="button" className="chat-key" aria-label="사진 고르기" disabled={!room} onClick={() => file.current!.click()}><Icon d="M12 6V18M6 12H18" width={2.8} /></button>
          <textarea ref={field} rows={1} value={draft} placeholder="메시지 보내기" aria-label="메시지" enterKeyHint="enter" onChange={event => setDraft(event.target.value)} onKeyDown={typed} onTouchStart={touchStarted} onTouchEnd={focusByTouch} />
          {/* Pressing it leaves the keyboard open for the next message. */}
          {pcSide && <small className="pc-chat-tip">Shift + Enter로 줄바꿈</small>}
          <button className={`chat-send${text ? " ready" : ""}`} aria-label="보내기" disabled={!room || !text} onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}><Icon d="M12 19V5.5M6 11.2L12 5.2L18 11.2" /></button>
        </div>
      </>}
      <input ref={file} type="file" accept="image/*" hidden onChange={event => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
    </form>}
    {menu && <MessageMenu {...menu} own={menu.entry.reactions.find(reaction => reaction.userId === user.id)?.kind} onClose={() => setMenu(null)}
      onReact={(kind, from) => {
        const { entry } = menu, had = entry.reactions.some(reaction => reaction.userId === user.id && reaction.kind === kind);
        setMenu(null);
        if (!had) flight.current = { key: entry.key, kind, from };
        void react(room!.messages.find(message => message.id === menu.entry.id) ?? entry, kind, setNotice);
      }}
      onReply={() => answer(menu.entry)} onReport={menu.mine ? undefined : () => { setTelling(menu.entry.id); setMenu(null); }}>
      {style => <Bubble entry={menu.entry} mine={menu.mine} nameOf={nameOf} src={srcOf(menu.entry)} now={now} style={style} />}
    </MessageMenu>}
    {telling !== null && <TellWindow onClose={() => setTelling(null)} onTell={async reason => { await client.report(telling, reason); setTelling(null); setNotice("운영자에게 알렸어요."); }} />}
    {viewed?.entry.photo && <PhotoViewer {...viewed} src={srcOf(viewed.entry)} name={nameOf(viewed.entry.userId)} now={now} onClose={() => setViewed(null)} />}
    </div>
    {pcSide && <aside className="pc-rail">{pcSide}</aside>}
  </div>;
}
