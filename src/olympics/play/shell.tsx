import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { judgeOlympic } from "../../../shared/olympics/judge";
import { HALF_NAME, RESUMABLE, SPORT_NAME, type OlympicHalf, type OlympicSport } from "../../../shared/olympics/rules";
import { recordText, resultText } from "../../../shared/olympics/text";
import type { GameSound } from "../../audio/game-music";
import { PlayShell } from "../../components/PlayShell";
import { SoundIcon } from "../../components/SoundIcon";
import { LaunchDialog } from "../../launch-gift";
import { anim, reduced } from "../../motion";
import { useNavigationGuard } from "../../useNavigationGuard";
import { SPORT_ART } from "../art";
import { closingText } from "../words";
import { STAGE } from "./stage";
import "../../arcade/arcade.css";
import "./play.css";

export interface OlympicPlayProps {
  /** An official game is recorded; practice goes round after round. */
  official: boolean;
  /** No further exit confirmation once the result has been handed in. */
  resultOpen: boolean;
  /** A round begun before opening stays in training even across midnight. */
  training?: boolean;
  half: OlympicHalf;
  /** The seed of an official game, and a new one for every round of practice. */
  seedOf(round: number): number;
  /** Shots already taken in a game that was left halfway. */
  begun: readonly unknown[];
  /** Everything played so far. `provisional`: the last one may still change (컬링's sweeping). */
  onProgress(inputs: readonly unknown[], provisional?: boolean): void;
  /** The game is over, or was left in a sport that cannot wait. */
  onFinish(inputs: readonly unknown[]): void;
  onQuit(): void;
  /** Whether a game that can be taken up again still has its session. */
  waits(): boolean;
  sound: GameSound;
}

/** Whether the game may run: not under a dialog and not in the background. */
export function usePlayGate() {
  const [visible, setVisible] = useState(!document.hidden);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  return { visible, confirming, setConfirming, running: visible && !confirming };
}
export type PlayGate = ReturnType<typeof usePlayGate>;

/** Counters across the top: 라운드 3/5 · 화살 2/3발 · 합계 58점. */
export function Stats({ items, dark = false, label = "지금 기록" }: { items: readonly (readonly [string, ReactNode])[]; dark?: boolean; label?: string }) {
  return <div className={`arcade-practice-stats olympic-stats${dark ? " is-dark" : ""}`} aria-label={label}>
    {items.map(([name, value]) => <span key={name}>{name} <b>{value}</b></span>)}
  </div>;
}
/** A running clock drawn straight into the page, not through React. */
export function ClockPill({ read, label = "걸린 시간" }: { read: () => number | null; label?: string }) {
  const text = useRef<HTMLElement>(null), reader = useRef(read);
  reader.current = read;
  useEffect(() => {
    let frame = 0, shown = "";
    const tick = () => {
      const ms = reader.current(), next = ms === null ? "0.0초" : `${(Math.floor(ms / 100) / 10).toFixed(1)}초`;
      if (next !== shown && text.current) text.current.textContent = shown = next;
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, []);
  return <b ref={text} className="olympic-clock" role="timer" aria-label={label}>0.0초</b>;
}
export function Callout({ text, good, shown = true, version }: { text: string; good: boolean; shown?: boolean; /** Pops again when this changes. */ version: number }) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (version && !reduced()) anim(node.current, [{ scale: ".7", opacity: 0 }, { scale: "1.06", opacity: 1, offset: .6 }, { scale: "1", opacity: 1 }], { dur: 320, ease: "spring" });
  }, [version]);
  return <div ref={node} className={`arcade-callout ${good ? "is-made" : "is-miss"}`} aria-hidden={!shown || !text}>{shown && text && <strong>{text}</strong>}</div>;
}
/** 세기 and 방향 of the last shot, as in the older games. */
export function PowerReadout({ power, aim, powerLabel = "세기" }: { power: number | null; aim: string; powerLabel?: string }) {
  return <div className="arcade-readout" aria-label="방금 기록">
    <div className="arcade-meter"><small>{powerLabel}</small><span className="arcade-meter-bar"><i style={{ left: `${power ?? 0}%`, opacity: power === null ? 0 : 1 }} /></span><b>{power ?? "—"}</b></div>
    <div className="arcade-aim"><small>방향</small><b>{aim}</b></div>
  </div>;
}
export const aimLabel = (aim: number) => (aim === 0 ? "가운데" : `${aim < 0 ? "왼쪽" : "오른쪽"} ${Math.abs(aim)}`);

const THEME: Record<OlympicSport, { background: string; text: string; tone: "light" | "dark" }> = {
  freethrow: { background: "#eee8fc", text: "#3a3340", tone: "light" }, curling: { background: "#dcecf4", text: "#3a3340", tone: "light" },
  penalty: { background: "#298152", text: "#fff", tone: "dark" }, bowling: { background: "#dcedfb", text: "#3a3340", tone: "light" },
  archery: { background: "#dcedfb", text: "#3a3340", tone: "light" }, shooting: { background: "#e8dffc", text: "#3a3340", tone: "light" },
  golf: { background: "#dcf3e2", text: "#3a3340", tone: "light" }, sprint: { background: "#ffe6df", text: "#3a3340", tone: "light" },
};
/** What leaving does to a game that cannot wait. */
const LEFT_TEXT: Partial<Record<OlympicSport, (count: number) => string>> = {
  freethrow: count => `던진 ${count}개까지만`, penalty: count => `찬 ${count}번까지만`, shooting: count => `쏜 ${count}발까지만`,
};

/** Mount the same WebGL context that was tested in the lobby. */
function PreparedCanvas({ prepared, label }: { prepared: HTMLCanvasElement; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    prepared.setAttribute("role", "img");
    prepared.setAttribute("aria-label", label);
    host.current!.appendChild(prepared);
    return () => { prepared.remove(); };
  }, [prepared, label]);
  return <div ref={host} style={{ display: "contents" }} />;
}

/** The full screen of one game, its way out, and what stands over it. */
export function OlympicStage({ sport, play, gate, inputs, over, seed, top, clock, canvas, stageClass = "", stageState, children, bottom, tip, practiceEnd, dialog }: {
  sport: OlympicSport; play: OlympicPlayProps; gate: PlayGate;
  /** What has been played, for the words of the way out. */
  inputs: RefObject<unknown[]>;
  over: boolean; seed: number;
  top: ReactNode; clock?: ReactNode;
  canvas: { ref: RefObject<HTMLCanvasElement | null>; label: string } | { prepared: HTMLCanvasElement; label: string };
  stageClass?: string; stageState?: string;
  /** Over the canvas. */
  children?: ReactNode;
  bottom: ReactNode;
  /** Beside the stage on a computer. */
  tip: string;
  /** Practice is over for this round: start another. */
  practiceEnd?: () => void;
  dialog?: ReactNode;
}) {
  const { official, half, sound } = play, theme = THEME[sport];
  const name = SPORT_NAME[sport], practice = play.training ? "훈련" : "연습";
  const leave = () => {
    if (!official) play.onQuit();
    else if (!over && !play.resultOpen) gate.setConfirming(true);
  };
  useNavigationGuard(official && !play.resultOpen, () => {
    if (gate.confirming) gate.setConfirming(false);
    else leave();
  });
  const quit = () => {
    if (RESUMABLE[sport]) play.onQuit(); else play.onFinish(inputs.current);
  };
  return <PlayShell label={`${name} ${official ? `${HALF_NAME[half]} 경기` : practice}`} theme={theme} onClose={leave} desktopHint={tip}
    top={top}
    right={<>{clock}<button type="button" className="play-icon-button" aria-pressed={!sound.muted} aria-label={sound.muted ? "소리 켜기" : "소리 끄기"} onClick={sound.toggle}><SoundIcon muted={sound.muted} /></button></>}
    stage={{ ...STAGE, content: <div className={`arcade-stage olympic-stage ${stageClass}`} data-practice={!official || undefined} data-state={stageState}>
      {"prepared" in canvas ? <PreparedCanvas {...canvas} />
        : <canvas ref={canvas.ref} width={STAGE.width} height={STAGE.height} role="img" aria-label={canvas.label} />}
      {!official && <p className="olympic-practice"><b>{practice}</b>기록이 남지 않아요</p>}
      {children}
      {over && !official && practiceEnd && <PracticeEnd sport={sport} inputs={inputs.current} seed={seed} again={practiceEnd} label={practice} />}
    </div> }}
    bottom={bottom}>
    {gate.confirming && !over && !play.resultOpen
      ? <LeaveDialog sport={sport} half={half} open={play.waits()} inputs={inputs.current} seed={seed} onStay={() => gate.setConfirming(false)} onLeave={quit} />
      : !play.resultOpen && dialog}
  </PlayShell>;
}
function PracticeEnd({ sport, inputs, seed, again, label }: { sport: OlympicSport; inputs: readonly unknown[]; seed: number; again: () => void; label: string }) {
  const result = judgeOlympic(sport, inputs, seed);
  return <div className="arcade-again"><strong>{typeof result === "string" ? `${label} 끝!` : resultText(result.detail).title}</strong>
    <button type="button" className="primary-button" onClick={again}>한 번 더 {label}하기</button></div>;
}
/** A sport's picture on its own soft colour. */
export function SportTile({ sport, size = 88 }: { sport: OlympicSport; size?: number }) {
  const { src, tint } = SPORT_ART[sport];
  return <span className="olympic-tile" style={{ width: size, height: size, borderRadius: size * .29, background: tint }}><img src={src} alt="" /></span>;
}
function LeaveDialog({ sport, half, open, inputs, seed, onStay, onLeave }: { sport: OlympicSport; half: OlympicHalf; /** The session is still on. */ open: boolean; inputs: readonly unknown[]; seed: number; onStay: () => void; onLeave: () => void }) {
  const result = judgeOlympic(sport, inputs, seed), waits = RESUMABLE[sport];
  // A morning game may be played on past noon, but not taken up again.
  const lost = waits ? !open : sport === "sprint" || !inputs.length;
  const title = waits && open ? "여기까지 저장했어요" : lost ? "지금 나가면 기록이 없어요" : `지금 나가면 ${typeof result === "string" ? "그대로" : recordText(result.detail)}${typeof result === "string" ? "" : result.detail.sport === "shooting" ? "으로" : "로"} 끝나요`;
  return <LaunchDialog title={title} onClose={onStay} className="olympic-dialog">
    <SportTile sport={sport} />
    <p>{waits && open ? `나갔다 와도 ${closingText(half)}\n이어서 할 수 있어요.`
      : waits ? half === "am" ? "낮 12시가 지나서 이어 할 수 없어요.\n끝까지 하면 오전 기록으로 남아요." : "22시가 지나서 이 경기는\n기록되지 않아요."
      : sport !== "sprint" && lost ? `한 번이라도 해야 기록이 남아요.\n${HALF_NAME[half]} 기회는 다시 돌아오지 않아요.`
      : sport === "sprint" ? `결승선을 지나야 기록이 남아요.\n${HALF_NAME[half]} 기회는 다시 돌아오지 않아요.`
      : `${LEFT_TEXT[sport]!(inputs.length)} ${HALF_NAME[half]} 기록으로 남고\n이어서 할 수 없어요.`}</p>
    <div className="olympic-dialog-actions">
      <button type="button" className="secondary-button" onClick={onLeave}>나가기</button>
      <button type="button" className="primary-button" onClick={onStay}>계속하기</button>
    </div>
  </LaunchDialog>;
}
