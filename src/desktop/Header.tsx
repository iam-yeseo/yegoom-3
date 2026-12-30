import { useEffect, useRef, useState } from 'react';
import type { AppNotification, NotificationSummary } from '../../shared/notifications';
import { api } from '../api';
import { Avatar, Chevron, CloseIcon, Gold, honorific, tabs, useDisplayNameByIdLookup } from '../components/UI';
import { NotificationRow } from '../screens/Notifications';
import { NOTICES_PATH } from '../screens/notices-path';
import { useCountUp } from '../motion';
import { previewNotificationPeek } from '../notifications-preview';

export function PcIcon({ name }: { name: 'chat' | 'bell' }) {
  return <svg width="22" height="22" viewBox={name === 'chat' ? '0 0 22 22' : '0 0 24 24'} fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'chat' ? <path d="M11 3.85c-4.49 0-8.07 2.93-8.07 6.6 0 2.2 1.29 4.13 3.3 5.32l-.73 2.75 3.39-1.93c.64.1 1.38.19 2.11.19 4.49 0 8.07-2.85 8.07-6.33S15.49 3.85 11 3.85Z"/>
      : <><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></>}
  </svg>;
}

type Go = (route: string) => void;
type Alerts = { go: Go; news: NotificationSummary; notices: number; path: string; viewerId: string; demo: boolean };

function Bell({ go, news, notices, path, viewerId, demo }: Alerts) {
  const [open, setOpen] = useState(false);
  // The summary's own rows are only the toast queue: a few kinds, and only for
  // ten minutes. The preview reads the newest few of everything when it opens.
  const [rows, setRows] = useState<AppNotification[] | null>(() => demo ? previewNotificationPeek(viewerId).notifications : null);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const display = useDisplayNameByIdLookup();
  const unread = news.unread + notices;
  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };
  const visit: Go = to => { setOpen(false); go(to); };
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    (demo ? Promise.resolve(previewNotificationPeek(viewerId)) : api.notificationsPeek(viewerId)).then(peek => {
      if (live) setRows(peek.notifications);
    }, () => { if (live) setFailed(true); });
    return () => { live = false; };
    // The badge changes when something arrives or the centre has been read.
  }, [open, demo, viewerId, news.unread]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!area.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);
  return <div ref={area} className="pc-bell">
    <button type="button" className={open || path.startsWith('/notifications') ? 'pc-round is-on' : 'pc-round'} aria-label={unread ? '알림 ' + unread + '개 안 읽음' : '알림'}
      aria-controls="pc-alerts" aria-expanded={open} ref={trigger} onClick={() => setOpen(!open)}>
      <PcIcon name="bell"/>{unread > 0 && <i/>}
    </button>
    <section className="pc-alerts" id="pc-alerts" aria-label="알림 미리보기" inert={!open}>
      <div className="pc-line"><h2>알림</h2>{unread > 0 && <span className="pc-chip">새 알림 {unread}개</span>}
        <button type="button" aria-label="알림 닫기" onClick={close}><CloseIcon size={18}/></button></div>
      {notices > 0 && <button className="pc-unread" onClick={() => visit(NOTICES_PATH)}>읽지 않은 공지 {notices}개<Chevron direction="right" size={15}/></button>}
      {/* Rows read before the centre was opened may still say unread; the badge knows better. */}
      {rows?.map(n => <NotificationRow key={n.id} notification={news.unread ? n : { ...n, unread: false }} nameOf={id => honorific(display(id, ''))} now={Date.now()} go={visit}/>)}
      {rows === null ? <p role={failed ? 'alert' : 'status'}>{failed ? '알림을 불러오지 못했어요.' : '알림을 불러오는 중…'}</p>
        : !rows.length && !notices && <p>아직 받은 알림이 없어요.</p>}
      <button className="pc-alerts-all" onClick={() => visit('/notifications')}>알림 전체 보기<Chevron direction="right" size={16}/></button>
    </section>
  </div>;
}

export function DesktopHeader({ username, gold, active, ...alerts }: Alerts & { username: string; gold: number; active?: string }) {
  const { go, path } = alerts;
  return <header className="pc-header"><div>
    <button className="pc-brand" onClick={() => go('/')} aria-label="예굼방으로 가기"><Avatar artKey="bunny" size={50} radius="16px"/>예굼방</button>
    <nav aria-label="주요 메뉴">
      {tabs.map(tab => <button key={tab.path} aria-current={active === tab.path ? 'page' : undefined} onClick={() => go(tab.path)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={tab.d}/></svg>{tab.label}
      </button>)}
    </nav>
    <div className="pc-actions">
      <span className="room-gold"><Gold value={useCountUp(gold)}/></span>
      <button className="pc-round" aria-label="수다방" aria-current={path === '/chat' ? 'page' : undefined} onClick={() => go('/chat')}><PcIcon name="chat"/></button>
      <Bell {...alerts}/>
      <button className="pc-user" aria-label="프로필 보기" onClick={() => go('/profile')}><Avatar username={username} size={44}/></button>
    </div>
  </div></header>;
}
