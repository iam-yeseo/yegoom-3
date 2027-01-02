import type { ReactNode } from "react";
import type { DayBestGame } from "../../shared/balance";
import type { GameSound } from "../audio/game-music";
import { BottomBar } from "../components/BottomBar";
import { FactRow, InfoRow, PersonRow } from "../components/Page";
import { SettingRow } from "../components/SettingSheet";
import { Toolbar, useDisplayNameLookup } from "../components/UI";
import { DayBest } from "./day-best";
import "./lobby.css";

/** Where the player stands with the set of this slot. */
export type SetPhase = "loading" | "failed" | "admin" | "open" | "recover" | "done" | "left" | "sending" | "closed";
export function setPhase({ state, admin, retrying, pending, error }: {
  state: { available: boolean; current: { completed: boolean } | null } | null;
  admin: boolean;
  /** A start whose answer was lost can still be confirmed. */
  retrying: boolean;
  /** The finished set is still on its way to the server. */
  pending: boolean;
  error: string;
}): SetPhase {
  if (!state) return error ? "failed" : "loading";
  if (admin) return "admin";
  if (retrying) return "recover";
  if (state.available) return "open";
  if (!state.current) return "closed";
  if (state.current.completed) return "done";
  return pending ? "sending" : "left";
}

/** Every try of a recorded set, in the order made. */
export function SetMarks({ results, label }: { results: readonly boolean[]; label: string }) {
  return <span className={`set-marks${results.length > 10 ? " is-many" : ""}`} role="img" aria-label={label}>
    {results.map((made, i) => <i key={i} className={made ? "is-made" : "is-miss"} />)}</span>;
}

export interface LobbyRecord { username: string; /** "09시", "오전". */ when: string; value: number }
type Chip = readonly ["mint" | "peach" | "yellow" | "grey", string];
/** The waiting screen of a game played one set per slot (자유투·컬링·승부차기·산타):
 * the set, today's board, the rules, and the button pinned to the bottom. */
export function SetLobby({ title, tone, gold, onBack, art, phase, noun = "세트", slot, next, about, openChip = ["mint", "지금 할 수 있어요"], done, closed, facts, startNote,
  startLabel, busyLabel = "준비 중…", recoverLabel, starting, onStart, onPractice, onReload, onResend, error, syncError, records, me, unit, guide, best, sound, hideBar = false, children }: {
  title: string; tone: "peach" | "sky" | "mint"; gold: number; onBack: () => void;
  art: string;
  phase: SetPhase;
  /** What one set is called: 세트, 배달. */
  noun?: string;
  /** The slot being played: "18시", "오후". */
  slot: string;
  /** When the next one opens; null when there is none. */
  next: string | null;
  /** Two short lines on what to do. */
  about: string;
  openChip?: Chip;
  done?: { title: string; text: string; marks: ReactNode };
  /** Said when nothing more is coming, in place of the next opening. */
  closed?: { title: string; text: string };
  facts: readonly (readonly [string, ReactNode])[];
  startNote: string; startLabel: string; busyLabel?: string; recoverLabel: string;
  starting: boolean; onStart: () => void; onPractice?: () => void; onReload: () => void;
  /** Set while a finished set could not be sent. */
  onResend?: () => void;
  /** A start or load that failed, told next to the button. */
  error: string;
  syncError: string;
  /** Today's recorded sets; null while loading, absent when there is no board. */
  records?: readonly LobbyRecord[] | null;
  me: string; unit: string;
  guide: ReactNode;
  /** The game whose best run of the day may be paid as well. */
  best?: DayBestGame;
  /** The game's music and effects. */
  sound: GameSound;
  /** The full-screen game is over the page. */
  hideBar?: boolean;
  children?: ReactNode;
}) {
  const name = useDisplayNameLookup();
  const card: { chip: Chip; heading: string; text: string } = {
    loading: { chip: ["grey", "확인하는 중"] as const, heading: `이번 ${noun}`, text: about },
    failed: { chip: ["grey", "불러오지 못했어요"] as const, heading: `이번 ${noun}`, text: error },
    admin: { chip: ["grey", "운영자"] as const, heading: `${slot} ${noun}`, text: "운영자는 참여하지 않아요. 친구들의 오늘 기록만 볼 수 있어요." },
    open: { chip: openChip, heading: `${slot} ${noun}`, text: about },
    recover: { chip: ["yellow", "시작 확인 필요"] as const, heading: `${slot} ${noun}`, text: "시작했다는 답을 받지 못했어요. 아래 버튼을 누르면 이어져요." },
    done: { chip: ["mint", "기록했어요"] as const, heading: done?.title ?? "", text: done?.text ?? "" },
    left: { chip: ["grey", "미완료"] as const, heading: "미완료로 끝났어요", text: `중간에 나가서 이번 ${noun}${noun === "배달" ? "은" : "는"} 기록되지 않았어요. 점수와 골드도 없어요.` },
    sending: { chip: ["yellow", "기록 보내는 중"] as const, heading: `${slot} ${noun}`, text: syncError ? "기록은 이 기기에 잘 보관하고 있어요." : `${noun} 기록을 보내는 중…` },
    closed: { chip: ["grey", closed ? "모두 끝났어요" : "아직 안 열렸어요"] as const, heading: closed?.title ?? `${next} ${noun}`, text: closed?.text ?? about },
  }[phase];

  const primary = onResend ? { label: "다시 보내기", act: onResend }
    : phase === "loading" ? { label: "불러오는 중…" }
    : phase === "failed" ? { label: "다시 불러오기", act: onReload }
    : phase === "open" ? { label: starting ? busyLabel : startLabel, act: onStart }
    : phase === "recover" ? { label: starting ? busyLabel : recoverLabel, act: onStart }
    : phase === "sending" ? { label: "기록을 보내는 중…" }
    : phase === "admin" ? null
    : next && !closed ? { label: `${next}에 열려요` } : null;
  const note = phase === "open" ? startNote
    : phase === "done" || phase === "left" ? `이번 기회는 썼어요.${onPractice ? " 연습은 얼마든지 할 수 있어요." : ""}`
    : phase === "closed" && onPractice ? "기다리는 동안 연습할 수 있어요."
    : phase === "admin" && onPractice ? "연습은 운영자도 할 수 있어요. 보상은 없어요." : "";
  const board = [...new Set(records?.map(entry => entry.username))].map(username => {
    const sets = records!.filter(entry => entry.username === username);
    return { username, sets, best: Math.max(...sets.map(entry => entry.value)) };
  }).sort((a, b) => b.best - a.best || a.username.localeCompare(b.username));
  const mine = board.find(player => player.username === me)?.best;

  return <section className="page set-lobby" data-tone={tone}>
    <Toolbar title={title} onBack={onBack} gold={gold} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <section className="card tab-card stack-card set-lobby-card" data-phase={phase} aria-label={`이번 ${noun}`}>
          <div className="set-lobby-head">
            <span className="set-lobby-art"><img src={art} alt="" width="112" height="112" /></span>
            <div className="set-lobby-text">
              <span className={`tab-chip ${card.chip[0]}`}>{card.chip[1]}</span>
              <h2>{card.heading}</h2>
              <p role={phase === "failed" ? "alert" : undefined}>{card.text}</p>
            </div>
          </div>
          {phase === "done" && done?.marks}
          <FactRow facts={facts} label={`${noun} 정보`} />
        </section>
        {!hideBar && (primary || onPractice) && <BottomBar desktopInline label={`${title} 시작`}
          note={error && phase !== "failed" ? <span className="set-lobby-error" role="alert">{error}</span> : note}>
          {onPractice && <button type="button" className={primary ? "secondary-button" : "primary-button"} disabled={starting} onClick={onPractice}>{primary ? "연습" : "연습 시작하기"}</button>}
          {primary && <button type="button" className="primary-button" disabled={starting || !primary.act} onClick={primary.act}>{primary.label}</button>}
        </BottomBar>}
        {closed && (phase === "done" || phase === "left" || phase === "sending" || phase === "admin") && <section className="card tab-card set-lobby-closed" role="status">
          <strong>{closed.title}</strong><p>{closed.text}</p>
        </section>}
        {syncError && <p className="card set-lobby-alert" role="alert">{syncError}</p>}
      </div>
      <div className="game-panel">
        {records !== undefined && <section className="card tab-card set-lobby-today" aria-label="오늘의 기록">
          <div className="tab-card-head"><h2>오늘의 기록</h2>{phase !== "admin" && records && <span>{mine === undefined ? "내 기록 없음" : `내 최고 ${mine}${unit}`}</span>}</div>
          {!records ? <p className="list-empty">오늘 기록을 불러오는 중…</p>
            : !board.length ? <p className="list-empty">아직 오늘 기록이 없어요. 첫 기록의 주인공이 되어 보세요!</p>
            : <ol className="person-list">{board.map(player => <PersonRow key={player.username} username={player.username} me={player.username === me}
              place={1 + board.filter(other => other.best > player.best).length} name={name(player.username)}
              detail={player.sets.map(entry => `${entry.when} ${entry.value}${unit}`).join(" · ")}
              side={<b className="score">{player.best}<small>{unit}</small></b>} />)}</ol>}
        </section>}
        <section className="card setting-list">
          <InfoRow label="게임 방법과 보상">{guide}{best && <DayBest game={best} />}</InfoRow>
          <SettingRow label="소리" value={sound.muted ? "꺼짐" : "켜짐"} onClick={sound.toggle} />
        </section>
      </div>
    </div>
    {children}
  </section>;
}
