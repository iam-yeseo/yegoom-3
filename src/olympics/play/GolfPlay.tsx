import { useEffect, useRef, useState } from "react";
import { COURSE, GREENWAY, type GolfGame, type GolfInput, type GolfShot, type GolfWind, type HoleScore, type Lie } from "../../../shared/olympics/golf";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { SPORT_CLIPS } from "../sound";
import { WindNote } from "./ArcheryPlay";
import { GOLF, GolfCourse, metresLeft, startGolf, type GolfAimView, type GolfMode } from "./golf-game";
import { Callout, OlympicStage, PowerReadout, Stats, aimLabel, usePlayGate, type OlympicPlayProps } from "./shell";

const PAR_NAME: Record<number, string> = { [-3]: "알바트로스!", [-2]: "이글!", [-1]: "버디!", 0: "파!", 1: "보기", 2: "더블 보기" };
/** What the next shot is played from. */
const LIE_TEXT: Record<Lie, string> = {
  green: "그린이에요. 살짝 당겨서 홀 쪽으로 굴려요.", fairway: "공을 뒤로 당겼다가 놓으면 반대쪽으로 날아가요.", rough: "풀이 길어서 조금 덜 날아가요.",
  sand: "모래에 빠졌어요. 평소보다 세게 쳐야 해요.", tree: "나무 옆이에요. 조금 덜 날아가요.", water: "",
};
function shotCopy(shot: GolfShot, finished: HoleScore | null, par: number): { title: string; detail: string; good: boolean } {
  if (finished) return finished.holed
    ? { title: finished.strokes === 1 ? "홀인원!" : `${finished.strokes}타에 넣었어요`, detail: `기준은 ${par}타예요. ${PAR_NAME[finished.strokes - par] ?? "다음 홀에서 만회해요."}`, good: finished.strokes <= par }
    : { title: "다음 홀로 가요", detail: `한 홀은 ${GOLF.maxStrokes}타까지만 세요.`, good: false };
  if (shot.splash) return { title: "물에 빠졌어요", detail: "물에 빠지면 1타를 더하고, 친 자리에서 다시 쳐요.", good: false };
  if (shot.lie === "sand") return { title: "모래에 빠졌어요", detail: LIE_TEXT.sand, good: false };
  if (shot.lie === "green") return { title: shot.putt ? "조금 더!" : "그린에 올렸어요", detail: LIE_TEXT.green, good: !shot.putt };
  return { title: shot.lie === "fairway" ? "좋은 자리예요" : "풀숲에 멈췄어요", detail: LIE_TEXT[shot.lie], good: shot.lie === "fairway" };
}
interface View { hole: number; strokes: number; total: number; metres: number; wind: GolfWind; lie: Lie; over: boolean }
const viewOf = (game: GolfGame): View => ({ hole: game.hole, strokes: game.strokes, total: game.scores.reduce((sum, hole) => sum + hole.strokes, 0) + (game.over ? 0 : game.strokes),
  metres: metresLeft(game), wind: game.wind, lie: game.lie, over: game.over });
const replay = (seed: number, inputs: readonly GolfInput[]) => { const game = startGolf(seed); for (const input of inputs) game.hit(input); return game; };

/** 골프: nine holes seen from above. */
export function GolfPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), course = useRef<GolfCourse | null>(null), effects = useRef<ArcadeSound | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [begun] = useState(() => props.begun as GolfInput[]);
  const inputs = useRef<GolfInput[]>([...begun]);
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const seed = props.seedOf(round);
  const [view, setView] = useState<View>(() => viewOf(replay(seed, begun)));
  const [mode, setMode] = useState<GolfMode>("ready");
  const [aim, setAim] = useState<GolfAimView | null>(null);
  const [lastAim, setLastAim] = useState<GolfAimView | null>(null);
  const [last, setLast] = useState<{ copy: ReturnType<typeof shotCopy>; version: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.golf);
    effects.current = audio; audio.activate();
    inputs.current = round ? [] : [...begun];
    const game = replay(seed, inputs.current);
    let version = 0, held: GolfAimView | null = null;
    try {
      course.current = new GolfCourse(canvas.current!, audio, {
        onMode: setMode,
        onAim: next => {
          if (next) held = next; else if (held) setLastAim(held);
          setAim(current => (current?.power === next?.power && current?.off === next?.off ? current : next));
        },
        onHit: input => { inputs.current = [...inputs.current, input]; latest.current.onProgress(inputs.current); },
        onResult: (shot, state, finished) => {
          const hole = finished ? state.scores.length - 1 : state.hole, copy = shotCopy(shot, finished, COURSE[hole]!.par);
          // The finished hole stays on show, counters and all, until the next one opens.
          setView(current => ({ ...viewOf(state), ...(finished ? { hole: current.hole, wind: current.wind, metres: 0, strokes: finished.strokes, total: state.scores.reduce((sum, entry) => sum + entry.strokes, 0) } : {}) }));
          setLast({ copy, version: ++version });
          if (finished?.holed) audio.cheer(finished.strokes < COURSE[hole]!.par ? 2 : 1); else if (shot.splash) audio.sad();
          if (state.over && latest.current.official) latest.current.onFinish(inputs.current);
        },
        onHole: () => { setView(viewOf(game)); setLast(null); },
      }, game);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "코스를 표시하지 못했어요."); }
    return () => { course.current?.destroy(); course.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed, begun]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { course.current?.setEnabled(gate.running); }, [gate.running, round]);
  function again() { setView(viewOf(startGolf(props.seedOf(round + 1)))); setRound(value => value + 1); setLast(null); setAim(null); setLastAim(null); setMode("ready"); }

  const over = view.over && mode === "over", shown = aim ?? lastAim, par = COURSE[view.hole]!.par;
  return <OlympicStage sport="golf" stageClass="is-golf" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="마우스를 누른 채 보내려는 곳의 반대쪽으로 당겼다가 놓아요. 길게 당길수록 멀리 가고, 물에 빠지면 1타를 더해요."
    top={<Stats items={[["홀", `${view.hole + 1}/${GREENWAY.holes}`], ["이번 홀", `${view.strokes}타`], ["합계", `${view.total}타`]]} />}
    stageState={mode}
    canvas={{ ref: canvas, label: "위에서 내려다본 골프 코스. 화면을 누른 채 보내려는 곳의 반대쪽으로 당겼다가 놓으면 공이 날아가요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{last && mode !== "aiming" ? last.copy.detail : view.lie === "fairway" && !view.strokes ? `기준 ${par}타 홀이에요. ${LIE_TEXT.fairway}` : LIE_TEXT[view.lie]}</p>
      <PowerReadout power={shown?.power ?? null} aim={shown ? aimLabel(shown.off) : "—"} />
    </>}>
    <div className="olympic-notes">
      <WindNote force={view.wind.force} turn={view.wind.turn * 22.5} />
      <span className="olympic-note">{view.metres ? `홀까지 ${view.metres}m` : "홀아웃"}</span>
    </div>
    <Callout text={last?.copy.title ?? ""} good={!!last?.copy.good} version={last?.version ?? 0} shown={mode === "moving" && (official || !over)} />
    {!inputs.current.length && mode === "ready" && <div className="arcade-coach" aria-hidden="true">누른 채 뒤로 당겼다가 놓기</div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
