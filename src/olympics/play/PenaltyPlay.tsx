import { useEffect, useRef, useState } from "react";
import type { KickInput, KickResult } from "../../../shared/penalty-engine";
import { OLYMPICS } from "../../../shared/olympics/rules";
import { SHOOTOUT, shootoutKeepers } from "../../../shared/olympics/shootout";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { PenaltyController, type KickMode } from "../../penalty/controller";
import { kickCopy } from "../../screens/Penalty";
import { SPORT_CLIPS } from "../sound";
import { Callout, ClockPill, OlympicStage, PowerReadout, Stats, aimLabel, usePlayGate, type OlympicPlayProps } from "./shell";

/** 승부차기: twenty kicks. Only the time from each whistle to its kick is counted. */
export function PenaltyPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), controller = useRef<PenaltyController | null>(null), effects = useRef<ArcadeSound | null>(null);
  const inputs = useRef<KickInput[]>([]), latest = useRef(props);
  latest.current = props;
  /** Time of the kicks taken, and the whistle that is still running. */
  const spent = useRef(0), whistle = useRef<number | null>(null);
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const [mode, setMode] = useState<KickMode>("intro");
  const [count, setCount] = useState({ kicks: 0, goals: 0 });
  const [last, setLast] = useState<{ result: KickResult; version: number } | null>(null);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const seed = props.seedOf(round);

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.penalty);
    effects.current = audio; audio.activate();
    inputs.current = []; spent.current = 0; whistle.current = null;
    let version = 0;
    try {
      controller.current = new PenaltyController(canvas.current!, audio, {
        onMode: next => { setMode(next); if (next === "intro") whistle.current = null; },
        onWhistle: at => { whistle.current = at; },
        onKick: input => {
          whistle.current = null; spent.current += input.t;
          inputs.current = [...inputs.current, input];
          latest.current.onProgress(inputs.current); setHint("");
        },
        onCancel: () => setHint("공을 잡고 차고 싶은 쪽으로 빠르게 쓸어 올리며 놓아요."),
        onResult: result => {
          setCount(value => ({ kicks: value.kicks + 1, goals: value.goals + Number(result.made) }));
          setLast({ result, version: ++version });
          if (result.made) audio.cheer(result.corner ? 2 : 1); else audio.sad();
          if (inputs.current.length >= SHOOTOUT.kicks && latest.current.official) latest.current.onFinish(inputs.current);
        },
      }, () => shootoutKeepers(seed), false, { windowMs: SHOOTOUT.windowMs, untimed: true, introMs: 800, afterMs: 850, board: `${OLYMPICS.title}  ·  YEGOOM ARCADE` });
    } catch (failure) { setError(failure instanceof Error ? failure.message : "경기장을 표시하지 못했어요."); }
    return () => { controller.current?.destroy(); controller.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  const over = count.kicks >= SHOOTOUT.kicks;
  useEffect(() => { controller.current?.setEnabled(gate.running); }, [gate.running, round]);
  function again() { setRound(value => value + 1); setCount({ kicks: 0, goals: 0 }); setLast(null); setHint(""); setMode("intro"); }

  const copy = last && kickCopy(last.result), shown = mode === "after" || mode === "over", lastInput = last?.result.input ?? null;
  return <OlympicStage sport="penalty" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="마우스로 공을 빠르게 끌어 올릴수록 더 높이 날아가요. 같은 골 수면 더 빨리 찬 사람이 이겨요."
    top={<Stats dark items={[["킥", `${Math.min(count.kicks + 1, SHOOTOUT.kicks)}/${SHOOTOUT.kicks}`], ["골", count.goals]]} />}
    clock={<ClockPill label="차는 데 걸린 시간" read={() => spent.current + (whistle.current === null ? 0 : performance.now() - whistle.current)} />}
    stageState={mode}
    canvas={{ ref: canvas, label: "공 뒤에서 바라본 골대와 좌우로 움직이는 골키퍼. 공을 잡고 차고 싶은 쪽으로 쓸어 올리며 놓으면 슛이 나가요." }}
    bottom={<>
      <p className="arcade-status is-dark" role="status" aria-live="polite">{hint || (last && shown ? copy!.detail : "골키퍼가 처음부터 빠르게 움직여요. 20번을 다 찰 때까지 시간을 재요.")}</p>
      <PowerReadout power={lastInput?.power ?? null} aim={lastInput ? aimLabel(lastInput.aim) : "—"} />
    </>}>
    <Callout text={copy?.title ?? ""} good={!!last?.result.made} version={last?.version ?? 0} shown={shown && (official || !over)} />
    {mode === "intro" && !over && <div className="arcade-callout is-miss" aria-live="polite"><strong>{count.kicks + 1}번째 킥</strong></div>}
    {!count.kicks && (mode === "aiming" || mode === "holding") && <div className="arcade-coach" aria-hidden="true">골키퍼 반대쪽으로 슉!</div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
