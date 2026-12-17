import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "../../shared/types";
import { VAULT_RULES } from "../../shared/balance";
import { vaultClosingTime, vaultReportCursor, type VaultResponse, type VaultResult, type VaultSummary } from "../../shared/vault";
import { api, ApiFailure } from "../api";
import { useServerOffset } from "../clock";
import { MusicIcon, SoundIcon } from "../components/SoundIcon";
import { Coin, Gold, Segmented, Toolbar } from "../components/UI";
import { useVaultSound } from "../vault/audio";
import { countdown, gold } from "../vault/format";
import { closePreview, createVaultPreview, enterPreview, reopenPreview, type VaultPreview } from "../vault/preview";
import { CoinBurst } from "../vault/CoinBurst";
import { VaultEntryForm } from "../vault/Entry";
import { VaultHistory, VaultRecord, VaultReport } from "../vault/Report";
import "../vault/vault.css";

type Props = {
  user: User; reportId?: string; onBack: () => void; demo: boolean; preview: VaultPreview | null;
  onPreview: (game: VaultPreview) => void; onRefresh: () => void;
  onEnter: (roundId: string, amount: number) => Promise<VaultResponse>;
};
const tabs = [{ value: "cases", label: "사건 기록" }, { value: "mine", label: "내 기록" }] as const;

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
  const [tab, setTab] = useState<"cases" | "mine">("cases");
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
    setTab("cases");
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

  return <section className="vault-page">
    <Toolbar title="금고 털기" onBack={onBack} right={<div className="vault-tools">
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
      <Gold value={user.gold} />
    </div>} />
    <div className="screen-body vault-body" onClickCapture={sound.activate}
      onKeyDownCapture={event => { if (event.key !== "Tab" && !event.repeat) sound.activate(); }}>
      {error && <div className="card vault-panel vault-error" role="alert">{error}
        <button className="text-button" onClick={() => { setError(""); void load(); }}>다시 확인</button></div>}
      {data ? <>
        <VaultStage summary={data.summary} seconds={remaining} admin={admin}
          last={data.history[0]} onSelect={setReport} />
        {open && !admin && remaining > 0 && data.summary.mine === null &&
          <VaultEntryForm key={open.id} round={open} balance={user.gold} busy={busy} play={sound.play} onEnter={amount => void enter(amount)} />}
        {demo && <button className="vault-demo" disabled={busy} onClick={() => {
          if (open) finishDemo();
          else { props.onPreview(reopenPreview(preview ?? sample!)); setNow(Date.now()); }
        }}>미리보기 · {open ? "지금 마감하기" : "다음 금고 열기"}</button>}
        <details className="card vault-help"><summary>게임 방법 &amp; 벌금</summary>
          <ol>
            <li>{data.summary.roundsToday ? <>오늘은 총 {data.summary.roundsToday}회 열려요. {data.hours.firstHour === data.hours.lastHour
              ? `${data.hours.firstHour}시 정각` : `${data.hours.firstHour}시부터 ${data.hours.lastHour}시 사이 정각`}에 시작해요.</>
              : "오늘은 더 열리는 금고가 없어요."} 한 번 열리면 {data.hours.durationMinutes}분 동안 참여할 수 있어요.</li>
            <li>기본 {gold(VAULT_RULES.minBase)}~{gold(VAULT_RULES.maxBase)}에 지난번에 남은 돈을 더해요. 남은 돈은 최대 {VAULT_RULES.maxCarries}번, {gold(VAULT_RULES.maxCarry)}까지 넘어가요.</li>
            <li>{VAULT_RULES.maxCarries}번째로 넘어온 금고는 황금 금고예요. 여기서도 남기면 그 돈은 사라져요.</li>
            <li>한 사람당 한 번, 1G 단위로 골라요. 냄새만 맡으면 0G예요. 확정한 뒤에는 바꿀 수 없어요.</li>
            <li>누가 얼마를 골랐는지는 마감까지 비밀! 합계가 금고 총액과 같거나 적으면 고른 만큼 받아요. 1G라도 넘으면 모두 빈손이에요.</li>
            <li>혼자서 금고 총액을 넘기면 즉시 체포돼요. 벌금 {gold(VAULT_RULES.fine)}를 내고 합계에서 빠져요. {gold(VAULT_RULES.fine)}가 없으면 총액까지만 고를 수 있어요.</li>
            <li>합계가 금고 총액을 넘으면 참여자 모두 정산 시 보유 골드의 {VAULT_RULES.failureFinePercent}%를 벌금으로 내요. 0G를 고른 사람과 체포 벌금을 이미 낸 사람도 포함돼요. 주식 평가액은 제외하고 벌금은 1G 미만을 버려요.</li>
            <li>자리를 비워도 마감과 함께 정산돼요. 참여하지 않아도 지난 사건에서 닉네임과 선택 금액을 볼 수 있어요.</li>
          </ol>
        </details>
        <Segmented options={tabs} value={tab} onChange={setTab} label="금고 기록" />
        {tab === "mine" ? <VaultRecord stats={data.stats} /> : <VaultHistory history={data.history} onSelect={setReport}
          onMore={data.nextBefore ? () => void load(data.nextBefore!) : undefined} loading={loadingMore || busy} />}
        {report && <VaultReport key={report.id} result={report} viewer={user.id} play={sound.play}
          onClose={() => { sound.silence(); setReport(null); }} />}
      </> : !error && <p className="card vault-panel vault-hint">금고를 살펴보는 중…</p>}
    </div>
  </section>;
}

function VaultStage({ summary, seconds, admin, last, onSelect }: {
  summary: VaultSummary; seconds: number; admin: boolean; last?: VaultResult; onSelect: (result: VaultResult) => void;
}) {
  const { open, mine, completedToday, roundsToday } = summary;
  const closed = completedToday >= roundsToday;
  const full = open?.carries === VAULT_RULES.maxCarries;
  const art = !open ? "closed" : full ? "gold" : "open";
  const caught = open && mine !== null && mine > open.total;
  return <section className={`card vault-stage is-${art}`} aria-label="예굼은행 금고">
    <div className="vault-line">
      <h2>{open ? mine === null ? "털이범 모집 중" : "내 선택은 비밀!" : "예굼은행 금고"}</h2>
      {open ? <span className="pill peach vault-time" role="timer">{seconds ? `${countdown(seconds)} 남음` : "정산 중"}</span>
        : <span className="pill lavender">{roundsToday ? `오늘 ${completedToday} / ${roundsToday}회` : "오늘 마감"}</span>}
    </div>
    <div className="vault-scene" key={open?.id ?? art} aria-hidden="true">
      <img src={`/vault/${art}.webp`} alt="" fetchPriority="high" />
      {open && <><CoinBurst /><i className="vault-beacon" /><i className="vault-star" /><i className="vault-star" /><i className="vault-star" /></>}
    </div>
    {open ? <>
      <div className="vault-number"><Coin size={28} />{gold(open.total)}</div>
      <div className="vault-breakdown"><span>기본 {gold(open.base)}</span><b>+</b><span>{full ? "마지막 이월" : open.carries ? `${open.carries}번째 이월` : "이월"} {gold(open.carry)}</span></div>
      {full && <p className="vault-hint vault-last">{VAULT_RULES.maxCarries}번째 이월이에요. 이번에 남기면 사라져요!</p>}
      {admin ? <p className="vault-hint">운영자는 구경만 할 수 있어요.</p> : mine !== null ?
        <div className={`vault-sealed${caught ? " is-caught" : ""}`} role="status">
          <strong>{caught ? "현장에서 체포됐어요!" : mine === 0 ? "돈 냄새만 맡고 왔어요" : `${gold(mine)}로 참여했어요`}</strong>
          <p>{caught ? `${gold(mine)}를 골라 벌금 ${gold(VAULT_RULES.fine)}를 냈어요.` : `${vaultClosingTime(open.closesAt)}에 모두의 선택을 공개해요.`}</p>
        </div> : !seconds && <p className="vault-hint">가방을 열어 보고 있어요…</p>}
    </> : <>
      <h3>{closed ? "오늘 영업은 끝났어요" : "지금은 금고가 잠겨 있어요"}</h3>
      <p className="vault-hint">{closed ? "내일 다시 만나요." : "문이 열리면 예굼방 알림이 울려요."}
        {!!last?.carryOut && <><br />다음 금고에 {gold(last.carryOut)}가 넘어가요.</>}
        {!!last?.expired && <><br />이월 {VAULT_RULES.maxCarries}번을 다 써서 남은 {gold(last.expired)}는 사라졌어요.</>}</p>
      {last && <button className="secondary-button" onClick={() => onSelect(last)}>최근 사건 보고서 보기</button>}
    </>}
  </section>;
}
