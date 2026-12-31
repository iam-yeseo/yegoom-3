import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  CLUBS, GREENWAY, practiceGolfSeed, reachOf, startGolf, type Club, type GolfGame, type GolfHole, type GolfInput,
  type GolfShot, type HoleScore, type Lie, type Spot,
} from "../../../shared/olympics/golf";
import { hazardPaths } from "../../../shared/olympics/golf-hazards";
import { greenSlope } from "../../../shared/olympics/golf-slope";
import { createArcadeSound, type ArcadeSound } from "../../arcade/sound";
import { SPORT_CLIPS } from "../sound";
import type { GolfCourse, GolfMode } from "./golf-game";
import { Callout, OlympicStage, Stats, usePlayGate, type OlympicPlayProps } from "./shell";
import "./golf.css";

const PAR_NAME: Record<number, string> = { [-3]: "알바트로스!", [-2]: "이글!", [-1]: "버디!", 0: "파!", 1: "보기", 2: "더블 보기" };
const LIE: Record<Lie, string> = { green: "그린", fairway: "페어웨이", rough: "러프", sand: "벙커", tree: "나무 아래", water: "물" };

function shotCopy(shot: GolfShot, finished: HoleScore | null, par: number) {
  if (finished) {
    const score = PAR_NAME[finished.strokes - par];
    return finished.holed
      ? { title: finished.strokes === 1 ? "홀인원!" : score ?? `${finished.strokes}타에 성공!`, good: finished.strokes <= par }
      : { title: "8타로 홀 종료", good: false };
  }
  if (shot.splash) return { title: "물에 빠졌어요 +1타", good: false };
  if (shot.out) return { title: "코스 밖으로 +1타", good: false };
  return { title: LIE[shot.lie], good: shot.lie === "green" || shot.lie === "fairway" };
}

function viewOf(game: GolfGame) {
  const hole = game.course[game.hole]!, ball = game.ball;
  return {
    hole, number: game.hole + 1, strokes: game.strokes, wind: game.wind, lie: game.lie, ball,
    slope: greenSlope(hole, ball.x, ball.y),
    metres: Math.hypot(ball.x - hole.cup.x, ball.y - hole.cup.y),
    total: game.scores.reduce((sum, h) => sum + h.strokes, game.strokes),
  };
}
function replay(seed: number, inputs: readonly GolfInput[]) {
  const game = startGolf(seed);
  for (const input of inputs) game.hit(input);
  return game;
}

function CourseMap({ hole, ball, line, dot, aim }: {
  aim(point: Spot): void;
  hole: GolfHole; ball: Spot; line: RefObject<SVGLineElement | null>; dot: RefObject<SVGCircleElement | null>;
}) {
  const path = hole.path.map(({ x, y }) => `${x},${y}`).join(" ");
  const xs = [...hole.path.map(p => p.x), ball.x], ys = [...hole.path.map(p => p.y), ball.y];
  const left = Math.min(...xs) - 65, top = Math.min(...ys) - 48;
  const width = Math.max(...xs) + 65 - left, height = Math.max(...ys) + 48 - top;
  const weight = Math.max(width, height * .6) / 68;
  const [sand, water] = useMemo(() => (["sand", "water"] as const).map(kind =>
    hazardPaths(hole, kind).map(points => `M${points.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}Z`).join("")), [hole]);
  return <svg className="golf-map" viewBox={`${left} ${top} ${width} ${height}`} role="img" aria-label={`${hole.name} 코스 지도`}
    onPointerDown={event => {
      const matrix = event.currentTarget.getScreenCTM();
      if (matrix) aim(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()));
    }}>
    <polyline fill="none" points={path} stroke="#c9ec8a" strokeLinecap="round" strokeLinejoin="round" strokeWidth={hole.width} />
    <path d={sand} fill="#ffe39e" fillRule="evenodd" />
    <path d={water} fill="#5bc8ff" fillRule="evenodd" />
    {hole.trees.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#267960" />)}
    <ellipse cx={hole.green.x} cy={hole.green.y} rx={hole.green.rx} ry={hole.green.ry} fill="#8af49f" />
    <circle cx={hole.cup.x} cy={hole.cup.y} r={weight * 3.7} fill="#f84e51" stroke="white" strokeWidth={weight * 1.5} />
    <line ref={line} stroke="#284747" strokeDasharray={`${weight * 3} ${weight * 2}`} strokeWidth={weight * 2} />
    <circle ref={dot} r={weight * 3.5} fill="white" stroke="#344861" strokeWidth={weight * 1.2} />
  </svg>;
}

export function GolfPlay(props: OlympicPlayProps) {
  const canvas = useRef<HTMLCanvasElement>(null), course = useRef<GolfCourse | null>(null), effects = useRef<ArcadeSound | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [begun] = useState(() => props.begun as GolfInput[]);
  const inputs = useRef<GolfInput[]>([...begun]);
  const gate = usePlayGate(), running = useRef(gate.running);
  running.current = gate.running;
  const [round, setRound] = useState(0);
  const seed = props.official ? props.seedOf(0) : practiceGolfSeed(props.seedOf(0), props.seedOf(round), round);
  const [view, setView] = useState(() => viewOf(replay(seed, begun)));
  const [mode, setMode] = useState<GolfMode>("loading");
  const [club, setClub] = useState<Club>("iron");
  const [overview, setOverview] = useState(true);
  const [last, setLast] = useState({ title: "", good: false, version: 0 });
  const [error, setError] = useState("");
  const fill = useRef<HTMLElement>(null), readout = useRef<HTMLElement>(null), metres = useRef<HTMLElement>(null);
  const direction = useRef<SVGSVGElement>(null), pin = useRef<HTMLButtonElement>(null);
  const line = useRef<SVGLineElement>(null), dot = useRef<SVGCircleElement>(null);

  useEffect(() => {
    const audio = createArcadeSound(latest.current.sound.muted, SPORT_CLIPS.golf);
    effects.current = audio; audio.activate();
    inputs.current = round ? [] : [...begun];
    const game = replay(seed, inputs.current);
    let cancelled = false;
    void import("./golf-game").then(({ GolfCourse }) => {
      if (cancelled) return;
      course.current = new GolfCourse(canvas.current!, audio, {
        onCamera: setOverview,
        onMode(next) {
          setMode(next);
          if (next === "over" && latest.current.official) latest.current.onFinish(inputs.current);
        },
        onReady(next) { setClub(next); setView(viewOf(game)); },
        onMeter(power, distance) {
          fill.current!.style.transform = `scaleX(${power / 100})`;
          readout.current!.textContent = `${power}%`;
          metres.current!.textContent = `${distance.toFixed(distance < 10 ? 1 : 0)}m`;
        },
        onView(cup, yaw, heading, point, reach) {
          pin.current!.style.left = `${cup.x}%`; pin.current!.style.top = `max(var(--pin-top), ${cup.y}%)`;
          pin.current!.classList.toggle("is-right", cup.x > 65);
          direction.current!.style.setProperty("--camera", `${-yaw}rad`);
          dot.current!.setAttribute("cx", String(point.x)); dot.current!.setAttribute("cy", String(point.y));
          line.current!.setAttribute("x1", String(point.x)); line.current!.setAttribute("y1", String(point.y));
          line.current!.setAttribute("x2", String(point.x + reach * Math.sin(heading)));
          line.current!.setAttribute("y2", String(point.y - reach * Math.cos(heading)));
        },
        onHit(input) { inputs.current = [...inputs.current, input]; latest.current.onProgress(inputs.current); },
        onResult(shot, finished) {
          const hole = game.course[finished ? game.scores.length - 1 : game.hole]!;
          const copy = shotCopy(shot, finished, hole.par);
          setLast({ ...copy, version: inputs.current.length });
          setView(current => finished ? { ...current, strokes: finished.strokes, total: viewOf(game).total } : viewOf(game));
        },
      }, game);
      course.current.setEnabled(running.current);
    }).catch(() => { if (!cancelled) setError("3D 코스를 열지 못했어요. 브라우저에서 하드웨어 가속을 켜고 다시 열어 주세요."); });
    return () => { cancelled = true; course.current?.destroy(); course.current = null; audio.dispose(); effects.current = null; };
  }, [round, seed, begun]);
  useEffect(() => { effects.current?.setMuted(props.sound.muted); }, [props.sound.muted]);
  useEffect(() => { course.current?.setEnabled(gate.running); }, [gate.running]);
  function again() { setMode("loading"); setRound(value => value + 1); }
  const { hole, lie } = view;
  const ready = mode === "ready" && gate.running;
  const putting = !overview && club === "putter" && view.metres <= 36;
  const grade = (100 * Math.hypot(view.slope.x, view.slope.y)).toFixed(1);
  const arrow = club === "putter" ? view.slope : view.wind;
  const par = `PAR ${hole.par}`;
  const distance = view.metres.toFixed(view.metres < 10 ? 1 : 0);
  return <OlympicStage sport="golf" stageClass="is-golf" play={props} gate={gate} inputs={inputs} over={mode === "over"} seed={seed} practiceEnd={again}
    tip="코스나 미니맵을 눌러 방향을 정하고 좌우로 밀어 조절해요. 깃발의 거리를 누르면 다시 홀을 겨눠요. 게이지가 원하는 세기에 닿으면 스윙을 눌러요."
    top={<Stats items={[["홀", `${view.number}/${GREENWAY.holes}`], ["이번 홀", `${view.strokes}타`], ["합계", `${view.total}타`]]} />}
    stageState={mode}
    canvas={{ ref: canvas, label: "3D 골프 코스. 좌우로 밀어 방향을 맞추고 클럽과 세기를 골라 스윙하세요." }}
    bottom={<div className="golf-panel">
      <div className="golf-clubs" role="group" aria-label="골프채와 최대 거리">
        {(Object.keys(CLUBS) as Club[]).map(key => <button key={key} type="button" disabled={!ready}
          aria-pressed={key === club} onClick={() => course.current?.pick(key)}>
          {CLUBS[key].name}<small>{Math.round(reachOf(lie, 100, key))}m</small>
        </button>)}
      </div>
      <div className="golf-swing-row">
        <div className="golf-gauge">
          <div><span>세기 <b ref={readout}>1%</b></span><span>{club === "putter" ? "평지 기준" : "비거리"} <b ref={metres}>0m</b></span></div>
          <div className="golf-track"><i ref={fill} /></div>
        </div>
        <button type="button" className="golf-swing" disabled={!ready}
          onPointerDown={event => { if (event.isPrimary && event.button === 0) course.current?.swing(); }}
          onClick={event => { if (!event.detail) course.current?.swing(); }}>스윙</button>
      </div>
    </div>}>
    <div className="golf-info">
      <span><b>{par}</b>{hole.name}</span>
      <span className={club === "putter" ? "golf-grade" : "golf-wind"} aria-label={club === "putter" ? `공 위치의 내리막 경사 ${grade}%` : "바람"}>
        {club === "putter" && "경사"}
        <svg ref={direction} width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"
          style={{ transform: `rotate(calc(${Math.atan2(arrow.y, arrow.x)}rad + var(--camera, 0rad)))`, display: club === "putter" && grade === "0.0" ? "none" : undefined }}>
          <path d="M3 10h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {club === "putter" ? `${grade}%` : `${(view.wind.force / 10).toFixed(1)} m/s`}
      </span>
    </div>
    <button className="golf-pin" ref={pin} hidden={!ready} type="button" data-putting={putting || undefined}
      aria-label={`홀까지 ${distance}m, 홀 방향으로 맞추기`} onClick={() => course.current?.aimAtCup()}>{distance}m</button>
    <CourseMap hole={hole} ball={view.ball} line={line} dot={dot} aim={point => course.current?.aimAt(point)} />
    <button className="golf-view" type="button" aria-pressed={overview} onClick={() => course.current?.toggleCamera()} disabled={!ready}>
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="8" cy="8" r="6"/><path d="m13 13 5 5 M5.5 8h5"/>{overview && <path d="M8 5.5v5"/>}
      </svg>{overview ? "가까이" : "전체 코스"}
    </button>
    <div className="golf-hint">{mode === "loading" ? "코스를 준비하고 있어요" : ready && putting ? <>
      <b>●</b> 점이 빠를수록 급한 내리막
    </> : ready ? <>
      <b>{view.strokes ? LIE[lie] : "티샷"}</b> {overview ? "코스를 눌러 조준" : "좌우로 밀어 조준"}
    </> : null}</div>
    <Callout text={last.title} good={last.good} version={last.version} shown={mode === "result"} />
    {error && <p className="arcade-play-error" role="alert">{error}</p>}
  </OlympicStage>;
}
