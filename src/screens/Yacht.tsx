import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAY_RULES, YACHT_RULES as rules, playClosed } from "../../shared/balance";
import { kstDateOf } from "../../shared/market-calendar";
import { defaultCharacter } from "../../shared/characters";
import type { CatchmindPlayer, LedgerEntry, User } from "../../shared/types";
import {
  YACHT_CATEGORIES, yachtResults, yachtScore, yachtSummary, yachtTotals,
  type YachtCard, type YachtCategory, type YachtGame, type YachtInput, type YachtLeader, type YachtMove,
  type YachtPollResponse, type YachtSeat, type YachtState, type YachtSummary,
} from "../../shared/yacht";
import { api } from "../api";
import { useServerOffset } from "../clock";
import { MusicIcon, SoundIcon } from "../components/SoundIcon";
import { Avatar, Coin, Gold, Toolbar, honorific, useDisplayNameLookup } from "../components/UI";
import { confetti, openSheet, reduced } from "../motion";
import { previewSingleYacht } from "../yacht-single-preview";
import { previewYacht } from "../yacht-preview";
import { useYachtSound, type YachtPlay } from "../yacht-audio";
import "../yacht.css";

const categories: Record<YachtCategory, [string, string]> = {
  ones: ["에이스", "1의 합"], twos: ["듀얼", "2의 합"], threes: ["트리플", "3의 합"],
  fours: ["쿼드", "4의 합"], fives: ["펜타", "5의 합"], sixes: ["헥사", "6의 합"],
  choice: ["초이스", "모든 눈의 합"], fourKind: ["포카드", "같은 눈 4개 이상"], fullHouse: ["풀하우스", "같은 눈 3개 + 2개"],
  smallStraight: ["S.스트레이트", `4개 연속 · ${rules.smallStraight}점`], largeStraight: ["L.스트레이트", `5개 연속 · ${rules.largeStraight}점`],
  yacht: ["야추", `모두 같은 눈 · ${rules.yacht}점`],
};
const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
// A nickname can include a long equipped tag. Leave room for the action and
// the honorific even on the narrowest cards, keeping the full name accessible.
function personLine(person: string, suffix: string) {
  const polite = person.endsWith("님");
  const name = polite ? person.slice(0, -1) : person;
  // Nicknames contain no spaces. Let the tag shrink first.
  const tagEnd = name.lastIndexOf(" ") + 1;
  return <span className="yacht-person" title={person}>
    {tagEnd > 0 && <bdi className="yacht-tag">{name.slice(0, tagEnd)}</bdi>}
    <bdi>{name.slice(tagEnd)}</bdi><span>{polite ? "님" : ""}{suffix}</span>
  </span>;
}
type Action = YachtMove | { action: "start" } | { action: "restart" };
interface YachtProps {
  user: User; onBack: () => void; demo: boolean;
  single: boolean;
  previewEnabled?: boolean;
  onSinglePreviewChange: (ledger: LedgerEntry[]) => void;
  onSummary: (summary: YachtSummary) => void;
  onPreviewChange: (summary: YachtSummary, score: number, ledger: LedgerEntry[]) => void;
  onScored: () => void;
}

/** One in-flight write. A poll that started before the action can't put an old
 * roll back on screen, even if the response comes in during the animation. */
function useYacht(props: YachtProps, play: YachtPlay) {
  const { user, demo, previewEnabled, single } = props;
  const engine = useMemo(() => demo ? (single ? previewSingleYacht : previewYacht)({ ...user, character: user.character ?? defaultCharacter(user.username) }, user.role === "admin", previewEnabled) : null,
    [demo, single, user.id, user.role, user.username, user.displayName, user.photoVersion, user.character, previewEnabled]);
  const [state, setState] = useState<YachtState>();
  const [stamp, setStamp] = useState<string>();
  const [busy, setBusy] = useState<YachtInput["action"]>();
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const current = useRef<YachtState | undefined>(undefined);
  const generation = useRef(0);
  const writing = useRef(false);
  // Fast taps on several dice should all register even with a slow connection.
  const queuedHolds = useRef<number[]>([]);
  const [held, setHeld] = useState<boolean[]>();
  const callbacks = useRef(props);
  callbacks.current = props;
  const apply = useCallback((response: YachtPollResponse, own = false) => {
    if ("yacht" in response && current.current && response.yacht.version < current.current.version) return;
    setStamp(response.serverTime);
    if ("unchanged" in response) return;
    const incoming = response.yacht, before = current.current;
    // Only reads and completed games include the full leaderboard.
    const next = incoming.single && !incoming.single.leaders
      ? { ...incoming, single: { ...incoming.single, leaders: before?.single?.leaders } } : incoming;
    current.current = next;
    setError("");
    setState(next);
    if (next.single) {
      if (engine && user.role !== "admin") callbacks.current.onSinglePreviewChange([...engine.ledger]);
      else if (before && next.single.rewardDate !== before.single?.rewardDate) callbacks.current.onScored();
      return;
    }
    // My turn came round from someone else (not my own start or takeover).
    if (!own && before?.game && next.game?.status === "playing" && next.game.controllerId === user.id
      && (before.game.id !== next.game.id || before.game.controllerId !== user.id)) play("turn");
    const summary = yachtSummary(next.game, user.id, next.enabled);
    if (engine) callbacks.current.onPreviewChange(summary, engine.score, [...engine.ledger]);
    else {
      callbacks.current.onSummary(summary);
      if (before?.game?.status === "playing" && next.game?.status === "ended") callbacks.current.onScored();
    }
  }, [engine, user.id, user.role, play]);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    const request = generation.current;
    const since = current.current?.version;
    try {
      const next = engine ? engine.read(since) : single ? await api.yachtSingle(user.id) : await api.yacht(user.id, since);
      if (request !== generation.current) return;
      setReadError("");
      apply(next);
    } catch (failure) {
      if (request === generation.current) setReadError(failure instanceof Error ? failure.message : "판을 불러오지 못했어요.");
    }
  }, [apply, engine, user.id, single]);
  const playing = !single && state?.game?.status === "playing";
  useEffect(() => {
    const tick = () => { if (!document.hidden) void refresh(); };
    tick();
    const timer = single ? undefined : window.setInterval(tick, engine ? 500 : playing ? rules.pollIntervalMs : rules.idlePollIntervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      generation.current++;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh, playing, engine, single]);

  async function act(move: Action) {
    if (!state?.enabled) return;
    if (move.action === "hold" && state.game) {
      play("hold");
      const diceHeld = state.game.held;
      setHeld(prev => (prev ?? diceHeld).map((locked, i) => i === move.index ? !locked : locked));
      if (writing.current) {
        queuedHolds.current.push(move.index);
        return;
      }
    }
    if (writing.current) return;
    const fresh = single && (move.action === "start" || move.action === "restart");
    if (move.action === "roll" || fresh) play("roll");
    writing.current = true;
    generation.current++;
    setBusy(move.action);
    setError("");
    setReadError("");
    const send = (input: YachtInput) => engine ? engine.mutate(input) : single ? api.yachtSingleAction(user.id, input) : api.yachtAction(user.id, input);
    try {
      let [next] = await Promise.all([
        send({ ...move, version: state.version }),
        (move.action === "roll" || fresh) && !reduced() ? new Promise(resolve => setTimeout(resolve, 460)) : null,
      ]);
      while (queuedHolds.current.length) {
        next = await send({ action: "hold", index: queuedHolds.current.shift()!, version: next.yacht.version });
      }
      apply(next, true);
      if (move.action === "score" && state.game) scored(state.game, next.yacht.game, move.category);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "다시 시도해 주세요.");
      writing.current = false;
      void refresh();
    } finally {
      queuedHolds.current = [];
      setHeld(undefined);
      writing.current = false;
      setBusy(undefined);
    }
  }
  function scored(before: YachtGame, after: YachtGame | null, category: YachtCategory) {
    const owner = before.turnId, card = (game: YachtGame | null) => game?.seats.find(seat => seat.player.id === owner)?.card;
    const now = card(after), then = card(before);
    if (!now || now[category] === undefined) return;
    play(now[category] ? "score" : "zero");
    if (!yachtTotals(then ?? {}).bonus && yachtTotals(now).bonus) play("bonus", .22);
  }
  const offset = useServerOffset(stamp);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick(n => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const visible = held && state?.game ? { ...state, game: { ...state.game, held } } : state;
  return { state: visible, busy, act, now: Date.now() + offset, error: readError || error, refresh: () => { setError(""); void refresh(); } };
}

export function Yacht(props: YachtProps) {
  const sound = useYachtSound(props.single);
  const { state, busy, act, now, error, refresh } = useYacht(props, sound.play);
  const [showLeaders, setShowLeaders] = useState(false);
  return <section className="yacht-page" onClickCapture={sound.activate}
    onKeyDownCapture={event => { if (event.key !== "Tab" && !event.repeat) sound.activate(); }}>
    <Toolbar title={props.single ? "야추다이스 싱글" : "야추다이스"} onBack={props.onBack} right={<div className="yacht-tools">
      <div role="group" aria-label="소리 설정">
        {(["music", "effects"] as const).map(channel => {
          const on = sound[channel];
          const label = (channel === "music" ? "배경음악" : "효과음") + (on ? " 끄기" : " 켜기");
          return <button key={channel} className="icon-button" data-on={on} aria-label={label} title={label}
            onClick={() => sound.toggle(channel)}>
            {channel === "music" ? <MusicIcon muted={!on} /> : <SoundIcon muted={!on} />}
          </button>;
        })}
      </div>
      <Gold value={props.user.gold} />
    </div>} />
    <div className="yacht-body">
      {error && <div className="card yacht-error" role="alert">{error}<button className="text-button" onClick={refresh}>새로고침</button></div>}
      {state ? <Board key={state.game?.id ?? "idle"} state={state} user={props.user} busy={busy} act={act} now={now} play={sound.play}
          openLeaders={() => { setShowLeaders(true); refresh(); }} closed={!props.demo && playClosed(now)} />
        : !error && <p className="card yacht-note" role="status">주사위를 준비하고 있어요…</p>}
    </div>
    {state?.single && showLeaders && <Leaderboard leaders={state.single.leaders ?? []} me={props.user.id}
      error={error} onClose={() => setShowLeaders(false)} />}
  </section>;
}

function Leaderboard({ leaders, me, error, onClose }: {
  leaders: YachtLeader[]; me: string; error: string; onClose: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const name = useDisplayNameLookup();
  useEffect(() => openSheet(sheet.current!), []);
  return <dialog ref={sheet} className="kuji-modal" aria-label="야추다이스 싱글 리더보드"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kuji-sheet yacht-leaders">
      <h2><CategoryIcon index={11} />리더보드</h2>
      <p>각자 완주한 판 중 역대 최고점으로 겨뤄요.<br />동점은 공동 순위예요.</p>
      {error && <p role="alert">최신 순위를 불러오지 못했어요.</p>}
      {!leaders.length ? <strong>첫 기록에 도전해 보세요!</strong> : <ol>
        {leaders.map(({ player, rank, best }) => <li key={player.id} data-rank={rank} className={player.id === me ? "is-me" : ""}>
          <b>{rank}위</b>
          <Avatar username={player.username} userId={player.id} photoVersion={player.photoVersion} nameFormat="plain" size={34} />
          {personLine(name(player.username, player.displayName), player.id === me ? " (나)" : "")}
          <strong>{best}점</strong>
        </li>)}
      </ol>}
      <button className="primary-button" onClick={onClose}>닫기</button>
    </div>
  </dialog>;
}

function RestartSheet({ filled, onClose, onConfirm }: { filled: number; onClose: () => void; onConfirm: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => openSheet(sheet.current!), []);
  return <dialog ref={sheet} className="kuji-modal" aria-label="처음부터 다시 하기"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="kuji-sheet yacht-restart-sheet">
      <h2>처음부터 다시 할까요?</h2>
      <p>{filled ? `이번 판에 적은 ${filled}칸이 모두 지워지고` : "이번 판을 접고"} 새 주사위를 굴려요.<br />최고 기록은 그대로예요.</p>
      <div className="yacht-confirm">
        <button className="secondary-button" onClick={onClose}>계속하기</button>
        <button className="primary-button" onClick={onConfirm}>다시 하기</button>
      </div>
    </div>
  </dialog>;
}

function Board({ state, user, busy, act, now, closed, openLeaders, play }: {
  openLeaders: () => void; play: YachtPlay;
  state: YachtState; user: User; busy?: YachtInput["action"]; act: (move: Action) => void; now: number; closed: boolean;
}) {
  const name = useDisplayNameLookup();
  const { game, players, enabled, single } = state;
  const rewarded = single?.rewardDate === kstDateOf(now);
  const myRank = single?.leaders?.find(entry => entry.player.id === user.id)?.rank;
  const rolling = busy === "roll" || (!!single && (busy === "start" || busy === "restart"));
  const seats: YachtSeat[] = game?.seats ?? players.map(player => ({ player, card: {} }));
  const over = game?.status === "ended";
  const admin = user.role === "admin";
  const seated = seats.some(seat => seat.player.id === user.id);
  const playing = game?.status === "playing";
  const owner = game?.turnId;
  const mine = playing && game.controllerId === user.id;
  const [restarting, setRestarting] = useState(false);
  const canRestart = !!single && !admin && enabled && !closed && playing;
  const proxy = playing && owner !== game.controllerId;
  const remaining = playing ? game.lastActionAt + rules.skipAfterMs - now : 0;
  const canTake = !single && enabled && playing && !mine && !admin && seated && remaining <= 0;
  const [inspecting, inspect] = useState<string>();
  const [picked, pick] = useState<{ category: YachtCategory; version: number }>();
  const selected = picked?.version === state.version ? picked.category : undefined;
  const results = over && !single ? yachtResults(game) : [];
  const focus = owner ?? (over ? results[0]?.userId : user.id);
  const viewed = seats.find(seat => seat.player.id === (inspecting ?? focus)) ?? seats[0];
  const watching = viewed?.player.id !== owner;
  const who = (id: string) => {
    const person = seats.find(seat => seat.player.id === id)?.player;
    return id === user.id ? "나" : person ? honorific(name(person.username, person.displayName)) : "친구";
  };
  const dice = game?.dice ?? [];
  const left = rules.rolls - (game?.rolls ?? 0);
  const locked = game?.held.every(Boolean);
  const canAct = enabled && mine && !closed && !watching;
  const last = game?.lastScore;
  const canStart = !admin && (single || players.length >= rules.minPlayers) && players.some(p => p.id === user.id);
  useEffect(() => { inspect(undefined); }, [owner, game?.controllerId]);
  const tray = useRef<HTMLDivElement>(null);
  const jackpot = yachtScore("yacht", dice) > 0;
  useEffect(() => { if (jackpot || over) confetti(tray.current); }, [jackpot, over]);
  // Opening the screen on a finished game stays quiet: sound starts on a tap.
  useEffect(() => { if (jackpot && !over) play("yacht"); }, [jackpot, over, play]);
  useEffect(() => { if (over) play("end"); }, [over, play]);

  function status() {
    if (!enabled && !over) return "잠시 쉬어요";
    if (single) {
      if (over) return "최종 점수";
      if (!game) return "혼자 도전하기";
      return jackpot ? "야추!" : "내 주사위";
    }
    if (!game) return "첫 야추는 누구 손에?";
    if (over) return "최종 순위";
    if (proxy) return mine ? personLine(who(owner!), " 대신 플레이 중") : personLine(who(game.controllerId!), "이 대신 플레이 중");
    return mine ? "내 차례예요!" : personLine(who(owner!), " 차례예요");
  }
  function hint() {
    if (!enabled) return playing ? "주사위와 족보는 그대로예요" : "운영자가 게임을 다시 열면 시작할 수 있어요";
    if (rolling) return "데굴데굴…";
    if (!game) return "주사위 5개를 굴려 족보 12칸을 채워요";
    if (!mine) {
      if (!canTake) return "이름을 누르면 각자의 족보를 볼 수 있어요";
      if (owner === user.id) return "10분이 지났어요. 다시 내 차례를 이어갈 수 있어요";
      return left ? "10분이 지났어요. 대신 굴리고 기록할 수 있어요!" : "10분이 지났어요. 대신 족보에 기록할 수 있어요!";
    }
    if (watching) return "다른 사람의 족보를 보고 있어요";
    if (selected) {
      const question = ` 족보에 ${categories[selected][0]} ${yachtScore(selected, dice)}점을 기록할까요?`;
      return proxy ? personLine(who(owner!), "의" + question) : "내" + question;
    }
    if (jackpot) return "야추! 다섯 개가 전부 같아요!";
    if (!single && remaining < 60_000) return remaining > 0 ? `${clock(remaining)} 뒤 다른 사람이 대신할 수 있어요` : "지금은 다른 참가자도 차례를 가져갈 수 있어요";
    if (!dice.length) return proxy ? personLine(who(owner!), "의 족보에 점수가 기록돼요") : "주사위를 굴려 이번 차례를 시작하세요";
    if (!left || locked) return "점수를 기록할 족보 한 칸을 골라 주세요";
    return "남길 주사위를 누르거나 족보를 골라요";
  }
  function controls() {
    if (single && admin) return <p className="yacht-note card">플레이어만 혼자 도전할 수 있어요.</p>;
    if (!enabled) return <p className="yacht-note card" role="status">{playing
      ? single ? "다시 열리면 여기서 이어서 할 수 있어요." : "다시 열리면 이 차례부터 이어가고, 10분을 새로 세요."
      : over ? "잠시 쉬어요. 다시 열리면 새 판을 시작할 수 있어요." : "지금은 족보와 게임 방법을 볼 수 있어요."}</p>;
    if (admin) return <p className="yacht-note card">운영자는 관전만 할 수 있어요.</p>;
    if (closed) return <p className="yacht-note card">{PLAY_RULES.closedMessage}</p>;
    if (!playing) return canStart ? <button className="primary-button" disabled={!!busy} onClick={() => act({ action: "start" })}>
      {over ? "새 판 시작하기" : "게임 시작하기"}</button> : <p className="yacht-note card">두 명 이상 모이면 시작할 수 있어요.</p>;
    if (!seated) return <p className="yacht-note card">다음 판부터 참여할 수 있어요.</p>;
    if (canTake) return <button className="primary-button" disabled={!!busy} onClick={() => act({ action: "takeover" })}
      aria-label={owner === user.id ? "내 차례 이어서 하기" : `${who(owner!)} 대신 플레이`}>
      {owner === user.id ? "내 차례 이어서 하기" : personLine(who(owner!), " 대신 플레이")}</button>;
    if (!mine) return <p className="yacht-wait card"><b>{personLine(who(game.controllerId!), proxy ? " 플레이 중" : " 차례")}</b>
      <span><strong>{clock(remaining)}</strong> 뒤 {owner === user.id ? "이어서 하기" : "대신 플레이 가능"}</span></p>;
    if (watching) return <button className="secondary-button" onClick={() => inspect(undefined)}>{owner === user.id ? "내 족보로 돌아가기" : personLine(who(owner!), " 족보로 돌아가기")}</button>;
    if (selected) return <div className="yacht-confirm">
      <button className="secondary-button" disabled={!!busy} onClick={() => pick(undefined)}>취소</button>
      <button className="primary-button" disabled={!!busy} onClick={() => act({ action: "score", category: selected })}>
        {categories[selected][0]} {yachtScore(selected, dice)}점 기록</button>
    </div>;
    return <button className="primary-button yacht-roll" disabled={!!busy || !left || locked} onClick={() => act({ action: "roll" })}>
      {!left || locked ? "족보를 선택해 주세요" : <>
        <DieIcon face={5} />{busy === "roll" ? "굴리는 중…" : dice.length ? "다시 굴리기" : "주사위 굴리기"}<span>{left}회 남음</span>
      </>}
    </button>;
  }
  return <>
    {single && !admin && <div className="yacht-single-stats card">
      <span><CategoryIcon index={11} />최고 기록 <b>{single.best === null ? "—" : `${single.best}점`}</b></span>
      <span aria-live="polite"><Coin size={18} />{rewarded ? `오늘 ${rules.singleGold}G 받음` : `오늘 첫 굴림 +${rules.singleGold}G`}</span>
    </div>}
    {!single && seats.length > 0 && <div className="yacht-players card" role="group" aria-label="참가자 족보 보기">
      {seats.map(({ player, card }) => <PlayerTab key={player.id} player={player} total={yachtTotals(card).total}
        selected={player.id === viewed?.player.id} turn={owner === player.id} me={user.id === player.id}
        onClick={() => { inspect(player.id); pick(undefined); }} />)}
    </div>}
    <div ref={tray} className="yacht-tray">
      <div className="yacht-tray-head">
        <h2 role="status">{status()}</h2>
        {single && <button className="yacht-leaders-button" aria-haspopup="dialog" disabled={!!busy} onClick={openLeaders}>
          리더보드 <span aria-hidden="true">›</span>
        </button>}
        <span>{playing ? <><b>{game.round}</b> / {YACHT_CATEGORIES.length} 라운드</> : over ? "게임 종료" : "12라운드"}</span>
      </div>
      {over && single ? <div className="yacht-single-result">
        <strong>{yachtTotals(game.seats[0]!.card).total}점</strong>
        <p className="yacht-hint">{myRank ? `내 최고 기록 ${single.best}점 · 현재 ${myRank}위` : "12칸을 모두 채웠어요!"}</p>
      </div> : over ? <ol className="yacht-results">{results.map(row => <li key={row.userId}>
        <b>{row.rank}등</b><strong>{personLine(who(row.userId), "")}</strong><span>{row.total}점</span><small>랭킹 +{row.points}점</small>
      </li>)}</ol> : <>
        <Dice game={game} rolling={rolling} canHold={canAct && (!busy || busy === "hold") && !!left && !!dice.length}
          hold={index => { pick(undefined); act({ action: "hold", index }); }} />
        <p className="yacht-hint" aria-live="polite">{hint()}</p>
      </>}
    </div>
    <Scorecard playerName={!viewed || viewed.player.id === user.id ? undefined : who(viewed.player.id)}
      card={viewed?.card ?? {}} playedBy={viewed?.playedBy} who={id => id === user.id ? "내가 기록" : who(id) + "이 기록"}
      dice={watching ? [] : dice} selected={selected} canPick={canAct && !busy && !!dice.length}
      choose={category => pick(category === selected ? undefined : { category, version: state.version })} />
    {controls()}
    {canRestart && <button className="text-button yacht-restart" aria-haspopup="dialog" disabled={!!busy}
      onClick={() => { pick(undefined); setRestarting(true); }}>처음부터 다시 하기</button>}
    {restarting && <RestartSheet filled={Object.keys(game?.seats[0]?.card ?? {}).length} onClose={() => setRestarting(false)}
      onConfirm={() => { setRestarting(false); act({ action: "restart" }); }} />}
    {last && <p className="yacht-last"><b>직전 기록</b><span>
      {last.by !== last.for ? `${last.by === user.id ? "내가" : who(last.by) + "이"} ${who(last.for)} 대신` : who(last.for)}
      {" · "}{categories[last.category][0]} {last.score}점</span></p>}
    <Rules single={!!single} />
  </>;
}

function PlayerTab({ player, selected, total, me, turn, onClick }: {
  player: CatchmindPlayer; selected: boolean; total: number; me: boolean; turn: boolean; onClick: () => void;
}) {
  const name = useDisplayNameLookup()(player.username, player.displayName);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = button.current, strip = node?.parentElement;
    if (!selected || !node || !strip || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollLeft = node.offsetLeft - (strip.clientWidth - node.offsetWidth) / 2;
  }, [selected]);
  return <button ref={button} aria-pressed={selected} className={turn ? "is-turn" : ""} onClick={onClick}
    aria-label={`${name}${me ? " (나)" : ""} ${total}점${turn ? " 차례" : ""} 족보 보기`}>
    <Avatar username={player.username} userId={player.id} photoVersion={player.photoVersion} size={36} nameFormat="plain" />
    <span><small>{me ? "나" : personLine(name, "")}</small><strong>{total}<span>점</span></strong></span>
  </button>;
}

const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
function DieIcon({ face }: { face: number }) {
  return <svg aria-hidden="true" viewBox="0 0 36 36" fill="currentColor">
    {pips[face]!.map(pip => <circle key={pip} cx={8 + (pip % 3) * 10} cy={8 + Math.floor(pip / 3) * 10}
      r={face === 1 ? 5 : 3.35} />)}
  </svg>;
}

function Dice({ game, rolling, canHold, hold }: {
  game: YachtGame | null; rolling: boolean; canHold: boolean; hold: (index: number) => void;
}) {
  const empty = !game?.dice.length;
  return <div className={`yacht-dice${empty ? " is-empty" : ""}${rolling ? " is-rolling" : ""}`} role="group" aria-label="주사위">
    {(empty ? [3, 5, 1, 6, 4] : game.dice).map((face, index) => {
      const held = !!game?.held[index];
      return <button key={index} className="yacht-die" aria-pressed={held} disabled={!canHold} onClick={() => hold(index)}
        aria-label={empty ? `${index + 1}번 주사위 대기 중` : `${index + 1}번 주사위 ${face}눈${canHold ? held ? " 고정 풀기" : " 고정" : held ? " 고정됨" : ""}`}>
        <span className="yacht-face"><DieIcon face={face} /></span>
        {held && <span className="yacht-lock" aria-hidden="true"><svg viewBox="0 0 18 18" fill="none">
          <path d="M5.5 8V5a3.5 3.5 0 0 1 7 0v3" stroke="currentColor" strokeWidth="2.3"/>
          <rect x="2.5" y="7" width="13" height="10" rx="3" fill="currentColor" />
        </svg></span>}
      </button>;
    })}
  </div>;
}

function CategoryIcon({ index }: { index: number }) {
  if (index < 6) return <span className="yacht-mini-die"><DieIcon face={index + 1} /></span>;
  const category = YACHT_CATEGORIES[index];
  const large = category === "largeStraight";
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="yacht-category-icon">
    {category === "choice" ? <path fill="#FBC34C" stroke="#FBC34C" strokeWidth="3" strokeLinejoin="round"
      d="m12 2 3 6 7 1-5 5 1 7-6-3.3L6 21l1-7-5-5 7-1z" />
      : category === "fourKind" ? <g fill="#F58B94">
        {[2, 13].map(x => [2, 13].map(y => <rect key={x + "-" + y} x={x} y={y} width="9" height="9" rx="3" />))}
      </g> : category === "fullHouse" ? <>
        <rect x="3.5" y="8" width="17" height="14" rx="3.5" fill="#FFB878" />
        <path d="M2.5 11 12 3l9.5 8" fill="#F47C66" stroke="#F47C66" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
        <path fill="#FFF8E7" d="M9 22v-5a3 3 0 1 1 6 0v5z" />
      </> : category === "yacht" ? <>
        <path d="m2 6 5.5 5L12 3l4.5 8L22 6l-2.5 13H4.5z" fill="#FFD352" stroke="#FFC33D" strokeWidth="2.5" strokeLinejoin="round"/>
        <path d="M5 20h14" stroke="#F7A530" strokeWidth="3" strokeLinecap="round"/>
        <circle cx="12" cy="13" r="2.4" fill="#F47C66"/>
      </> : <g fill={large ? "#77B9F5" : "#64C9AB"}>
        {Array.from({ length: large ? 4 : 3 }, (_, i) => <rect key={i} x={2 + i * (large ? 5.4 : 7.2)}
          y={15 - i * (large ? 4.3 : 5.5)} width={large ? 4 : 5.5} height={7 + i * (large ? 4.3 : 5.5)} rx="2" />)}
      </g>}
  </svg>;
}

function Scorecard({ playerName, card, playedBy, who, dice, selected, canPick, choose }: {
  playedBy?: YachtSeat["playedBy"]; who: (id: string) => string;
  playerName?: string; card: YachtCard; dice: number[]; selected?: YachtCategory; canPick: boolean; choose: (category: YachtCategory) => void;
}) {
  const { upper, bonus, total } = yachtTotals(card);
  return <section className="yacht-card card" aria-label={playerName ? `${playerName}의 족보` : "내 족보"}>
    <div className="yacht-card-head">
      <h2>{playerName ? personLine(playerName, "의 족보") : "내 족보"}</h2>
      {dice.length > 0 && <small><i />예상 점수</small>}
      <b>총 {total}점</b>
    </div>
    <div className="yacht-grid">
      {YACHT_CATEGORIES.map((category, i) => {
        const [title, description] = categories[category];
        const by = playedBy?.[category];
        const detail = by ? who(by) : description;
        const filled = card[category] !== undefined;
        const points = filled ? card[category] : dice.length ? yachtScore(category, dice) : undefined;
        const style = filled ? "is-filled" : points ? "is-possible" : "is-open";
        return <button key={category} className={`yacht-cell ${style}`} disabled={filled || !canPick} onClick={() => choose(category)}
          aria-pressed={selected === category} aria-label={`${title} ${detail} ${points === undefined ? "빈칸" : `${filled ? "기록" : "예상"} ${points}점`}`}>
          <CategoryIcon index={i} />
          <span className="yacht-cell-label"><strong>{title}</strong><small title={detail}>{detail}</small></span>
          <b>{points ?? "–"}</b>
        </button>;
      })}
    </div>
    <div className={`yacht-bonus${bonus ? " is-earned" : ""}`}>
      <span>숫자 합계</span><strong>{upper} <span>/ {rules.bonusThreshold}</span></strong>
      <span className="yacht-meter"><i style={{ width: `${Math.min(100, 100 * upper / rules.bonusThreshold)}%` }} /></span>
      <b>{bonus ? "획득" : "보너스"} +{rules.bonus}점</b>
    </div>
  </section>;
}

function Rules({ single }: { single: boolean }) {
  return <details className="card yacht-rules">
    <summary>게임 방법 &amp; 점수</summary>
    <ol>
      {single ? <li>게임을 시작하면 첫 주사위를 굴려요. 혼자서 12라운드 동안 족보를 채워요. 중간에 나가도 이어서 할 수 있어요.</li>
        : <li>한 명이 시작하면 활성 플레이어 모두가 참여해요. 시작한 사람부터 돌아가며 열두 번씩 플레이해요.</li>}
      <li>내 차례에는 주사위 다섯 개를 최대 세 번까지 굴려요. 남길 주사위는 눌러서 고정하고, 다시 누르면 풀려요.</li>
      <li>한 번이라도 굴렸다면 빈칸 한 곳을 골라 기록할 수 있어요. 조건에 맞지 않아도 0점으로 기록할 수 있고, 한 번 적은 칸은 바꿀 수 없어요.</li>
      <li>왼쪽 여섯 칸에는 해당하는 눈만 더해요. 이 합이 {rules.bonusThreshold}점 이상이면 보너스 {rules.bonus}점을 받아요.</li>
      <li>초이스는 모든 눈의 합이에요. 포카드와 풀하우스도 조건을 채우면 모든 눈을 더해요. 야추는 둘 다 인정돼요.</li>
      <li>스몰 스트레이트는 연속된 눈 네 개, 라지 스트레이트는 다섯 개예요. 순서는 상관없어요.</li>
      {single ? <li>매일 첫 굴림에만 {rules.singleGold}G를 받아요. 한국 시간 자정에 보상이 다시 열려요. 몇 판이든 도전할 수 있어요.</li> : <>
        <li>10분간 굴리기나 고정·해제, 기록이 없으면 다른 참가자가 남은 기회를 이어받아요. 대신 기록한 점수는 원래 차례인 사람에게 돌아가요.</li>
        <li>총점 순으로 {rules.rankScores.map((points, index) => `${index + 1}등 ${points}점`).join(" · ")}을 랭킹에 더해요. 동점은 공동 순위예요.</li>
      </>}
      {single && <li>12칸을 모두 채우면 내 최고점이 리더보드에 올라가요. 전체 랭킹 점수에는 반영되지 않아요.</li>}
    </ol>
  </details>;
}
