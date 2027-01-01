import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { OFFICE_RULES } from "../../shared/balance";
import { marketStatus } from "../../shared/market-calendar";
import { stockInfo } from "../../shared/stocks";
import { commuteEffectBp, gameArticle, linkOn, usualTimeSeconds } from "../../shared/stock-games";
import type { CommutePoint, GameState } from "../../shared/types";
import { openSheet, toast } from "../motion";
import { PREDICTION_ART } from "../prediction-art";
import { BottomBar } from "./BottomBar";
import { SettingRow } from "./SettingSheet";
import { CharacterSprite } from "./UI";

export type CommuteActions = {
  onCheckLocation: (point: CommutePoint) => Promise<{ inside: boolean }>;
  onCommute: (input: ({ method: "gps" } & CommutePoint) | { method: "manual" }) => Promise<void>;
};

function ConfirmAction({ art, badge, title, children, action, onConfirm, onClose }: {
  art: ReactNode; badge: ReactNode; title: string; children: ReactNode; action: string;
  onConfirm: () => Promise<void>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId(), description = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => openSheet(dialog.current!), []);
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했어요. 다시 시도해 주세요.");
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="wake-confirmation prediction-confirmation" aria-labelledby={heading}
    aria-describedby={description} aria-busy={busy}
    onClick={e => { if (!busy && e.target === e.currentTarget) onClose(); }}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <div className="confirmation-content">
      <div className="confirmation-art">{art}</div>
      {badge}
      <h2 id={heading}>{title}</h2>
      <p id={description}>{children}</p>
      {error && <p className="form-message error" role="alert">{error}</p>}
      <div className="confirmation-actions">
        <button type="button" disabled={busy} className="secondary-button cancel-button" onClick={onClose}>취소</button>
        <button type="button" disabled={busy} className="primary-button" onClick={confirm}>{busy ? "처리 중…" : action}</button>
      </div>
    </div>
  </dialog>;
}

export function LeaveControl({ game, disabled, onLeave }: { game: GameState; disabled: boolean; onLeave: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return <section className="card setting-list">
    <SettingRow label="오늘은 쉬어요" value="연차" disabled={disabled} onClick={() => setOpen(true)} />
    {open && <ConfirmAction title="오늘은 쉬어 갈까요?" action="오늘은 쉬어요"
      art={<CharacterSprite username={game.authorUsername} state="idle" />} badge={<span className="tab-chip lavender">연차</span>}
      onClose={() => setOpen(false)} onConfirm={async () => { await onLeave(); toast("오늘은 쉬어요"); }}>
      오늘의 {game.title} 게임을 쉬어요. 이미 받은 참여 보상은 그대로예요. 순위와 점수, 1등 보상은 없고 되돌릴 수 없어요.
    </ConfirmAction>}
  </section>;
}

const LOCATION = {
  checking: ["sky", "확인 중", "회사와의 거리를 확인하고 있어요", `위치 사용을 허용하면 회사에서 ${OFFICE_RULES.radius}m 안에 있는지 확인해요.`],
  inside: ["mint", "GPS 확인", "회사에 도착했어요!", `회사에서 ${OFFICE_RULES.radius}m 안에 있어요. 출근을 확정하면 지금 시각이 정답으로 기록돼요.`],
  outside: ["yellow", `${OFFICE_RULES.radius}m 밖`, "아직 회사에서 멀어요", `회사에서 ${OFFICE_RULES.radius}m 안에 도착하면 위치를 다시 확인해 주세요.`],
  unavailable: ["peach", "수신 불가", "위치를 받을 수 없어요", "위치 권한을 확인하거나 회사에 도착했다면 수동으로 출근을 확정해 주세요."],
  error: ["peach", "확인 실패", "도착 여부를 확인하지 못했어요", "잠시 후 위치를 다시 확인해 주세요."],
};
type LocationState = { status: "inside"; point: CommutePoint; received: number } |
  { status: "checking" | "outside" | "unavailable" } | { status: "error"; message: string };

/** Keep one fix in memory only. A failed server check never unlocks manual arrival. */
export function ArrivalCheck({ demo, immediate, onCheckLocation, onCommute }: CommuteActions & { demo?: boolean; immediate: boolean }) {
  const [location, setLocation] = useState<LocationState>({ status: "checking" });
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const check = useRef(onCheckLocation);
  check.current = onCheckLocation;
  useEffect(() => {
    if (demo) {
      setLocation({ status: "inside", point: { latitude: 0, longitude: 0 }, received: Date.now() });
      return;
    }
    let active = true;
    const unavailable = () => { if (active) setLocation({ status: "unavailable" }); };
    const verify = async ({ coords: { latitude, longitude } }: GeolocationPosition) => {
      if (!active) return;
      const point = { latitude, longitude };
      const received = Date.now();
      try {
        const { inside } = await check.current(point);
        if (active) setLocation(inside ? { status: "inside", point, received } : { status: "outside" });
      } catch (e) {
        if (active) setLocation({ status: "error", message: e instanceof Error ? e.message : LOCATION.error[3] });
      }
    };
    const timer = window.setTimeout(() => {
      try {
        if (!navigator.geolocation) return unavailable();
        navigator.geolocation.getCurrentPosition(verify, unavailable, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 });
      } catch { unavailable(); }
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [demo, retry]);
  function refresh() {
    setLocation({ status: "checking" });
    setRetry(n => n + 1);
  }
  const [tone, badge, title, detail] = LOCATION[location.status];
  const manual = location.status === "unavailable";
  const ready = manual || location.status === "inside";
  async function arrive() {
    if (location.status === "inside") {
      if (!demo && Date.now() - location.received > 60_000) {
        refresh();
        toast("위치를 다시 확인할게요");
        return;
      }
      await onCommute({ method: "gps", ...location.point });
    } else if (manual) {
      await onCommute({ method: "manual" });
    } else return;
    toast("출근 시각을 확정했어요");
  }
  return <>
    <section className="card tab-card arrival-check">
      <div className="tab-card-head">
        <img width="44" height="44" src={PREDICTION_ART.commute.src} alt="" />
        <h2>회사 도착 확인</h2>
        <span className={`tab-chip ${tone}`}>{badge}</span>
      </div>
      <div className={`arrival-status ${tone}`} role="status">
        <strong>{title}</strong>
        <p>{location.status === "error" ? location.message : detail}</p>
      </div>
      {location.status !== "checking" && location.status !== "inside" &&
        <button className="secondary-button" type="button" onClick={refresh}>위치 다시 확인</button>}
      <p>내 위치는 도착 확인에만 쓰고 저장하지 않아요.</p>
    </section>
    <BottomBar desktopInline label="출근 확정" note={immediate ? "지금 확정하면 정답이 바로 공개돼요." : "한 번 확정하면 바꿀 수 없어요."}>
      <button className="primary-button" type="button" disabled={!ready} onClick={() => setOpen(true)}>
        {manual ? "수동 출근" : "출근했어요"}
      </button>
    </BottomBar>
    {open && ready && <ConfirmAction art={<img src={PREDICTION_ART.commute.src} alt="" />}
      badge={<span className={`tab-chip ${manual ? "lavender" : "mint"}`}>{manual ? "수동 출근" : "GPS 확인"}</span>}
      title={manual ? "수동으로 출근을 확정할까요?" : "출근을 확정할까요?"}
      action={manual ? "수동 출근 확정" : "출근 확정하기"} onClose={() => setOpen(false)} onConfirm={arrive}>
      {manual && "위치 확인 없이 수동 확정으로 표시돼요. "}확정을 누른 순간의 서버 시각이 정답이 돼요. {immediate ? "정답이 바로 공개되고 바꿀 수 없어요." : "한 번 확정하면 바꿀 수 없어요."}
    </ConfirmAction>}
  </>;
}

export function ArrivalBadge({ method }: { method: GameState["arrivalMethod"] }) {
  if (!method) return null;
  return method === "manual" ? <span className="tab-chip lavender">수동 확정</span> : <span className="tab-chip mint">GPS 확인</span>;
}

export function PrivateArrival({ game, deadline, revealTime, closed, onReveal }: {
  game: GameState; deadline: string; revealTime: string; closed: boolean; onReveal: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <section className="card tab-card arrival-check">
      <div className="tab-card-head"><h2>{revealTime}에 정답을 공개해요</h2><span className="tab-chip sky">비공개</span></div>
      <div className="arrival-status sky">
        <p>지금은 나만 출근 시각을 볼 수 있어요. {closed ? "친구들의 예측은 마감됐어요." : `친구들은 ${deadline}까지 예측을 바꿀 수 있어요.`}</p>
      </div>
    </section>
    <CommuteStock game={game} pending />
    {game.canReveal && <BottomBar desktopInline label="정답 공개" note={closed ? "공개하면 되돌릴 수 없어요." : "미리 공개하면 예측도 바로 마감돼요."}>
      <button className="primary-button" type="button" onClick={() => setOpen(true)}>지금 정답 공개하기</button>
    </BottomBar>}
    {open && game.canReveal && <ConfirmAction art={<CharacterSprite username={game.authorUsername} state="idle" />}
      badge={<span className="tab-chip yellow">정답 공개</span>} title="지금 정답을 공개할까요?" action="지금 공개하기"
      onClose={() => setOpen(false)} onConfirm={async () => { await onReveal(); toast("정답을 공개했어요"); }}>
      출근 시각과 순위가 모두에게 공개돼요. {!closed && "예측도 바로 마감돼요. "}공개 후에는 되돌릴 수 없어요.
    </ConfirmAction>}
  </>;
}

export function CommuteStock({ game, pending = false }: { game: GameState; pending?: boolean }) {
  const time = game.revealedAt ? Date.parse(game.revealedAt) : NaN;
  const at = Number.isFinite(time) ? marketStatus(time) : null;
  const timing = !at ? "공개 시각에 따라 주가에 반영해요." : at.open ? "장중 공개로 지금 주가에 반영했어요."
    : time < at.opensAt ? "오늘 오전 9시에 반영해요." : "다음 거래일 오전 9시에 반영해요.";
  const baseline = game.commuteBaseline ?? usualTimeSeconds([], "commute");
  const usual = new Date(baseline * 1000).toISOString().slice(11, 19);
  const link = linkOn("commute", game.roundDate), company = stockInfo(link.ticker)!;
  const effect = !pending && game.answer ? commuteEffectBp(game.answer, baseline, game.roundDate) : 0;
  const article = !pending && game.answer ? gameArticle("commute", game.answer, game.authorDisplayName,
    usual, effect, Math.floor(Date.parse(game.roundDate) / 86_400_000), link) : null;
  if (!link.on) return null;
  return <section className="card tab-card commute-stock">
    <div><img src={`/stocks/${company.ticker}.webp`} width="46" height="46" alt="" /><div><h2>{company.name} &nbsp;{company.ticker}</h2>
      <p>{pending ? "출근 결과가 주가에 반영될 때까지 거래할 수 없어요." : timing}</p></div></div>
    {article && <details>
      <summary>{article.headline}</summary>
      <p>{article.body}</p>
      <p>기준 시각 {usual} · 출근 효과 {effect > 0 ? "+" : ""}{effect / 100}%</p>
    </details>}
  </section>;
}
