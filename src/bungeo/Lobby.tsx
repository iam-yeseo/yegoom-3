import { useState } from "react";
import {
  AFFINITY_MAX, DURATION, FLAVORS, HEATS, INVITE_AT, ITEMS, KST, MAX_LEVEL, MIXES, REGULARS, waveEnd,
  bakedGrade, canStart, dailyMenu, dayAt, isSetupAction, levelAt, materialCost, moldCount, rackSize, salePrice, shopGold, titleAt, xpAt,
  type Grade, type Profile, type SetupAction,
} from "../../shared/bungeo";
import { soloClockLabel, soloHoursText } from "../../shared/solo-hours";
import type { BungeoHistory, BungeoView } from "../../shared/bungeo-api";
import { BottomBar } from "../components/BottomBar";
import { Cover } from "../components/Cover";
import { SettingRow } from "../components/SettingSheet";
import { Chevron, Gold, Segmented, segmentPanel } from "../components/UI";
import { LaunchDialog } from "../launch-gift";
import "./lobby.css";

type Props = {
  view: BungeoView;
  setup: (action: SetupAction) => void;
  start: () => void;
  /** Sends play that the server has not acknowledged yet. */
  retry: () => void;
  busy: boolean;
  pending: boolean;
  nickname: string;
  now: number;
};
type ShopProps = Pick<Props, "setup" | "busy" | "now"> & { profile: Profile };
type Panel = "name" | "guide" | "supplies" | "gear" | "regulars" | "levels" | "history";
const grades: Grade[] = ["S", "A", "B", "C"];
const number = (n: number) => n.toLocaleString("ko-KR");
const signed = (n: number) => (n > 0 ? "+" : "") + number(n);
const hour = (slot: number) => new Date(slot + KST).getUTCHours() + "시";
const stamp = (slot: number) => {
  const date = new Date(slot + KST);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${hour(slot)}`;
};
function duration(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  if (seconds < 60) return seconds + "초";
  const minutes = Math.floor(seconds / 60) + "분";
  return seconds % 60 ? `${minutes} ${seconds % 60}초` : minutes;
}
const mixName = (index: number) => MIXES[index].name.split(" ").slice(-2).join(" ");
const maxGrade = (index: number) => bakedGrade(index, 100, 100);

export default function Lobby({ view, setup, start, retry, busy, pending, nickname, now }: Props) {
  const { profile, slot, history, closed, hours, nextSlotAt } = view;
  const next = soloClockLabel(nextSlotAt, now);
  const run = view.run?.finished ? null : view.run;
  // A wave that ended on this device but whose report the server has not
  // confirmed. It is neither open for a new start nor settled yet.
  const unsaved = pending && view.run?.finished ? view.run : null;
  const [panel, show] = useState<Panel | null>(null);
  const [report, setReport] = useState<BungeoHistory | null>(null);
  const close = () => show(null);
  const settled = history.find(entry => entry.slot === slot);
  const level = levelAt(profile.xp);
  const editable = profile.opened !== dayAt(now) && !run && !closed && !pending;
  const shop = { profile, setup, busy: busy || !!run || closed || pending, now };
  const name = profile.day === dayAt(now) ? profile.name : "";
  const first = profile.plays === 0;
  const heat = HEATS[profile.heat];
  const special = dailyMenu(slot);
  const live = run ?? unsaved;
  const gold = live ? live.budget + live.stats.profit : shopGold(profile, now);
  const ready = !!run || canStart(profile, now);
  const deadline = waveEnd(slot, hours);
  const short = deadline - now < DURATION - (run?.elapsed ?? 0);
  /** Where this hour's trade stands, once there is something to tell. */
  const status = closed ? (slot > now ? "아직 영업 준비 중이에요" : "오늘 영업을 마감했어요")
    : settled ? `${hour(slot)} 영업 마감 · ${settled.stats.sold}마리 판매`
    : unsaved ? `${hour(slot)} 영업 마감 · ${unsaved.stats.sold}마리 판매 · 정산 저장 대기 중`
    : run ? `${hour(slot)} 영업 중 · ${run.stats.sold}마리 판매 · ${duration(Math.min(deadline - now, DURATION - run.elapsed))} 남음` : null;
  const warning = settled || closed ? null
    : pending ? !busy && `${unsaved ? "정산을" : "영업 내용을"} 아직 저장하지 못했어요. 연결을 확인하고 다시 저장해 주세요.`
    : !ready ? canStart({ ...profile, heat: 0, mix: 0 }, now) ? "모의 골드가 부족해요. 더 저렴한 화력이나 반죽을 골라 주세요." : "영업비가 부족해 오늘은 폐업했어요. 내일 다시 열 수 있어요."
    : short && `이번 영업은 ${duration(deadline - now)} 뒤에 마감해요.`;
  return <div className="page-body bgl-body">
    <Cover label="내 붕어빵 가게" height={220} picture={<img src="/bungeo/shop.webp" alt="눈 내리는 밤, 불을 밝힌 붕어빵 포장마차" />}
      left={<span className="tab-chip lavender left">Lv.{level}</span>} right={<span className="tab-chip grey right">실험실 · 실제 골드 아님</span>}
      title={name || nickname + "붕어빵"} aside={editable && <button className="bgl-rename" disabled={busy} onClick={() => show("name")}>이름 {name ? "바꾸기" : "짓기"}</button>}
      line={status} />

    <div className="bgl-menu">
      <img src={`/bungeo/flavor-${special}.webp`} alt="" />
      <b>오늘의 맛은 {FLAVORS[special].name}</b>
      <span>판매가 +20%</span>
    </div>

    {closed || live ? <section className="card tab-card bgl-prep">
      <div className="tab-card-head"><h2>{closed ? "다음 영업 준비" : "사용 중인 재료"}</h2>{live && <span>틀 {live.molds.length}구</span>}</div>
      <p className="bgl-hint">{closed || !live ? `${next}부터 매장을 정비하고 영업할 수 있어요.`
        : <>{mixName(live.mix)} · {HEATS[live.heat].name}<br />{unsaved ? "정산을 저장하면 매장을 정비할 수 있어요." : "이번 영업이 끝나면 매장을 정비할 수 있어요."}</>}</p>
    </section> : <Supplies {...shop} />}

    <section className="card setting-list" aria-label="매장 관리">
      <SettingRow label="장비와 꾸미기" value={`틀 ${moldCount(profile)}구 · 진열대 ${rackSize(profile)}칸`} onClick={() => show("gear")} />
      <SettingRow label="단골 수첩" value={profile.invite >= 0 ? REGULARS[profile.invite].name + " 초대" : `${REGULARS.filter(r => level >= r.level).length} / ${REGULARS.length}명`} onClick={() => show("regulars")} />
      <SettingRow label="가게 성장" value={`Lv.${level} · ${number(profile.xp)} XP`} onClick={() => show("levels")} />
      <SettingRow label="영업 기록" value={`${profile.plays}회`} onClick={() => show("history")} />
      <SettingRow label="재료비와 판매가" onClick={() => show("supplies")} />
      <SettingRow label="게임 방법" onClick={() => show("guide")} />
    </section>

    <BottomBar desktopInline label="영업" split className="bgl-shift" above={warning && <p className="bgl-warning">{warning}</p>}
      note={<><span>{run ? "마지막으로 저장한 곳에서 이어요" : settled || closed || unsaved ? "실제 골드·점수 보상 없음" : `최대 ${DURATION / 60000}분 · 손님 ${first ? "20" : "20~40"}명`}</span><b>모의 골드 {number(gold)}G</b></>}>
      {settled ? <>
        <button type="button" className="secondary-button half" onClick={() => setReport(settled)}>정산서 {signed(settled.stats.profit)}G</button>
        <button type="button" className="primary-button" disabled>다음 손님 {next}</button>
      </> : closed ? <button type="button" className="primary-button" disabled>다음 손님은 {next}에 와요</button>
        : pending ? <button type="button" className="primary-button" disabled={busy} onClick={retry}>{busy ? "저장하는 중이에요" : "다시 저장하기"}</button>
        : <button type="button" className="primary-button" disabled={busy || !ready || deadline - now < 1500} onClick={start}>
          {run ? "영업 이어하기" : `영업 시작 · 가스비 ${heat.cost}G`}
        </button>}
    </BottomBar>

    {panel === "name" && editable && <ShopName current={name} nickname={nickname} busy={busy} setup={setup} close={close} />}
    {panel === "guide" && <LaunchDialog className="bgl-dialog" title="게임 방법" onClose={close}><Guide close={close} hours={hours} /></LaunchDialog>}
    {panel === "supplies" && <LaunchDialog className="bgl-dialog" title="재료비와 판매가" onClose={close}><Prices mix={profile.mix} slot={slot} /></LaunchDialog>}
    {panel === "gear" && <LaunchDialog className="bgl-dialog" title="장비와 꾸미기" onClose={close}><Gear {...shop} /></LaunchDialog>}
    {panel === "regulars" && <LaunchDialog className="bgl-dialog" title="단골 수첩" onClose={close}><Regulars {...shop} /></LaunchDialog>}
    {panel === "levels" && <LaunchDialog className="bgl-dialog" title="가게 성장" onClose={close}><Growth xp={profile.xp} /></LaunchDialog>}
    {panel === "history" && <LaunchDialog className="bgl-dialog" title="영업 기록" onClose={close}>
      <p>가게에서 번 골드와 점수는 실험실에만 남아요.</p>
      {!history.length && <p>첫 영업을 마치면 정산서가 생겨요.</p>}
      <div className="bgl-links">{history.map(entry => <button key={entry.slot} onClick={() => setReport(entry)}>
        <b>{stamp(entry.slot)}<small>{entry.expired && "시간대 마감 · "}{entry.stats.sold}마리 · {number(entry.stats.score)}점</small></b>
        <span>{signed(entry.stats.profit)}G</span><Chevron direction="right" size={18} />
      </button>)}</div>
    </LaunchDialog>}
    {report && <BungeoReport entry={report} onClose={() => setReport(null)} />}
  </div>;
}

function ShopName({ current, nickname, setup, busy, close }: Pick<Props, "nickname" | "setup" | "busy"> & { current: string; close: () => void }) {
  const [name, setName] = useState(current);
  const trimmed = name.trim().normalize("NFC");
  const length = Array.from(trimmed).length;
  const valid = isSetupAction({ type: "name", name: trimmed });
  return <LaunchDialog className="bgl-dialog" title="오늘의 가게 이름" onClose={close}>
    <p>오늘 첫 영업을 시작하기 전까지만 바꿀 수 있어요. 비워 두면 ‘{nickname}붕어빵’으로 열려요.</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (!valid || busy) return;
      if (trimmed !== current) setup({ type: "name", name: trimmed });
      close();
    }}>
      <label className="field-label">
        <span className="bgl-row">가게 이름 <span>{length} / 8자</span></span>
        <input placeholder={nickname + "붕어빵"} value={name} onChange={event => setName(event.target.value)} aria-invalid={!valid} />
      </label>
      {!valid && <div role="alert" className="form-message error">{length > 8 ? "8자 이내로 지어 주세요." : "사용할 수 없는 문자가 있어요."}</div>}
      <button className="primary-button" type="submit" disabled={!valid || busy}>{trimmed ? "이름 저장" : "기본 이름 쓰기"}</button>
    </form>
  </LaunchDialog>;
}

function Supplies({ profile, setup, busy }: ShopProps) {
  return <section className="card tab-card bgl-prep" aria-label="영업 준비">
    <div className="tab-card-head"><h2>반죽</h2><span>한 마리마다</span></div>
    <div className="bgl-grid" role="group" aria-label="반죽">
      {MIXES.map((mix, index) => <button key={mix.name} title={mix.name} disabled={busy}
        onClick={() => { if (profile.mix !== index) setup({ type: "mix", index }); }} aria-pressed={profile.mix === index}>
        <b>{mixName(index).replace(" 반죽", "")}</b><small>최고 {maxGrade(index)} · {mix.cost}G</small>
      </button>)}
    </div>
    <div className="tab-card-head"><h2>화력</h2><span>한 면 굽는 시간</span></div>
    <div className="bgl-grid" role="group" aria-label="화력">
      {HEATS.map((heat, index) => <button key={heat.name} disabled={busy}
        onClick={() => { if (profile.heat !== index) setup({ type: "heat", index }); }} aria-pressed={profile.heat === index}>
        <b>{heat.name.replace(" 화력", "")}</b><small>{heat.seconds}초 · {heat.cost}G</small>
      </button>)}
    </div>
  </section>;
}

function Prices({ mix, slot }: { mix: number; slot: number }) {
  const [grade, choose] = useState<Grade>(maxGrade(mix));
  return <>
    <p>{MIXES[mix].name} {MIXES[mix].cost}G에 소 값을 더하면 한 마리 원가예요. 지금 반죽으로는 최고 {maxGrade(mix)}등급까지 구울 수 있어요.</p>
    <Segmented mode="radio" label="품질 등급" options={grades.map(value => ({ value, label: value }))} value={grade} onChange={choose} />
    <table className="bgl-prices">
      <thead><tr><th>종류</th><th>소 값</th><th>원가</th><th>{grade}등급</th></tr></thead>
      <tbody>{FLAVORS.map((flavor, i) => <tr key={flavor.name} data-special={dailyMenu(slot) === i}>
        <th scope="row"><img src={`/bungeo/flavor-${i}.webp`} alt="" />{flavor.name}</th>
        <td>{flavor.cost}G</td><td>{materialCost(mix, i)}G</td><td>{salePrice(i, grade, slot)}G</td>
      </tr>)}</tbody>
    </table>
  </>;
}

function Gear({ profile, setup, busy, now }: ShopProps) {
  const [tab, choose] = useState<"tools" | "decor">("tools");
  const [confirm, ask] = useState("");
  const level = levelAt(profile.xp);
  const gold = shopGold(profile, now);
  const items = ITEMS.filter(item => ["mold", "rack", "warmer"].includes(item.category) === (tab === "tools"));
  const purchase = items.find(item => item.id === confirm);
  return <>
    <div className="bgl-row bgl-balance"><b>보유 모의 골드</b><Gold value={gold} /></div>
    <Segmented panelId="bungeo-gear" label="매장 관리" options={[{ value: "tools", label: "장비" }, { value: "decor", label: "꾸미기" }]}
      value={tab} onChange={choose} />
    <div {...segmentPanel("bungeo-gear", tab)} className="bgl-list">
      {items.map(item => {
        const owns = profile.owned.includes(item.id);
        const gift = !owns && item.cost === 0;
        const locked = level < item.level || gift;
        const active = profile.equipped.includes(item.id);
        const label = gift ? "단골 선물" : locked ? `Lv.${item.level}` : owns ? active ? "해제" : "장착" : `${number(item.cost)}G`;
        return <div key={item.id} className="bgl-row">
          <div><b>{item.name}{locked && !gift && ` · ${number(item.cost)}G`}</b><small>{item.description}</small></div>
          <button className="secondary-button" disabled={busy || locked || (!owns && gold < item.cost)}
            aria-label={item.name + " " + label}
            data-active={active} onClick={() => owns ? setup({ type: "equip", id: item.id }) : ask(item.id)}>
            {label}
          </button>
        </div>;
      })}
    </div>
    {purchase && <LaunchDialog className="bgl-dialog" title={purchase.name + " 구매"} onClose={() => ask("")}>
      <p>모의 골드 {number(purchase.cost)}G를 쓰고 바로 장착해요. 구매 후 {number(gold - purchase.cost)}G가 남아요.</p>
      {!canStart({ ...profile, gold: gold - purchase.cost, funded: dayAt(now), heat: 0, mix: 0 }, now) &&
        <p>구매하면 영업비가 부족해서 내일까지 가게를 열 수 없어요.</p>}
      <button className="primary-button" disabled={busy || gold < purchase.cost} onClick={() => {
        setup({ type: "buy", id: purchase.id });
        ask("");
      }}>구매하고 장착</button>
      <button className="text-button" onClick={() => ask("")}>취소</button>
    </LaunchDialog>}
  </>;
}

function Regulars({ profile, setup, busy, now }: ShopProps) {
  const level = levelAt(profile.xp);
  const invited = profile.invited === dayAt(now);
  return <>
    <p>단골에게 B등급 이상을 팔면 친밀도가 올라요. {invited ? "오늘은 이미 한 분을 초대했어요."
      : `Lv.${INVITE_AT}부터 하루 한 분을 다음 영업의 첫 손님으로 초대할 수 있어요.`}</p>
    <div className="bgl-list">
      {REGULARS.map((person, index) => {
        const locked = level < person.level;
        const selected = profile.invite === index;
        return <div className="bgl-row" key={person.name}>
          <img className="bgl-guest" src={`/bungeo/guest-${index}.webp`} alt=""
            onError={event => { event.currentTarget.hidden = true; }} />
          <div>
            <b>{person.name} · {FLAVORS[person.flavor].name}</b>
            <small>{person.description}</small>
            <small>{locked ? `Lv.${person.level}부터 방문` : `친밀도 ${profile.regulars[index]} / ${AFFINITY_MAX}`}</small>
            <small>{profile.owned.includes("gift" + index) ? "받은 선물" : `친밀도 ${AFFINITY_MAX} 선물`} · {person.gift}</small>
          </div>
          {!locked && level >= INVITE_AT && !invited &&
            <button className="secondary-button" disabled={busy} aria-pressed={selected} data-active={selected}
              onClick={() => setup({ type: "invite", index: selected ? -1 : index })}>{selected ? "초대 취소" : "초대"}</button>}
        </div>;
      })}
    </div>
  </>;
}

function Growth({ xp }: { xp: number }) {
  const level = levelAt(xp);
  const next = xpAt(level + 1);
  // The bar fills within the current level. At the top level it stays full.
  const base = xpAt(level), span = next - base;
  return <>
    <div className="bgl-progress">
      <strong>Lv.{level} · {titleAt(level)}</strong>
      <progress value={span ? xp - base : 1} max={span || 1} aria-label="가게 경험치" />
      <small>{number(xp)} XP · {level === MAX_LEVEL ? "최고 레벨이에요!" : `다음 레벨까지 ${number(next - xp)} XP`}</small>
    </div>
    <div className="bgl-list">
      {Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).map(lv => {
        const unlocks = [
          ...(lv === 1 || titleAt(lv) !== titleAt(lv - 1) ? [titleAt(lv)] : []),
          ...ITEMS.filter(item => item.level === lv && item.cost > 0).map(item => item.name),
          ...REGULARS.filter(r => r.level === lv).map(r => r.name + " 방문"),
          ...(lv === INVITE_AT ? ["단골 초대"] : []),
        ];
        return unlocks.length > 0 && <div className="bgl-row" key={lv}>
          <b className={lv <= level ? "pill mint" : "pill muted"}>Lv.{lv}</b><div>{unlocks.join(" · ")}</div>
          <small>{number(xpAt(lv))} XP</small>
        </div>;
      })}
    </div>
  </>;
}

function Guide({ close, hours }: { close: () => void; hours: BungeoView["hours"] }) {
  const [tab, choose] = useState<"play" | "rules">("play");
  return <>
    <Segmented panelId="bungeo-guide" label="게임 방법" options={[{ value: "play", label: "굽고 팔기" }, { value: "rules", label: "영업 규칙" }]}
      value={tab} onChange={choose} />
    <div {...segmentPanel("bungeo-guide", tab)} tabIndex={0}>
    {tab === "play" ? <ol className="bgl-guide">
      <li><b>주문한 손님을 눌러요.</b>빈 틀에 주문한 맛이 들어가요. 미리 구울 땐 소를 먼저 고르고 빈 틀을 눌러요.</li>
      <li><b>게이지가 가득 차면 틀을 눌러 뒤집어요.</b>두 면 모두 제때 구워야 높은 등급을 받아요. 게이지가 찬 채로 오래 두면 타요.</li>
      <li><b>뒷면도 익으면 손님을 눌러 바로 팔아요.</b>손님 대신 틀을 누르면 진열대로 옮겨요. 진열대의 빵도 눌러서 팔 수 있어요.</li>
      <li><b>손님이 떠나기 전에 건네주세요.</b>주문 아래 게이지가 다 줄면 손님이 떠나요. 두 번째 영업부터는 한 마리 더 주문하는 손님도 있어요.</li>
    </ol> : <ol className="bgl-guide">
      <li><b>시간대마다 한 번, 최대 5분</b>오늘은 한국 시간 {soloHoursText(hours)}에 새 손님이 와요. 밤 11시 50분에 영업을 마쳐요.</li>
      <li><b>같은 시간대에 이어서 영업</b>왼쪽 위 나가기를 누르면 자동 저장돼요. 시간이 지나면 마지막으로 저장한 내용으로 정산해요.</li>
      <li><b>가스비는 한 번, 재료비는 마리마다</b>영업비가 부족하면 폐업해요. 다음 날이면 모의 골드를 최소 500G로 채워 드려요.</li>
      <li><b>뜨거울 때 팔면 제값을 받아요.</b>진열 후 30초, 60초, 90초가 지나면 판매가와 점수가 각각 90%, 70%, 50%로 떨어져요. 주문이 없는 빵은 두 번 누르면 버릴 수 있어요.</li>
    </ol>}
    </div>
    <button className="primary-button" onClick={close}>확인</button>
  </>;
}

export function BungeoReport({ entry, onClose }: { entry: BungeoHistory; onClose: () => void }) {
  const { stats } = entry;
  const popular = stats.flavors.indexOf(Math.max(...stats.flavors));
  return <LaunchDialog className="bgl-dialog" title="영업 정산서" onClose={onClose}>
    <div className="bgl-receipt">
      <small>{stamp(entry.slot)} · {duration(entry.elapsed)} 영업{entry.expired && " · 시간대 마감"}</small>
      {stats.outOfFunds && <span className="bgl-warning">재료비가 부족해서 일찍 마감했어요.</span>}
      <img src="/bungeo/icon.webp" alt="" />
      <strong>붕어빵 {stats.sold}마리 판매!</strong>
      <b>{number(stats.score)}점 · +{number(stats.xp)} XP</b>
      <div className="bgl-grades">{grades.map(grade => <span key={grade}><b>{grade}</b> {stats.grades[grade]}개</span>)}</div>
      <div className="bgl-row">매출<b>{number(stats.revenue)}G</b></div>
      <div className="bgl-row">재료비<b>−{number(stats.materials)}G</b></div>
      <div className="bgl-row">가스비<b>−{number(stats.gas)}G</b></div>
      <div className="bgl-row bgl-profit">순이익<b>{signed(stats.profit)}G</b></div>
    </div>
    <div className="bgl-report-stats">
      <span>응대한 손님 {stats.served}명 · 놓친 손님 {stats.lost}명 · 추가 판매 {stats.extra}개</span>
      <span>과하게 구운 빵 {stats.burnt}개 · 식은 빵 판매 {stats.cold}개 · 폐기 {stats.discarded}개</span>
      {stats.sold > 0 && <span>인기 메뉴는 {FLAVORS[popular].name} 붕어빵 {stats.flavors[popular]}개!</span>}
    </div>
    <p>실험실 · 실제 골드·점수 보상 없음</p>
    <button className="primary-button" onClick={onClose}>확인</button>
  </LaunchDialog>;
}
