import { useEffect, useRef, useState } from "react";
import { SHEET, sheetPoints, simulateEnd, type StoneInput, type StonePosition, type ThrowResult } from "../../../shared/curling-physics";
import { CURLING_STONES } from "../../../shared/olympics/judge";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { CurlingController, type SheetMode } from "../../curling/controller";
import { stoneCopy } from "../../screens/Curling";
import { SPORT_CLIPS } from "../sound";
import { Callout, OlympicStage, PowerReadout, Stats, aimLabel, usePlayGate, type OlympicPlayProps } from "./shell";

/** How far the nearest stone lies from the middle of the house. */
const gapText = (sheet: readonly StonePosition[]) => {
  if (!sheet.length) return "없음";
  const metres = Math.min(...sheet.map(stone => Math.hypot(stone.x, stone.y - SHEET.tee)));
  return metres < 1 ? `${Math.round(metres * 100)}cm` : `${metres.toFixed(1)}m`;
};
export function CurlingPlay(props: OlympicPlayProps) {
  const { official, sound } = props;
  const canvas = useRef<HTMLCanvasElement>(null), controller = useRef<CurlingController | null>(null), effects = useRef<ArcadeSound | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [begun] = useState(() => props.begun as StoneInput[]);
  const inputs = useRef<StoneInput[]>([...begun]);
  const gate = usePlayGate();
  const [round, setRound] = useState(0);
  const [sheet, setSheet] = useState<StonePosition[]>(() => simulateEnd(begun).throws.at(-1)?.after ?? []);
  const [thrown, setThrown] = useState(begun.length);
  const [mode, setMode] = useState<SheetMode>("ready");
  const [aim, setAim] = useState(0);
  const [last, setLast] = useState<{ result: ThrowResult; points: number; version: number } | null>(null);
  const [lastPower, setLastPower] = useState<number | null>(null);
  const [hint, setHint] = useState("");
  const [sweeping, setSweeping] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.curling);
    effects.current = audio; audio.activate();
    const from = round ? [] : begun;
    inputs.current = [...from];
    let version = 0;
    try {
      controller.current = new CurlingController(canvas.current!, audio, {
        onMode: setMode, onAim: setAim, onSweep: setSweeping,
        // Kept at once as it left the hand; the sweeping joins it when the stone has stopped.
        onThrow: input => { setLastPower(input.power); setHint(""); latest.current.onProgress([...inputs.current, input], true); },
        onCancel: () => setHint("스톤을 잡고 위로 빠르게 쓸어 올리며 놓아요."),
        onResult: (result, left) => {
          inputs.current = [...inputs.current, result.input];
          const stone = left.find(entry => entry.id === inputs.current.length - 1), points = stone ? sheetPoints([stone]) : 0;
          setSheet(left); setThrown(inputs.current.length); setLast({ result, points, version: ++version });
          if (points) audio.cheer(result.kind === "button" ? 2 : 0); else audio.sad();
          latest.current.onProgress(inputs.current);
          if (inputs.current.length >= CURLING_STONES && latest.current.official) latest.current.onFinish(inputs.current);
        },
      }, CURLING_STONES, from.length ? { sheet: simulateEnd(from).throws.at(-1)!.after, thrown: from.length } : undefined);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "시트를 표시하지 못했어요."); }
    return () => { controller.current?.destroy(); controller.current = null; audio.dispose(); effects.current = null; };
  }, [round, begun]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  const over = thrown >= CURLING_STONES, waiting = mode === "ready" || mode === "holding";
  useEffect(() => { controller.current?.setEnabled(gate.running && !over); }, [gate.running, over, round]);
  function again() { setRound(value => value + 1); setSheet([]); setThrown(0); setLast(null); setLastPower(null); setHint(""); setAim(0); setMode("ready"); }
  const nudge = (step: number) => controller.current?.setAim(aim + step);

  const copy = last && stoneCopy(last.result, last.points), total = sheetPoints(sheet);
  return <OlympicStage sport="curling" gate={gate} inputs={inputs} over={over} seed={0} practiceEnd={again}
    // Leaving while a stone slides lets it stop first, without more sweeping.
    play={{ ...props, onQuit: () => { controller.current?.settle(); props.onQuit(); } }}
    tip="스톤이 움직일 때 얼음 위에서 마우스를 누른 채 앞뒤로 문질러 보세요. 같은 점수면 중앙에 더 가까운 스톤으로 가려요."
    top={<Stats items={[["스톤", `${Math.min(thrown + 1, CURLING_STONES)}/${CURLING_STONES}`], ["지금", `${total}점`], ["중앙까지", gapText(sheet)]]} />}
    stageState={mode}
    canvas={{ ref: canvas, label: "위에서 내려다본 컬링 시트. 얼음을 눌러 방향을 정하고, 아래의 스톤을 위로 쓸어 올리며 놓으면 하우스를 향해 미끄러져요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{mode === "sliding" ? "미끄러지는 동안 얼음을 문지르면 조금 더 멀리 가요." : hint || copy?.detail || "얼음을 눌러 방향을 정한 뒤, 스톤을 잡고 위로 쓸어 올리면서 손을 떼요."}</p>
      <div className="arcade-readout-row">
        <button type="button" className="arcade-nudge" aria-label="방향을 왼쪽으로" disabled={!waiting || over} onClick={() => nudge(-3)}>◀</button>
        <PowerReadout powerLabel="방금 세기" power={lastPower} aim={aimLabel(aim)} />
        <button type="button" className="arcade-nudge" aria-label="방향을 오른쪽으로" disabled={!waiting || over} onClick={() => nudge(3)}>▶</button>
      </div>
    </>}>
    <Callout text={copy ? (last!.points ? `${last!.points}점 자리에 멈췄어요` : copy.title) : ""} good={!!last?.points} version={last?.version ?? 0} shown={mode !== "sliding" && (official || !over)} />
    {!thrown && waiting && <div className="arcade-coach" aria-hidden="true">방향을 정하고, 스톤을 위로 슉!</div>}
    {mode === "sliding" && <div className={`arcade-coach curling-sweep ${sweeping ? "is-on" : ""}`} aria-live="polite">{sweeping ? "쓱쓱! 더 멀리 가는 중" : "얼음을 문지르면 조금 더 멀리 가요"}</div>}
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
