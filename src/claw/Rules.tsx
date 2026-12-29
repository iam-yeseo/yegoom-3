import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CLAW_RULES, DOLL_GRADES } from "../../shared/balance";
import { DOLL_COUNT, DOLL_TYPES } from "../../shared/claw-physics";
import { DOLLS, dollName } from "../../shared/dolls";
import { Chevron, CloseIcon } from "../components/UI";
import { openSheet } from "../motion";
import { COMPACT, DollPicture, GradeChip, useMedia } from "./Grade";
import { chanceOf, gradeOdds, percent, perMachine } from "./odds";
import "./rules.css";

const packs = CLAW_RULES.packs.map(pack => `${pack.plays}회 ${pack.gold.toLocaleString("ko-KR")}G`).join(", ");
/** How the claw is worked, whatever is in the machine. */
const howTo = (admin: boolean) => <>
  <li>{admin ? "테스트를 시작하면" : "뽑기 시작을 누르면"} {CLAW_RULES.controlDurationMs / 1000}초 안에 화살표 버튼으로 집게를 옮겨요. 시간이 다 되면 그 자리에서 내려가요.</li>
  <li>{admin ? "운영자 테스트에서는 횟수를 쓰지 않아요." : "집게 내리기를 누르면 1회를 써요."} 내려가는 중에 한 번 더 누르면 그 높이에서 멈춰 집어요.</li>
  <li>인형 가운데를 깊숙이 감싸야 잘 잡혀요. 옆 인형에 집게발이 걸리지 않는 자리를 노려 보세요.</li>
  <li>집게 힘은 판마다 달라요. 크고 무거운 인형은 더 잘 미끄러져요. 떨어진 인형은 그 자리에 남아요.</li>
</>;
const keyHint = <li className="claw-key-hint">키보드로는 ← →로 옮기고 스페이스로 시작하고, 내리고, 멈춰요.</li>;

/** The rules of a machine that is filled without grades. */
export const PlainRules = ({ admin }: { admin: boolean }) => <ol className="rule-list">
  {howTo(admin)}
  {admin ? <li>운영자 전용 기계로 무제한 테스트할 수 있어요. 보상과 당첨 소식은 생기지 않으며, 인형을 모두 뽑으면 새 기계가 준비돼요.</li> : <>
    <li>{packs}에 살 수 있어요. 산 횟수는 쓸 때까지 남아 있어요.</li>
    <li>인형 1개마다 {CLAW_RULES.dollScore}점과 {CLAW_RULES.dollGold}G! 한 번에 여러 개가 굴러 들어가면 모두 보상받아요.</li>
    <li>{DOLL_TYPES}종 중 무작위로 채운 {DOLL_COUNT}개를 모두 뽑으면 추가 {CLAW_RULES.clearScore}점과 {CLAW_RULES.clearGold}G, 새 기계가 준비돼요.</li></>}
  {keyHint}
</ol>;

const active = DOLLS.filter(doll => doll.active);
const Odds = () => <ul className="claw-odds" style={{ "--rows": Math.ceil(active.length / 2) } as CSSProperties}>{active.map(doll => <li key={doll.id}>
  <DollPicture id={doll.id}/>
  <p><strong>{String(doll.id).padStart(2, "0")} {dollName(doll.id)}</strong>{doll.grade && <GradeChip grade={doll.grade}/>}</p>
  <span>{percent(chanceOf(doll))}</span>
</li>)}</ul>;
const oddsNote = <p className="claw-odds-note">한 자리를 채울 때 그 인형이 나올 확률이에요.</p>;

/** 게임 규칙과 확률. On a phone the odds of every doll are a page of their own; on a small or a wide screen all of it is one page. */
export function GradedRules({ admin, onClose }: { admin: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null), scroll = useRef<HTMLDivElement>(null);
  const whole = useMedia(`${COMPACT}, (min-width: 600px)`);
  const [page, setPage] = useState<"rules" | "odds">("rules");
  const odds = page === "odds" && !whole;
  useEffect(() => openSheet(dialog.current!), []);
  useEffect(() => { scroll.current?.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, [odds]);
  const listTitle = `인형 ${active.length}종 확률`;
  return <dialog ref={dialog} className="claw-rules" data-whole={whole} aria-labelledby="claw-rules-title"
    onCancel={event => { event.preventDefault(); if (odds) setPage("rules"); else onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="claw-rules-window">
      <header>
        {odds && <button type="button" className="claw-rules-back" aria-label="게임 규칙으로" onClick={() => setPage("rules")}><Chevron/></button>}
        <h2 id="claw-rules-title" ref={heading} tabIndex={-1}>{odds ? listTitle : "게임 규칙과 확률"}</h2>
        <button type="button" className="claw-rules-close" aria-label="닫기" onClick={onClose}><CloseIcon/></button>
      </header>
      {odds && oddsNote}
      <div className={`claw-rules-body${odds ? " is-odds" : ""}`} ref={scroll}>
        {odds ? <Odds/> : <>
          <div>
            <table>
              <thead><tr><th scope="col">등급</th><th scope="col">확률</th><th scope="col">종류</th><th scope="col">한 종류마다</th></tr></thead>
              <tbody>{gradeOdds().map(({ grade, share, kinds, each }) => <tr key={grade}>
                <th scope="row"><GradeChip grade={grade}/></th><td><strong>{percent(share)}</strong></td><td>{kinds}종</td><td>{percent(each)}</td></tr>)}</tbody>
            </table>
            <p className="claw-rules-note">{DOLL_GRADES[4].name} {percent(DOLL_GRADES[4].share)}는 기계에 인형 한 개를 넣을 때의 확률이에요. 실제로 뽑으려면 집게로 꺼내야 해요.</p>
            <ul className="claw-rules-list">
              <li>{DOLL_COUNT}개를 한 자리씩 따로 정해서, 같은 인형이 여러 개 들어갈 수 있어요. 이미 모은 인형도 다시 나와요.</li>
              <li>한 판에 전설이 하나라도 있을 확률은 약 {perMachine(4)}%예요. 없는 판도 있어요.</li>
              <li>{DOLL_COUNT}개를 모두 꺼내면 새 판을 채워요. 한 번 채운 판은 다 꺼낼 때까지 바뀌지 않아요.</li>
              {admin ? <li>운영자 테스트는 점수와 골드 보상이 없고, 뽑은 인형도 도감에 남지 않아요.</li>
                : <li>인형 1개마다 {CLAW_RULES.dollScore}점과 {CLAW_RULES.dollGold}G, 모두 꺼내면 {CLAW_RULES.clearScore}점과 {CLAW_RULES.clearGold}G를 더 받아요. 등급이 높아도 점수와 골드는 같아요.</li>}
            </ul>
            {!whole && <button type="button" className="secondary-button" onClick={() => setPage("odds")}>{listTitle} 보기</button>}
            <h3>집게 움직이기</h3>
            <ul className="claw-rules-list">{howTo(admin)}{!admin && <li>{packs}에 살 수 있어요. 산 횟수는 쓸 때까지 남아 있어요.</li>}{keyHint}</ul>
          </div>
          {whole && <div><h3>{listTitle}</h3>{oddsNote}<Odds/></div>}
        </>}
      </div>
    </div>
  </dialog>;
}
