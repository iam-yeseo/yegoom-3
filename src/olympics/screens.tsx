import { useState } from "react";
import { preload } from "react-dom";
import { HALF_NAME, OLYMPICS, OLYMPIC_LAST_DATE, OLYMPIC_SPORTS, OLYMPIC_TAGS, RESUMABLE, SPORT_MINUTES, SPORT_NAME, ceremonyAt, type OlympicHalf, type OlympicSport } from "../../shared/olympics/rules";
import { startBowling, type BowlInput } from "../../shared/olympics/bowling";
import { cleanGolf, courseFor, startGolf } from "../../shared/olympics/golf";
import { olympicSeed } from "../../shared/olympics/judge";
import { OLYMPIC_OPENING, olympicDateText, recordValue, tieText } from "../../shared/olympics/text";
import type { OlympicAttempt, OlympicsState } from "../../shared/olympics/types";
import type { GameSound } from "../audio/game-music";
import { BottomBar } from "../components/BottomBar";
import { FactRow, InfoRow, PersonRow } from "../components/Page";
import { SettingRow } from "../components/SettingSheet";
import { Avatar, NickTag, Toolbar } from "../components/UI";
import { LaunchDialog } from "../launch-gift";
import { CUP, MEDAL_ART, SPORT_ART, SPORT_TONE, SPRINT_ART, TORCH } from "./art";
import { START_CALLS } from "./sound";
import type { KeptGame } from "./client";
import { GuideText, SPORT_GUIDE } from "./guide";
import { FINAL_PATH, MEDALS_PATH, OLYMPICS_PATH, RULES_PATH, dayPath, sportPath } from "./path";
import { FinalRows } from "./results";
import { MedalCounts, ScheduleStrip, SportGrid, StandingRows, useNames, type SportTileView } from "./parts";
import { SportTile } from "./play/shell";
import { FrameStrip } from "./play/BowlingPlay";
import { closesAt, closingText, goldText, medalText, spanText } from "./words";

/** Where I stand with one sport in the session that is on. */
export type Turn =
  | { kind: "open" }
  /** Begun and waiting where it was left. */
  | { kind: "resume"; attempt: OlympicAttempt }
  /** Recorded; its record can still be on its way. */
  | { kind: "done"; attempt: OlympicAttempt | null }
  /** Begun and never finished, in a sport that cannot wait. */
  | { kind: "lost" }
  | { kind: "closed" };
export function turnOf(state: OlympicsState, sport: OlympicSport, unsent: readonly KeptGame[], recoverable: (sport: OlympicSport) => string | null): Turn {
  if (state.phase !== "play" || !state.half) return { kind: "closed" };
  const attempt = state.mine.find(row => row.sport === sport && row.half === state.half);
  if (!attempt) return { kind: "open" };
  if (attempt.finished) return { kind: "done", attempt };
  if (unsent.some(game => game.attemptId === attempt.id)) return { kind: "done", attempt: null };
  if (sport === "golf" && typeof cleanGolf(attempt.inputs) === "string") return { kind: "lost" };
  if (RESUMABLE[sport]) return { kind: "resume", attempt };
  // The answer of its start was lost: pressing start opens this very game.
  return recoverable(sport) === attempt.requestId ? { kind: "open" } : { kind: "lost" };
}
/** "6프레임부터" and the like, for a game left halfway. */
export function resumePoint(sport: OlympicSport, inputs: readonly unknown[], seed: number): { from: string; next: string } {
  if (!inputs.length) return { from: "처음부터", next: "시작만 한 경기예요" };
  if (sport === "curling") return { from: `스톤 ${inputs.length + 1}번부터`, next: `${inputs.length + 1}번째 스톤을 던질 차례예요` };
  if (sport === "archery") return { from: `${inputs.length + 1}번째 화살부터`, next: `${inputs.length + 1}번째 화살을 쏠 차례예요` };
  if (sport === "bowling") { const frame = bowlingSoFar(inputs, seed).frame + 1; return { from: `${frame}프레임부터`, next: `${frame}프레임을 할 차례예요` }; }
  if (sport === "golf") {
    const shots = cleanGolf(inputs);
    if (typeof shots === "string") return { from: "이전 경기", next: "이전 버전의 경기예요" };
    const game = startGolf(seed);
    for (const input of shots) game.hit(input);
    return { from: `${game.hole + 1}번 홀부터`, next: `${game.course[game.hole]!.name} · ${game.strokes + 1}번째 샷` };
  }
  return { from: "멈춘 곳부터", next: "이어서 할 수 있어요" };
}
function bowlingSoFar(inputs: readonly unknown[], seed: number) {
  const game = startBowling(seed, true);
  for (const input of inputs as BowlInput[]) game.roll(input);
  return { frame: Math.min(9, game.frame), scores: game.scores() };
}
const seedOfAttempt = (attempt: OlympicAttempt) => olympicSeed(attempt.sport, attempt.date, attempt.half, attempt.id);

interface Common {
  state: OlympicsState; now: number; me: string; gold: number; sound: GameSound; paused: boolean;
  unsent: readonly KeptGame[]; recoverable: (sport: OlympicSport) => string | null;
  /** A record that could not be sent, and trying again. */
  sendError: string; onResend: () => void;
  go: (path: string) => void;
}
function Unsent({ unsent, sendError, onResend }: Pick<Common, "unsent" | "sendError" | "onResend">) {
  if (!unsent.length || !sendError) return null;
  return <section className="card tab-card olympic-unsent" role="alert"><p><strong>기록 {unsent.length}개를 아직 보내지 못했어요.</strong><br />기록은 이 기기에 잘 보관하고 있어요.</p>
    <button type="button" className="small-button" onClick={onResend}>다시 보내기</button></section>;
}
/** How many of the eight each friend has finished today, never what they scored. */
function EntryList({ state, me }: { state: OlympicsState; me: string }) {
  const names = useNames(me);
  return <section className="card tab-card"><div className="tab-card-head"><h2>친구들 참가</h2><span>오전 · 오후</span></div>
    <ol className="person-list">{state.entries.map(entry => <PersonRow key={entry.userId} userId={entry.userId} username={names.username(entry.userId)} me={entry.userId === me} name={names.listed(entry.userId)}
      side={<b className="olympic-share" aria-label={`오전 ${entry.am.length}종목, 오후 ${entry.pm.length}종목`}>{entry.am.length}/8 · {entry.pm.length}/8</b>} />)}</ol></section>;
}

/** 올림픽 메인 (시안 11-02 ~ 11-05). */
export function MainPage({ state, now, me, gold, sound, paused, unsent, recoverable, sendError, onResend, go, onLeave, tools }: Common & { onLeave: () => void; tools?: React.ReactNode }) {
  const names = useNames(me), { phase, half, day } = state;
  const turns = OLYMPIC_SPORTS.map(sport => [sport, turnOf(state, sport, unsent, recoverable)] as const);
  const left = turns.filter(([, turn]) => turn.kind === "open" || turn.kind === "resume").length, done = turns.filter(([, turn]) => turn.kind === "done").length;
  const playing = phase === "play", all = playing && !state.isAdmin && !left;
  const tone = phase === "before" ? "sky" : phase === "ended" ? "peach" : phase === "ceremony" || all ? "lavender" : "yellow";
  const champions = state.champions.map(id => `${names.name(id)}님`), won = state.tonight ? medalText(state.tonight) : "";
  const untilNext = state.changesAt ? spanText(state.changesAt - now) : "";
  const hero = phase === "before" ? { art: TORCH, chip: ["sky", "개막 전 훈련"], title: `${OLYMPIC_OPENING}\n공식 개막해요`, text: "지금은 기록 걱정 없이\n마음껏 훈련해요." }
    : phase === "ended" ? { art: CUP, chip: ["yellow", "올림픽이 끝났어요"], title: champions.length ? `${champions.join(", ")}이\n우승했어요!` : "모두 수고했어요!", text: `${OLYMPICS.dates.length}일 동안 ${OLYMPICS.dates.length * OLYMPIC_SPORTS.length}경기를\n함께했어요.` }
    : phase === "ceremony" ? { art: MEDAL_ART[0], chip: ["yellow", `${day}일째 · 시상 끝`], title: won ? `${won}를\n땄어요!` : "오늘 시상이\n끝났어요", text: state.tonight?.reward ? `오늘 골드 ${goldText(state.tonight.reward)}를 받았어요.` : "여덟 종목 결과를 확인해 보세요." }
    : state.isAdmin ? { art: TORCH, chip: ["peach", `${day}일째 · ${HALF_NAME[half!]} 경기`], title: `${closingText(half!)}\n경기를 해요`, text: "운영자는 연습만 할 수 있어요." }
    : left ? { art: TORCH, chip: ["peach", `${day}일째 · ${HALF_NAME[half!]} 경기`], title: `${closingText(half!)}\n${left}종목 남았어요`, text: "오전과 오후 중 더 좋은\n기록으로 겨뤄요." }
    : half === "am" ? { art: TORCH, chip: ["lavender", `${day}일째 · 오전 끝`], title: "낮 12시에\n오후 경기가 열려요", text: `${untilNext} 뒤에 여덟 종목을\n한 번 더 할 수 있어요.` }
    : { art: TORCH, chip: ["lavender", `${day}일째 · 모두 참가`], title: "22시에 시상해요", text: `${untilNext} 뒤에 여덟 종목\n메달을 한꺼번에 공개해요.` };
  const tiles: SportTileView[] = turns.map(([sport, turn]) => ({ sport, todo: !state.isAdmin && !paused && (turn.kind === "open" || turn.kind === "resume"),
    status: phase === "before" ? "훈련하기" : phase === "ceremony" ? undefined : state.isAdmin ? "연습하기" : turn.kind === "done" ? `${HALF_NAME[half!]} 완료` : turn.kind === "resume" ? "이어하기" : turn.kind === "lost" ? "기록 없음" : "도전하기" }));
  const standings = state.settled.length > 0 && phase !== "ended" && <section className="card tab-card">
    <div className="tab-card-head"><h2>메달 순위</h2><span>{phase === "ceremony" ? "오늘까지" : "어제까지"}</span></div><StandingRows standings={state.standings} me={me} /></section>;
  const entries = playing && <EntryList state={state} me={me} />;
  const sports = phase !== "ended" && <section className="card tab-card">
    <div className="tab-card-head"><h2>{phase === "before" ? "여덟 종목" : "오늘의 종목"}</h2><span>{phase === "before" ? "훈련은 횟수 제한이 없어요" : phase === "ceremony" || state.isAdmin ? "연습만 할 수 있어요" : `${HALF_NAME[half!]} ${done}/8 완료`}</span></div>
    <SportGrid tiles={tiles} open={sport => go(sportPath(sport))} /></section>;
  const rewards = phase === "before" && <section className="card tab-card">
    <div className="tab-card-head"><h2>보상</h2><span>전용 태그는 여기서만 나와요</span></div>
    <ul className="person-list">{([[CUP, "종합 우승", `별명 태그 '${OLYMPIC_TAGS[0]!.text}'`, OLYMPICS.finalGold[0]], ...["금메달", "은메달", "동메달"].map((name, i) => [MEDAL_ART[i]!, `종목 ${name}`, `승점 ${OLYMPICS.medalPoints[i]}점`, OLYMPICS.medalGold[i]!] as const)] as const).map(([art, name, detail, value]) =>
      <li key={name} className="person-row"><img className="olympic-reward-art" src={art} alt="" /><span className="person-text"><strong>{name}</strong><small>{detail}</small></span><span className="person-side"><b className="olympic-prize">{goldText(value)}</b></span></li>)}</ul></section>;
  const settings = <section className="card setting-list">
    {(state.settled.length > 0) && <SettingRow label={phase === "ended" ? "날짜별 경기 결과" : "지난 경기 결과"} onClick={() => go(`${MEDALS_PATH}/days`)} />}
    {phase === "ended" && <SettingRow label="최종 시상 다시 보기" onClick={() => go(FINAL_PATH)} />}
    <SettingRow label="올림픽 규칙과 보상" onClick={() => go(RULES_PATH)} />
    <SettingRow label="소리" value={sound.muted ? "꺼짐" : "켜짐"} onClick={sound.toggle} />
  </section>;
  return <section className="page olympics" data-tone={tone}>
    <Toolbar title={OLYMPICS.title} desktopInfo={[`${OLYMPICS.dates.length}일 동안 날마다 여덟 종목을 겨뤄요`, phase === "before" ? "훈련 중" : phase === "ended" ? "끝난 대회" : `${day}일째`]} onBack={onLeave} gold={gold} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <section className="card tab-card olympic-hero" data-phase={phase}>
          <div className="olympic-hero-head"><img src={hero.art} alt="" /><div><span className={`tab-chip ${hero.chip[0]}`}>{hero.chip[1]}</span><h2>{hero.title}</h2><p>{hero.text}</p></div></div>
          <ScheduleStrip moment={state} />
          {phase === "ceremony" && <button type="button" className="primary-button" onClick={() => go(dayPath(state.date!))}>오늘 시상 보기</button>}
        </section>
        {paused && playing && <p className="olympic-note-card yellow" role="status">지금은 올림픽 경기를 잠시 쉬고 있어요. 순위와 결과는 볼 수 있어요.</p>}
        <Unsent unsent={unsent} sendError={sendError} onResend={onResend} />
        {all && <div className="olympic-phone">{entries}</div>}
        {sports}
        {tools}
      </div>
      <div className="game-panel">
        {phase === "ended" && <section className="card tab-card"><div className="tab-card-head"><h2>최종 순위</h2><span>승점 합계</span></div><FinalRows state={state} me={me} detail={row => <MedalCounts {...row} />} /></section>}
        {rewards}
        {all ? <div className="olympic-pc">{entries}</div> : !standings && entries}
        {standings}
        {settings}
      </div>
    </div>
  </section>;
}

/** 종목 대기 (시안 11-07 ~ 11-10). */
export function SportPage({ sport, state, now, me, gold, sound, paused, unsent, recoverable, sendError, onResend, go, starting, rangeAction, error, onStart, onPractice, hideBar }: Common & {
  sport: OlympicSport; starting: boolean; rangeAction: "official" | "practice" | null; error: string;
  onStart: (attempt: OlympicAttempt | null) => void; onPractice: () => void;
  /** The full-screen game is over the page. */
  hideBar: boolean;
}) {
  const [late, setLate] = useState<OlympicAttempt | null | undefined>(undefined);
  // Start loading on the lobby screen, before the very first call.
  if (sport === "sprint") {
    for (const src of Object.values(SPRINT_ART)) preload(src, { as: "image" });
    if (!sound.muted) for (const cue of Object.values(START_CALLS)) preload(cue.src, { as: "fetch", crossOrigin: "anonymous" });
  }
  const names = useNames(me), guide = SPORT_GUIDE[sport], turn = turnOf(state, sport, unsent, recoverable), { phase, half } = state;
  const name = SPORT_NAME[sport], session = half ? `${HALF_NAME[half]} 경기` : "", art = SPORT_ART[sport];
  const point = turn.kind === "resume" ? resumePoint(sport, turn.attempt.inputs, seedOfAttempt(turn.attempt)) : null;
  const chip = phase === "before" ? ["sky", "개막 전 훈련"] : phase === "ceremony" ? ["grey", "오늘 경기 끝"] : state.isAdmin ? ["grey", "운영자"] : paused ? ["grey", "잠시 쉬는 중"]
    : turn.kind === "done" ? ["mint", `${session} 완료`] : turn.kind === "resume" ? ["peach", `${session} 진행 중`] : turn.kind === "lost" ? ["grey", `${session} 기록 없음`] : ["peach", `${session} · ${closingText(half!)}`];
  // An evening start that may not end before 22:00 says so first.
  const minutes = SPORT_MINUTES[sport], begin = (attempt: OlympicAttempt | null) => {
    if (half === "pm" && ceremonyAt(state.date!) - now < (minutes + 5) * 60_000) setLate(attempt); else onStart(attempt);
  };
  const practiceLabel = phase === "before" ? "훈련" : "연습";
  const primary = phase !== "play" || state.isAdmin ? null : paused ? { label: "잠시 쉬는 중" }
    : turn.kind === "open" ? { label: starting && rangeAction !== "practice" ? "준비 중…" : `${session} 시작하기`, act: () => begin(null) }
    : turn.kind === "resume" ? { label: starting ? "준비 중…" : `${point!.from} 이어하기`, act: () => begin(turn.attempt) }
    : half === "am" ? { label: "오후 경기 대기" } : { label: "오늘 경기 끝" };
  const note = rangeAction && starting ? <span role="status">3D 사격장을 준비하고 있어요.</span>
    : phase === "before" ? "훈련 기록은 남지 않아요. 몇 번이든 도전해 보세요."
    : phase === "ceremony" ? "내일 0시에 다시 열려요. 연습은 지금도 할 수 있어요." : state.isAdmin ? "운영자는 연습만 할 수 있어요."
    : paused ? "다시 열리면 알려 줄게요. 연습은 지금도 할 수 있어요."
    : turn.kind === "open" ? half === "am" ? "시작하면 오전 기회를 써요. 끝난 기록만 순위에 올라가요." : "시작하면 오후 기회를 써요. 22시 전에 끝나야 해요."
    : turn.kind === "resume" ? half === "am" ? "오전에 시작했으면 12시를 넘겨도 오전 기록이에요." : "22시 전에 끝내야 기록이 남아요."
    : half === "am" ? "오후 경기는 낮 12시에 열려요." : "22시에 여덟 종목을 한꺼번에 시상해요.";
  const row = (session: OlympicHalf) => {
    const attempt = state.mine.find(entry => entry.sport === sport && entry.half === session);
    if (attempt?.finished && attempt.detail) {
      const { value, unit } = recordValue(attempt.detail), at = attempt.finishedAt ? new Date(Date.parse(attempt.finishedAt) + 9 * 3_600_000).toISOString().slice(11, 16).split(":").map(Number) : null;
      return { text: tieText(attempt.detail) || (at ? `${at[0]}시 ${at[1]}분에 마쳤어요` : "마쳤어요"), value, unit };
    }
    if (attempt && unsent.some(game => game.attemptId === attempt.id)) return { text: "기록을 보내는 중이에요" };
    if (attempt && turn.kind === "resume" && session === half) return { text: point!.next };
    if (attempt && (turn.kind !== "open" || session !== half)) return { text: "끝내지 못해서 기록이 없어요" };
    if (phase === "play" && session === half) return { text: "아직 안 했어요" };
    return { text: session === "pm" && half === "am" ? "낮 12시부터 할 수 있어요" : "참가하지 않았어요" };
  };
  const frames = turn.kind === "resume" && sport === "bowling" && turn.attempt.inputs.length ? bowlingSoFar(turn.attempt.inputs, seedOfAttempt(turn.attempt)) : null;
  return <section className="page olympics set-lobby" data-tone={SPORT_TONE[sport]}>
    <Toolbar title={name} desktopInfo={[guide.hint, phase === "before" ? "개막 전 훈련" : `올림픽 ${state.day}일째`]} onBack={() => go(OLYMPICS_PATH)} gold={gold} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <section className="card tab-card stack-card set-lobby-card">
          <div className="set-lobby-head">
            <span className="set-lobby-art" style={{ background: art.tint }}><img src={art.src} alt="" width="104" height="104" /></span>
            <div className="set-lobby-text"><span className={`tab-chip ${chip[0]}`}>{chip[1]}</span><h2>{name}</h2><p>{guide.about}</p></div>
          </div>
          <FactRow facts={guide.facts} label="종목 정보" />
        </section>
        {frames && <section className="card tab-card olympic-left"><div className="tab-card-head"><h2>{point!.from} 이어서 해요</h2><span>{closingText(half!)}</span></div>
          <FrameStrip frames={frames.scores} current={frames.frame} /></section>}
        {!hideBar && <BottomBar desktopInline label={`${name} 시작`} note={error ? <span className="set-lobby-error" role="alert">{error}</span> : note}>
          <button type="button" className={primary ? "secondary-button" : "primary-button"} disabled={starting} onClick={onPractice}>
            {rangeAction === "practice" ? starting ? "준비 중…" : `${practiceLabel} 다시 시도` : primary?.act ? practiceLabel : `${practiceLabel}하기`}
          </button>
          {primary && <button type="button" className="primary-button" disabled={starting || !primary.act} onClick={primary.act}>
            {rangeAction === "official" && error && primary.act ? `${session} 다시 시도` : primary.label}
          </button>}
        </BottomBar>}
      </div>
      <div className="game-panel">
        <Unsent unsent={unsent} sendError={sendError} onResend={onResend} />
        {!state.isAdmin && phase === "play" && <section className="card tab-card olympic-mine"><div className="tab-card-head"><h2>내 기록</h2><span>더 좋은 기록이 올라가요</span></div>
          {(["am", "pm"] as const).map(session => { const entry = row(session);
            return <div key={session} className="olympic-mine-row"><span className={`tab-chip ${session === "am" ? "yellow" : "lavender"}`}>{HALF_NAME[session]}</span><span>{entry.text}</span>{entry.value && <b>{entry.value}<small>{entry.unit}</small></b>}</div>; })}</section>}
        {phase === "play" && <section className="card tab-card"><div className="tab-card-head"><h2>오늘 참가</h2><span>기록은 22시에 공개</span></div>
          <ul className="olympic-today">{state.entries.map(entry => { const am = entry.am.includes(sport), pm = entry.pm.includes(sport);
            return <li key={entry.userId}><Avatar userId={entry.userId} username={names.username(entry.userId)} size={46} nameFormat="plain" /><strong>{names.name(entry.userId)}</strong>
              <small className={am || pm ? "is-in" : ""}>{am && pm ? "모두 완료" : am ? "오전 완료" : pm ? "오후 완료" : "참가 전"}</small></li>; })}</ul></section>}
        {phase === "ceremony" && <section className="card setting-list"><SettingRow label={`오늘 ${name} 결과`} onClick={() => go(dayPath(state.date!, sport))} /></section>}
        <section className="card setting-list">
          {sport === "golf" && state.date && <InfoRow label="오늘의 골프 코스" value="오전 3홀 · 오후 3홀">
            {(["am", "pm"] as const).map(period => <section key={period}>
              <h3>{HALF_NAME[period]} 경기</h3>
              <FactRow label={`${HALF_NAME[period]} 코스`} facts={courseFor(olympicSeed("golf", state.date!, period, "")).map(h => [`파 ${h.par}`, h.name])} />
            </section>)}
          </InfoRow>}
          <InfoRow label="게임 방법과 동점 기준" title={`${name} 게임 방법`}><GuideText sport={sport} /></InfoRow>
          <SettingRow label="소리" value={sound.muted ? "꺼짐" : "켜짐"} onClick={sound.toggle} />
        </section>
      </div>
    </div>
    {late !== undefined && <LaunchDialog title={`22시까지 ${spanText(closesAt(state.date!, "pm") - now)} 남았어요`} onClose={() => setLate(undefined)} className="olympic-dialog">
      <SportTile sport={sport} /><p>{`오후 경기는 22시 전에 끝난 기록만\n인정해요. ${name}${/[^0-9a-z]$/i.test(name) && (name.charCodeAt(name.length - 1) - 0xac00) % 28 ? "은" : "는"} ${minutes}분 정도 걸려요.`}</p>
      <div className="olympic-dialog-actions"><button type="button" className="secondary-button" onClick={() => setLate(undefined)}>다음에 할래요</button>
        <button type="button" className="primary-button" onClick={() => { const attempt = late; setLate(undefined); onStart(attempt); }}>{late ? "이어하기" : "시작하기"}</button></div>
    </LaunchDialog>}
  </section>;
}

/** 규칙과 보상 (시안 11-11). */
export function RulesPage({ go }: { go: (path: string) => void }) {
  return <section className="page olympics" data-tone="lavender">
    <Toolbar title="올림픽 규칙과 보상" onBack={() => go(OLYMPICS_PATH)} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <section className="card tab-card"><div className="tab-card-head"><h2>하루 일정</h2><span>종목마다 하루 두 번</span></div>
          {([["yellow", "오전 경기", "0시부터 낮 12시 전까지"], ["lavender", "오후 경기", "낮 12시부터 22시 전까지"], ["mint", "시상", "22시에 여덟 종목 한꺼번에"]] as const).map(([tone, label, text]) =>
            <div key={label} className="olympic-mine-row"><span className={`tab-chip ${tone}`}>{label}</span><span>{text}</span></div>)}</section>
        <section className="card tab-card"><div className="tab-card-head"><h2>종목별 시상</h2><span>날마다 22시</span></div>
          <ol className="person-list">{["1등 금메달", "2등 은메달", "3등 동메달", "4등"].map((name, i) => <li key={name} className="person-row">
            {i < 3 ? <img className="olympic-reward-art" src={MEDAL_ART[i]} alt="" /> : <span className="person-place">4</span>}
            <span className="person-text"><strong>{name}</strong><small>승점 {OLYMPICS.medalPoints[i]}점</small></span><span className="person-side"><b className="olympic-prize">{goldText(OLYMPICS.medalGold[i]!)}</b></span></li>)}</ol></section>
      </div>
      <div className="game-panel">
        <section className="card tab-card"><div className="tab-card-head"><h2>최종 순위 보상</h2><span>{olympicDateText(OLYMPIC_LAST_DATE)} 22시</span></div>
          <ol className="person-list">{OLYMPIC_TAGS.map((tag, i) => <li key={tag.text} className="person-row"><span className={`person-place${i ? "" : " first"}`}>{i + 1}</span>
            <span className="person-text"><span className="olympic-tagged"><NickTag tag={tag} /><small>{tag.grade}등급</small></span></span><span className="person-side"><b className="olympic-prize">{goldText(OLYMPICS.finalGold[i]!)}</b></span></li>)}</ol></section>
        <section className="card tab-card olympic-know"><h2>알아 두기</h2>
          <p>{OLYMPICS.dates.length}일 동안 모은 승점이 가장 많은 사람이 우승해요. 같으면 금, 은, 동메달 수로 가려요.</p>
          <p>오전과 오후 중 더 좋은 기록 하나만 올라가요.</p>
          <p>바람과 표적은 같은 시간대에 모두 똑같이 나와요.</p>
          <p>컬링, 볼링, 양궁, 골프는 나갔다 와도 같은 시간대 안에서 이어서 할 수 있어요. 나머지 종목은 나가면 그때 기록으로 끝나요.</p>
          <p>전용 태그는 뽑기나 진화로 얻을 수 없어요.</p></section>
      </div>
    </div>
  </section>;
}
