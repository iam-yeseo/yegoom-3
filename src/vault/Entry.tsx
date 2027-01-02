import { useState } from "react";
import { VAULT_RULES } from "../../shared/balance";
import { vaultRulesOf, type VaultRound } from "../../shared/vault";
import { BottomBar } from "../components/BottomBar";
import { ResultDialog } from "../components/BuyBar";
import type { VaultPlay } from "./audio";
import { gold } from "./format";

export function VaultEntryForm({ round, balance, busy, onEnter, play }: {
  round: VaultRound; balance: number; busy: boolean; onEnter: (amount: number) => void; play: VaultPlay;
}) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  // An empty input is not a vote for zero. Never silently turn a negative,
  // decimal or truncated paste into a different (possibly fineable) amount.
  const amount = /^\d+$/.test(text) || /^\d{1,3}(,\d{3})+$/.test(text) ? Number(text.replaceAll(",", "")) : NaN;
  const valid = Number.isSafeInteger(amount) && amount <= VAULT_RULES.maxAmount;
  const over = valid && amount > round.total;
  const rules = vaultRulesOf(round), short = over && balance < rules.fine;
  const disabled = busy || !valid || short;
  const fine = gold(rules.fine);
  const warning = text && !valid ? `0부터 ${gold(VAULT_RULES.maxAmount)}까지 정수만 입력해 주세요.`
    : short ? `${fine}가 없으면 금고 총액까지만 고를 수 있어요.`
    : over ? `금고 총액보다 많아요! 확정하면 체포되${rules.fine ? `고 벌금 ${fine}를 내요` : "어 빈손으로 나와요"}.` : "";
  const failureWarning = <>{over ? "체포된 사람도" : amount === 0 ? "0G를 고른 사람도" : "참여자 모두"} {rules.failureFinePercent ? <>정산할 때 가진 골드의 {rules.failureFinePercent}%를 {over ? "추가 벌금" : "벌금"}으로 내요</> : "빈손으로 나와요"}</>;
  return <form className="vault-form" id="vault-form" onSubmit={event => {
    event.preventDefault();
    if (!disabled) setConfirm(true);
  }}>
    <div className="card tab-card">
      <div className="tab-card-head">
        <h2><label htmlFor="vault-input">얼마를 챙길까요?</label></h2>
        <button type="button" onClick={() => { setText(""); play("tick"); }} disabled={busy || !text}>지우기</button>
      </div>
      <div className={`vault-input${warning ? " is-warning" : ""}`}>
        <input id="vault-input" type="text" inputMode="numeric" autoComplete="off" enterKeyHint="done"
          value={valid && !editing ? amount.toLocaleString("ko-KR") : text} onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)} placeholder="금액 입력" disabled={busy} aria-describedby="vault-problem vault-hint" aria-invalid={!!text && (!valid || short)}
          onChange={event => setText(event.target.value)} />
        <span aria-hidden="true">G</span>
      </div>
      <div className="vault-add">
        {[100, 1000, 5000].map((n, i) => <button key={n} type="button" disabled={busy || (!!text && (!valid || amount + n > VAULT_RULES.maxAmount))}
          onClick={() => { setText(String((valid ? amount : 0) + n)); play("coin", .9 + i * .1); }}>+{n.toLocaleString("ko-KR")}</button>)}
      </div>
      <div className="vault-picks">
        <button type="button" aria-pressed={amount === 0} disabled={busy} onClick={() => { setText("0"); play("tick"); }}>냄새만 맡기</button>
        <button type="button" aria-pressed={amount === round.total} disabled={busy} onClick={() => { setText(String(round.total)); play("coin", 1.2); }}>전부 가져가기</button>
      </div>
    </div>
    <div className="vault-warning" id="vault-hint" aria-live="polite">
      <strong>모두 합쳐 금고보다 많으면 실패해요</strong>
      <p>{failureWarning}</p>
    </div>
    <BottomBar desktopInline label="금고 털기 참여" keep=".vault-input" note={warning && <span className="vault-danger" id="vault-problem" role="status">{warning}</span>}>
      <button className="primary-button" type="submit" form="vault-form" disabled={disabled}>
        {busy ? "선택을 숨기는 중…" : valid ? `${gold(amount)} 챙기기` : "금액을 골라 주세요"}
      </button>
    </BottomBar>
    {confirm && <ResultDialog label="금액 확정" className="vault-confirm" onClose={() => setConfirm(false)}>
      <div>
        <img width="108" height="108" src={over ? "/vault/busted.webp" : "/vault/happy.webp"} alt="" />
        <h2>{over ? "정말 체포될 건가요?" : amount === 0 ? "향기만 챙길까요?" : "이대로 챙길까요?"}</h2>
        <strong className="vault-number">{gold(amount)}</strong>
        <p>{over ? `금고에 없는 돈까지 요구했어요. ${rules.fine ? `지금 벌금 ${fine}가 빠지고, ` : ""}내 금액은 합계에서 빠져요.`
          : "한 번 확정하면 바꾸거나 취소할 수 없어요."}<br />마감 후 닉네임과 선택 금액이 공개돼요.</p>
        <p>모두 합쳐 금고보다 많으면 {failureWarning}.</p>
        <div className="vault-actions">
          <button className="secondary-button cancel-button" type="button" onClick={() => setConfirm(false)}>다시 고르기</button>
          <button className="primary-button" type="button" disabled={disabled}
            onClick={() => { setConfirm(false); onEnter(amount); }}>{over && rules.fine ? "벌금 내고 확정" : "확정하기"}</button>
        </div>
      </div>
    </ResultDialog>}
  </form>;
}
