import { useState } from "react";
import { VAULT_RULES } from "../../shared/balance";
import type { VaultRound } from "../../shared/vault";
import { ResultDialog } from "../components/BuyBar";
import { Coin } from "../components/UI";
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
  const short = over && balance < VAULT_RULES.fine;
  const disabled = busy || !valid || short;
  const fine = gold(VAULT_RULES.fine);
  const warning = text && !valid ? `0부터 ${gold(VAULT_RULES.maxAmount)}까지 정수만 입력해 주세요.`
    : short ? `${fine}가 없으면 금고 총액까지만 고를 수 있어요.`
    : over ? `금고 총액보다 많아요! 확정하면 체포되고 벌금 ${fine}를 내요.` : "";
  const failureWarning = <>합계가 금고 총액을 넘으면 {over ? "체포된 사람도" : amount === 0 ? "0G를 고른 사람도" : "참여자 모두"}{" "}
    <b className="vault-danger">정산 시 보유 골드의 {VAULT_RULES.failureFinePercent}%</b>를 {over ? "추가 벌금으로" : "벌금으로"} 내요.</>;
  return <form className="card vault-panel vault-form" onSubmit={event => {
    event.preventDefault();
    if (!disabled) setConfirm(true);
  }}>
    <div className="vault-line">
      <label htmlFor="vault-input">얼마를 챙길까요?</label>
      <button className="vault-reset" type="button" onClick={() => { setText(""); play("tick"); }} disabled={busy}>초기화</button>
    </div>
    <div className={`vault-input${warning ? " is-warning" : ""}`}>
      <Coin size={25} />
      <input id="vault-input" type="text" inputMode="numeric" autoComplete="off" enterKeyHint="done"
        value={valid && !editing ? amount.toLocaleString("ko-KR") : text} onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)} placeholder="금액 입력" disabled={busy} aria-describedby="vault-hint" aria-invalid={!!text && (!valid || short)}
        onChange={event => setText(event.target.value)} />
      <strong>G</strong>
    </div>
    <div className="vault-add">
      {[100, 1000, 5000].map((n, i) => <button key={n} type="button" disabled={busy || (!!text && (!valid || amount + n > VAULT_RULES.maxAmount))}
        onClick={() => { setText(String((valid ? amount : 0) + n)); play("coin", .9 + i * .1); }}>+{n.toLocaleString("ko-KR")}</button>)}
    </div>
    <div className="vault-picks">
      <button type="button" aria-pressed={amount === 0} disabled={busy} onClick={() => { setText("0"); play("tick"); }}>냄새만 맡기</button>
      <button type="button" aria-pressed={amount === round.total} disabled={busy} onClick={() => { setText(String(round.total)); play("coin", 1.2); }}>전부 가져가기</button>
    </div>
    <p className={`vault-hint${warning ? " vault-danger" : ""}`} id="vault-hint" aria-live="polite">
      {warning && <>{warning}<br /></>}
      {failureWarning}
    </p>
    <button className="primary-button" type="submit" disabled={disabled}>
      {busy ? "선택을 숨기는 중…" : valid ? `${gold(amount)}로 참여하기` : "금액을 골라 주세요"}
    </button>
    {confirm && <ResultDialog label="금액 확정" className="vault-confirm" onClose={() => setConfirm(false)}>
      <div>
        <img width="108" height="108" src={over ? "/vault/busted.webp" : "/vault/happy.webp"} alt="" />
        <h2>{over ? "정말 체포될 건가요?" : amount === 0 ? "향기만 챙길까요?" : "이대로 챙길까요?"}</h2>
        <strong className="vault-number">{gold(amount)}</strong>
        <p>{over ? `금고에 없는 돈까지 요구했어요. 지금 벌금 ${fine}가 빠지고, 내 금액은 합계에서 빠져요.`
          : "한 번 확정하면 바꾸거나 취소할 수 없어요."}<br />마감 후 닉네임과 선택 금액이 공개돼요.</p>
        <p>{failureWarning}</p>
        <div className="vault-actions">
          <button className="secondary-button cancel-button" type="button" onClick={() => setConfirm(false)}>다시 고르기</button>
          <button className="primary-button" type="button" disabled={disabled}
            onClick={() => { setConfirm(false); onEnter(amount); }}>{over ? "벌금 내고 확정" : "확정하기"}</button>
        </div>
      </div>
    </ResultDialog>}
  </form>;
}
