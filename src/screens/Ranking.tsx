import { useServerOffset } from "../clock";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { plainName, Avatar, Chevron, PersonName, CharacterSprite, Segmented, segmentPanel, TabHeader, preloadSprites, useCharacter, useDisplayNameLookup } from "../components/UI";
import { HistoryRow } from "../components/HistoryRow";
import { api } from "../api";
import { formatRecent } from "../format";
import { previewRanking } from "../ranking-preview";
import { kstDateOf, rankingRange, RANKING_RULES, type RankingPeriod } from "../../shared/ranking-periods";
import { RANKING_REWARDS, multiplierLabel, rankingReward, type RewardPeriod } from "../../shared/ranking-rewards";
import type { RankingHistoryEntry, RankingResponse } from "../../shared/types";
import { kstParts } from "../sample";
import { anim, confetti, countStep, dropIn, reduced, tween } from "../motion";
import { placeOf, standingLine, standings, type RankedPlayer, type RankingPlayer } from "../ranking";
import { ExpandButton, useListMotion } from "./GameTiles";
import "../tabs.css";
import "./desktop-tabs.css";

function weekOfMonth(date = new Date()) {
  const t = kstParts(date);
  return `${t.month}월 ${Math.ceil(t.day / 7)}주차`;
}
function duration(minutes: number) {
  const safe = Math.max(0, minutes);
  const days = Math.floor(safe / 1440), hours = Math.floor((safe % 1440) / 60);
  return days ? `${days}일 ${hours}시간` : `${hours}시간 ${String(safe % 60).padStart(2, "0")}분`;
}
/** Minutes until the current KST day, week or month ends. */
function periodLeft(period: RankingPeriod, now: number) {
  const t = kstParts(new Date(now));
  const ofDay = t.hour * 60 + t.minute;
  if (period === "day") return duration(24 * 60 - ofDay);
  if (period === "week") return duration(7 * 24 * 60 - (t.weekday * 24 * 60 + ofDay));
  const days = new Date(Date.UTC(t.year, t.month, 0)).getUTCDate();
  return duration(days * 24 * 60 - ((t.day - 1) * 24 * 60 + ofDay));
}
const periodOptions = [
  { value: "day", label: "일간" }, { value: "week", label: "주간" }, { value: "month", label: "월간" },
] as const satisfies readonly { value: RankingPeriod; label: string }[];
const periodWords: Record<RankingPeriod, { place: string; now: string }> = {
  day: { place: "일간", now: "오늘" }, week: { place: "주간", now: "이번 주" }, month: { place: "월간", now: "이번 달" },
};
const chartTitle: Record<RankingPeriod, string> = { day: "게임별 점수", week: "요일별 점수", month: "주차별 점수" };
const PERIOD_KEY = "yegoom3:ranking-period";
function storedPeriod(): RankingPeriod {
  try {
    const value = localStorage.getItem(PERIOD_KEY);
    return value === "day" || value === "month" ? value : "week";
  } catch { return "week"; }
}
/** A score that counts up from 0 after `delay` ms. */
function CountFrom({ value, delay }: { value: number; delay: number }) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  useEffect(() => {
    let stop = () => {};
    const t = setTimeout(() => {
      stop = tween(0, value, 700, (v) => setShown(countStep(v, value)));
    }, reduced() ? 0 : delay);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [value, delay]);
  return <>{shown.toLocaleString("ko-KR")}</>;
}
/** Podium entrance: blocks rise 3rd → 2nd → 1st, characters drop onto them,
 * daily bars grow, then confetti for 1st place. */
function usePodiumEntrance(ref: { current: HTMLDivElement | null }) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const places = [...root.querySelectorAll<HTMLElement>(".podium-place")];
    const order = (el: HTMLElement) => 3 - Number(el.dataset.rank);
    places.forEach((place) => {
      const delay = order(place) * 160;
      anim(place.querySelector(".podium-block"), [{ scale: "1 0" }, { scale: "1 1" }], { dur: 520, ease: "spring", delay });
    });
    root.parentElement?.querySelectorAll(".daily-bars i").forEach((bar, i) =>
      anim(bar, [{ scale: "1 0" }, { scale: "1 1" }], { dur: 520, ease: "spring", delay: 400 + i * 50 }),
    );
    const first = places.find((p) => p.dataset.rank === "1");
    const t = setTimeout(() => confetti(first?.querySelector(".podium-block"), { spread: 170 }), reduced() ? 0 : 1300);
    return () => clearTimeout(t);
  }, [ref]);
}

/** Keep the sprite on its first frame until the existing entrance has landed. */
function PodiumCharacter({ username, rank }: { username: string; rank: number }) {
  const key = useCharacter(username);
  const character = useRef<HTMLSpanElement>(null);
  const [landed, setLanded] = useState(reduced);
  useEffect(() => { void preloadSprites(key, ["idle", "happy"]); }, [key]);
  useEffect(() => {
    let active = true;
    setLanded(reduced());
    const entrance = dropIn(character.current, { delay: (3 - rank) * 160 + 240 });
    if (entrance) {
      void entrance.finished.then(() => { if (active) setLanded(true); }, () => {});
    } else setLanded(true);
    return () => { active = false; entrance?.cancel(); };
  }, [rank]);
  return (
    <span ref={character} className={`podium-character${landed ? " landed" : ""}`}>
      <CharacterSprite username={username} state={rank === 1 ? "happy" : "idle"} />
    </span>
  );
}

/** Load one period's ranking; the serverless preview computes the same shape locally. */
function useRankingData(period: RankingPeriod, demo: boolean, viewerId: string, day: string) {
  // Buckets and history are personal. Drop them on logout and at midnight KST,
  // while still reusing a recent result when switching between periods.
  const cache = useMemo(() => new Map<RankingPeriod, { at: number; data: RankingResponse }>(), [demo, viewerId, day]);
  const displayNameOf = useDisplayNameLookup();
  const [loaded, setLoaded] = useState<{ scope: typeof cache; data: RankingResponse } | null>(null);
  const data = loaded?.scope === cache && loaded.data.period === period ? loaded.data : null;
  const [error, setError] = useState("");
  const [moreLoading, setMoreLoading] = useState(false);
  const generation = useRef(0);
  // Only the preview reads names, and the lookup changes with every balance
  // refresh: as a dependency it refetched the ranking and collapsed 더 보기.
  const nameOf = useRef(displayNameOf); nameOf.current = displayNameOf;
  useEffect(() => {
    const current = ++generation.current;
    const cached = cache.get(period);
    setError("");
    setMoreLoading(false);
    if (demo) {
      setLoaded({ scope: cache, data: previewRanking(period, viewerId, username => nameOf.current(username)) });
    } else if (cached && Date.now() - cached.at < RANKING_RULES.clientCacheMs) {
      setLoaded({ scope: cache, data: cached.data });
    } else {
      setLoaded(null);
      api.ranking(period, viewerId).then(next => {
        if (current !== generation.current) return;
        cache.set(period, { at: Date.now(), data: next });
        setLoaded({ scope: cache, data: next });
      }, (cause: unknown) => {
        if (current === generation.current) setError(cause instanceof Error ? cause.message : "랭킹을 불러오지 못했어요.");
      });
    }
    return () => { generation.current++; };
  }, [period, demo, viewerId, cache]);
  const loadMore = useCallback(async () => {
    if (!data?.nextBefore || moreLoading) return;
    const current = generation.current;
    setMoreLoading(true);
    try {
      const cursor = data.nextBefore.split("|");
      const next = demo
        ? previewRanking(period, viewerId, username => displayNameOf(username), { createdAt: cursor[0]!, id: cursor.slice(1).join("|") })
        : await api.rankingHistory(period, data.nextBefore, viewerId);
      if (current !== generation.current) return;
      const merged = { ...data, history: [...data.history, ...next.history], nextBefore: next.nextBefore };
      if (!demo) cache.set(period, { at: cache.get(period)?.at ?? Date.now(), data: merged });
      setLoaded({ scope: cache, data: merged });
    } catch (cause) {
      if (current === generation.current) setError(cause instanceof Error ? cause.message : "기록을 더 불러오지 못했어요.");
    } finally { if (current === generation.current) setMoreLoading(false); }
  }, [cache, data, demo, period, viewerId, displayNameOf, moreLoading]);
  return { data, error, loadMore, moreLoading };
}

const RECORDS_SHOWN = 5;
/** The newest five, then the rest of what was loaded, then older pages. The game
 * comes first, so every row starts alike and the points line up; who and when follow. */
function ScoreHistory({ entries, nextBefore, loading, now, onMore }: {
  entries: RankingHistoryEntry[]; nextBefore: string | null; loading: boolean; now: number; onMore: () => void;
}) {
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const shown = open ? entries : entries.slice(0, RECORDS_SHOWN);
  useListMotion(list, `${shown.length}:${shown[0]?.id}`);
  return <section className="card tab-card record-card ranking-history" aria-label="점수 기록">
    <div className="tab-card-head"><h2>점수 기록</h2><span>모두</span></div>
    <div id="ranking-records" ref={list}>
      {shown.map(entry => <HistoryRow key={entry.id}
        leading={<Avatar userId={entry.userId} username={entry.username} size={40} nameFormat="plain" />}
        title={entry.label}
        detail={<span className="history-who"><span><PersonName username={entry.username} fallback={entry.displayName} honorific={false} /></span> <span>{formatRecent(entry.createdAt, now)}</span></span>}
        amount={entry.amount} unit="점" />)}
    </div>
    {!entries.length && <p className="history-empty">아직 이 기간에 얻은 점수가 없어요</p>}
    {entries.length > RECORDS_SHOWN && <div className="record-more">
      {open && nextBefore && <button type="button" className="home-expand ranking-more" disabled={loading} onClick={onMore}>{loading ? "불러오는 중…" : "더 보기"}</button>}
      <ExpandButton label={`${entries.length - RECORDS_SHOWN}개 더 펼치기`} open={open} controls="ranking-records" onClick={() => setOpen(!open)} />
    </div>}
  </section>;
}

function PlaceRow({ row, top, mine }: { row: RankedPlayer<RankingPlayer>; top?: number; mine?: boolean }) {
  const share = top && top > 0 ? Math.max(0, row.weeklyScore) / top : 0;
  return <div className="place-row" aria-current={mine || undefined}>
    <b style={{ color: placeOf(row.rank).ink }}>{row.rank}</b>
    <Avatar username={row.username} size={top === undefined ? 40 : 48} radius="50%" nameFormat="plain" />
    <strong><PersonName username={row.username} fallback={row.displayName} honorific={false} />{mine && <span className="pc-rank-label">나</span>}</strong>
    {top !== undefined && <span className="tab-bar-track" aria-hidden="true"><i style={{ width: `${share * 100}%`, background: placeOf(row.rank).bar }} /></span>}
    <span>{row.weeklyScore.toLocaleString("ko-KR")}점</span>
  </div>;
}

/** Every number comes from the shared reward rules, so the card cannot drift
 * from what the settlement job actually pays. */
const gold = (value: number) => `${value.toLocaleString("ko-KR")}G`;
const rateLine = (period: RewardPeriod) => { const { multipliers, others } = RANKING_REWARDS[period];
  return [...multipliers.map((value, index) => `${index + 1}위 ×${value}`), ...others.multiplier ? [`5위부터 ×${others.multiplier}`] : []].join(" · "); };
const floorLine = (period: RewardPeriod) => { const { minimums, others } = RANKING_REWARDS[period];
  return [...minimums.map((value, index) => `${index + 1}위 ${gold(value)}`), ...others.minimum ? [`5위부터 ${gold(others.minimum)}`] : []].join(" · "); };
/** What the operator asks for before a reward is paid. Nothing by default. */
const askLine = (period: RewardPeriod) => { const { minDays, minScore, minPlayers } = RANKING_REWARDS[period];
  return [minDays > 0 && `${minDays}일 이상 점수를 얻고`, minScore > 0 && `${minScore}점 이상 모으고`, minPlayers > 0 && `${minPlayers}명 이상 참여해야`].filter(Boolean).join(", ").replace(/고$/, "아야").replace("얻아야", "얻어야"); };

function RankingRewards({ period, mine }: { period: RankingPeriod; mine: { rank: number; score: number } | null }) {
  const reward = period !== "day" && mine ? rankingReward(period, mine.rank, mine.score) : 0;
  return <details className="card ranking-rules">
    <summary>점수와 보상 규칙<Chevron direction="right" size={16} width={3.2} /></summary>
    <ul>
      <li>주간 점수는 월요일부터 일요일(한국 시간)까지 모아 순위를 정하고, 다음 주에 0점부터 새로 시작해요. 골드 잔액은 그대로 남아요.</li>
      <li><strong>주간 보상은 그 주 점수 × 순위 배수({rateLine("week")})</strong>를 월요일 0시에 골드로 받아요. 점수가 적어도 {floorLine("week")}는 받아요.</li>
      <li><strong>월간 보상은 그 달 점수 × 순위 배수({rateLine("month")})</strong>를 매월 1일 0시에 받아요. 최소 {floorLine("month")}예요.</li>
      <li>모든 게임은 매일 밤 11시 50분에 마감해요. 그 뒤에 나온 결과는 볼 수 있지만 점수와 순위에는 들어가지 않아요.</li>
      {([["week", "주간"], ["month", "월간"]] as const).map(([name, label]) => askLine(name) && <li key={name}>{label} 보상은 {askLine(name)} 받을 수 있어요.</li>)}
      <li>점수가 같으면 공동 순위예요. 공동 1위 두 명은 {RANKING_REWARDS.week.tie === "all" ? <>둘 다 {multiplierLabel("week", 1)}를 받고</> : "1위와 2위 보상을 똑같이 나눠 받고"}, 그다음 사람은 3위가 돼요.</li>
      <li>골드는 출석·게임 참여·1등 보상과 상점·주식에서 오고 가며, 점수와 따로 쌓여요. 주식 수익은 골드만 늘려요.</li>
    </ul>
    {reward > 0 && <p className="ranking-rules-projection">지금 순위 그대로면 <strong>{gold(reward)}</strong>를 받아요.</p>}
  </details>;
}

export function Ranking({
  me,
  viewerId,
  gold,
  players,
  lastWeek,
  serverTime,
  demo = false,
  pcSide,
  go,
}: {
  pcSide?: ReactNode;
  go?: (path: string) => void;
  me: string;
  viewerId: string;
  gold: number;
  /** This week's bootstrap standings, shown until the weekly response arrives. */
  players: RankingPlayer[];
  lastWeek: { username: string; score: number }[] | null;
  serverTime?: string;
  demo?: boolean;
}) {
  const displayNameOf = useDisplayNameLookup();
  const [period, setPeriodState] = useState<RankingPeriod>(storedPeriod);
  const setPeriod = (next: RankingPeriod) => {
    setPeriodState(next);
    try { localStorage.setItem(PERIOD_KEY, next); } catch { /* The choice still applies for this visit. */ }
  };
  const [now, setNow] = useState(() => serverTime ? Date.parse(serverTime) : Date.now());
  const day = kstDateOf(new Date(now).toISOString());
  const ranking = useRankingData(period, demo, viewerId, day);
  const offset = useServerOffset(serverTime);
  useEffect(() => {
    setNow(Date.now() + offset);
    const timer = window.setInterval(() => setNow(Date.now() + offset), 30_000);
    const midnight = Date.parse(day + "T00:00:00+09:00") + 86_400_000;
    const rollover = window.setTimeout(() => setNow(Date.now() + offset), Math.max(0, midnight - Date.now() - offset));
    return () => { clearInterval(timer); clearTimeout(rollover); };
  }, [offset, day]);
  const loaded = ranking.data?.period === period ? ranking.data : null;
  const table = useMemo(() => standings(loaded
    ? loaded.standings.map(row => ({ id: row.userId, username: row.username, displayName: displayNameOf(row.username, row.displayName), weeklyScore: row.score, photoVersion: row.photoVersion }))
    : period === "week" ? players : []), [loaded, period, players, displayNameOf]);
  const lastWeekTable = useMemo(() => lastWeek ? standings(lastWeek.map(row => ({
    ...row, displayName: displayNameOf(row.username), weeklyScore: row.score,
  }))) : null, [lastWeek, displayNameOf]);
  // Second place on the left, first in the middle, third on the right.
  const podium = [table[1], table[0], table[2]].filter(Boolean);
  // A fourth player can share third place. Only skip the players on stage.
  const rest = table.slice(podium.length);
  const viewer = table.find(row => row.id === viewerId);
  const myStanding = viewer ? { rank: viewer.rank, score: viewer.weeklyScore } : null;
  const buckets = loaded?.buckets ?? [];
  const max = Math.max(...buckets.map(bucket => bucket.score), 1);
  const lastWeekDate = new Date(now - 7 * 86_400_000);
  const t = kstParts(new Date(now));
  const root = useRef<HTMLDivElement>(null);
  usePodiumEntrance(root);
  const standing = standingLine(table, viewerId, periodWords[period]);
  const subtitle = period === "day" ? `${t.month}월 ${t.day}일`
    : period === "week" ? weekOfMonth(new Date(now)) : `${t.month}월`;
  const winners = <div className="podium">
    {podium.map(player => {
      const rank = Math.min(player.rank, 3), { block, ink } = placeOf(player.rank);
      const name = <span className="podium-name"><PersonName username={player.username} fallback={player.displayName} honorific={false} /></span>;
      const mine = !!pcSide && player.id === viewerId;
      return <div key={player.username} className="podium-place" data-rank={rank} aria-current={mine || undefined}>
        <PodiumCharacter username={player.username} rank={rank} />
        {pcSide && <div className="pc-podium-name">{name}{mine && <span className="pc-rank-label">나</span>}</div>}
        <div className="podium-block" style={{ background: block }}>
          <span className="podium-rank" style={{ color: ink }}>{player.rank}위</span>
          {!pcSide && name}
          <strong><CountFrom value={player.weeklyScore} delay={(3 - rank) * 160 + 500} /></strong>
        </div>
      </div>;
    })}
    {!table.length && <p className="history-empty podium-empty">{loaded || ranking.error ? "아직 참여한 플레이어가 없어요" : "순위를 불러오는 중…"}</p>}
  </div>;
  const periods = <Segmented label="랭킹 기간" panelId="ranking-standings" options={periodOptions} value={period} onChange={setPeriod} />;
  const { start, end } = rankingRange(period, day);
  const shortDate = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;
  const remaining = <p className="ranking-week">{subtitle} · 종료까지 {periodLeft(period, now)}</p>;
  const standingsPanel = <div {...segmentPanel("ranking-standings", period)} tabIndex={0} className="segment-stack">
    {!pcSide && remaining}
    {winners}
    {rest.length > 0 && <section className={pcSide ? "ranking-table" : "card ranking-table"} aria-label="나머지 순위">
      {rest.map(row => <PlaceRow key={row.username} row={row} mine={!!pcSide && row.id === viewerId}
        top={pcSide ? table[0].weeklyScore : undefined} />)}
    </section>}
  </div>;
  return (
    <div className={pcSide ? "ranking pc-main-grid" : "ranking"} ref={root}>
      {!pcSide && <TabHeader title="랭킹" gold={gold} />}
      <div className="tab-body">
        {pcSide ? <section className="card pc-standings">
          <div className="pc-period">
            <h1>{periodWords[period].now} 랭킹</h1>
            {periods}
            <span className="pc-rank-label">{shortDate(start)}{start !== end && " ~ " + shortDate(end)}</span>
          </div>
          {standingsPanel}
        </section> : <>{periods}{standingsPanel}</>}
        {pcSide && remaining}
        {ranking.error && <p className="form-message error" role="alert">{ranking.error}</p>}
        {/* Held in place while another period loads, so nothing below it jumps. */}
        {!pcSide && !table.length && !loaded && !ranking.error && <section className="card tab-card standing-card" aria-hidden="true">
          <div className="tab-card-head"><strong>&nbsp;</strong></div><span className="tab-bar-track" />
        </section>}
        {!pcSide && standing && <section className="card tab-card standing-card" aria-label="내 순위">
          <div className="tab-card-head"><strong>{standing.text}</strong>{standing.place && <span className={`tab-chip ${placeOf(standing.rank).tone}`}>{standing.place}</span>}</div>
          <span className="tab-bar-track"><i style={{ width: `${standing.share * 100}%`, background: placeOf(standing.rank).bar }} /></span>
        </section>}
        <section className="card tab-card daily-card">
          <div className="tab-card-head"><h2>{chartTitle[period]}</h2><span>{plainName(me)}</span></div>
          {buckets.length ? <div className={`daily-bars${buckets.length > 7 ? " many" : ""}`} style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
            {buckets.map(bucket => <div key={bucket.key} className={bucket.current ? "today" : ""}>
              <span>{bucket.future || !bucket.score ? "" : bucket.score}</span>
              <i className={bucket.score && !bucket.future ? undefined : "none"} style={bucket.score && !bucket.future ? { height: Math.max(10, Math.round((bucket.score / max) * 60)) } : undefined} />
              <small>{period === "week" && bucket.current ? "오늘" : bucket.label}</small>
            </div>)}
          </div> : <p className="history-empty daily-empty">{loaded ? "아직 오늘 얻은 점수가 없어요" : "불러오는 중…"}</p>}
        </section>
        {loaded && <ScoreHistory key={period} entries={loaded.history} nextBefore={loaded.nextBefore} loading={ranking.moreLoading} now={now} onMore={() => void ranking.loadMore()} />}
        {lastWeekTable && <section className="card tab-card last-week">
          <div className="tab-card-head"><h2>지난주</h2><span>{weekOfMonth(lastWeekDate)}</span></div>
          {lastWeekTable.map(row => <PlaceRow key={row.username} row={row} />)}
        </section>}
        <RankingRewards period={period} mine={myStanding} />
      </div>
      {pcSide && <aside className="pc-rail">
        <section className="card pc-my-standing" aria-label="내 순위">
          <span className="pc-rank-label">{standing?.place?.replace(periodWords[period].place, periodWords[period].now) ?? periodWords[period].now}</span>
          <strong>{viewer ? viewer.weeklyScore.toLocaleString("ko-KR") + "점" : "–"}</strong>
          <p>{standing?.text ?? (loaded || ranking.error ? "현재 순위가 없어요." : "순위를 불러오는 중…")}</p>
          <button className="primary-button" onClick={() => go?.("/games")}>게임하러 가기</button>
        </section>
        {pcSide}
      </aside>}
    </div>
  );
}
