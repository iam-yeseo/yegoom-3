import { useEffect, useRef, useState } from "react";
import { BOWLING, startBowling, type BowlInput, type BowlResult, type FrameScore } from "../../../shared/olympics/bowling";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { SPORT_CLIPS } from "../sound";
import type { BowlingLane, BowlingMode } from "./bowling-game";
import { Callout, OlympicStage, PowerReadout, Stats, aimLabel, usePlayGate, type OlympicPlayProps } from "./shell";

/** The ten frames and their sum, over the lane and in the lobby of a game left halfway. */
export function FrameStrip({ frames, current }: { frames: readonly FrameScore[]; current: number | null }) {
  const total = frames.reduce((sum, frame) => sum + (frame.points ?? 0), 0);
  return <ol className="bowling-frames" aria-label={`합계 ${total}점`}>
    {frames.map((frame, index) => <li key={index} data-state={frame.points !== null ? "done" : index === current ? "now" : undefined}>
      <small>{index + 1}</small><b>{frame.points ?? (frame.throws.length ? `${frame.throws[0]}·` : "·")}</b></li>)}
    <li data-state="total"><small>합계</small><b>{total}</b></li>
  </ol>;
}
function bowlCopy(result: BowlResult, turn: number, left: number): { title: string; detail: string; good: boolean } {
  const count = result.fallen.length;
  if (!turn && count === 10) return { title: "스트라이크!", detail: `한 번에 다 쓰러뜨렸어요. 이번 프레임은 ${BOWLING.strike}점이에요.`, good: true };
  if (turn && !left) return { title: "스페어!", detail: "두 번 만에 다 쓰러뜨렸어요. 10점에 첫 번째 점수를 더해요.", good: true };
  if (result.gutterAt !== null) return { title: "거터에 빠졌어요", detail: "방향이 너무 기울었어요. 조금 더 곧게 밀어 보세요.", good: false };
  if (!count) return { title: "하나도 안 맞았어요", detail: "핀이 남은 쪽으로 자리를 옮겨서 굴려 보세요.", good: false };
  return { title: `${count}개 쓰러졌어요`, detail: turn ? "다음 프레임에서 만회해요." : `${left}개 남았어요. 핀이 있는 쪽으로 자리를 옮겨 보세요.`, good: count >= 7 };
}
export function BowlingPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), lane = useRef<BowlingLane | null>(null), effects = useRef<ArcadeSound | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [begun] = useState(() => props.begun as BowlInput[]);
  const inputs = useRef<BowlInput[]>([...begun]);
  const gate = usePlayGate(), running = useRef(gate.running);
  running.current = gate.running;
  const [round, setRound] = useState(0);
  const seed = props.seedOf(round);
  const [frames, setFrames] = useState<{ scores: FrameScore[]; frame: number; turn: number; over: boolean }>(() => {
    const game = startBowling(seed);
    for (const input of begun) game.roll(input);
    return { scores: game.scores(), frame: game.frame, turn: game.turn, over: game.over };
  });
  const [mode, setMode] = useState<BowlingMode>("loading");
  const [pos, setPos] = useState(0);
  const [last, setLast] = useState<{ copy: ReturnType<typeof bowlCopy>; version: number } | null>(null);
  const [lastInput, setLastInput] = useState<BowlInput | null>(null);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");

  // One alley for as long as the screen is open: another round of practice only sets it up again.
  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.bowling);
    effects.current = audio; audio.activate();
    const game = startBowling(latest.current.seedOf(0));
    inputs.current = [...begun];
    for (const input of begun) game.roll(input);
    let version = 0, live = true;
    const failed = (message: string) => { if (live) setError(message); };
    // Three.js comes with the game, not with the rest of the Olympics.
    void import("./bowling-game").then(({ BowlingLane }) => {
      if (!live) return;
      try {
        lane.current = new BowlingLane(canvas.current!, audio, {
          onMode: setMode, onPlace: setPos,
          onRoll: input => { inputs.current = [...inputs.current, input]; latest.current.onProgress(inputs.current); setLastInput(input); setHint(""); setLast(null); },
          onCancel: () => setHint("공을 잡고 레인 쪽으로 빠르게 밀어 올리며 놓아요."),
          onResult: (result, state, before) => {
            const left = before.turn === 0 && result.fallen.length < 10 ? 10 - result.fallen.length : state.scores()[before.frame]!.kind === "spare" ? 0 : 1;
            const copy = bowlCopy(result, before.turn, left);
            setFrames({ scores: state.scores(), frame: state.frame, turn: state.turn, over: state.over });
            setLast({ copy, version: ++version });
            if (copy.good) audio.cheer(result.fallen.length === 10 || before.turn ? 2 : 0); else if (!result.fallen.length) audio.sad();
            if (state.over && latest.current.official) latest.current.onFinish(inputs.current);
          },
          onError: () => failed("볼링장을 불러오지 못했어요. 나갔다가 다시 들어와 주세요."),
        }, game);
        lane.current.setEnabled(running.current);
      } catch { failed("이 기기에서는 3D 볼링장을 표시할 수 없어요."); }
    }, () => failed("볼링장을 불러오지 못했어요. 나갔다가 다시 들어와 주세요."));
    return () => { live = false; lane.current?.destroy(); lane.current = null; audio.dispose(); effects.current = null; };
  }, [begun]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { lane.current?.setEnabled(gate.running); }, [gate.running]);
  function again() { const game = startBowling(props.seedOf(round + 1)); inputs.current = []; lane.current?.restart(game); setRound(value => value + 1); setFrames({ scores: game.scores(), frame: 0, turn: 0, over: false }); setLast(null); setLastInput(null); setHint(""); setPos(0); }

  const over = frames.over && mode !== "rolling", waiting = mode === "ready" || mode === "holding";
  return <OlympicStage sport="bowling" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="레인 아래쪽을 눌러 공의 자리를 옮기고, 공을 잡아 핀 쪽으로 빠르게 밀어 올려요. 스트라이크는 30점, 스페어는 10점에 첫 번째 점수를 더해요."
    top={<Stats items={[["프레임", `${Math.min(frames.frame + 1, BOWLING.frames)}/${BOWLING.frames}`], ["투구", frames.turn ? "두 번째" : "첫 번째"]]} />}
    stageState={mode} stageClass="is-bowling"
    canvas={{ ref: canvas, label: "볼링 레인. 화살표나 레인 아래쪽을 눌러 자리를 정하고, 공을 핀 쪽으로 쓸어 올리며 놓으면 굴러가요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{hint || (mode === "loading" && !error ? "볼링장 문을 열고 있어요." : last && mode !== "rolling" ? last.copy.detail : "좌우로 자리를 정하고, 레인 쪽으로 밀어서 굴려요.")}</p>
      <div className="arcade-readout-row">
        <button type="button" className="arcade-nudge" aria-label="공을 왼쪽으로" disabled={!waiting || over} onClick={() => lane.current?.place(pos - 5)}>◀</button>
        <PowerReadout powerLabel="방금 세기" power={lastInput?.power ?? null} aim={lastInput ? aimLabel(lastInput.aim) : "—"} />
        <button type="button" className="arcade-nudge" aria-label="공을 오른쪽으로" disabled={!waiting || over} onClick={() => lane.current?.place(pos + 5)}>▶</button>
      </div>
    </>}>
    <FrameStrip frames={frames.scores} current={frames.over ? null : frames.frame} />
    <Callout text={last?.copy.title ?? ""} good={!!last?.copy.good} version={last?.version ?? 0} shown={mode !== "holding" && (official || !over)} />
    {!inputs.current.length && waiting && <div className="arcade-coach" aria-hidden="true">공을 핀 쪽으로 슉!</div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
