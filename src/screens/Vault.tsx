import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "../../shared/types";
import { isLastVault, vaultClosingTime, vaultReportCursor, vaultRulesOf, type VaultResponse, type VaultResult, type VaultSummary } from "../../shared/vault";
import { api, ApiFailure } from "../api";
import { useServerOffset } from "../clock";
import { InfoRow } from "../components/Page";
import { Coin, Toolbar } from "../components/UI";
import { useVaultSound } from "../vault/audio";
import { countdown, gold } from "../vault/format";
import { closePreview, createVaultPreview, enterPreview, reopenPreview, type VaultPreview } from "../vault/preview";
import { CoinBurst } from "../vault/CoinBurst";
import { VaultEntryForm } from "../vault/Entry";
import { VaultHistory, VaultRecord, VaultReport } from "../vault/Report";
import "../vault/vault.css";
import { GuideList } from "../components/Guide";

type Props = {
  user: User; reportId?: string; onBack: () => void; demo: boolean; preview: VaultPreview | null;
  onPreview: (game: VaultPreview) => void; onRefresh: () => void;
  onEnter: (roundId: string, amount: number) => Promise<VaultResponse>;
};
export function Vault(props: Props) {
  const { user, onBack, demo, preview } = props;
  const sound = useVaultSound();
  const [sample] = useState(() => demo ? preview ?? createVaultPreview(user) : null);
  const [live, setLive] = useState<VaultResponse | null>(null);
  const data = demo ? preview ?? sample : live;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [report, setReport] = useState<VaultResult | null>(null);
  const generation = useRef(0), writing = useRef(false);
  const latest = useRef({ data, props });
  latest.current = { data, props };
  const offset = useServerOffset(demo ? undefined : data?.serverTime);
  const open = data?.summary.open;
  const [now, setNow] = useState(Date.now());
  const remaining = open ? Math.max(0, Math.ceil((Date.parse(open.closesAt) - now - offset) / 1000)) : 0;
  const admin = user.role === "admin";

  const load = useCallback(async (before?: string) => {
    if (demo || writing.current) return;
    const request = ++generation.current;
    setLoadingMore(!!before);
    try {
      const next = await api.vault(user.id, before);
      if (request !== generation.current) return;
      const { data: old, props } = latest.current;
      if (next.viewerId !== user.id) {
        props.onRefresh();
        throw new Error("계정이 바뀌었어요. 다시 접속해 주세요.");
      }
      // A new round may have settled as the user requested an older page.
      // Always fetch that case before adding pages from the new timeline.
      if (before && old?.summary.lastId !== next.summary.lastId) return void load();
      const keepOlder = old && old.summary.lastId === next.summary.lastId && !before && old.history.length > next.history.length;
      if (before && old) next.history = [...old.history, ...next.history];
      else if (keepOlder) { next.history = old.history; next.nextBefore = old.nextBefore; }
      setLive(next);
      setNow(Date.now());
      setError("");
      const previous = old?.summary.open;
      if (previous && next.summary.open?.id !== previous.id) {
        const closed = next.history.find(result => result.id === previous.id);
        if (closed && old.summary.mine !== null) setReport(current => current ?? closed);
      }
      if (next.gold !== props.user.gold || (old && (old.summary.open?.id !== next.summary.open?.id ||
          old.summary.lastId !== next.summary.lastId || old.summary.mine !== next.summary.mine))) props.onRefresh();
    } catch (err) {
      if (request === generation.current) {
        if (err instanceof ApiFailure && (err.code === "ACCOUNT_CHANGED" || err.status === 401)) latest.current.props.onRefresh();
        setError(err instanceof Error ? err.message : "금고를 확인하지 못했어요.");
      }
    } finally { if (request === generation.current) setLoadingMore(false); }
  }, [demo, user.id]);

  useEffect(() => {
    if (demo) return;
    const visible = () => { if (!document.hidden) void load(); };
    void load();
    window.addEventListener("online", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      generation.current++;
      window.removeEventListener("online", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load, demo]);

  // A bell entry may refer to an older page. Ask for the page immediately
  // before the following round, without loading all the intervening cases.
  const openedLink = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = props.reportId;
    if (!id) { openedLink.current = undefined; return; }
    if (demo || !data || openedLink.current === id) return;
    const found = data.history.find(item => item.id === id);
    if (found) { openedLink.current = id; setReport(found); return; }
    const day = Date.parse(id.slice(0, 10));
    if (!Number.isFinite(day)) return;
    const before = vaultReportCursor(id);
    let cancelled = false;
    void api.vault(user.id, before).then(page => {
      if (cancelled) return;
      openedLink.current = id;
      const result = page.history.find(item => item.id === id);
      if (result) setReport(result);
      else setError("아직 공개된 사건이 아니에요.");
    }).catch(() => { if (!cancelled) setError("지난 사건을 불러오지 못했어요."); });
    return () => { cancelled = true; };
  }, [props.reportId, demo, data, user.id]);

  // During a round no one else's action changes the view. Tick locally and
  // request the next state at the boundary, not on every countdown tick.
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open]);
  const finishDemo = useCallback(() => {
    const { data: game, props } = latest.current;
    if (!props.demo || !game?.summary.open) return;
    const next = closePreview(props.preview ?? sample!, props.user);
    props.onPreview(next);
    setReport(next.history[0]);
  }, [sample]);
  useEffect(() => {
    if (!data) return;
    const current = Date.now() + offset;
    const wait = open ? Date.parse(open.closesAt) - current : 3_600_000 - current % 3_600_000;
    if (demo && !open) return;
    const timer = window.setTimeout(() => {
      if (demo) finishDemo();
      else if (!document.hidden) void load();
    }, Math.max(0, wait) + 150);
    return () => clearTimeout(timer);
  }, [open, offset, load, demo, data, finishDemo]);

  async function enter(amount: number) {
    if (!open || writing.current || !remaining) return;
    writing.current = true;
    generation.current++;
    setLoadingMore(false);
    setBusy(true);
    setError("");
    try {
      if (demo) props.onPreview(enterPreview(preview ?? sample!, user, amount));
      else {
        const next = await props.onEnter(open.id, amount);
        if (next.viewerId !== user.id) throw new Error("계정이 바뀌었어요.");
        setLive(next);
      }
      sound.play(amount > open.total ? "busted" : amount === 0 ? "sniff" : "seal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "선택을 확인하지 못했어요.");
      // A response could have been lost after the server sealed the choice.
      writing.current = false;
      if (!demo && (!(err instanceof ApiFailure) || err.status === 0 || err.status === 409 || err.status >= 500)) void load();
    } finally {
      writing.current = false;
      setBusy(false);
      setNow(Date.now());
    }
  }

  return <section className="page vault-page" data-tone="yellow">
    <Toolbar title="금고 털기" onBack={onBack} gold={user.gold} />
    <div className="page-body vault-body">
      {error && <div className="card tab-card vault-error" role="alert"><p>{error}</p>
        <button className="small-button" onClick={() => { setError(""); void load(); }}>다시 확인</button></div>}
      {data ? <>
        <VaultStage summary={data.summary} seconds={remaining} admin={admin}
          last={data.history[0]} onSelect={setReport} />
        {open && !admin && remaining > 0 && data.summary.mine === null &&
          <VaultEntryForm key={open.id} round={open} balance={user.gold} busy={busy} play={sound.play} onEnter={amount => void enter(amount)} />}
        {demo && <button className="text-button vault-demo" disabled={busy} onClick={() => {
          if (open) finishDemo();
          else { props.onPreview(reopenPreview(preview ?? sample!)); setNow(Date.now()); }
        }}>미리보기 · {open ? "지금 마감하기" : "다음 금고 열기"}</button>}
        <VaultHistory history={data.history} onSelect={setReport}
          onMore={data.nextBefore ? () => void load(data.nextBefore!) : undefined} loading={loadingMore || busy} />
      </> : !error && <p className="page-note" role="status">금고를 살펴보는 중…</p>}
      <section className="card setting-list vault-settings">
        {data && <>
          <InfoRow label="내 기록" value={data.stats.played ? `${data.stats.played}번 참여` : "아직 없어요"}><VaultRecord stats={data.stats} /></InfoRow>
          <InfoRow label="게임 방법과 보상"><GuideList id="vault" given={{ vault: data.hours, rounds: data.summary.roundsToday }} /></InfoRow>
        </>}
        <InfoRow label="소리와 음악" value={sound.music && sound.effects ? "켜짐" : sound.music ? "음악만" : sound.effects ? "효과음만" : "꺼짐"}>
          <div className="vault-sounds">{([["music", "배경음악"], ["effects", "효과음"]] as const).map(([channel, label]) =>
            <button key={channel} type="button" role="switch" aria-checked={sound[channel]} onClick={() => sound.toggle(channel)}>{label}<i aria-hidden="true" /></button>)}</div>
        </InfoRow>
      </section>
      {report && <VaultReport key={report.id} result={report} viewer={user.id} play={sound.play}
        onClose={() => { sound.silence(); setReport(null); }} />}
    </div>
  </section>;
}

function VaultStage({ summary, seconds, admin, last, onSelect }: {
  summary: VaultSummary; seconds: number; admin: boolean; last?: VaultResult; onSelect: (result: VaultResult) => void;
}) {
  const { open, mine, completedToday, roundsToday } = summary;
  const closed = completedToday >= roundsToday;
  const full = !!open && isLastVault(open);
  const art = !open ? "closed" : full ? "gold" : "open";
  const caught = open && mine !== null && mine > open.total;
  return <section className={`card tab-card vault-stage is-${art}`} aria-label="예굼은행 금고">
    <div className="tab-card-head">
      <h2>{open ? mine === null ? "털이범 모집 중" : "내 선택은 비밀!" : closed ? "오늘 영업은 끝났어요" : "지금은 금고가 잠겨 있어요"}</h2>
      {open ? <b className="tab-chip peach vault-time" role="timer">{seconds ? `${countdown(seconds)} 남음` : "정산 중"}</b>
        : <b className="tab-chip lavender">{roundsToday ? `오늘 ${completedToday} / ${roundsToday}회` : "오늘 마감"}</b>}
    </div>
    <div className="vault-scene" key={open?.id ?? art} aria-hidden="true">
      <img src={`/vault/${art}.webp`} alt="" fetchPriority="high" />
      {open && <><CoinBurst /><i className="vault-beacon" /><i className="vault-star" /><i className="vault-star" /><i className="vault-star" /></>}
    </div>
    {open ? <>
      <div className="vault-number"><Coin size={22} />{gold(open.total)}</div>
      {full && <p className="vault-last">{open.carries}번째 이월이에요. 이번에 남기면 사라져요!</p>}
      <p className="vault-breakdown">기본 {gold(open.base)} + {!full && !!open.carries && `${open.carries}번째 `}이월 {gold(open.carry)}</p>
      {admin ? <p className="vault-breakdown">운영자는 구경만 할 수 있어요.</p> : mine !== null ?
        <div className={`vault-sealed${caught ? " is-caught" : ""}`} role="status">
          <strong>{caught ? "현장에서 체포됐어요!" : mine === 0 ? "돈 냄새만 맡고 왔어요" : `${gold(mine)}로 참여했어요`}</strong>
          <p>{caught ? `${gold(mine)}를 골라 ${vaultRulesOf(open).fine ? `벌금 ${gold(vaultRulesOf(open).fine)}를 냈어요` : "빈손이 됐어요"}.` : `${vaultClosingTime(open.closesAt)}에 모두의 선택을 공개해요.`}</p>
        </div> : !seconds && <p className="vault-breakdown" role="status">가방을 열어 보고 있어요…</p>}
    </> : <>
      <p className="vault-breakdown">{closed ? "내일 다시 만나요." : "문이 열리면 예굼방 알림이 울려요."}
        {!!last?.carryOut && <><br />다음 금고에 {gold(last.carryOut)}가 넘어가요.</>}
        {!!last?.expired && <><br />{isLastVault(last) ? `이월 ${last.carries}번을 다 써서 ` : ""}남은 {gold(last.expired)}는 사라졌어요.</>}</p>
      {last && <button className="small-button vault-latest" onClick={() => onSelect(last)}>최근 사건 보고서 보기</button>}
    </>}
  </section>;
}
