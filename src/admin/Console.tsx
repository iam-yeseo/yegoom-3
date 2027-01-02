import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AdminState } from "../../shared/admin";
import { CONSOLE_FIELDS } from "../../shared/console-fields";
import { fieldText, type ConsoleSave } from "../../shared/console";
import { isOn, type GameEvent } from "../../shared/events";
import { holidayName, isWeekend } from "../../shared/holidays";
import type { SwitchId } from "../../shared/game-switches";
import type { ReportedPhoto } from "../../shared/myroom";
import type { Report } from "../../shared/reports";
import { useDesktop } from "../desktop/viewport";
import { coverApp, toast } from "../motion";
import { Accounts } from "./Accounts";
import type { OpsClient } from "./client";
import { Card, Icon, Window, dayText, type IconName } from "./controls";
import { explain, momentText, nextDay } from "./dates";
import { Events } from "./Events";
import { DraftProvider, useDraft } from "./draft";
import { GameDetail, GameList } from "./Games";
import { GAMES, PRODUCTS } from "./catalog";
import { History } from "./History";
import { Market } from "./Market";
import { emptyPost, Notices, type PostDraft, type ReportProps } from "./Notices";
import { Ranking } from "./Ranking";
import { Rest } from "./Rest";
import { ProductDetail, ShopList } from "./Shop";
import { STOCK_RULES } from "../../shared/stocks";
import { stockName } from "./stocks";
import { Today } from "./Today";
import "./console.css";

/** What comes after /admin/: '' is 오늘, 'games/wake' one game. */
export type Screen = string;
const MENU: { id: string; name: string; short?: string; icon: IconName; text: (state: AdminState, reports: number | null) => string }[] = [
  { id: "", name: "오늘", icon: "today", text: () => "" },
  { id: "games", name: "게임 운영", short: "게임", icon: "games", text: () => "" },
  { id: "ranking", name: "랭킹과 출석", icon: "rank", text: () => "주간과 월간 랭킹 보상, 출석 보상" },
  { id: "rest", name: "쉬는 날", icon: "rest", text: state => { const next = Array.from({ length: 120 }, (_, i) => nextDay(state.today, i + 1)).find(date => holidayName(date) && !isWeekend(date)); return next ? `다음 공휴일은 ${dayText(next)}` : ""; } },
  { id: "market", name: "주식 시장", icon: "market", text: state => !STOCK_RULES.trading ? "거래를 멈춰 두었어요" : state.stock.ai.enabled ? "거래 규칙, 휴장일, AI 뉴스" : "AI 뉴스 꺼짐" },
  { id: "shop", name: "상점 운영", short: "상점", icon: "shop", text: () => "" },
  { id: "events", name: "이벤트", icon: "event", text: state => { const now = Date.parse(state.serverTime), list = state.values["event.list"] as GameEvent[], on = list.filter(event => isOn(event, now)).length, soon = list.filter(event => event.from > now).length; return on || soon ? [on && `열린 이벤트 ${on}개`, soon && `예약 ${soon}개`].filter(Boolean).join(", ") : "보상 배수, 상점 할인, 무료 이용"; } },
  { id: "accounts", name: "계정 운영", short: "계정", icon: "people", text: () => "" },
  { id: "notices", name: "공지와 신고", icon: "notice", text: (_, reports) => reports ? `확인할 신고 ${reports}건` : "모두에게 알리기, 신고 확인" },
  { id: "history", name: "변경 기록", icon: "history", text: state => state.planned.length ? `예약한 변경 ${state.planned.length}개` : "누가 무엇을 바꿨는지" },
];
const TABS = ["", "games", "shop", "accounts"];

interface Props {
  owner: string; client: OpsClient; screen: Screen; preview?: boolean;
  go: (screen: Screen) => void;
  /** Leave for a screen of the app itself. */
  open: (path: string) => void;
  /** After anything a player's screen also shows has changed. */
  onChanged: () => void;
  /** The app's own banners lie under the console. */
  online: boolean; onUpdate?: () => void;
}
export default function Console({ client, onChanged, ...props }: Props) {
  const [state, setState] = useState<AdminState | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [flipping, setFlipping] = useState<string | null>(null);
  const [photos, setPhotos] = useState<ReportedPhoto[] | null>(null), [reports, setReports] = useState<Report[] | null>(null), [post, setPost] = useState(emptyPost), serial = useRef(0);
  useEffect(() => coverApp(), []);
  const load = useCallback(async () => {
    const mine = ++serial.current;
    setError("");
    try { const next = await client.load(); if (mine === serial.current) setState(next); }
    catch (cause) { if (mine === serial.current) setError(explain(cause)); }
  }, [client]);
  // Read again on every screen: somebody else may be changing things too. A change being saved answers with the newest state itself.
  useEffect(() => { void load(); return () => { serial.current++; }; }, [load, props.screen]);
  useEffect(() => { let active = true; client.photos().then(list => { if (active) setPhotos(list); }, () => { if (active) setPhotos([]); });
    client.reports().then(list => { if (active) setReports(list); }, () => { if (active) setReports([]); });
    return () => { active = false; }; }, [client]);
  const changed = (next: AdminState) => { serial.current++; setState(next); onChanged(); };
  const save = async (input: ConsoleSave) => {
    setBusy(true);
    try { changed(await client.save(input)); toast(input.at ? "예약했어요." : "저장했어요."); }
    catch (cause) { void load(); throw cause; }
    finally { setBusy(false); }
  };
  const flip = async (id: string, on: boolean) => {
    setFlipping(id);
    try { changed(await client.flip(id as SwitchId, on)); } catch (cause) { toast(explain(cause), { wrap: true }); } finally { setFlipping(null); }
  };
  if (!state) return <div className="ops ops-blank" aria-busy={!error}>{error ? <Card title="운영 화면을 불러오지 못했어요"><p className="ops-note" role="alert">{error}</p><div className="ops-pair"><button type="button" className="ops-button soft" onClick={() => props.open("/profile")}>내 계정</button><button type="button" className="ops-button main" onClick={() => void load()}>다시 불러오기</button></div></Card>
    : <p role="status">운영 화면을 불러오는 중이에요.</p>}</div>;
  return <DraftProvider state={state} busy={busy} onSave={save} onPost={next => { setPost(next); props.go("notices"); }} screens={<Shell {...props} state={state} client={client} error={error} told={{ owner: props.owner, client, photos, onPhotos: setPhotos, reports, onReports: setReports }} post={post} onPost={setPost} onState={changed} onSave={save} onFlip={(id, on) => void flip(id, on)} flipping={flipping} onRetry={() => void load()} />} />;
}

function Shell({ client, screen, preview, online, onUpdate, go, open, state, error, told, post, onPost, onState, onSave, onFlip, flipping, onRetry }: Omit<Props, "onChanged"> & { state: AdminState; error: string; told: ReportProps; post: PostDraft; onPost: (post: PostDraft) => void; onState: (state: AdminState) => void; onSave: (input: ConsoleSave) => Promise<void>; onFlip: (id: string, on: boolean) => void; flipping: string | null; onRetry: () => void }) {
  const wide = useDesktop(), draft = useDraft(), [leaving, setLeaving] = useState<string | null>(null), body = useRef<HTMLDivElement>(null);
  const [section = "", picked] = screen.split("/"), reports = told.photos && told.reports && told.photos.length + told.reports.filter(item => item.hiddenAt === null).length;
  const item = MENU.find(entry => entry.id === section) ?? (section === "more" ? { id: "more", name: "더보기" } : MENU[0]!);
  const leave = (path: string) => draft.subjects.size ? setLeaving(path) : open(path);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [screen]);
  const game = GAMES.find(entry => entry.id === picked), product = PRODUCTS.find(entry => entry.id === picked);
  const detail = section === "games" ? game : section === "shop" ? product : undefined;
  const inside = !!detail || ((section === "accounts" || section === "events") && !!picked);
  const common = { state, go, open: leave, onFlip, flipping };
  const title = section === "" ? dayText(state.today) : !wide && detail ? detail.name : item.name;
  let page: ReactNode;
  if (section === "games" || section === "shop") {
    const list = section === "games" ? <GameList state={state} selected={wide ? (game ?? GAMES[1]!).id : undefined} go={go} /> : <ShopList state={state} selected={wide ? (product ?? PRODUCTS[0]!).id : undefined} go={go} />;
    const shown = detail ?? (section === "games" ? GAMES[1]! : PRODUCTS[0]!);
    const view = section === "games" ? <GameDetail key={shown.id} id={shown.id} {...common} /> : <ProductDetail key={shown.id} id={shown.id} {...common} />;
    page = wide ? <div className="ops-split">{list}{view}</div> : detail ? view : list;
  } else if (section === "rest") page = <Rest state={state} />;
  else if (section === "ranking") page = <Ranking />;
  else if (section === "market") page = <Market state={state} client={client} onState={onState} open={leave} />;
  else if (section === "accounts") page = <Accounts client={client} picked={picked} wide={wide} go={go} />;
  else if (section === "events") page = <Events state={state} picked={picked} wide={wide} onSave={onSave} go={go} />;
  else if (section === "notices") page = <Notices {...told} state={state} draft={post} onDraft={onPost} />;
  else if (section === "history") page = <History state={state} client={client} onState={onState} onSave={onSave} />;
  else if (section === "more") page = <More state={state} reports={reports} go={go} open={leave} />;
  else page = <Today state={state} reports={reports} go={go} onFlip={onFlip} flipping={flipping} />;
  const tabs = [...TABS.map(id => MENU.find(entry => entry.id === id)!), { id: "more", name: "더보기", icon: "more" as const }];
  return <div className={`ops ops-shell${draft.subjects.size ? " drafting" : ""}`}>
    {wide && <nav className="ops-side" aria-label="운영 메뉴"><strong>예굼방 운영</strong>
      {MENU.map(entry => <button type="button" key={entry.id} aria-current={entry.id === section ? "page" : undefined} onClick={() => go(entry.id)}><Icon name={entry.icon} /><span>{entry.name}</span>{entry.id === "notices" && !!reports && <b aria-label={`확인할 신고 ${reports}건`}>{reports}</b>}</button>)}
      <div><button type="button" onClick={() => leave("/ranking")}>랭킹 보기</button><button type="button" onClick={() => leave("/chat")}>수다방 보기</button><button type="button" onClick={() => leave("/profile")}>내 계정</button></div></nav>}
    <div className="ops-body" ref={body}><section className="ops-main" aria-label={title}>
      <header className="ops-top">{!wide && (inside || !tabs.some(tab => tab.id === section)) && <button type="button" className="ops-round" aria-label="뒤로" onClick={() => go(inside ? section : "more")}><Icon name="back" width={2.4} /></button>}
        <div><h1>{title}</h1>{section === "" && <p>{holidayName(state.today) ? `오늘은 ${holidayName(state.today)}이에요.` : isWeekend(state.today) ? "오늘은 주말이에요." : "오늘은 예측 게임과 주식이 모두 열리는 날이에요."}</p>}</div>
        {section === "games" && !detail && <button type="button" className="ops-text-button" onClick={() => go("rest")}>모든 게임의 쉬는 날<Icon name="right" size={14} width={2.6} /></button>}
        {section === "" && <button type="button" className="ops-button white" onClick={() => go("notices")}>공지 쓰기<Icon name="right" size={14} width={2.6} /></button>}</header>
      {!online && <p className="ops-preview" role="status">오프라인이에요. 연결되면 저장할 수 있어요.</p>}
      {/* Not while values wait to be saved: a new page would lose them. */}
      {onUpdate && !draft.subjects.size && <p className="ops-preview" role="status">새 버전이 나왔어요. <button type="button" className="ops-text-button" onClick={onUpdate}>새로고침</button></p>}
      {preview && <p className="ops-preview" role="note">연습용 화면이에요. 여기에서 바꾼 값은 실제 게임에 반영되지 않아요.</p>}
      {error && <div className="ops-card ops-failed" role="alert"><p>{error}</p><button type="button" className="ops-button soft small" onClick={onRetry}>다시 불러오기</button></div>}
      {page}
    </section></div>
    {!wide && <nav className="ops-tabs" aria-label="운영 메뉴">{tabs.map(tab => <button type="button" key={tab.id} aria-current={tab.id === section || tab.id === "more" && !tabs.some(entry => entry.id === section) ? "page" : undefined} onClick={() => go(tab.id)}><Icon name={tab.icon} /><span>{"short" in tab && tab.short || (tab.id === "notices" ? "공지" : tab.name)}</span>{tab.id === "notices" && !!reports && <i aria-label={`확인할 사진 ${reports}장`} />}</button>)}</nav>}
    {leaving && <Window title="저장하지 않은 값이 있어요" onClose={() => setLeaving(null)}><p className="ops-note">지금 나가면 바꾼 값이 사라져요.</p>
      <div className="ops-pair"><button type="button" className="ops-button soft" onClick={() => open(leaving)}>그대로 나가기</button><button type="button" className="ops-button main" onClick={() => setLeaving(null)}>계속 고치기</button></div></Window>}
  </div>;
}

/** The phone's last tab: every screen that has no tab of its own, and what changes next. */
function More({ state, reports, go, open }: { state: AdminState; reports: number | null; go: (screen: Screen) => void; open: (path: string) => void }) {
  const tones: Record<string, string> = { ranking: "yel", rest: "coral", market: "blue", events: "coral", notices: "mint", history: "lav" };
  const planned = useMemo(() => state.planned.flatMap(plan => Object.entries(plan.values).map(([key, value]) => ({ key, value, at: plan.at }))), [state.planned]);
  return <>
    <Card>{MENU.filter(entry => !TABS.includes(entry.id)).map(entry => <button type="button" className="ops-link-row" key={entry.id} onClick={() => go(entry.id)}><span className={`ops-badge ${tones[entry.id] ?? "yel"}`}><Icon name={entry.icon} /></span><span><strong>{entry.name}</strong><small>{entry.text(state, reports)}</small></span><Icon name="right" size={16} width={2.6} /></button>)}</Card>
    {planned.length > 0 && <Card title="곧 바뀌어요"><ul className="ops-changes">{planned.map(({ key, value, at }) => { const place = CONSOLE_FIELDS.get(key); return place && <li className="ops-change" key={key + at}><span>{place.subject.name} {place.field.label}<small>{momentText(at)}</small></span><span><b>{fieldText(place.field, value, stockName)}</b></span></li>; })}</ul></Card>}
    <Card title="앱 둘러보기">{([["/ranking", "랭킹"], ["/chat", "수다방"], ["/stock", "주식 시장"], ["/profile", "내 계정"]] as const).map(([path, name]) => <button type="button" className="ops-link-row plain" key={path} onClick={() => open(path)}><span><strong>{name}</strong></span><Icon name="right" size={16} width={2.6} /></button>)}</Card>
  </>;
}
