import { useEffect, useRef, useState } from "react";
import { ACCOUNT_RULES, GIFTS, giftText, usernameProblem, type Account, type AccountAction, type AccountRecord, type AccountsResponse, type GiftId, type TemporaryPassword } from "../../shared/accounts";
import { normalizeNickname } from "../../shared/profile";
import { reasonText } from "../components/HistoryRow";
import { Avatar } from "../components/UI";
import { formatRecent } from "../format";
import { toast } from "../motion";
import { Card, Chip, Drop, Icon, Row, Seg, Stepper, Switch, Window } from "./controls";
import type { OpsClient } from "./client";
import { explain, won } from "./dates";
import type { Screen } from "./Console";

const points = (value: number) => `${value.toLocaleString("ko-KR")}점`;
const face = (account: Account, size: number) => <Avatar artKey={account.character ?? undefined} username={account.username} userId={account.id} photoVersion={account.photoVersion} nameFormat="plain" size={size} />;
const seen = (account: Account) => account.suspended ? "이용 정지" : account.lastSeen ? formatRecent(account.lastSeen) : "아직 들어온 적 없음";

/** One wish keeps one ID until it has been carried out, so a button pressed again after a lost answer pays once. */
function useRequestId(wish: string) {
  const held = useRef({ wish, id: crypto.randomUUID() });
  if (held.current.wish !== wish) held.current = { wish, id: crypto.randomUUID() };
  return { id: () => held.current.id, done: () => { held.current = { wish: "", id: crypto.randomUUID() }; } };
}
type Run = (ask: () => Promise<AccountsResponse>, done: string) => Promise<boolean>;

export function Accounts({ client, picked, wide, go }: { client: OpsClient; picked?: string; wide: boolean; go: (screen: Screen) => void }) {
  const [list, setList] = useState<Account[] | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [window, setWindow] = useState<"new" | "everyone" | null>(null);
  const [temporary, setTemporary] = useState<TemporaryPassword | null>(null), [find, setFind] = useState(""), [turn, setTurn] = useState(0);
  async function load() {
    setError("");
    try { setList(await client.accounts()); } catch (cause) { setError(explain(cause)); }
  }
  useEffect(() => { void load(); }, [client]);
  const run: Run = async (ask, done) => {
    setBusy(true); setError("");
    try {
      const next = await ask();
      setList(next.accounts); setTurn(now => now + 1); setWindow(null);
      if (next.temporary) { setTemporary(next.temporary); if (next.temporary.accountId !== picked) go(`accounts/${next.temporary.accountId}`); }
      toast(done);
      return true;
    } catch (cause) { setError(explain(cause)); return false; } finally { setBusy(false); }
  };
  if (!list) return error ? <div className="ops-card ops-failed" role="alert"><p>{error}</p><button type="button" className="ops-button soft small" onClick={() => void load()}>다시 불러오기</button></div> : <p className="ops-note" role="status">계정을 불러오는 중이에요.</p>;
  const word = find.trim().toLowerCase(), shown = list.filter(account => account.displayName.toLowerCase().includes(word) || account.username.includes(word));
  const account = list.find(entry => entry.id === picked) ?? (wide ? list[0] : undefined);
  const people = <nav className="ops-list ops-people" aria-label="계정 목록">
    <input className="ops-find" type="search" value={find} placeholder="이름이나 아이디" aria-label="이름이나 아이디로 찾기" onChange={event => setFind(event.target.value)} />
    {shown.length > 0 ? <section>{shown.map(entry => <button type="button" key={entry.id} aria-current={wide && entry.id === account?.id ? "page" : undefined} onClick={() => go(`accounts/${entry.id}`)}>
      {face(entry, 44)}<span><strong>{entry.displayName}</strong><small className={entry.suspended ? "off" : ""}>{seen(entry)}</small></span><b>{points(entry.score)}{!wide && <small>{won(entry.gold)}</small>}</b></button>)}</section>
      : <p className="ops-note">{list.length ? "찾는 계정이 없어요." : "아직 계정이 없어요."}</p>}
  </nav>;
  const tools = <div className="ops-pair ops-tools"><button type="button" className="ops-button lav" disabled={!list.some(entry => !entry.suspended)} onClick={() => { setError(""); setWindow("everyone"); }}>모두에게 보내기</button>
    <button type="button" className="ops-button main" onClick={() => { setError(""); setWindow("new"); }}><Icon name="plus" size={16} width={2.6} />새 계정</button></div>;
  const view = account && <Person key={account.id} account={account} client={client} busy={busy} run={run} turn={turn} error={window ? "" : error} temporary={temporary?.accountId === account.id ? temporary : null} onHide={() => setTemporary(null)} />;
  return <>
    {wide ? <>{tools}<div className="ops-split">{people}{view}</div></> : account ? view : <>{tools}{people}</>}
    {window === "new" && <NewPerson client={client} busy={busy} run={run} error={error} onClose={() => setWindow(null)} />}
    {window === "everyone" && <Everyone client={client} people={list.filter(entry => !entry.suspended).length} busy={busy} run={run} error={error} onClose={() => setWindow(null)} />}
  </>;
}

function Person({ account, client, busy, run, turn, error, temporary, onHide }: { account: Account; client: OpsClient; busy: boolean; run: Run; turn: number; error: string; temporary: TemporaryPassword | null; onHide: () => void }) {
  const [asking, setAsking] = useState<"password" | "logout" | "suspend" | "rename" | null>(null), [name, setName] = useState(account.displayName), [trouble, setTrouble] = useState("");
  const act = async (action: AccountAction, done: string) => { const ok = await run(() => client.changeAccount(account.id, action), done); if (ok) setAsking(null); return ok; };
  const open = (window: typeof asking) => { setTrouble(""); setName(account.displayName); setAsking(window); };
  const rename = () => { const next = normalizeNickname(name); if ("error" in next) setTrouble(next.error.replace("닉네임", "이름")); else void act({ action: "rename", displayName: next.value }, "이름을 바꿨어요."); };
  return <div className="ops-detail">
    <section className="ops-card ops-person" aria-label={account.displayName}>
      {face(account, 76)}<div><h2>{account.displayName}</h2><p>아이디 {account.username}, {account.suspended || !account.lastSeen ? seen(account) : `마지막 활동 ${seen(account)}`}</p>
        {(account.temporaryUntil || account.rankHidden || account.chatOff) && <p className="ops-chips">{account.temporaryUntil && <Chip tone="board">{Date.parse(account.temporaryUntil) > Date.now() ? "임시 비밀번호" : "임시 비밀번호 만료"}</Chip>}{account.rankHidden && <Chip>랭킹에서 빠짐</Chip>}{account.chatOff && <Chip>수다방 읽기만</Chip>}</p>}</div>
      <dl><div><dt>이번 주 점수</dt><dd>{points(account.score)}</dd></div><div><dt>골드</dt><dd>{won(account.gold)}</dd></div></dl>
    </section>
    {error && !asking && <p className="ops-card ops-error" role="alert">{error}</p>}
    <div className="ops-columns">
      <div className="ops-stack">
        <Correct account={account} busy={busy} act={act} />
        <Gift account={account} busy={busy} act={act} />
      </div>
      <div className="ops-stack">
        <Card title="비밀번호" desc="초기화하면 모든 기기에서 로그아웃되고, 임시 비밀번호로 들어온 뒤 새 비밀번호를 정해야 해요.">
          {temporary && <Once {...temporary} onHide={onHide} />}
          <div className="ops-pair"><button type="button" className="ops-button warn" disabled={busy || account.suspended} onClick={() => open("password")}>비밀번호 초기화</button><button type="button" className="ops-button soft" disabled={busy || account.suspended} onClick={() => open("logout")}>모든 기기 로그아웃</button></div>
        </Card>
        <Card title="계정 상태">
          <Row label="이용 정지" desc="들어올 수 없고 랭킹에서도 빠져요"><Switch on={account.suspended} label="이용 정지" disabled={busy} onChange={on => on ? open("suspend") : void act({ action: "suspend", on }, "다시 이용할 수 있어요.")} /></Row>
          <Row label="랭킹에 보이기" desc="끄면 순위와 순위 보상에서 빠져요"><Switch on={!account.rankHidden} label="랭킹에 보이기" disabled={busy} onChange={on => void act({ action: "hideRank", on: !on }, on ? "랭킹에 다시 보여요." : "랭킹에서 뺐어요.")} /></Row>
          <Row label="수다방 쓰기" desc="끄면 읽기만 할 수 있어요"><Switch on={!account.chatOff} label="수다방 쓰기" disabled={busy} onChange={on => void act({ action: "stopChat", on: !on }, on ? "수다방에 쓸 수 있어요." : "수다방을 읽기만 할 수 있어요.")} /></Row>
          <Row label="이름 바꾸기"><button type="button" className="ops-button soft small" disabled={busy} onClick={() => open("rename")}>바꾸기</button></Row>
        </Card>
      </div>
    </div>
    <Records account={account} client={client} turn={turn} />
    {asking && <Window title={{ password: "비밀번호를 초기화할까요?", logout: "모든 기기에서 로그아웃할까요?", suspend: "이용을 멈출까요?", rename: "이름 바꾸기" }[asking]} busy={busy} onClose={() => setAsking(null)}>
      {asking === "rename" ? <label className="ops-label">새 이름<input value={name} maxLength={20} disabled={busy} onChange={event => { setName(event.target.value); setTrouble(""); }} onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) rename(); }} /></label>
        : <p className="ops-note">{{ password: `${account.displayName} 님의 지금 비밀번호는 바로 못 쓰게 돼요. 임시 비밀번호는 한 번만 보여 주니 바로 전해 주세요.`, logout: `${account.displayName} 님은 같은 비밀번호로 다시 들어올 수 있어요.`, suspend: `${account.displayName} 님은 바로 로그아웃되고, 다시 켤 때까지 들어올 수 없어요. 골드와 기록은 그대로 남아요.` }[asking]}</p>}
      {(trouble || error) && <p className="ops-error" role="alert">{trouble || error}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setAsking(null)}>그만두기</button>
        {asking === "rename" ? <button type="button" className="ops-button main" disabled={busy || !name.trim() || name.trim() === account.displayName} onClick={rename}>바꾸기</button>
          : <button type="button" className="ops-button main" disabled={busy} onClick={() => void (asking === "password" ? act({ action: "password" }, "임시 비밀번호를 만들었어요.") : asking === "logout" ? act({ action: "logout" }, "모든 기기에서 로그아웃했어요.") : act({ action: "suspend", on: true }, "이용을 멈췄어요."))}>{{ password: "초기화하기", logout: "로그아웃하기", suspend: "이용 멈추기" }[asking]}</button>}</div>
    </Window>}
  </div>;
}

/** The password itself is kept nowhere: once this is gone, only another reset helps. */
function Once({ password, until, onHide }: TemporaryPassword & { onHide: () => void }) {
  const copy = async () => { try { await navigator.clipboard.writeText(password); toast("복사했어요."); } catch { toast("복사하지 못했어요. 직접 적어 주세요."); } };
  return <div className="ops-once" role="status"><span>임시 비밀번호<b translate="no">{password}</b></span><small>지금 한 번만 보여요. {formatRecent(until).replace(/ \d+분$/, "")}까지 들어와야 해요.</small>
    <div className="ops-pair"><button type="button" className="ops-button white small" onClick={() => void copy()}>복사하기</button><button type="button" className="ops-button white small" onClick={onHide}>전했어요</button></div></div>;
}

type Act = (action: AccountAction, done: string) => Promise<boolean>;
function Correct({ account, busy, act }: { account: Account; busy: boolean; act: Act }) {
  const [currency, setCurrency] = useState<"gold" | "score">("gold"), [side, setSide] = useState<"add" | "take">("add"), [amounts, setAmounts] = useState({ gold: 500, score: 1 }), [reason, setReason] = useState(""), [notify, setNotify] = useState(true);
  const gold = currency === "gold", amount = amounts[currency], signed = side === "add" ? amount : -amount, before = gold ? account.gold : account.score, after = Math.round((before + signed) * 2) / 2;
  const text = gold ? won : points, put = (next: number) => setAmounts(now => ({ ...now, [currency]: Math.min(gold ? ACCOUNT_RULES.goldMax : ACCOUNT_RULES.scoreMax, next) }));
  const request = useRequestId(JSON.stringify([currency, signed, reason.trim()]));
  return <Card title="점수와 골드 정정">
    <div className="ops-form">
      <div className="ops-segs"><Seg value={currency} options={[["gold", "골드"], ["score", "점수"]]} label="정정할 것" disabled={busy} onChange={setCurrency} /><Seg value={side} options={[["add", "더하기"], ["take", "빼기"]]} label="더하거나 빼기" disabled={busy} onChange={setSide} /></div>
      <div className="ops-segs"><Stepper key={currency} field={{ label: "정정할 양", unit: gold ? "G" : "점", min: gold ? 10 : .5, max: gold ? ACCOUNT_RULES.goldMax : ACCOUNT_RULES.scoreMax, step: gold ? 10 : .5 }} value={amount} disabled={busy} onChange={put} />
        {(gold ? [100, 1000] : [1, 10]).map(more => <button type="button" className="ops-button soft small" key={more} disabled={busy} onClick={() => put(amount + more)}>+{more.toLocaleString("ko-KR")}</button>)}</div>
      <p className={`ops-turn${after < 0 ? " bad" : ""}`}><span>{text(before)}</span><Icon name="right" size={16} width={2.6} /><b>{after < 0 ? gold ? "골드가 모자라요" : "이번 주 점수가 모자라요" : text(after)}</b></p>
      <label className="ops-label">이유<input value={reason} maxLength={ACCOUNT_RULES.reasonMax} disabled={busy} placeholder="받는 사람의 내역에도 보여요" onChange={event => setReason(event.target.value)} /></label>
      <Row label="받는 사람에게 알림 보내기"><Switch on={notify} label="받는 사람에게 알림 보내기" disabled={busy} onChange={setNotify} /></Row>
      <button type="button" className="ops-button main" disabled={busy || after < 0 || !reason.trim()} onClick={() => void act({ action: "correct", currency, amount: signed, reason: reason.trim(), notify, requestId: request.id() }, `${text(amount)}${gold ? "를" : "을"} ${side === "add" ? "더했어요." : "뺐어요."}`).then(ok => { if (ok) { request.done(); setReason(""); } })}>{text(amount)} {side === "add" ? "더하기" : "빼기"}</button>
      <p className="ops-note">지난 기록은 지우지 않고, 정정한 만큼 새 기록을 더해요.{!gold && " 점수는 이번 주 랭킹에 들어가요."}</p>
    </div>
  </Card>;
}

function GiftFields({ gift, count, busy, onGift, onCount }: { gift: GiftId; count: number; busy: boolean; onGift: (gift: GiftId) => void; onCount: (count: number) => void }) {
  const gold = gift === "gold";
  return <div className="ops-segs"><Drop value={gift} options={GIFTS.map(item => [item.id, item.name] as const)} label="보낼 것" disabled={busy} onChange={onGift} />
    <Stepper key={gift} field={{ label: "보낼 수", unit: gold ? "G" : "장", min: gold ? 10 : 1, max: gold ? ACCOUNT_RULES.goldMax : ACCOUNT_RULES.ticketMax, step: gold ? 10 : 1 }} value={count} disabled={busy} onChange={onCount} /></div>;
}
function Gift({ account, busy, act }: { account: Account; busy: boolean; act: Act }) {
  const [gift, setGift] = useState<GiftId>("speetto"), [count, setCount] = useState(3), request = useRequestId(`${gift} ${count}`), { tickets } = account;
  return <Card title="이용권 보내기" desc={`지금 스피또 ${tickets.speetto}장, 로또 ${tickets.lotto}장, 별명 뽑기 ${tickets.tag}장을 가지고 있어요.`}>
    <div className="ops-form"><GiftFields gift={gift} count={count} busy={busy} onGift={next => { setGift(next); setCount(next === "gold" ? 500 : 3); }} onCount={setCount} />
      <button type="button" className="ops-button lav" disabled={busy || account.suspended} onClick={() => void act({ action: "gift", gift, count, reason: "", notify: true, requestId: request.id() }, `${giftText(gift, count)}${gift === "gold" ? "를" : "을"} 보냈어요.`).then(ok => { if (ok) request.done(); })}>보내기</button></div>
  </Card>;
}

function Records({ account, client, turn }: { account: Account; client: OpsClient; turn: number }) {
  const [kind, setKind] = useState<"" | "gold" | "score">(""), [list, setList] = useState<AccountRecord[] | null>(null), [next, setNext] = useState<string | null>(null), [error, setError] = useState(""), serial = useRef(0);
  async function read(before: string | null) {
    const mine = ++serial.current;
    setError("");
    try { const page = await client.accountRecords(account.id, { currency: kind || undefined, before }); if (mine === serial.current) { setList(now => before ? [...now ?? [], ...page.records] : page.records); setNext(page.nextBefore); } }
    catch (cause) { if (mine === serial.current) { setError(explain(cause)); setList(now => now ?? []); } }
  }
  useEffect(() => { void read(null); return () => { serial.current++; }; }, [account.id, kind, turn]);
  return <Card title="최근 기록" right={<Seg value={kind} options={[["", "전체"], ["gold", "골드"], ["score", "점수"]]} label="기록 종류" onChange={setKind} />}>
    {error && <p className="ops-error" role="alert">{error}</p>}
    {!list ? <p className="ops-note" role="status">불러오는 중이에요.</p> : !list.length ? !error && <p className="ops-note">아직 기록이 없어요.</p>
      : <ul className="ops-rows ops-records">{list.map(row => <li key={row.id}><div><strong>{reasonText(row.reason)}</strong><small>{formatRecent(row.createdAt)}</small></div><b className={row.amount > 0 ? "plus" : ""}>{row.amount > 0 ? "+" : "−"}{(row.currency === "gold" ? won : points)(Math.abs(row.amount))}</b></li>)}</ul>}
    {next && <button type="button" className="ops-button soft" onClick={() => void read(next)}>더 보기</button>}
  </Card>;
}

function NewPerson({ client, busy, run, error, onClose }: { client: OpsClient; busy: boolean; run: Run; error: string; onClose: () => void }) {
  const [username, setUsername] = useState(""), [name, setName] = useState(""), [gold, setGold] = useState<number>(ACCOUNT_RULES.welcomeGold), [trouble, setTrouble] = useState("");
  function make() {
    const nickname = normalizeNickname(name), problem = usernameProblem(username) ?? ("error" in nickname ? nickname.error.replace("닉네임", "이름") : "");
    setTrouble(problem);
    if (!problem && "value" in nickname) void run(() => client.createAccount({ username, displayName: nickname.value, gold }), "새 계정을 만들었어요.");
  }
  return <Window title="새 계정 만들기" busy={busy} onClose={onClose}>
    <div className="ops-form">
      <label className="ops-label">아이디<input value={username} maxLength={32} disabled={busy} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="영어 소문자와 숫자" onChange={event => { setUsername(event.target.value.trim().toLowerCase()); setTrouble(""); }} /></label>
      <label className="ops-label">이름<input value={name} maxLength={20} disabled={busy} autoComplete="off" placeholder="나중에 바꿀 수 있어요" onChange={event => { setName(event.target.value); setTrouble(""); }} /></label>
      <Row label="처음 줄 골드" desc="정착금으로 내역에 남아요"><Stepper field={{ label: "처음 줄 골드", unit: "G", min: 0, max: 100_000, step: 1000, zero: "주지 않음" }} value={gold} disabled={busy} onChange={next => setGold(Math.round(next / 10) * 10)} /></Row>
      <p className="ops-note">만들면 임시 비밀번호가 나와요. {ACCOUNT_RULES.temporaryHours}시간 안에 들어와 새 비밀번호를 정해야 해요.</p>
    </div>
    {(trouble || error) && <p className="ops-error" role="alert">{trouble || error}</p>}
    <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={onClose}>그만두기</button><button type="button" className="ops-button main" disabled={busy || !username || !name.trim()} onClick={make}>만들기</button></div>
  </Window>;
}

function Everyone({ client, people, busy, run, error, onClose }: { client: OpsClient; people: number; busy: boolean; run: Run; error: string; onClose: () => void }) {
  const [gift, setGift] = useState<GiftId>("speetto"), [count, setCount] = useState(3), [reason, setReason] = useState(""), [notify, setNotify] = useState(true), request = useRequestId(JSON.stringify([gift, count, reason.trim()]));
  return <Window title="모두에게 보내기" busy={busy} onClose={onClose}>
    <div className="ops-form">
      <GiftFields gift={gift} count={count} busy={busy} onGift={next => { setGift(next); setCount(next === "gold" ? 500 : 3); }} onCount={setCount} />
      <label className="ops-label">전할 말 <small>없어도 괜찮아요</small><input value={reason} maxLength={ACCOUNT_RULES.reasonMax} disabled={busy} placeholder="예: 새해 복 많이 받으세요" onChange={event => setReason(event.target.value)} /></label>
      <Row label="알림 보내기"><Switch on={notify} label="알림 보내기" disabled={busy} onChange={setNotify} /></Row>
      <p className="ops-note">{people}명에게 {giftText(gift, count)}{gift === "gold" ? "를" : "을"} 보내요. 보낸 것은 한꺼번에 되돌릴 수 없어요.</p>
    </div>
    {error && <p className="ops-error" role="alert">{error}</p>}
    <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={onClose}>그만두기</button>
      <button type="button" className="ops-button main" disabled={busy} onClick={() => void run(() => client.giveEveryone({ gift, count, reason: reason.trim(), notify, requestId: request.id() }), `${people}명에게 보냈어요.`).then(ok => { if (ok) request.done(); })}>{people}명에게 보내기</button></div>
  </Window>;
}
