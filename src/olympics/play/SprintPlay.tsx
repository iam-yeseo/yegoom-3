import { useEffect, useRef, useState } from "react";
import { SPRINT, type SprintInput } from "../../../shared/olympics/sprint";
import { olympicSeconds } from "../../../shared/olympics/text";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { LaunchDialog } from "../../launch-gift";
import { SPORT_CLIPS } from "../sound";
import { SprintTrack, type SprintMode } from "./sprint-game";
import { Callout, ClockPill, OlympicStage, usePlayGate, type OlympicPlayProps } from "./shell";

/** 100m 달리기: wait for the gun, then one button as fast as fingers go. */
export function SprintPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), track = useRef<SprintTrack | null>(null), effects = useRef<ArcadeSound | null>(null);
  const inputs = useRef<SprintInput[]>([]), latest = useRef(props), clock = useRef(0);
  latest.current = props;
  const bar = useRef<HTMLElement>(null), face = useRef<HTMLSpanElement>(null), button = useRef<HTMLButtonElement>(null);
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const [mode, setMode] = useState<SprintMode>("ready");
  const [warnings, setWarnings] = useState(0);
  const [finished, setFinished] = useState<number | null>(null);
  /** Keep GO! visible for the first stride. */
  const [called, setCalled] = useState(false);
  const [error, setError] = useState("");
  const seed = props.seedOf(round);

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.sprint);
    effects.current = audio; audio.activate();
    inputs.current = []; clock.current = 0;
    const show = (metres: number) => { const share = `${Math.min(100, metres)}%`; if (bar.current) bar.current.style.width = share; if (face.current) face.current.style.left = share; };
    show(0);
    let after = 0;
    try {
      track.current = new SprintTrack(canvas.current!, audio, {
        onMode: next => {
          setMode(next); setCalled(next === "running");
          if (next === "ready") { clock.current = 0; show(0); }
          else if (next === "running") after = window.setTimeout(() => setCalled(false), 900);
        },
        onFalseStart: rounds => {
          inputs.current = [...rounds]; setWarnings(rounds.length);
          latest.current.onProgress(inputs.current);
          if (rounds.length >= SPRINT.maxFalseStarts) { audio.sad(); if (latest.current.official) latest.current.onFinish(inputs.current); else after = window.setTimeout(() => setMode("done"), 900); }
        },
        onFrame: (metres, ms) => { clock.current = ms; show(metres); },
        onEnd: (rounds, run) => {
          inputs.current = [...rounds]; setFinished(run.finishedMs);
          latest.current.onProgress(inputs.current);
          if (run.finishedMs === null) audio.sad(); else audio.cheer(2);
          if (latest.current.official) after = window.setTimeout(() => latest.current.onFinish(inputs.current), 1_000);
        },
      }, seed);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "경기장을 표시하지 못했어요."); }
    // Leave Enter and Space to focused controls (exit, sound, practice again).
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== " " && event.key !== "Enter") return;
      if (event.target !== document.body && event.target !== button.current && event.target !== canvas.current) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (!event.repeat) track.current?.tap();
    };
    window.addEventListener("keydown", key);
    return () => { clearTimeout(after); window.removeEventListener("keydown", key); track.current?.destroy(); track.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { track.current?.setEnabled(gate.running); }, [gate.running, round]);
  // A touch counts the moment it lands, with either hand, and never as a click later.
  useEffect(() => {
    const node = button.current!;
    const press = (event: PointerEvent) => { if (event.button > 0) return; event.preventDefault(); track.current?.tap(); };
    const still = (event: Event) => event.preventDefault();
    node.addEventListener("pointerdown", press); node.addEventListener("touchstart", still, { passive: false }); node.addEventListener("contextmenu", still);
    return () => { node.removeEventListener("pointerdown", press); node.removeEventListener("touchstart", still); node.removeEventListener("contextmenu", still); };
  }, []);
  function again() { setRound(value => value + 1); setWarnings(0); setFinished(null); setMode("ready"); }

  const out = warnings >= SPRINT.maxFalseStarts, over = mode === "done" || out && official;
  const cue = mode === "ready" || mode === "set" ? mode : called ? "go" : null;
  return <OlympicStage sport="sprint" stageClass="is-sprint" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="스페이스 바나 엔터 키로도 달릴 수 있어요. GO! 전에 두 번 누르면 실격이에요."
    top={<div className="sprint-timing">
      <strong className="olympic-play-title">100m 달리기</strong>
      {warnings && mode !== "running" && mode !== "done" ? <b className="olympic-clock">경고 {warnings}번</b> : <ClockPill label="달린 시간" read={() => clock.current} />}
    </div>}
    stageState={mode}
    canvas={{ ref: canvas, label: "육상 트랙 위의 달리기 선수. 레디, 셋 다음에 고 신호가 나오면 버튼을 빠르게 눌러 달려요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{mode === "running" ? "빠르게 누를수록 더 빨리 달려요." : mode === "done" ? "수고했어요!" : "GO! 신호가 나오면 빠르게 눌러요."}</p>
      <button ref={button} type="button" className={`primary-button sprint-button${mode === "running" ? "" : " is-waiting"}`}>{mode === "running" ? "달리기!" : mode === "done" ? "끝!" : "출발 신호를 기다려요"}</button>
    </>}
    dialog={mode === "false" && !out && <LaunchDialog title="너무 빨리 눌렀어요" onClose={() => track.current?.again()} className="olympic-dialog">
      <img src="/olympics/horn.webp" alt="" width="124" height="104" />
      <p>{"출발 소리가 나기 전에 누르면 경고예요.\n한 번 더 받으면 이번 경기는 실격이에요."}</p>
      <div className="olympic-chips"><span className="tab-chip peach">경고 {warnings}번</span><span className="tab-chip grey">남은 기회 {SPRINT.maxFalseStarts - warnings}번</span></div>
      <button type="button" className="primary-button" onClick={() => track.current?.again()}>다시 준비하기</button>
    </LaunchDialog>}>
    <div className="sprint-track" aria-hidden="true"><b>0m</b><span><i ref={bar} /><span ref={face} className="sprint-face" /></span><b>100m</b></div>
    {cue && !error && <div className="arcade-callout sprint-signal" aria-live="assertive" aria-atomic="true">
      <strong className="sprint-cue" key={cue} data-cue={cue}>
        <span aria-hidden="true"><i /><i /><i /></span>
        {cue === "go" ? "GO!" : cue.toUpperCase()}
      </strong>
    </div>}
    {official && (finished !== null || out) && <Callout text={out ? "실격이에요" : olympicSeconds(Math.round(finished! / 10))} good={!out} version={1} />}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
