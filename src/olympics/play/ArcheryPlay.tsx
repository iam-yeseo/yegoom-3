import { useEffect, useRef, useState } from "react";
import { ARCHERY, ARCHERY_TOTAL, shootArrow, type ArrowInput, type ArrowResult } from "../../../shared/olympics/archery";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { SPORT_CLIPS } from "../sound";
import { ArcheryRange, type ArcheryMode, type DrawView } from "./archery-game";
import { Callout, OlympicStage, Stats, usePlayGate, type OlympicPlayProps } from "./shell";
import "./archery.css";

/** "← 바람 2.4m" */
export function WindNote({ force, turn, still = false }: { force: number; /** Degrees clockwise from a wind to the right. */ turn: number; still?: boolean }) {
  return <span className="olympic-note"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ rotate: `${turn}deg` }}>
    {!still && <path d="M4 12h16M13 5l7 7-7 7" />}</svg>바람 {(force / 10).toFixed(1)}m</span>;
}
function arrowDetail(result: ArrowResult, wind: number): string {
  if (result.x10) return "X10! 가장 작은 원 안에 꽂혔어요. 10점이에요.";
  if (!result.points) return "과녁을 벗어났어요. 당기는 힘과 방향을 조금씩 바꿔 보세요.";
  const side = Math.abs(result.x) > Math.abs(result.y), way = side ? (result.x < 0 ? "왼쪽" : "오른쪽") : result.y < 0 ? "아래쪽" : "위쪽";
  if (result.points >= 9) return "아주 좋아요. 이 감각 그대로 한 발 더!";
  return `${way}으로 치우쳤어요.${side && Math.sign(result.x) === Math.sign(wind) ? " 바람이 부는 반대쪽을 노려 보세요." : side ? "" : result.y < 0 ? " 조금 더 당겨 보세요." : " 조금 덜 당겨 보세요."}`;
}
function WindGauge({ wind }: { wind: number }) {
  const speed = (Math.abs(wind) / 10).toFixed(1);
  return <span className="archery-wind" role="img" aria-label={wind ? `바람 ${wind < 0 ? "왼쪽" : "오른쪽"} 초속 ${speed}미터` : "바람 없음"}>
    <b>{wind < 0 ? "←" : wind > 0 ? "→" : "·"}</b>
    <span>{speed} <small>m/s</small></span>
  </span>;
}
const arrowLabel = (arrow: ArrowResult) => arrow.x10 ? "X10" : String(arrow.points);

export function ArcheryPlay(props: OlympicPlayProps) {
  const { sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), range = useRef<ArcheryRange | null>(null), effects = useRef<ArcadeSound | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [begun] = useState(() => props.begun as ArrowInput[]);
  const inputs = useRef<ArrowInput[]>([...begun]);
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const seed = props.seedOf(round);
  const [wind, setWind] = useState(0);
  const [arrows, setArrows] = useState<ArrowResult[]>(() => begun.map((input, index) => shootArrow(input, index, seed)));
  /** The arrow on the string: it lags behind `arrows` while the last one is looked at. */
  const [next, setNext] = useState(begun.length);
  const [mode, setMode] = useState<ArcheryMode>("ready");
  const [last, setLast] = useState<{ result: ArrowResult; detail: string; version: number } | null>(null);
  const [draw, setDraw] = useState<DrawView | null>(null);
  const [lastPower, setLastPower] = useState<number | null>(null);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.archery);
    effects.current = audio; audio.activate();
    const from = round ? [] : begun;
    inputs.current = [...from];
    let version = 0, shown = "";
    try {
      range.current = new ArcheryRange(canvas.current!, audio, {
        onMode: setMode, onWind: setWind,
        // Sixty times a second while the bow is held: only what reads differently is drawn again.
        onDraw: view => { const key = view ? `${view.power}:${view.word}` : ""; if (key !== shown) { shown = key; if (view) setLastPower(view.power); setDraw(view); } },
        onShoot: input => { inputs.current = [...inputs.current, input]; latest.current.onProgress(inputs.current); setHint(""); },
        onResult: (result, index, windAtRelease) => {
          setArrows(list => [...list, result]);
          setLast({ result, detail: arrowDetail(result, windAtRelease), version: ++version });
          if (result.points >= 9) audio.cheer(result.points === 10 ? 2 : 1); else if (!result.points) audio.sad();
          if (index + 1 >= ARCHERY_TOTAL && latest.current.official) latest.current.onFinish(inputs.current);
        },
        onNext: setNext,
        onCancel: () => setHint("화면을 누른 채 아래로 더 길게 당겼다가 놓아요."),
      }, seed, from);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "과녁을 표시하지 못했어요."); }
    return () => { range.current?.destroy(); range.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed, begun]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { range.current?.setEnabled(gate.running); }, [gate.running, round]);
  function again() { setRound(value => value + 1); setArrows([]); setNext(0); setLast(null); setHint(""); setMode("ready"); setLastPower(null); }

  const over = arrows.length >= ARCHERY_TOTAL, turn = Math.min(ARCHERY.rounds - 1, Math.floor(next / ARCHERY.arrows));
  const total = arrows.reduce((sum, arrow) => sum + arrow.points, 0), x10 = arrows.filter(arrow => arrow.x10).length;
  const mine = arrows.slice(turn * ARCHERY.arrows, (turn + 1) * ARCHERY.arrows);
  const windHint = !wind ? "바람이 멎었어요. 가운데를 겨누세요."
    : `바람이 ${wind < 0 ? "왼쪽" : "오른쪽"}으로 불어요. 조금 ${wind < 0 ? "오른쪽" : "왼쪽"}을 겨누세요.`;
  return <OlympicStage sport="archery" play={props} gate={gate} inputs={inputs} over={over && mode === "over"} seed={seed} practiceEnd={again}
    tip="마우스를 누른 채 아래로 당겼다가 놓아요. 놓는 순간의 바람을 보고 반대쪽으로 조금 겨누세요. 가장 안쪽 원은 X10이에요."
    top={<Stats items={[["라운드", `${turn + 1}/${ARCHERY.rounds}`], ["화살", `${Math.min(ARCHERY.arrows, next % ARCHERY.arrows + 1)}/${ARCHERY.arrows}발`], ["합계", `${total}점`]]} />}
    stageState={mode} stageClass={last?.result.x10 ? "is-archery is-x10" : "is-archery"}
    canvas={{ ref: canvas, label: "양궁 과녁과 활. 화면을 누른 채 아래로 당기면 조준점이 나타나고, 손을 떼면 화살이 날아가요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{hint || (last && mode !== "drawing" ? last.detail : windHint)}</p>
      <div className="arcade-readout" aria-label="활을 당긴 정도">
        <div className="arcade-meter"><small>당김</small><span className="arcade-meter-bar"><i style={{ left: `${draw?.power ?? lastPower ?? 0}%`, opacity: draw || lastPower !== null ? 1 : 0, transition: draw ? "none" : undefined }} /></span><b>{draw?.power ?? lastPower ?? "—"}</b></div>
        <div className="arcade-aim"><small>조준</small><b className="archery-word">{draw?.word ?? "당겨서 조준하기"}</b></div>
      </div>
    </>}>
    <div className="archery-hud">
      <WindGauge wind={wind} />
      <div className="archery-round">
        <span className="archery-marks" aria-label={`이번 라운드 화살 점수 ${mine.map(arrowLabel).join(", ") || "없음"}`}>
          {Array.from({ length: ARCHERY.arrows }, (_, i) => {
            const arrow = mine[i];
            return <i key={i} data-hit={arrow?.x10 ? "x10" : arrow ? "shot" : undefined}>{arrow ? arrowLabel(arrow) : "·"}</i>;
          })}
        </span>
        <b aria-label={`누적 X10 ${x10}개`}>X10 <strong>{x10}</strong></b>
      </div>
    </div>
    <Callout text={last ? (last.result.x10 ? "X10 · 10점!" : last.result.points ? `${last.result.points}점!` : "빗나갔어요") : ""} good={(last?.result.points ?? 0) >= 7} version={last?.version ?? 0} shown={mode === "flying" && arrows.length === inputs.current.length} />
    {!arrows.length && mode === "ready" && <div className="arcade-coach" aria-hidden="true">누른 채 아래로 당겼다가 놓기</div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
