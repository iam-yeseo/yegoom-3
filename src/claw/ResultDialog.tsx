import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { CLAW_RULES, DOLL_GRADES, type DollGrade } from "../../shared/balance";
import { DOLL_COUNT, MACHINE } from "../../shared/claw-physics";
import { dollName, gradeOf } from "../../shared/dolls";
import type { ClawResult } from "../../shared/types";
import { CloseIcon } from "../components/UI";
import { anim, openSheet, reduced } from "../motion";
import { object, subject } from "../myroom/words";
import { COMPACT, DollPicture, GradeChip, NewBadge, Star, Stars, useMedia } from "./Grade";
import "./result.css";

/** One kind of doll among the prizes. `total` is unknown for an operator and for receipts of before the collection. */
interface Won { id: number; grade: DollGrade | null; count: number; total: number | null; isNew: boolean }
/** Every kind once, the rarest first. */
export function wonKinds({ prizes, before }: Pick<ClawResult, "prizes" | "before">): Won[] {
  return [...new Set(prizes.map(doll => doll.type))].map(id => {
    const count = prizes.filter(doll => doll.type === id).length, had = before?.[id];
    return { id, grade: gradeOf(id), count, total: had === undefined ? null : had + count, isNew: had === 0 };
  }).sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0) || a.id - b.id);
}
const counted = ({ count, total }: Won, now = "이번에") => `${now} ${count}개${total === null ? "" : ` · 지금까지 ${total}개`}`;

function missed(result: ClawResult) {
  const dropped = result.reason === "lift-drop" || result.reason === "travel-drop";
  const close = result.reason === "travel-drop" && result.released && result.released.x < .35;
  // Nothing lies under the claw left of the divider: no doll there could have been missed.
  const chute = !dropped && result.x * MACHINE.width < MACHINE.leftWall;
  return {
    eyebrow: close ? "SO CLOSE!" : "ONE MORE TRY!",
    title: result.reason === "lift-drop" ? "들어 올리다 미끄러졌어요" : result.reason === "travel-drop" ? (close ? "아깝다, 배출구 바로 앞!" : "옮기다가 떨어졌어요") : chute ? "여기는 배출구 위예요!" : "조금만 더 가까이!",
    text: dropped ? "떨어진 인형은 그 자리에 그대로 남아요. 배출구 쪽으로 옮겨 놓았다면 다음 판에 노려 보세요!"
      : chute ? "집게가 빈 배출구로 내려갔어요. 오른쪽 화살표로 인형 위까지 옮긴 다음 내려 보세요."
      : result.stop !== null ? "집게를 너무 일찍 멈췄을지도 몰라요. 인형의 가운데를 깊숙이 감싸야 해요."
      : "집게가 인형을 제대로 감싸지 못했어요. 옆 인형에 집게발이 걸리지 않는 자리를 노려 보세요.",
  };
}

interface Actions {
  /** Closes the result: the machine is ready for the next play. */
  onClose: () => void;
  onBook: () => void;
  /** To the room, with this doll in hand. Nobody but a player has a room to put it in. */
  onShow?: (id: number) => void;
}
interface Props extends Actions { result: ClawResult; message: string; admin: boolean; quiet: boolean; onShown: () => void }

export function ResultDialog({ onShown, ...props }: Props) {
  // What the result looked like when it came: seen before, it only says what it was.
  const [quiet] = useState(props.quiet);
  const shown = useRef(onShown); shown.current = onShown;
  useEffect(() => shown.current(), []);
  const kinds = wonKinds(props.result);
  return kinds[0]?.grade === 4 ? <Legendary {...props} quiet={quiet} kinds={kinds}/> : <Usual {...props} quiet={quiet} kinds={kinds}/>;
}

function useDialog(onEscape: () => void): RefObject<HTMLDialogElement | null> {
  const dialog = useRef<HTMLDialogElement>(null), escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const node = dialog.current!, close = openSheet(node);
    const cancel = (event: Event) => { event.preventDefault(); escape.current(); };
    node.addEventListener("cancel", cancel);
    node.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
    return () => { node.removeEventListener("cancel", cancel); close(); };
  }, []);
  return dialog;
}

/** What the play paid, or that a test pays nothing. */
function Rewards({ result, admin }: { result: ClawResult; admin: boolean }) {
  if (admin) return <p className="claw-admin-no-reward">보상 없음 · 운영자 테스트</p>;
  const dolls = result.prizes.length;
  return <>
    <dl className="claw-result-rewards">
      <div><dt>점수</dt><dd>+{result.points}점</dd></div><div><dt>골드</dt><dd>+{result.gold}G</dd></div>
    </dl>
    {Boolean(result.clearBonus) && <p className="claw-clear-bonus">인형 {dolls}개 {dolls * CLAW_RULES.dollScore}점·{dolls * CLAW_RULES.dollGold}G + 클리어 {result.clearBonus}점·{result.clearGold}G</p>}
  </>;
}
const WonCards = ({ kinds, burst }: { kinds: Won[]; burst?: RefObject<HTMLSpanElement | null> }) => <ul className="claw-won">{kinds.map((won, i) =>
  <li key={won.id} data-grade={won.grade ?? undefined}>
    <span className="claw-won-art"><DollPicture id={won.id} eager/>{!i && burst && <Burst stars={burst}/>}</span>
    <div><strong>{dollName(won.id)}{won.isNew && <NewBadge/>}</strong>
      <p>{won.grade && <GradeChip grade={won.grade}/>}<span>{counted(won, "이번")}</span></p></div>
  </li>)}</ul>;

/** Seven stars around a hero, where they come to rest (from the middle of the picture, in percent of it). */
const BURST = [[-40, -30, 11], [-22, -52, 14], [27, -51, 12], [46, -12, 15], [42, 27, 11], [-32, 42, 12], [-52, 12, 10]] as const;
const Burst = ({ stars }: { stars: RefObject<HTMLSpanElement | null> }) => <span className="claw-burst" ref={stars} aria-hidden="true">
  {BURST.map(([x, y, size]) => <i key={x} style={{ "--x": `${x}%`, "--y": `${y}%` } as CSSProperties}><Star size={size}/></i>)}</span>;

function Usual({ result, message, admin, quiet, kinds, onClose, onBook }: Omit<Props, "onShown"> & { kinds: Won[] }) {
  const dialog = useDialog(onClose), compact = useMedia(COMPACT);
  const particles = useRef<HTMLDivElement>(null), burst = useRef<HTMLSpanElement>(null), doll = useRef<HTMLSpanElement>(null);
  const cleared = result.cleared ?? Boolean(result.clearBonus);
  const won = kinds[0], one = kinds.length === 1 && won!.count === 1 && !cleared ? won! : null, hero = won?.grade === 3;
  useEffect(() => {
    if (quiet || reduced() || !won) return;
    const effects = [
      // Particles and stars stay inside this native dialog's top layer.
      ...Array.from(particles.current?.children ?? [], (particle, i) => {
        const angle = (Math.PI * 2 * i) / 12;
        return anim(particle, [{ transform: "translate(0,0) scale(.4)", opacity: 1 },
          { transform: `translate(${Math.cos(angle) * 100}px,${Math.sin(angle) * 70 - 25}px) rotate(${i * 30}deg) scale(1)`, opacity: 1, offset: .45 },
          { transform: `translate(${Math.cos(angle) * 115}px,${Math.sin(angle) * 70 + 55}px) rotate(${i * 50}deg) scale(.8)`, opacity: 0 }], { dur: 1100 });
      }),
      ...Array.from(burst.current?.children ?? [], star => anim(star, [
        { left: "50%", top: "50%", scale: ".2", rotate: "-90deg", opacity: 0 }, { scale: "1.35", opacity: 1, offset: .55 },
        { scale: "1", rotate: "0deg", opacity: 1 }], { dur: 1000, delay: 160, fill: "backwards" })),
      hero && anim(doll.current, [{ translate: "0 0", scale: "1" }, { translate: "0 4px", scale: "1.05 .92", offset: .15 },
        { translate: "0 -20px", scale: ".97 1.05", offset: .45 }, { translate: "0 0", scale: "1.04 .95", offset: .78 }, { translate: "0 0", scale: "1" }], { dur: 760, delay: 200, fill: "none" }),
    ];
    return () => effects.forEach(effect => effect && effect.cancel());
  }, []);
  const miss = won ? null : missed(result);
  const eyebrow = cleared ? "ALL CLEAR!" : !one ? miss?.eyebrow ?? "DOUBLE CATCH!" : hero ? "HERO CATCH!" : "GOOD CATCH!";
  const title = cleared ? `${DOLL_COUNT}개 모두 꺼냈어요!` : miss ? miss.title : !one ? `한 번에 ${result.prizes.length}개!`
    : compact ? one.isNew ? `새 ${hero ? DOLL_GRADES[3].name : "인형"}을 만났어요!` : "인형을 데려왔어요!"
    : one.isNew ? `${dollName(one.id)}, 처음 만났어요!` : `${object(dollName(one.id))} 데려왔어요`;
  const heading = <h2 id="claw-result-title">{title}</h2>;
  const art = one && <div className="claw-result-art" data-grade={one.grade ?? undefined}>
    <span ref={doll}><DollPicture id={one.id} eager/></span>
    {hero && <Burst stars={burst}/>}
    {one.isNew && !compact && <NewBadge/>}
    {!hero && !quiet && !reduced() && <div className="claw-result-confetti" ref={particles} aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div>}
  </div>;
  return <dialog className="claw-result" ref={dialog} data-kind={miss ? "miss" : one ? "one" : "many"} aria-labelledby="claw-result-title" aria-describedby="claw-result-description">
    <button type="button" className="claw-result-close" aria-label="닫기" onClick={onClose}><CloseIcon/></button>
    {art && <>{!compact && <small className="claw-result-eyebrow">{eyebrow}</small>}{compact && heading}{art}</>}
    {!art && <><small className="claw-result-eyebrow">{eyebrow}</small>{heading}</>}
    {one && (compact
      ? <div className="claw-result-doll" id="claw-result-description">{one.grade && <GradeChip grade={one.grade}/>}<strong>{dollName(one.id)}</strong>
        <p>{one.isNew ? `처음 만났어요! · 이번에 ${one.count}개` : counted(one)}</p></div>
      : <>{heading}<p className="claw-result-count" id="claw-result-description">{one.grade && <GradeChip grade={one.grade}/>}<span>{counted(one)}</span></p></>)}
    {!one && won && <div id="claw-result-description"><WonCards kinds={kinds} burst={hero ? burst : undefined}/></div>}
    {miss && <p className="claw-result-text" id="claw-result-description">{miss.text}</p>}
    {(won || admin) && <Rewards result={result} admin={admin}/>}
    {message && <p className="claw-result-text" role="status">{message}</p>}
    <div className="claw-result-actions">
      {won && <button className="secondary-button" type="button" onClick={onBook}>도감 보기</button>}
      <button className="primary-button" type="button" data-first onClick={onClose}>{cleared ? "새 판 보기" : "확인"}</button>
    </div>
  </dialog>;
}

/** How long a legendary doll takes to arrive. All of it can be read from the first moment on. */
const ARRIVAL = 2600;
/** Around the doll, in percent of the stage. The last number is the size. */
const SKY = [[25, 27, 14], [76, 23, 14], [14, 42, 20], [87, 36, 26], [7, 64, 12], [94, 60, 12], [11, 90, 22], [90, 83, 18], [28, 99, 12], [75, 98, 13]] as const;
function Legendary({ result, message, admin, quiet, kinds, onClose, onBook, onShow }: Omit<Props, "onShown"> & { kinds: Won[] }) {
  const [arrived, setArrived] = useState(() => quiet || reduced());
  const [won, ...rest] = kinds as [Won, ...Won[]], name = dollName(won.id);
  const dialog = useDialog(() => arrived ? onClose() : setArrived(true));
  const stage = useRef<HTMLDivElement>(null), title = useRef<HTMLHeadingElement>(null), cleared = result.cleared ?? Boolean(result.clearBonus);
  const find = useCallback((name: string) => stage.current?.querySelectorAll(name) ?? [], []);
  useLayoutEffect(() => {
    if (arrived) return;
    const effects = [
      anim(find(".claw-legend-rays")[0], [{ opacity: 0, rotate: "-14deg" }, { opacity: 1, rotate: "0deg" }], { dur: ARRIVAL, ease: "out", fill: "backwards" }),
      anim(find(".claw-legend-halo")[0], [{ opacity: 0, scale: ".4" }, { opacity: 1, scale: "1.08", offset: .5 }, { opacity: 1, scale: "1" }], { dur: ARRIVAL * .7, fill: "backwards" }),
      anim(find(".claw-legend-doll")[0], [{ opacity: 0, translate: "0 40px", scale: ".3" }, { opacity: 1, translate: "0 -10px", scale: ".78", offset: .3 }, { translate: "0 0", scale: ".74", offset: .45 },
        { translate: "0 0", scale: ".74", offset: .72 }, { opacity: 1, translate: "0 0", scale: "1" }], { dur: ARRIVAL, ease: "inOut", fill: "backwards" }),
      ...Array.from(find(".claw-legend-stars .grade-star"), (star, i) => anim(star, [{ opacity: 0, scale: ".2", translate: "0 14px" }, { opacity: 1, scale: "1.3", translate: "0 0", offset: .6 }, { opacity: 1, scale: "1", translate: "0 0" }], { dur: 460, delay: 500 + i * 190, fill: "backwards" })),
      ...Array.from(find(".claw-legend-sky i"), (star, i) => anim(star, [{ left: "50%", top: "50%", scale: ".2", opacity: 0 }, { scale: "1.2", opacity: 1, offset: .7 }, { scale: "1", opacity: 1 }], { dur: 1300, delay: 700 + i * 70, fill: "backwards" })),
    ];
    const timer = window.setTimeout(() => setArrived(true), ARRIVAL);
    return () => { clearTimeout(timer); effects.forEach(effect => effect?.cancel()); };
  }, [arrived, find]);
  // The button that skipped it is gone, and what came in its place is read from its title on.
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) title.current?.focus({ preventScroll: true });
    first.current = false;
  }, [arrived]);
  let actions: ReactNode = null;
  if (arrived) actions = <div className="claw-legend-actions">
    {onShow && <button className="primary-button" type="button" onClick={() => onShow(won.id)}>전시하러 가기</button>}
    <div><button className="secondary-button" type="button" onClick={onBook}>도감 보기</button>
      <button className="secondary-button" type="button" onClick={onClose}>{cleared ? "새 판 보기" : "계속 뽑기"}</button></div>
  </div>;
  const badges = <p className="claw-legend-badges"><GradeChip grade={4}/>{won.isNew && <NewBadge/>}</p>;
  return <dialog className="claw-legend" ref={dialog} data-grade="4" data-arrived={arrived} aria-labelledby="claw-result-title" aria-describedby="claw-result-description">
    <div className="claw-legend-stage" ref={stage}>
      <span className="claw-legend-rays" aria-hidden="true"/>
      <span className="claw-legend-halo" aria-hidden="true"/>
      <span className="claw-legend-sky" aria-hidden="true">{SKY.map(([x, y, size]) => <i key={x} style={{ left: `${x}%`, top: `${y}%` }}><Star size={size}/></i>)}</span>
      <div className="claw-legend-stars"><Stars grade={4} size={24}/></div>
      {badges}
      <DollPicture id={won.id} eager className="claw-legend-doll"/>
      {!arrived && <button type="button" className="claw-legend-skip" data-first onClick={() => setArrived(true)}><span>건너뛰기</span></button>}
    </div>
    <div className="claw-legend-panel">
      {badges}
      <h2 id="claw-result-title" ref={title} tabIndex={-1} data-first={arrived || undefined}>{!arrived ? "전설 인형을 뽑았어요!" : won.isNew ? `${name}, 처음 만났어요!` : `${subject(name)} 또 찾아왔어요!`}</h2>
      <p className="claw-result-count" id="claw-result-description">{counted(won)}</p>
      {rest.length > 0 && <WonCards kinds={rest}/>}
      <Rewards result={result} admin={admin}/>
      {message && <p className="claw-result-text" role="status">{message}</p>}
      {actions}
    </div>
  </dialog>;
}
