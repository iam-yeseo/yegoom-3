import { useEffect, useRef, useState } from 'react';
import { GUESTBOOK_LIMIT, guestLength, guestText, validGuestText, type GuestEntry, type GuestPage } from '../../shared/guestbook';
import { REPORT_REASONS, type ReportReason } from '../../shared/reports';
import { readLook } from '../../shared/room-looks';
import { accountChanged, api, ApiFailure } from '../api';
import { formatAgo } from '../format';
import { Tick } from './accents';
import { Portrait } from './Dress';
import { Icon } from './Icons';
import { read, write } from './storage';
import { Message, Waiting, Window } from './Window';
import './guestbook.css';

type Page = 'list' | 'write' | 'posted' | 'remove' | 'report';

/** The room already owns the history stack. Keep the notebook on that same stack. */
export function useGuestbook() {
  const [page, show] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const back = () => {
    if (!busy) show(page === 'write' || page === 'remove' || page === 'report' ? 'list' : null);
  };
  const depth = page === 'write' || page === 'remove' || page === 'report' ? 2 : page ? 1 : 0;
  return { page, show, busy, setBusy, back, depth };
}

const readKey = (roomId: string) => 'yegoom:guestbook:read:' + roomId;

export function GuestButton({ open, own }: { open: () => void; own?: { user: string; room: string } }) {
  const [unread, setUnread] = useState(false);
  const room = own?.room, user = own?.user;
  useEffect(() => {
    if (!room || !user) return;
    let here = true;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      api.guestbookBadge(user).then(({ latest }) => {
        if (here) setUnread((latest ?? 0) > Number(read(readKey(room))));
      }, () => { /* The badge must not keep anyone out of the room. */ });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { here = false; document.removeEventListener('visibilitychange', check); };
  }, [user, room]);
  return <button type="button" className="mr-book-button" aria-haspopup="dialog" aria-label="방명록"
    aria-description={unread ? '새 글이 있어요' : undefined} onClick={open}>
    <Icon name="guestbook" size={18}/>방명록{unread && <span aria-label="새 글" role="img"/>}
    <small aria-hidden="true">{own ? '받은 글' : '글 보기'}<Icon name="next" size={16}/></small>
  </button>;
}

type Props = {
  book: ReturnType<typeof useGuestbook>;
  user: string;
  roomId: string;
  /** Omitted in my own room. */
  visiting?: string;
  displayName?: string;
  onVisit?: (roomId: string) => void;
  onAccountChanged: () => void;
};

const words = ['안녕!', '놀러 왔어', '반가워!', '방이', '소품이', '분위기가', '너무 예뻐!', '포근해', '멋지다!', '또 올게', '우리 집도 와', '♡'];

export function Guestbook({ book, user, roomId, visiting, displayName, onVisit, onAccountChanged }: Props) {
  const { page, show, back, busy, setBusy } = book;
  const [list, setList] = useState<GuestPage | null>(null);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState('');
  const history = useRef<string[]>([]);
  function change(text: string) {
    history.current = [...history.current.slice(-39), draft];
    setDraft(text);
    setError('');
  }
  const [selected, select] = useState<GuestEntry | null>(null), [reason, setReason] = useState<ReportReason>('privacy'), [told, setTold] = useState<number[]>([]);
  const sent = useRef<{ text: string; requestId: string } | null>(null);
  const active = useRef(false), sending = useRef(false);
  const own = visiting === undefined;
  const size = guestLength(draft);
  const valid = validGuestText(draft);
  const side = visiting && <span className="mr-example">{visiting}의 방</span>;

  function fail(reason: unknown) {
    if (accountChanged(reason) || (reason instanceof ApiFailure && reason.status === 401)) onAccountChanged();
    else setError(reason instanceof ApiFailure ? reason.message : '인터넷 연결을 확인하고 다시 시도해 주세요.');
  }
  useEffect(() => {
    active.current = true;
    let current = true;
    setError('');
    api.guestbook(user, roomId).then(data => {
      if (!current) return;
      setList(data);
      if (own && data.entries.length) write(readKey(roomId), String(data.entries[0].id));
    }, reason => { if (current) fail(reason); });
    return () => { current = false; active.current = false; };
  }, [user, roomId, retry]);

  async function perform(task: () => Promise<void>) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (reason) { if (active.current) fail(reason); }
    finally { sending.current = false; if (active.current) setBusy(false); }
  }
  function post() {
    if (!list || !valid) return;
    void perform(async () => {
      const text = guestText(draft);
      if (sent.current?.text !== text) sent.current = { text, requestId: crypto.randomUUID() };
      const entry = await api.leaveNote(user, roomId, text, sent.current.requestId);
      if (!active.current) return;
      sent.current = null;
      select(entry);
      setList({ ...list, entries: [entry, ...list.entries.filter(note => note.id !== entry.id)] });
      history.current = [];
      setDraft('');
      show('posted');
    });
  }
  function remove(entry: GuestEntry) {
    if (!list) return;
    void perform(async () => {
      await api.removeNote(user, roomId, entry.id);
      if (!active.current) return;
      setList({ ...list, entries: list.entries.filter(item => item.id !== entry.id) });
      show('list');
    });
  }
  function tell(entry: GuestEntry) {
    void perform(async () => {
      await api.reportNote(user, roomId, entry.id, reason);
      if (!active.current) return;
      setTold(ids => [...ids, entry.id]);
      show('list');
    });
  }
  function older() {
    if (!list) return;
    void perform(async () => {
      const more = await api.guestbook(user, roomId, list.entries.at(-1)?.id);
      if (active.current) setList({ ...more, entries: [...list.entries, ...more.entries] });
    });
  }
  const trouble = error && <p role="alert" className="mr-trouble">{error}</p>;
  const cancel = () => { setError(''); back(); };
  if (page === 'write') return <Window title="글 남기기" side={side} kind="mr-book" close={cancel} busy={busy}
    footer={<>{trouble}<div className="mr-pair">
      <button type="button" className="mr-button lilac" disabled={busy} onClick={cancel}>취소</button>
      <button type="button" className="mr-button" disabled={!valid || busy} onClick={post}>{busy ? '등록하는 중…' : '등록하기'}</button>
    </div></>}>
    <div className="mr-scroll">
      <div className="mr-compose">
        <div className="mr-list-head"><strong>{displayName ?? '나'}</strong><span aria-live="polite" data-over={size > GUESTBOOK_LIMIT}>{size} / {GUESTBOOK_LIMIT}</span></div>
        <textarea aria-label="방명록 내용" rows={3} maxLength={GUESTBOOK_LIMIT * 2} placeholder="친구에게 한마디 남겨 보세요." value={draft} disabled={busy}
          onChange={e => change(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            post();
          }}/>
        <div className="mr-compose-tools">
          <button className="mr-book-action" type="button" disabled={busy || !history.current.length}
            onClick={() => { setDraft(history.current.pop() ?? ''); setError(''); }}>되돌리기</button>
          <button className="mr-book-action" type="button" disabled={busy || !draft} onClick={() => change('')}>모두 지우기</button>
        </div>
      </div>
      <p className="mr-aside">{size > GUESTBOOK_LIMIT ? '40자 이내로 줄여 주세요.' : '방을 구경하는 다른 플레이어도 볼 수 있어요.'}</p>
      <div className="mr-phrases" aria-label="한마디씩 이어 쓰기" role="group">
        {words.map(word => {
          const next = guestText(draft + ' ' + word);
          return <button type="button" key={word} disabled={busy || guestLength(next) > GUESTBOOK_LIMIT}
            onClick={() => change(next)}>{word}</button>;
        })}
      </div>
    </div>
  </Window>;
  if (page === 'posted' && selected) return <Window title="방명록" side={side} kind="mr-book" close={back}
    footer={<div className="mr-pair">
      <button type="button" className="mr-button lilac" onClick={back}>방으로 돌아가기</button>
      <button type="button" className="mr-button" onClick={() => show('list')}>방명록 보기</button>
    </div>}>
    <div className="mr-scroll">
      <div className="mr-posted" role="status">{displayName && <Tick/>}<strong>방명록에 글을 남겼어요</strong>가장 최근에 남긴 글이 맨 위에 보여요.</div>
      <Note note={selected}/>
    </div>
  </Window>;
  if (page === 'remove' && selected) return <Window title="이 글을 삭제할까요?" kind="mr-book" close={cancel} busy={busy}
    footer={<>{trouble}<div className="mr-pair">
      <button type="button" className="mr-button lilac" disabled={busy} onClick={cancel}>취소</button>
      <button type="button" className="mr-button" disabled={busy} onClick={() => remove(selected)}>삭제하기</button>
    </div></>}>
    <div className="mr-scroll"><Note note={selected}/></div>
  </Window>;
  if (page === 'report' && selected) return <Window title="어떤 점이 걱정되나요?" kind="mr-book" close={cancel} busy={busy}
    footer={<>{trouble}<div className="mr-pair">
      <button type="button" className="mr-button lilac" disabled={busy} onClick={cancel}>취소</button>
      <button type="button" className="mr-button" disabled={busy} onClick={() => tell(selected)}>{busy ? '알리는 중…' : '알리기'}</button>
    </div></>}>
    <div className="mr-scroll"><Note note={selected}/>
      <p className="mr-aside">운영자가 읽어 보고, 문제가 있으면 글을 가려요. 누가 알렸는지는 아무에게도 보이지 않아요.</p>
      <div className="mr-reasons" role="radiogroup" aria-label="알리는 까닭">{(Object.keys(REPORT_REASONS) as ReportReason[]).map(key => <label key={key}>
        <input type="radio" name="reason" checked={reason === key} disabled={busy} onChange={() => setReason(key)}/><span>{REPORT_REASONS[key]}</span></label>)}</div>
    </div>
  </Window>;
  return <Window title={own ? '내 방명록' : '방명록'} side={side} kind="mr-book" close={back} busy={busy}
    footer={<>{trouble}{list ? own
      ? <button className="mr-button lilac" disabled={busy} onClick={back}>내 방으로 돌아가기</button>
      : <button className="mr-button" disabled={busy} onClick={() => { setError(''); show('write'); }}>글 남기기</button>
      : error && <button className="mr-button" onClick={() => setRetry(n => n + 1)}>다시 불러오기</button>}</>}>
    {!list ? !error && <Waiting>방명록을 불러오는 중이에요.</Waiting> : <>
      <div className="mr-list-head"><strong>{own ? '내 방에 남긴 글' : '다녀간 친구들'}</strong>최신순</div>
      <div className="mr-scroll" key="notes">
        {!list.entries.length && <Message title="아직 남긴 글이 없어요">{own ? '친구가 남긴 인사가 여기에 보여요.' : '첫 번째로 인사를 남겨 볼까요?'}</Message>}
        {list.entries.map(entry => <Note key={entry.id} note={entry} busy={busy} visit={own ? onVisit : undefined}
          remove={own || entry.mine ? () => { setError(''); select(entry); show('remove'); } : undefined}
          told={told.includes(entry.id)} report={entry.mine ? undefined : () => { setError(''); setReason('privacy'); select(entry); show('report'); }}/>)}
        {list.more && <button type="button" disabled={busy} className="mr-text-button wide" onClick={older}>이전 글 더 보기</button>}
      </div>
    </>}
  </Window>;
}

function Note({ note, visit, remove, report, told, busy }: { note: GuestEntry; visit?: (id: string) => void; remove?: () => void; report?: () => void; told?: boolean; busy?: boolean }) {
  return <article className="mr-note" data-mine={note.mine}>
    <div>
      <Portrait person={readLook(note.author.look)} close className="mr-face"/>
      {/* The name is never cut: where it leaves no room beside it, the date goes under it, whole. */}
      <span className="mr-note-who"><strong>{note.author.name}</strong>
        {note.mine && <span>내 글</span>}
        <time dateTime={note.createdAt}>{formatAgo(note.createdAt)}</time></span>
      {visit && <button disabled={busy} onClick={() => visit(note.author.roomId)}>방 구경 <Icon name="next" size={14}/></button>}
    </div>
    <p>{note.text}</p>
    {(remove || report) && <div className="mr-note-actions">{remove && <button className="mr-book-action" disabled={busy} onClick={remove}>삭제</button>}
      {report && <button className="mr-book-action" disabled={busy || told} onClick={report}>{told ? '알렸어요' : '알리기'}</button>}</div>}
  </article>;
}
