import { useEffect, useRef, useState } from "react";
import { VAULT_RULES } from "../../shared/balance";
import { VAULT_TITLES, vaultStory, type VaultResult, type VaultStats } from "../../shared/vault";
import { Avatar, Chevron, CloseIcon, useDisplayNameByIdLookup, useUsernameByIdLookup } from "../components/UI";
import { openSheet, reduced, useCountUp } from "../motion";
import type { VaultPlay } from "./audio";
import { CoinBurst } from "./CoinBurst";
import { gold, vaultDate } from "./format";

export function VaultHistory({ history, onSelect, onMore, loading }: {
  history: VaultResult[]; onSelect: (result: VaultResult) => void; onMore?: () => void; loading: boolean;
}) {
  return <section className="card vault-panel vault-history">
    <h2>지난 사건</h2>
    {!history.length && <p className="vault-hint">아직 사건이 없어요. 예굼은행은 평화롭습니다.</p>}
    {history.map(result => <button className="vault-case" key={result.id} onClick={() => onSelect(result)}>
      <span className="vault-case-date"><b>{vaultDate(result.opensAt)}</b>
        <small>{result.entries.length ? `털이범 ${result.entries.length}명` : "아무도 안 왔어요"}</small></span>
      <strong>{gold(result.total)}</strong><Chevron direction="right" size={18} color="#ada4b3" />
    </button>)}
    {onMore && <button className="secondary-button" disabled={loading} onClick={onMore}>{loading ? "불러오는 중…" : "이전 사건 더 보기"}</button>}
  </section>;
}

export function VaultReport({ result, viewer, onClose, play }: {
  result: VaultResult; viewer: string; onClose: () => void; play: VaultPlay;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const name = useDisplayNameByIdLookup(), username = useUsernameByIdLookup();
  const n = result.entries.length;
  const [shown, setShown] = useState(() => reduced() ? n : 0);
  const [skip, setSkip] = useState(reduced);
  const done = shown === n;
  const story = vaultStory(result);
  const sum = result.entries.slice(0, shown).reduce((value, row) => value + (row.arrested ? 0 : row.amount), 0);
  const count = useCountUp(sum, 280);
  const over = sum > result.total;
  const perfect = result.paid === result.total;
  const caught = result.entries.some(entry => entry.arrested);
  const art = result.failed || result.entries.some(entry => entry.arrested && entry.userId === viewer) || (caught && !result.paid) ? "busted" : result.paid ? "happy" : "closed";
  useEffect(() => openSheet(ref.current!), []);
  useEffect(() => {
    if (done) {
      if (!n) play("seal");
      else if (result.failed) play("fail");
      else if (art === "busted") play("busted");
      else play(result.paid ? "win" : "sniff");
    } else if (shown) play("tick", .9 + .3 * shown / n);
  }, [done, n, result, art, shown, play]);
  useEffect(() => {
    if (done) return;
    const delay = shown + 1 === n ? 1100 : Math.min(640, 6000 / n);
    const timer = setTimeout(() => setShown(shown + 1), delay);
    return () => clearTimeout(timer);
  }, [done, shown, n]);

  return <dialog className={`launch-dialog vault-report${done && perfect ? " is-perfect" : ""}`} aria-label="금고 털기 사건 보고서"
    ref={ref} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div>
      <button className="launch-dialog-close" onClick={onClose} aria-label="닫기"><CloseIcon /></button>
      <span className="vault-caption">{vaultDate(result.opensAt)} · 사건 보고서</span>
      <div className={`vault-verdict${done ? " is-shown" : ""}`}>
        {done && art === "happy" && !skip && <CoinBurst />}
        <img key={done ? art : "opening"} alt="" src={`/vault/${done ? art : "open"}.webp`} />
        <div aria-live="polite">
          <h2>{done ? story.title : "누가 얼마나 챙겼을까?"}</h2>
          <p>{done ? story.body : `털이범 ${n}명의 가방을 열어 보고 있어요.`}</p>
        </div>
      </div>
      <div className="vault-bill">
        <div className="vault-line"><span>금고 총액</span><b>{gold(result.total)}</b></div>
        <div className={`vault-line${over ? " vault-danger" : ""}`}><span>선택 합계</span><b>{gold(skip || done ? sum : count)}</b></div>
        <div className={`vault-meter${over ? " is-over" : ""}`} aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, sum / result.total)})` }} /></div>
        {done && <div className="vault-line vault-carry"><span>다음 금고로 이월</span><b>{gold(result.carryOut)}</b></div>}
        {done && !!result.expired && <div className="vault-line vault-expired"><span>이월 {VAULT_RULES.maxCarries}번을 다 써서 사라진 돈</span><b>{gold(result.expired)}</b></div>}
      </div>
      {n > 0 && <ol className="vault-entries">
        {result.entries.map((row, index) => {
          const visible = index < shown;
          return <li key={row.userId} className={row.userId === viewer ? "is-mine" : ""}>
            <Avatar username={username(row.userId) ?? undefined} userId={row.userId} size={32} nameFormat="plain" />
            <span>{name(row.userId, row.displayName)}{row.userId === viewer && <small> (나)</small>}</span>
            {visible ? <span className="vault-answer"><strong>{gold(row.amount)}</strong>
              {row.arrested ? <small className="vault-danger">체포 −{gold(VAULT_RULES.fine)}</small>
                : done && <small className={row.payout ? "vault-gain" : ""}>획득 {gold(row.payout)}</small>}
              {done && row.userId === viewer && !!row.failureFine &&
                <small className="vault-danger vault-failure-fine">실패 벌금 −{gold(row.failureFine)}</small>}
            </span>
              : <span className="vault-secret" aria-label="아직 비밀">???</span>}
          </li>;
        })}
      </ol>}
      {done && caught && <p className="vault-foot">체포된 사람의 금액과 벌금은 합계에 넣지 않아요.</p>}
      <div className="vault-verdict-actions">{done ? <button className="primary-button" onClick={onClose}>확인</button>
        : <button className="secondary-button" onClick={() => { setSkip(true); setShown(n); }}>건너뛰기</button>}</div>
    </div>
  </dialog>;
}

export function VaultRecord({ stats }: { stats: VaultStats }) {
  const lines = [
    ["참여", stats.played + "회"], ["성공", stats.wins + "회"], ["실패", stats.failures + "회"],
    ["체포", stats.arrests + "회"], ["냄새만 맡은 횟수", stats.zero + "회"],
    ["한 번에 가장 많이 챙긴 돈", gold(stats.best)], ["총 획득", gold(stats.earned)], ["총 벌금", gold(stats.fines)],
  ];
  const titles = VAULT_TITLES.map(({ title, detail, stat, goal }) => [title, detail, stats[stat], goal] as const);
  return <><section className="card vault-panel vault-record">
    <div className="vault-line"><h2>내 범죄 이력서</h2><span className="pill lavender">나만 보기</span></div>
    <dl>{lines.map(([label, value]) => <div className="vault-line" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      <div className="vault-line"><dt>순수익</dt><dd className={stats.earned >= stats.fines ? "vault-gain" : "vault-danger"}>{gold(stats.earned - stats.fines)}</dd></div>
    </dl>
    <p className="vault-hint">마감한 사건만 집계해요.</p>
  </section>
  <section className="card vault-panel vault-titles">
    <div className="vault-line"><h2>금고 털기 칭호</h2>
      <span className="pill yellow">{titles.filter(([, , n, goal]) => n >= goal).length} / {titles.length}개</span>
    </div>
    <p className="vault-hint">이력서에만 남는 기념 칭호예요.</p>
    <ul>{titles.map(([title, detail, n, goal]) =>
      <li key={title} className={n >= goal ? "is-earned" : ""}>
        <div><b>{title}</b><small>{detail}</small></div>
        <span>{n >= goal ? "달성" : goal === 1 ? "미달성" : `${n.toLocaleString("ko-KR")} / ${goal.toLocaleString("ko-KR")}`}</span>
      </li>)}</ul>
  </section></>;
}
