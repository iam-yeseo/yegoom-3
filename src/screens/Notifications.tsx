import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { NOTIFICATION_RULES, notificationText, type AppNotification, type NotificationPayload } from "../../shared/notifications";
import { NOTICES, noticeDateText, type Notice } from "../../shared/notices";
import { allNotices as mergeNotices, type Post } from "../../shared/posts";
import { Character, Chevron, Segmented, Toolbar, art, artSrc, honorific, segmentPanel, useDisplayNameByIdLookup, type ArtKey } from "../components/UI";
import { api } from "../api";
import { useServerOffset } from "../clock";
import { formatAgo, formatDay } from "../format";
import { previewNotifications } from "../notifications-preview";
import { PREDICTION_ART } from "../prediction-art";
import { SHOP_ART } from "../shop-art";
import { StockMark } from "./GameLists";
import { ExpandButton, useExpanded } from "./GameTiles";
import { NOTICES_PATH } from "./notices-path";
import "../notifications.css";

const GAME_ART: Record<string, ArtKey> = { catchmind: "bread" };
const PICTURES: Record<string, { src: string; tint: string }> = { ...PREDICTION_ART, lotto: SHOP_ART.lotto, speetto: SHOP_ART.speetto };
const TILES: Record<string, string> = { bingo: "/bingo/tile.webp", "bingo-lead": "/bingo/tile.webp", toilet: "/toilet/tile.webp", yacht: "/yacht/tile.webp", vault: "/vault/tile.webp", quiz: "/quiz/tile.webp", snack: "/snack/rider.webp", room: "/myroom/drawing-0.webp", olympics: "/olympics/torch.webp" };
/** What it is about, as a small round picture. */
function RowIcon({ payload }: { payload: NotificationPayload }) {
  const about = "game" in payload ? payload.game : payload.kind, picture = PICTURES[about];
  if (picture) return <span className="notification-icon picture" style={{ background: picture.tint }} aria-hidden="true"><img src={picture.src} alt="" /></span>;
  if (payload.kind === "stock") return <span className="notification-icon stock" aria-hidden="true"><StockMark open /></span>;
  const tile = TILES[about];
  if (tile) return <span className="notification-icon tile" aria-hidden="true"><img src={tile} alt="" /></span>;
  const key: ArtKey = "game" in payload ? GAME_ART[payload.game] ?? "axolotl" : payload.kind === "achievement" ? "bunny" : payload.kind === "rank" ? "cat" : payload.kind === "admin" ? "drop" : "axolotl";
  return <span className="notification-icon" style={{ background: art[key].tint }} aria-hidden="true"><img src={artSrc(key)} alt="" /></span>;
}

/** One line of the centre: who it is about, what happened, and how long ago. */
export function NotificationRow({ notification, nameOf, now, go }: {
  notification: AppNotification; nameOf: (userId: string) => string; now: number; go: (path: string) => void;
}) {
  const text = notificationText(notification, nameOf);
  const body = <>
    <RowIcon payload={notification.payload} />
    <span className="notification-text">
      <strong>{text.title}</strong>
      <small>{text.body && `${text.body.replace(/\.$/, "")} · `}<time dateTime={notification.createdAt}>{formatAgo(notification.createdAt, now)}</time></small>
    </span>
    {notification.unread && <span className="notification-dot" aria-label="안 읽음" />}
  </>;
  const className = `notification-row${notification.unread ? " unread" : ""}`;
  return text.link
    ? <button type="button" className={className} onClick={() => go(text.link!.replace(/^#/, ""))}>{body}</button>
    : <div className={className}>{body}</div>;
}

/** Posts beside the newest one before the rest are folded away. */
const NOTICES_SHOWN = 4;
/** One 공지: date and title in the list; opening it shows what changed and marks it read.
 * The newest one is a card with a picture, the others are lines of one card. */
function NoticePost({ notice, unread, open, top = false, onToggle }: { notice: Notice; unread: boolean; open: boolean; top?: boolean; onToggle: () => void }) {
  return <article className={`notice-post${top ? " card top" : ""}${unread ? " unread" : ""}${open ? " open" : ""}`}>
    <button type="button" className="notice-head" data-layout={top && notice.image ? notice.imageLayout : undefined}
      aria-expanded={open} aria-controls={`notice-${notice.id}`} onClick={onToggle}>
      {top && (notice.image ? <img className="notice-picture" src={notice.image} alt="" />
        : <span className="notice-picture characters" aria-hidden="true">{(["axolotl", "bunny", "cat"] as const).map(key => <Character key={key} artKey={key} large />)}</span>)}
      <span className="notice-line">
        <span className="notice-meta"><time dateTime={notice.date}>{noticeDateText(notice.date)}</time>{notice.pinned && <i className="tab-chip notice-new">고정</i>}{unread && <i className="tab-chip peach notice-new">새 글</i>}</span>
        <strong>{notice.title}</strong>
        <span className="notice-summary">{notice.summary}</span>
      </span>
      <Chevron direction="right" size={16} width={3.2} />
    </button>
    {open && <div className="notice-body" id={`notice-${notice.id}`}>
      <ul>{notice.items.map((item, at) => <li key={at}>{item.title && <strong>{item.title}</strong>}<p>{item.body}</p></li>)}</ul>
    </div>}
  </article>;
}

export type NotificationTab = "notifications" | "notices";
export function Notifications({ demo, viewerId, onBack, go, tab, posts, noticesRead, onNoticesRead, onRead }: {
  /** What an operator wrote. It is shown among the posts of shared/notices.ts. */
  posts: readonly Post[];
  onRead: (owner: string, unread: number, serverTime: string) => void;
  demo: boolean; viewerId: string; onBack: () => void; go: (path: string) => void;
  /** Which side of the 알림 | 공지 toggle is showing (the route decides). */
  tab: NotificationTab;
  /** Ids of the notices this reader has opened, and what to call when one more is. */
  noticesRead: readonly string[]; onNoticesRead: (ids: string[]) => void;
}) {
  const [openNotice, setOpenNotice] = useState<string | null>(null);
  /** Read marks as they were when the screen opened, so NEW stays on a post while it is being read. */
  const [readAtOpen] = useState(() => new Set(noticesRead));
  const notices = useMemo(() => mergeNotices(NOTICES, posts), [posts]);
  const unreadNotices = notices.filter(notice => !noticesRead.includes(notice.id)).length;
  function toggleNotice(id: string) {
    setOpenNotice(current => (current === id ? null : id));
    if (!noticesRead.includes(id)) onNoticesRead([id]);
  }
  const displayNameOf = useDisplayNameByIdLookup();
  const nameOf = useCallback((actorId: string) => honorific(displayNameOf(actorId, "")), [displayNameOf]);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [serverTime, setServerTime] = useState<string>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);
  const showing = tab === "notifications";
  async function load() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError("");
    const before = nextBefore ?? undefined;
    try {
      const response = demo ? previewNotifications(viewerId, before) : await api.notifications(viewerId, before);
      // The server marked the first page read even if the viewer has since gone home.
      if (!demo && !before) onRead(viewerId, response.unread, response.serverTime);
      setItems(previous => before ? [...(previous ?? []), ...response.notifications] : response.notifications);
      setNextBefore(response.nextBefore);
      setServerTime(response.serverTime);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "알림을 불러오지 못했어요.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }
  // A tab visit, not an error state change, triggers one read or retry. Notices alone never mark alarms read.
  const visit = useEffectEvent(() => { if (items === null || error) void load(); });
  useEffect(() => { if (showing) visit(); }, [showing]);
  const now = Date.now() + useServerOffset(serverTime);
  const [allNotices, toggleNotices] = useExpanded("notices");
  const post = (notice: Notice, top = false) => <NoticePost key={notice.id} notice={notice} top={top}
    unread={!noticesRead.includes(notice.id) || (openNotice === notice.id && !readAtOpen.has(notice.id))}
    open={openNotice === notice.id} onToggle={() => toggleNotice(notice.id)} />;
  const [newest, ...older] = notices;
  // What is new comes first, then the rest under the day it happened.
  const fresh = items?.filter(item => item.unread) ?? [];
  const days = new Map<string, AppNotification[]>();
  for (const item of items ?? []) if (!item.unread) {
    const day = formatDay(item.createdAt, now);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  const list = (rows: AppNotification[]) => <div className="card notification-list">{rows.map(notification =>
    <NotificationRow key={notification.id} notification={notification} nameOf={nameOf} now={now} go={go} />)}</div>;
  return <div className="notifications page">
    <Toolbar title="알림" onBack={onBack} />
    <div className="page-body">
      <Segmented label="알림 또는 공지" value={tab} panelId="notification-panel"
        options={[{ value: "notifications", label: "알림" }, { value: "notices", label: "공지", badge: unreadNotices }]}
        onChange={next => go(next === "notices" ? NOTICES_PATH : "/notifications")} />
      {tab === "notices" ? <div className="notification-panel" {...segmentPanel("notification-panel", tab)} tabIndex={newest ? undefined : 0}>
        {newest ? post(newest, true) : <p className="history-empty">아직 올라온 공지가 없어요</p>}
        {older.length > 0 && <section className="card notice-list" aria-label="지난 공지">
          <div id="notice-older">{(allNotices ? older : older.slice(0, NOTICES_SHOWN)).map(notice => post(notice))}</div>
          {older.length > NOTICES_SHOWN && <ExpandButton label={`공지 ${older.length - NOTICES_SHOWN}개 더 펼치기`} open={allNotices} controls="notice-older" onClick={toggleNotices} />}
        </section>}
      </div> : <div className="notification-panel" {...segmentPanel("notification-panel", tab)}
        tabIndex={items?.length === 0 && !nextBefore && !error ? 0 : undefined}>
        {items === null && loading && <p className="history-empty" role="status">알림을 불러오는 중…</p>}
        {items?.length === 0 && !nextBefore && <p className="history-empty">아직 받은 알림이 없어요</p>}
        {fresh.length > 0 && <section aria-label="새 알림">
          <div className="notification-day"><h2>새 알림</h2>
            <button type="button" onClick={() => setItems(rows => rows?.map(row => row.unread ? { ...row, unread: false } : row) ?? rows)}>모두 읽음</button></div>
          {list(fresh)}
        </section>}
        {[...days].map(([day, rows]) => <section key={day} aria-label={day}>
          <div className="notification-day"><h2>{day}</h2></div>
          {list(rows)}
        </section>)}
        {error && <p className="form-message error" role="alert">{error}</p>}
        {(error || nextBefore) && <button type="button" className={error ? "secondary-button" : "home-expand"} disabled={loading}
          onClick={() => void load()}>{error ? "알림 다시 불러오기" : loading ? "불러오는 중…" : "더 보기"}</button>}
        <p className="page-note">알림은 {NOTIFICATION_RULES.retentionDays}일 동안 보관해요.</p>
      </div>}
    </div>
  </div>;
}
