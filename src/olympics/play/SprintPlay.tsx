import { useEffect, useRef, useState } from "react";
import { SPRINT, type SprintInput } from "../../../shared/olympics/sprint";
import { olympicSeconds } from "../../../shared/olympics/text";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { Avatar, largeArtSrc, useCharacter } from "../../components/UI";
import { LaunchDialog } from "../../launch-gift";
import { SPORT_CLIPS } from "../sound";
import { SprintTrack, type SprintMode } from "./sprint-game";
import { Callout, ClockPill, OlympicStage, Stats, usePlayGate, type OlympicPlayProps } from "./shell";

/** 100m 달리기: wait for the gun, then one button as fast as fingers go. */
export function SprintPlay({ username, ...props }: OlympicPlayProps & { username: string }) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), track = useRef<SprintTrack | null>(null), effects = useRef<ArcadeSound | null>(null);
  const inputs = useRef<SprintInput[]>([]), latest = useRef(props), clock = useRef(0);
  latest.current = props;
  const bar = useRef<HTMLElement>(null), face = useRef<HTMLSpanElement>(null), button = useRef<HTMLButtonElement>(null);
  const runner = largeArtSrc(useCharacter(username));
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const [mode, setMode] = useState<SprintMode>("set");
  const [warnings, setWarnings] = useState(0);
  const [finished, setFinished] = useState<number | null>(null);
  /** "출발!" stands for a moment only: the runner is what to look at. */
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
          if (next === "set") { clock.current = 0; show(0); } else if (next === "running") after = window.setTimeout(() => setCalled(false), 900);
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
      }, seed, runner);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "경기장을 표시하지 못했어요."); }
    // Space and Enter run too; a held key counts once.
    const key = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== " " && event.key !== "Enter") || document.querySelector("dialog[open]")) return;
      event.preventDefault(); track.current?.tap();
    };
    window.addEventListener("keydown", key);
    return () => { clearTimeout(after); window.removeEventListener("keydown", key); track.current?.destroy(); track.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed, runner]);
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
  function again() { setRound(value => value + 1); setWarnings(0); setFinished(null); setMode("set"); }

  const out = warnings >= SPRINT.maxFalseStarts, over = mode === "done" || out && official;
  return <OlympicStage sport="sprint" stageClass="is-sprint" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="스페이스 바나 엔터 키를 빠르게 눌러도 달려요. 출발 소리가 나기 전에 누르면 경고를 받아요."
    top={official ? <strong className="olympic-play-title">100m 달리기</strong> : <Stats items={[["연습", "100m 달리기"]]} />}
    clock={warnings && mode !== "running" && mode !== "done" ? <b className="olympic-clock">경고 {warnings}번</b> : <ClockPill label="달린 시간" read={() => clock.current} />}
    stageState={mode}
    canvas={{ ref: canvas, label: "관중이 있는 육상 트랙과 내 캐릭터. 출발 소리가 울리면 아래 버튼을 빠르게 눌러 달려요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{mode === "running" ? "빠르게 누를수록 더 빨리 달려요." : mode === "done" ? "수고했어요!" : "출발 소리는 매번 다른 때에 울려요."}</p>
      <button ref={button} type="button" className={`primary-button sprint-button${mode === "running" ? "" : " is-waiting"}`}>{mode === "running" ? "달리기!" : mode === "done" ? "끝!" : "출발 소리를 기다려요"}</button>
    </>}
    dialog={mode === "false" && !out && <LaunchDialog title="너무 빨리 눌렀어요" onClose={() => track.current?.again()} className="olympic-dialog">
      <img src="/olympics/horn.webp" alt="" width="124" height="104" />
      <p>{"출발 소리가 나기 전에 누르면 경고예요.\n한 번 더 받으면 이번 경기는 실격이에요."}</p>
      <div className="olympic-chips"><span className="tab-chip peach">경고 {warnings}번</span><span className="tab-chip grey">남은 기회 {SPRINT.maxFalseStarts - warnings}번</span></div>
      <button type="button" className="primary-button" onClick={() => track.current?.again()}>다시 준비하기</button>
    </LaunchDialog>}>
    <div className="sprint-track" aria-hidden="true"><b>0</b><span><i ref={bar} /><span ref={face} className="sprint-face"><Avatar username={username} size={24} /></span></span><b>100m</b></div>
    {mode === "set" && !error && <div className="arcade-callout is-miss" aria-live="polite"><strong>준비…</strong></div>}
    <Callout text={called ? "출발!" : finished !== null ? olympicSeconds(Math.round(finished / 10)) : out ? "실격이에요" : ""} good={!out} version={mode === "running" ? 1 : mode === "done" ? 2 : 0} shown={called || mode !== "set" && mode !== "running" && official} />
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
