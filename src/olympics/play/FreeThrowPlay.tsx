import { useEffect, useRef, useState } from "react";
import { freeThrowRate, OLYMPIC_FREETHROW_MS } from "../../../shared/olympics/judge";
import { rateText } from "../../../shared/olympics/text";
import type { FreeThrowShotInput } from "../../../shared/types";
import type { ShotInput, ShotResult } from "../../../shared/freethrow-physics";
import { FreeThrowController } from "../../freethrow/controller";
import { createFreeThrowSound, type FreeThrowSound } from "../../freethrow/sound";
import { shotCopy } from "../../screens/FreeThrow";
import { SPORT_CLIPS } from "../sound";
import { Callout, OlympicStage, PowerReadout, aimLabel, usePlayGate, type OlympicPlayProps } from "./shell";

const SECONDS = OLYMPIC_FREETHROW_MS / 1000;
/** 자유투: thirty seconds at a hoop that stands still. */
export function FreeThrowPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), controller = useRef<FreeThrowController | null>(null), effects = useRef<FreeThrowSound | null>(null);
  const inputs = useRef<FreeThrowShotInput[]>([]), latest = useRef(props), handed = useRef(false);
  latest.current = props;
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(SECONDS);
  const [count, setCount] = useState({ thrown: 0, landed: 0, made: 0 });
  const [last, setLast] = useState<{ result: ShotResult; version: number } | null>(null);
  const [lastInput, setLastInput] = useState<ShotInput | null>(null);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    const audio = createFreeThrowSound(latest.current.sound.muted, SPORT_CLIPS.freethrow);
    effects.current = audio; audio.activate();
    inputs.current = []; handed.current = false;
    let version = 0, streak = 0;
    try {
      controller.current = new FreeThrowController(canvas.current!, audio, {
        onStart: setStartedAt,
        onThrow: (input, t) => {
          inputs.current = [...inputs.current, { power: input.power, aim: input.aim, t }];
          latest.current.onProgress(inputs.current);
          setLastInput(input); setHint(""); setCount(value => ({ ...value, thrown: value.thrown + 1 }));
        },
        onCancel: () => setHint("공을 아래로 당겼다가 위로 빠르게 쓸어 올리며 놓아요."),
        onResult: result => {
          streak = result.made ? streak + 1 : 0;
          setCount(value => ({ ...value, landed: value.landed + 1, made: value.made + Number(result.made) }));
          setLast({ result, version: ++version });
          if (result.made) audio.cheer(streak); else if (result.kind !== "rim-out") audio.sad();
        },
      }, { slot: 0, official: true, movingHoop: false });
    } catch (failure) { setError(failure instanceof Error ? failure.message : "코트를 표시하지 못했어요."); }
    return () => { controller.current?.destroy(); controller.current = null; audio.dispose(); effects.current = null; };
  }, [round]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  // From the first ball the clock runs on, whatever else happens on screen.
  useEffect(() => {
    if (startedAt === null) return;
    const left = () => Math.max(0, OLYMPIC_FREETHROW_MS - (performance.now() - startedAt));
    let timer = 0;
    const tick = () => { const rest = left(), next = Math.ceil(rest / 1000); setSeconds(next); if (next) timer = window.setTimeout(tick, Math.max(1, rest - (next - 1) * 1000)); };
    const remaining = left(), run = bar.current?.animate([{ transform: `scaleX(${remaining / OLYMPIC_FREETHROW_MS})` }, { transform: "scaleX(0)" }], { duration: remaining, fill: "forwards" });
    tick();
    return () => { clearTimeout(timer); run?.cancel(); };
  }, [startedAt]);
  const timeUp = seconds === 0, over = timeUp && count.landed >= count.thrown;
  useEffect(() => { controller.current?.setEnabled(gate.running && !timeUp); }, [gate.running, timeUp, round]);
  useEffect(() => {
    if (!over || handed.current || !official) return;
    handed.current = true;
    latest.current.onFinish(inputs.current);
  }, [over, official]);
  function again() { setRound(value => value + 1); setStartedAt(null); setSeconds(SECONDS); setCount({ thrown: 0, landed: 0, made: 0 }); setLast(null); setLastInput(null); setHint(""); }

  const copy = last && shotCopy(last.result);
  const rate = count.landed ? `${count.landed}개를 던져 ${count.made}골, 성공률 ${rateText(freeThrowRate(count.made, count.landed))}` : "";
  return <OlympicStage sport="freethrow" play={props} gate={gate} inputs={inputs} over={over} seed={0} practiceEnd={again}
    tip="공을 드래그하다 놓기 직전의 속도로 슛의 세기를 조절해요. 같은 골 수면 성공률이 높은 사람이 이겨요."
    top={<div className={`freethrow-clock${seconds <= 5 ? " is-ending" : ""}`} role="timer" aria-label={`남은 시간 ${seconds}초, ${count.made}골`}>
      <span className="freethrow-clock-bar"><i ref={bar} /></span>
      <b className="freethrow-clock-time">{seconds}<span>초</span></b>
      <b className="freethrow-clock-goals">{count.made}<span>골</span></b>
    </div>}
    canvas={{ ref: canvas, label: "움직이지 않는 농구 골대와 손에 든 농구공. 공을 아래로 당겼다가 위로 쓸어 올리며 놓으면 슛이 나가요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{hint || rate || `첫 공을 잡는 순간부터 ${SECONDS}초예요. 넣을 수 있는 만큼 계속 던지세요!`}</p>
      <PowerReadout power={lastInput?.power ?? null} aim={lastInput ? aimLabel(lastInput.aim) : "—"} />
    </>}>
    <Callout text={copy?.title ?? ""} good={!!last?.result.made} version={last?.version ?? 0} shown={!timeUp} />
    {!count.thrown && startedAt === null && <div className="arcade-coach" aria-hidden="true">아래로 당겼다가 위로 슉!</div>}
    {timeUp && official && <div className="arcade-lock"><span>{over ? `시간 끝! ${count.made}골` : "시간 끝! 마지막 공이 날아가는 중…"}</span></div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
