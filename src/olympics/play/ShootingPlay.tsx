import { useEffect, useRef, useState, type CSSProperties } from "react";
import { HOLD, HOLD_EVERY, SHOOTING, SHOOTING_TOTAL, pointsText, ringRadius, type GunInput, type GunResult } from "../../../shared/olympics/shooting";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { SPORT_CLIPS } from "../sound";
import type { Breath, ShootingMode, ShootingRange, ShootingScene } from "./shooting-game";
import { STAGE } from "./stage";
import { Callout, ClockPill, OlympicStage, Stats, usePlayGate, type OlympicPlayProps } from "./shell";

export interface ReadyRange { scene: ShootingScene; Range: typeof ShootingRange }

/** Build the actual game canvas before spending a turn, including the lazy chunk and GPU work. */
export async function prepareShooting(signal: AbortSignal): Promise<ReadyRange> {
  let scene: ShootingScene | undefined;
  const prepare = async () => {
    const { ShootingScene, ShootingRange } = await import("./shooting-game");
    signal.throwIfAborted();
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width; canvas.height = STAGE.height;
    scene = new ShootingScene(canvas, signal);
    await scene.ready;
    return { scene, Range: ShootingRange };
  };
  // Neither a lazy import nor GPU compilation supports AbortSignal.
  const cancelled = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  try { return await Promise.race([prepare(), cancelled]); }
  catch (error) { scene?.dispose(); throw error; }
}

const sumOf = (shots: readonly GunResult[]) => shots.reduce((sum, shot) => sum + shot.tenths, 0);
const RINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** The little screen beside every lane: the holes of this sheet, seen up close. */
function ShotMonitor({ shots }: { shots: readonly GunResult[] }) {
  const half = SHOOTING.sheet / 2;
  return <svg className="shooting-monitor" viewBox={`${-half} ${-half} ${SHOOTING.sheet} ${SHOOTING.sheet}`} aria-hidden="true">
    <circle r={SHOOTING.black / 2} fill="#3a3340" />
    {RINGS.map(points => <circle key={points} r={ringRadius(points)} fill="none" stroke={points > 7 ? "#fff" : "#8f8598"} strokeWidth="1" />)}
    {shots.map((shot, index) => <circle key={index} cx={shot.x} cy={-shot.y} r="5" fill={index === shots.length - 1 ? "#ffd23f" : "#f79486"} stroke="#fff" strokeWidth="1.4" />)}
  </svg>;
}
/** The breath button empties while the breath is held and fills again while it is caught. */
const BREATH_TIMES = { "--held": `${HOLD.draw + HOLD.still}ms`, "--caught": `${HOLD_EVERY - HOLD.draw - HOLD.still}ms` } as CSSProperties;
/** 사격: 10 m air pistol, three sheets of eight shots. The clock never rests. */
export function ShootingPlay(props: OlympicPlayProps & { prepared: ReadyRange }) {
  const { official, sound, prepared } = props;
  const trigger = useRef<HTMLButtonElement>(null), lungs = useRef<HTMLButtonElement>(null), range = useRef<ShootingRange | null>(null), effects = useRef<ArcadeSound | null>(null);
  const inputs = useRef<GunInput[]>([]), latest = useRef(props), startedAt = useRef<number | null>(null);
  latest.current = props;
  const gate = usePlayGate(), running = useRef(gate.running);
  running.current = gate.running;
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState(0);
  const [mode, setMode] = useState<ShootingMode>("loading");
  const [loaded, setLoaded] = useState(false);
  const [breath, setBreath] = useState<Breath>("free");
  const [shots, setShots] = useState<GunResult[]>([]);
  const [said, setSaid] = useState<{ text: string; good: boolean; version: number }>({ text: "", good: true, version: 0 });
  const seed = props.seedOf(round);

  // One range for as long as the screen is open: another round of practice only hangs new sheets.
  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.shooting);
    effects.current = audio; audio.activate();
    let taken: GunResult[] = [];
    const say = (text: string, good = true) => setSaid(before => ({ text, good, version: before.version + 1 }));
    inputs.current = []; startedAt.current = null;
    range.current = new prepared.Range(prepared.scene, audio, {
      onMode: next => {
        setMode(next);
        if (next === "count") { taken = []; inputs.current = []; startedAt.current = null; setShots([]); setPhase(0); say(""); }
        // Keep the eighth shot on screen through the recoil and the sheet change.
        if (next === "live" && taken.length) { setPhase(taken.length / SHOOTING.shots); say(""); }
        if (next === "change") {
          const sheet = taken.slice(-SHOOTING.shots);
          say(`${taken.length / SHOOTING.shots}페이즈 ${pointsText(sumOf(sheet))}점`); audio.cheer(taken.length === SHOOTING_TOTAL ? 2 : 1);
        }
        if (next === "over" && latest.current.official) latest.current.onFinish(inputs.current);
      },
      onStart: at => { startedAt.current = at; },
      onLoaded: setLoaded,
      onBreath: setBreath,
      onShot: (input, result) => {
        inputs.current = [...inputs.current, input]; taken = [...taken, result];
        latest.current.onProgress(inputs.current);
        setShots(taken); say(result.tenths ? `${pointsText(result.tenths)}점` : "빗나갔어요", result.tenths >= 90);
      },
    }, latest.current.seedOf(0));
    range.current.setEnabled(running.current);
    return () => { range.current?.destroy(); range.current = null; audio.dispose(); effects.current = null; };
  }, [prepared]);
  useEffect(() => { effects.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { range.current?.setEnabled(gate.running); }, [gate.running]);
  // Both buttons work the moment a thumb lands on them, while the other one still aims.
  useEffect(() => {
    const still = (event: Event) => event.preventDefault();
    const undo = ([[trigger, () => range.current?.fire()], [lungs, () => range.current?.breathe()]] as const).map(([button, act]) => {
      const node = button.current!, press = (event: PointerEvent) => { if (event.button > 0) return; event.preventDefault(); act(); };
      node.addEventListener("pointerdown", press); node.addEventListener("touchstart", still, { passive: false }); node.addEventListener("contextmenu", still);
      return () => { node.removeEventListener("pointerdown", press); node.removeEventListener("touchstart", still); node.removeEventListener("contextmenu", still); };
    });
    return () => undo.forEach(off => off());
  }, []);
  function again() { range.current?.restart(props.seedOf(round + 1)); setRound(value => value + 1); }

  const over = mode === "over", count = shots.length;
  const sheet = shots.slice(phase * SHOOTING.shots, (phase + 1) * SHOOTING.shots);
  const elapsed = () => startedAt.current === null ? 0 : count === SHOOTING_TOTAL ? inputs.current[SHOOTING_TOTAL - 1]!.t : Math.max(0, performance.now() - startedAt.current);
  const aiming = mode === "live" && count < SHOOTING_TOTAL, mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
  return <OlympicStage sport="shooting" stageClass="is-shooting" play={props} gate={gate} inputs={inputs} over={over} seed={seed} practiceEnd={again}
    tip="마우스를 움직여 겨누고 클릭하면 쏴요. 오른쪽 버튼이나 B 키를 누르면 2초 동안 숨을 참아요. 방향키와 스페이스 바로도 겨누고 쏠 수 있어요."
    top={<Stats items={[["페이즈", `${phase + 1}/${SHOOTING.phases}`], ["점수", pointsText(sumOf(shots))]]} />}
    clock={<ClockPill label="시작부터 걸린 시간" read={elapsed} />}
    stageState={mode}
    canvas={{ prepared: prepared.scene.canvas, label: "10m 앞에 종이 표적지가 걸린 사격장. 권총의 가늠쇠를 표적 가운데에 맞추고 쏘기 버튼을 눌러요. 숨 참기 버튼을 누르면 2초 동안 거의 흔들리지 않아요. 가운데에 가까울수록 점수가 높고 10.9점이 가장 높아요." }}
    bottom={<>
      <p className="arcade-status" role="status" aria-live="polite">{mode === "loading" ? "사격장 문을 열고 있어요." : count === SHOOTING_TOTAL ? "24발을 모두 쐈어요." : mode === "change" ? "새 표적지로 바꾸고 있어요." : breath === "held" ? "숨을 참았어요. 지금 쏘세요!" : `${mouse ? "마우스로" : "화면을 밀어"} 겨누고, 숨을 참은 다음 쏘세요.`}</p>
      <ol className="shooting-shots" aria-label={`${phase + 1}페이즈에서 쏜 점수`}>
        {Array.from({ length: SHOOTING.shots }, (_, i) => <li key={i} data-state={sheet[i] ? sheet[i].tenths >= 100 ? "ten" : "done" : i === sheet.length && !over ? "now" : undefined}>{sheet[i] ? pointsText(sheet[i].tenths) : i + 1}</li>)}
      </ol>
      <div className="shooting-buttons">
      <button ref={lungs} type="button" className="shooting-breath" data-breath={aiming ? breath : "off"} style={BREATH_TIMES} onClick={event => { if (!event.detail) range.current?.breathe(); }}>
        <span>{!aiming || breath === "free" ? "숨 참기" : breath === "held" ? "참는 중" : "숨 고르기"}</span></button>
      <button ref={trigger} type="button" data-trigger className={`primary-button shooting-trigger${loaded && mode === "live" ? "" : " is-waiting"}`} onClick={event => { if (!event.detail) range.current?.fire(); }}>
        {over ? "끝!" : mode === "change" ? "잠깐 쉬어요" : mode === "live" ? loaded ? "쏘기!" : "장전 중" : "준비…"}</button>
      </div>
    </>}>
    <div className="shooting-focus" data-on={aiming && breath === "held" ? "" : undefined} aria-hidden="true" />
    <ShotMonitor shots={sheet} />
    <Callout text={said.text} good={said.good} version={said.version} shown={!over || official} />
    {mode === "count" && <div className="arcade-callout is-miss" aria-live="polite"><strong>준비…</strong></div>}
    {mode === "live" && !count && <div className="arcade-coach" aria-hidden="true">노란 점을 가운데로!</div>}
  </OlympicStage>;
}
