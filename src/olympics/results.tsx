import { useEffect, useRef, useState, type ReactNode } from "react";
import { HALF_NAME, MEDAL_NAME, OLYMPICS, OLYMPIC_DAY_MAX, OLYMPIC_LAST_DATE, OLYMPIC_TAGS, SPORT_NAME, type OlympicSport } from "../../shared/olympics/rules";
import { TIE_RULE, olympicCm, olympicDateText, recordText, recordValue, tieText } from "../../shared/olympics/text";
import type { OlympicDayResult, OlympicRow, OlympicsState } from "../../shared/olympics/types";
import { createArcadeSound } from "../arcade/sound";
import { BottomBar } from "../components/BottomBar";
import { FactRow, PersonRow } from "../components/Page";
import { Avatar, Chevron, NickTag, Segmented, segmentPanel, Toolbar } from "../components/UI";
import { LaunchDialog } from "../launch-gift";
import { confetti, popIn, reduced, toast } from "../motion";
import { useShop } from "../shop";
import { CUP, SPORT_ART } from "./art";
import { FINAL_PATH, MEDALS_PATH, OLYMPICS_PATH, dayPath } from "./path";
import { MedalCounts, MedalImage, StandingRows, useNames } from "./parts";
import { CEREMONY_CLIPS } from "./sound";
import { goldText, medalText } from "./words";

/** Ceremonies already celebrated since the app was opened. */
const celebrated = new Set<string>();
/** Fanfare and confetti the first time a ceremony is opened; the medals then come in one by one. */
function useCeremony(key: string | null, muted: boolean, medals: number) {
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!key || celebrated.has(key)) return;
    const sound = createArcadeSound(muted, CEREMONY_CLIPS);
    // Marked only once it has really begun: a strict-mode rehearsal or a page left at once does not count.
    const timers = [window.setTimeout(() => {
      celebrated.add(key);
      sound.play("fanfare");
      if (medals) { sound.play("cheer", { at: .9 }); confetti(mark.current, { n: 26, spread: 240 }); }
      if (reduced()) return;
      mark.current?.querySelectorAll(".olympic-podium-medal, .olympic-won > span").forEach((node, i) => { popIn(node, { delay: 250 + i * 260 }); sound.play("medal", { at: .3 + i * .26, gain: .7 }); });
    }, 220)];
    return () => { timers.forEach(clearTimeout); window.setTimeout(() => sound.dispose(), 4_500); };
  }, [key, muted, medals]);
  return mark;
}
function Waiting({ title, onBack, error, onReload }: { title: string; onBack: () => void; error: string; onReload: () => void }) {
  return <section className="page olympics" data-tone="yellow"><Toolbar title={title} onBack={onBack} />
    <div className="page-body"><p className="card tab-card list-empty" role={error ? "alert" : undefined}>{error || "결과를 불러오는 중…"}</p>
      {error && <button type="button" className="secondary-button" onClick={onReload}>다시 불러오기</button>}</div></section>;
}
export interface ResultProps {
  state: OlympicsState; me: string; gold: number;
  day: OlympicDayResult | null; error: string; onReload: () => void;
  go: (path: string) => void; muted: boolean;
}

/** 그날 시상: everything I won, then the eight sports (시안 11-24). */
export function DayPage({ date, state, me, gold, day, error, onReload, go, muted }: ResultProps & { date: string }) {
  const title = `${olympicDateText(date)} 시상`, number = (OLYMPICS.dates as readonly string[]).indexOf(date) + 1;
  const latest = state.settled[state.settled.length - 1] === date && (state.phase === "ceremony" || state.phase === "ended");
  const mine = day?.sports.flatMap(sport => sport.rows.filter(row => row.userId === me)) ?? [];
  const count = (place: number) => mine.filter(row => row.place === place).length;
  const won = { gold: count(1), silver: count(2), bronze: count(3) }, medals = won.gold + won.silver + won.bronze;
  const mark = useCeremony(day && latest ? `${me}:${date}` : null, muted, medals);
  const names = useNames(me);
  const back = () => go(latest && state.phase === "ceremony" ? OLYMPICS_PATH : `${MEDALS_PATH}/days`);
  if (!day) return <Waiting title={title} onBack={back} error={error} onReload={onReload} />;
  const place = state.standings.find(row => row.userId === me)?.place;
  return <section className="page olympics" data-tone="yellow">
    <Toolbar title={title} onBack={back} gold={gold} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <section className="card tab-card stack-card olympic-day-hero" ref={mark}>
          <span className="tab-chip yellow">{number}일째 시상</span>
          <h2>{medals ? `${latest ? "오늘 " : ""}${medalText(won)}를 땄어요!` : state.isAdmin ? "여덟 종목 시상이 끝났어요" : mine.length ? "이날은 메달이 없어요" : "이날은 기록이 없어요"}</h2>
          {medals > 0 && <div className="olympic-won">{[won.gold, won.silver, won.bronze].map((value, i) => <span key={i} data-empty={!value || undefined}><MedalImage place={i + 1} size={58} /><b>{value}개</b></span>)}</div>}
          {!state.isAdmin && <FactRow label="이날 받은 것" facts={[["승점", `+${mine.reduce((sum, row) => sum + row.points, 0)}점`], ["골드", `+${goldText(mine.reduce((sum, row) => sum + row.gold, 0))}`], [latest ? "전체 순위" : "지금 순위", place ? `${place}위` : "—"]]} />}
        </section>
        <BottomBar desktopInline label="시상 결과"><button type="button" className="primary-button" onClick={() => go(state.phase === "ended" && latest ? FINAL_PATH : MEDALS_PATH)}>{state.phase === "ended" && latest ? "최종 시상 보기" : "전체 순위 보기"}</button></BottomBar>
      </div>
      <div className="game-panel">
        <section className="card tab-card">
          <div className="tab-card-head"><h2>종목별 결과</h2><span>금 · 은 · 동</span></div>
          <div className="olympic-results">{day.sports.map(({ sport, rows }) => {
            const own = rows.find(row => row.userId === me), art = SPORT_ART[sport];
            return <button key={sport} type="button" className="olympic-result" onClick={() => go(dayPath(date, sport))}>
              <span className="olympic-result-art" style={{ background: art.tint }}><img src={art.src} alt="" /></span>
              <span className="person-text"><strong>{SPORT_NAME[sport]}</strong><small className={own?.place === 1 ? "is-gold" : ""}>{own ? own.place <= 3 ? `내가 ${MEDAL_NAME[own.place - 1]}` : `나는 ${own.place}등` : rows.length ? state.isAdmin ? `${rows.length}명 참가` : "나는 참가 안 함" : "참가한 사람이 없어요"}</small></span>
              <span className="olympic-faces">{rows.filter(row => row.place <= 3).slice(0, 3).map(row => <Avatar key={row.userId} userId={row.userId} username={names.username(row.userId)} size={28} nameFormat="plain" />)}</span>
              <Chevron direction="right" size={16} width={3.2} />
            </button>;
          })}</div>
        </section>
      </div>
    </div>
  </section>;
}

const PODIUM = [1, 0, 2] as const;
function tieNotes(sport: OlympicSport, rows: readonly OlympicRow[], name: (id: string) => string): string[] {
  const notes: string[] = [];
  for (let i = 0; i < rows.length;) {
    let end = i + 1;
    while (end < rows.length && recordText(rows[end]!.detail) === recordText(rows[i]!.detail)) end++;
    const same = rows.slice(i, end), first = same[0]!;
    if (same.length > 1 && first.place <= 3) {
      const who = same.map(row => `${name(row.userId)}님`), medal = MEDAL_NAME[first.place - 1]!, record = recordText(first.detail);
      const equal = `${who.slice(0, -1).join(", ")}과 ${who[who.length - 1]}이 ${record}${record.endsWith("점") ? "으로" : "로"}`;
      const shared = same.filter(row => row.place === first.place).length;
      const a = first.detail, b = same[1]!.detail;
      let reason = TIE_RULE[sport];
      if (a.sport === "archery" && b.sport === "archery") {
        if (a.tens !== b.tens) reason = "10점을 더 많이 맞힌";
        else if ((a.x10 ?? 0) !== (b.x10 ?? 0)) reason = "X10을 더 많이 맞힌";
      }
      notes.push(shared === 1 ? `${equal} 같아요. ${reason} ${who[0]}이 ${medal}이에요.`
        : `${equal} 같아서 ${shared === same.length ? "" : `${who.slice(0, shared).join(", ")}이 `}함께 ${medal}을 받았어요.`);
    }
    i = end;
  }
  return notes;
}
/** 종목 결과: the podium, all records and why a tie went the way it did (시안 11-25). */
export function SportResultPage({ date, sport, state, me, day, error, onReload, go }: ResultProps & { date: string; sport: OlympicSport }) {
  const names = useNames(me), title = `${SPORT_NAME[sport]} 결과`, back = () => go(dayPath(date));
  if (!day) return <Waiting title={title} onBack={back} error={error} onReload={onReload} />;
  const rows = day.sports.find(entry => entry.sport === sport)!.rows, notes = tieNotes(sport, rows, names.name);
  return <section className="page olympics" data-tone="yellow">
    <Toolbar title={title} onBack={back} />
    <div className="page-body game-columns">
      {!rows.length ? <div className="game-panel"><p className="card tab-card list-empty">이날은 이 종목에 기록을 남긴 사람이 없어요.</p></div> : <>
        <div className="game-panel"><section className="card olympic-podium" aria-label="시상대">{PODIUM.map(index => {
          const row = rows[index];
          if (!row) return <span key={index} className="olympic-step" data-step={index + 1} />;
          const { value, unit } = recordValue(row.detail);
          // Two can share the bronze: both stand on its step.
          const step = index === 2 ? rows.slice(2).filter(other => other.place === row.place && row.place <= 3).slice(0, 2) : [row], shared = step.length > 1;
          return <span key={index} className="olympic-step" data-step={index + 1} data-place={row.place}>
            {row.place <= 3 && <span className="olympic-podium-medal"><MedalImage place={row.place} size={index ? 26 : 32} /></span>}
            <span className="olympic-podium-faces">{(shared ? step : [row]).map(one => <Avatar key={one.userId} userId={one.userId} username={names.username(one.userId)} size={shared ? 40 : index ? 48 : 60} nameFormat="plain" />)}</span>
            {(shared ? step : [row]).map(one => <strong key={one.userId}>{names.name(one.userId)}</strong>)}
            <span className="olympic-block"><b>{value}</b>{unit}</span>
          </span>;
        })}</section></div>
        <div className="game-panel">
          <section className="card tab-card">
            <div className="tab-card-head"><h2>기록</h2><span>{olympicDateText(date)}</span></div>
            <ol className="person-list">{rows.map(row => { const { value, unit } = recordValue(row.detail), tie = tieText(row.detail);
              const stats = row.detail.sport === "archery" && row.detail.x10 !== undefined
                ? `${tie} · 평균 ${olympicCm(row.detail.average)}` : tie.replaceAll(" ", "\u00a0");
              return <PersonRow key={row.userId} userId={row.userId} username={names.username(row.userId)} me={row.userId === me} place={row.place} name={names.listed(row.userId)}
                detail={`${HALF_NAME[row.half]}${stats ? ` · ${stats}` : ""}`} className="olympic-record"
                side={<><b className="score">{value}<small>{unit}</small></b><small className="olympic-paid">승점 {row.points} · {goldText(row.gold)}</small></>} />; })}</ol>
          </section>
          {notes.map(note => <p key={note} className="olympic-note-card sky">{note}</p>)}
          {rows.length < state.standings.length && <p className="page-note">기록을 남긴 {rows.length}명만 순위에 올라갔어요.</p>}
        </div></>}
    </div>
  </section>;
}

/** 메달 순위: the table, and what every day brought (시안 11-26). */
export function MedalsPage({ state, me, days, go }: { state: OlympicsState; me: string; days: boolean; go: (path: string) => void }) {
  const names = useNames(me), [tab, setTab] = useState<"all" | "days">(days ? "days" : "all");
  const { standings, settled, daily } = state, mine = standings.find(row => row.userId === me), top = standings[0];
  const gap = mine && top ? top.points - mine.points : 0, open = state.phase !== "ended";
  const note = !mine || !settled.length ? "" : gap ? `1위까지 ${gap}점 남았어요.${open ? ` 하루 최대 ${OLYMPIC_DAY_MAX}점이에요.` : ""}` : standings.filter(row => row.place === 1).length > 1 ? "지금 공동 1위예요." : `지금 1위예요!${standings[1] ? ` 2위와 ${mine.points - standings[1].points}점 차이예요.` : ""}`;
  const pointsOn = (date: string, id: string) => daily.find(row => row.date === date && row.userId === id)?.points ?? 0;
  const table = <section className="card tab-card olympic-daily">
    <div className="tab-card-head"><h2>날마다 얻은 승점</h2><span>하루 최대 {OLYMPIC_DAY_MAX}점</span></div>
    <div className="olympic-table"><table><thead><tr><th scope="col">날짜</th>{standings.map(row => <th key={row.userId} scope="col">{names.name(row.userId)}</th>)}</tr></thead>
      <tbody>{settled.map(date => <tr key={date}><th scope="row">{olympicDateText(date)}</th>{standings.map(row => <td key={row.userId}>{pointsOn(date, row.userId)}</td>)}</tr>)}</tbody></table></div>
  </section>;
  return <section className="page olympics" data-tone="lavender">
    <Toolbar title="메달 순위" onBack={() => go(OLYMPICS_PATH)} />
    <div className="page-body">
      <Segmented panelId="olympic-medals" label="순위 보기" value={tab} onChange={setTab} options={[{ value: "all", label: "종합 순위" }, { value: "days", label: "날짜별 결과" }]} />
      <div {...segmentPanel("olympic-medals", tab)} className="segment-stack" tabIndex={tab === "all" || !settled.length ? 0 : undefined}>
      {!settled.length ? <p className="card tab-card list-empty">첫 시상은 {olympicDateText(OLYMPICS.dates[0])} 22시에 해요.<br />그때부터 순위와 날짜별 결과를 볼 수 있어요.</p>
        : tab === "all" ? <div className="olympic-two">
          <div><section className="card tab-card"><div className="tab-card-head"><h2>종합 순위</h2><span>{open ? `${settled.length}일째까지` : "최종"}</span></div><StandingRows standings={standings} me={me} /></section>
            {note && <p className="olympic-note-card yellow">{note}</p>}</div>
          <div>{table}</div></div>
        : <section className="card tab-card"><div className="tab-card-head"><h2>날짜별 결과</h2><span>날마다 여덟 종목</span></div>
          <div className="olympic-results">{[...settled].reverse().map(date => { const best = Math.max(...standings.map(row => pointsOn(date, row.userId))), leaders = standings.filter(row => pointsOn(date, row.userId) === best);
            return <button key={date} type="button" className="olympic-result" onClick={() => go(dayPath(date))}>
              <span className="person-place" aria-hidden="true">{(OLYMPICS.dates as readonly string[]).indexOf(date) + 1}</span>
              <span className="person-text"><strong>{olympicDateText(date)}</strong><small>{best ? `${leaders.map(row => `${names.name(row.userId)}님`).join(", ")} ${best}점으로 1위` : "참가한 사람이 없어요"}</small></span>
              {mine && <span className="person-side"><b className="score">{pointsOn(date, me)}<small>점</small></b></span>}
              <Chevron direction="right" size={16} width={3.2} /></button>; })}</div></section>}
      </div>
    </div>
  </section>;
}

/** 최종 시상 (시안 11-27, 11-28). */
export function FinalPage({ state, me, preview, go, muted }: { state: OlympicsState; me: string; preview: boolean; go: (path: string) => void; muted: boolean }) {
  const finals = state.finals, names = useNames(me), [tag, setTag] = useState(false);
  const mark = useCeremony(finals ? `${me}:final` : null, muted, 1);
  if (!finals) return <section className="page olympics" data-tone="yellow"><Toolbar title="최종 시상" onBack={() => go(OLYMPICS_PATH)} /><div className="page-body"><p className="card tab-card list-empty">최종 시상은 {olympicDateText(OLYMPIC_LAST_DATE)} 22시에 해요.</p></div></section>;
  const champions = finals.filter(row => row.place === 1), mine = finals.find(row => row.userId === me);
  return <section className="page olympics" data-tone="yellow">
    <Toolbar title="최종 시상" onBack={() => go(OLYMPICS_PATH)} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <section className="olympic-champion" ref={mark}>
          <img src={CUP} alt="" width="200" height="180" />
          <span className="tab-chip yellow">{OLYMPICS.title} 우승</span>
          <span className="olympic-champion-faces">{champions.map(row => <Avatar key={row.userId} userId={row.userId} username={names.username(row.userId)} size={76} nameFormat="plain" />)}</span>
          <h2>{champions.length ? `${champions.map(row => `${names.name(row.userId)}님`).join(", ")}이 ${champions.length > 1 ? "함께 " : ""}우승했어요!` : "참가한 사람이 없었어요"}</h2>
          {champions.length === 1 && <MedalCounts {...champions[0]!} />}
        </section>
        <BottomBar desktopInline label="최종 시상">{mine?.tag ? <button type="button" className="primary-button" onClick={() => setTag(true)}>받은 태그 보기</button>
          : <button type="button" className="primary-button" onClick={() => go(`${MEDALS_PATH}/days`)}>날짜별 경기 결과 보기</button>}</BottomBar>
      </div>
      <div className="game-panel"><section className="card tab-card">
        <div className="tab-card-head"><h2>최종 순위</h2><span>승점 합계</span></div>
        <FinalRows state={state} me={me} detail={row => <span className="olympic-prize">{row.reward ? `+${goldText(row.reward)}` : "보상 없음"}</span>} />
      </section></div>
    </div>
    {tag && mine?.tag && <TagDialog text={mine.tag} place={mine.place} name={names.name(me)} me={me} preview={preview} onClose={() => setTag(false)} />}
  </section>;
}
export function FinalRows({ state, me, detail }: { state: OlympicsState; me: string; detail: (row: NonNullable<OlympicsState["finals"]>[number]) => ReactNode }) {
  const names = useNames(me);
  return <ol className="person-list">{state.finals?.map(row => { const tag = OLYMPIC_TAGS.find(entry => entry.text === row.tag);
    return <PersonRow key={row.userId} userId={row.userId} username={names.username(row.userId)} me={row.userId === me} place={row.place}
      name={<span className="olympic-tagged">{tag && <NickTag tag={tag} />}{names.listed(row.userId)}</span>} detail={detail(row)} side={<b className="score">{row.points}<small>점</small></b>} />; })}</ol>;
}
function TagDialog({ text, name, me, preview, onClose }: { text: string; place: number; name: string; me: string; preview: boolean; onClose: () => void }) {
  const shop = useShop(), live = useRef(shop), [busy, setBusy] = useState(false), [error, setError] = useState("");
  live.current = shop;
  const names = useNames(me), tag = OLYMPIC_TAGS.find(entry => entry.text === text)!;
  const owned = () => live.current.tags?.tags.find(entry => entry.payment === "olympics" && entry.text === text);
  const worn = !preview && !!owned()?.equipped;
  // The tag was given by the server at 22:00: read the inventory once if it is not in it yet.
  useEffect(() => { if (!preview && !owned()) void live.current.refresh("tag").catch(() => {}); }, [preview]); // eslint-disable-line react-hooks/exhaustive-deps
  async function wear() {
    if (preview) { onClose(); toast("미리보기에서는 태그를 달지 않아요."); return; }
    setBusy(true); setError("");
    try {
      const mine = owned();
      if (!mine) { await live.current.refresh("tag"); throw new Error("태그를 불러오는 중이에요. 한 번 더 눌러 주세요."); }
      await live.current.equipTag(mine.id);
      onClose(); toast(`이름 옆에 '${text}' 태그를 달았어요.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "태그를 달지 못했어요. 다시 시도해 주세요."); setBusy(false); }
  }
  return <LaunchDialog title={`전용 태그 '${text}'${/[가-힣]$/.test(text) && (text.charCodeAt(text.length - 1) - 0xac00) % 28 ? "을" : "를"} 받았어요`} onClose={onClose} className="olympic-dialog olympic-tag-dialog">
    <div className="olympic-tag-plate"><Avatar userId={me} username={names.username(me)} size={64} nameFormat="plain" /><span className="olympic-tagged"><NickTag tag={tag} /><b>{name}</b></span></div>
    <p>{"올림픽에서만 받을 수 있는 태그예요.\n진화 재료로 쓰거나 버릴 수 없어요."}</p>
    {error && <p className="form-message error" role="alert">{error}</p>}
    <div className="olympic-dialog-actions">
      <button type="button" className="secondary-button" onClick={onClose}>{worn ? "닫기" : "나중에"}</button>
      <button type="button" className="primary-button" disabled={busy || worn} onClick={() => void wear()}>{worn ? "달고 있어요" : busy ? "다는 중…" : "바로 달기"}</button>
    </div>
  </LaunchDialog>;
}
