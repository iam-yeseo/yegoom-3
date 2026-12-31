import { useEffect, useRef, useState } from "react";
import { BOOTH, SHOOTING, type GunInput, type GunResult } from "../../../shared/olympics/shooting";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { SPORT_CLIPS } from "../sound";
import { ShootingBooth, type ShootingMode } from "./shooting-game";
import { Callout, ClockPill, OlympicStage, Stats, usePlayGate, type OlympicPlayProps } from "./shell";

const TITLE: Record<GunResult["zone"], string> = { head: "급소 +2점!", chest: "급소 +2점!", body: "+1점", miss: "빗나갔어요" };
/** 사격: ten bullets at the dolls that come up. The clock never rests. */
export function ShootingPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), booth = useRef<ShootingBooth | null>(null), effects = useRef<ArcadeSound | null>(null);
  const inputs = useRef<GunInput[]>([]), latest = useRef(props), startedAt = useRef<number | null>(null);
  latest.current = props;
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const [mode, setMode] = useState<ShootingMode>("count");
  const [shots, setShots] = useState<GunResult[]>([]);
  const [error, setError] = useState("");
  const seed = props.seedOf(round);

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.shooting);
    effects.current = audio; audio.activate();
    inputs.current = []; startedAt.current = null;
    try {
      booth.current = new ShootingBooth(canvas.current!, audio, {
        onMode: next => { setMode(next); if (next === "over" && latest.current.official) latest.current.onFinish(inputs.current); },
        onStart: at => { startedAt.current = at; },
        onShot: (input, result) => {
          inputs.current = [...inputs.current, input];
          latest.current.onProgress(inputs.current);
          setShots(list => [...list, result]);
          if (result.points === 2) audio.cheer(0);
        },
      }, seed);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "사격장을 표시하지 못했어요."); }
    return () => { booth.current?.destroy(); booth.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { booth.current?.setEnabled(gate.running); }, [gate.running, round]);
  function again() { setRound(value => value + 1); setShots([]); setMode("count"); }

  const over = mode === "over", left = BOOTH.bullets - shots.length, last = shots[shots.length - 1], points = shots.reduce((sum, shot) => sum + shot.points, 0);
  const elapsed = () => {
    if (startedAt.current === null) return 0;
    const at = left ? performance.now() - startedAt.current : inputs.current[inputs.current.length - 1]!.t;
    return Math.max(0, at - SHOOTING.firstMs);
  };
  return <OlympicStage sport="shooting" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="표적을 마우스로 겨누고 클릭하면 바로 쏴요. 같은 점수면 10발을 더 빨리 쏜 사람이 이겨요."
    top={<Stats items={[["총알", `${Math.min(shots.length + 1, BOOTH.bullets)}/${BOOTH.bullets}`], ["점수", `${points}점`]]} />}
    clock={<ClockPill label="첫 표적부터 걸린 시간" read={elapsed} />}
    stageState={mode}
    canvas={{ ref: canvas, label: "선반 뒤에서 인형 표적이 올라오는 사격장. 표적을 누르면 그 자리에 쏴요. 얼굴과 가슴의 과녁은 2점, 나머지는 1점이에요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">표적이 내려가기 전에 눌러서 쏘세요.<br />머리와 명치는 2점, 나머지는 1점이에요.</p>
      <div className="shooting-bullets" aria-label={`남은 총알 ${left}발`}>
        <small>쏜 총알</small><small>남은 총알</small>
        <span>{Array.from({ length: BOOTH.bullets }, (_, i) => <i key={i} className={shots[i] ? `is-${shots[i].points === 2 ? "vital" : shots[i].points ? "body" : "miss"}` : i === shots.length ? "is-now" : ""} />)}</span>
        <b>{left}발</b>
      </div>
    </>}>
    <Callout text={last ? TITLE[last.zone] : ""} good={!!last?.points} version={shots.length} shown={!over || official} />
    {mode === "count" && <div className="arcade-callout is-miss" aria-live="polite"><strong>준비…</strong></div>}
    {mode === "live" && !shots.length && <div className="arcade-coach" aria-hidden="true">올라온 표적을 톡!</div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
