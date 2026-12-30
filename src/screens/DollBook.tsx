import { useEffect, useRef, useState } from "react";
import { DOLL_GRADES, type DollGrade } from "../../shared/balance";
import { DOLLS, DOLL_SETS, GRADES, type DollKind } from "../../shared/dolls";
import type { ClawCollection } from "../../shared/types";
import { useClaw } from "../claw-state";
import { COMPACT, DollPicture, GradeChip, Stars, useMedia } from "../claw/Grade";
import { chanceOf, percent } from "../claw/odds";
import { CloseIcon, Toolbar } from "../components/UI";
import { formatDate } from "../format";
import { openSheet } from "../motion";
import "../claw/book.css";

const number = (id: number) => `No. ${String(id).padStart(2, "0")}`;
const sum = (values: number[]) => values.reduce((all, value) => all + value, 0);

/** 인형 도감: every kind there is, in the order of its number, with what was caught of it. */
export function DollBook({ admin, onBack, onPlay, onShow }: {
  admin: boolean; onBack: () => void; onPlay: () => void;
  /** To the player's room, to put a doll on show there. */
  onShow: (doll: number) => void;
}) {
  const { collection, collectionFailed, loadCollection } = useClaw();
  const [grade, setGrade] = useState<DollGrade | null>(null), [open, setOpen] = useState<DollKind | null>(null);
  useEffect(() => { void loadCollection(); }, [loadCollection]);
  return <section className="page doll-book" data-tone="sky">
    <Toolbar title="인형 도감" onBack={onBack}
      desktopInfo={[DOLL_SETS.length === 1 ? DOLL_SETS[0]!.name : `총 ${DOLL_SETS.length}세트`, `${DOLLS.length}종`]}/>
    <div className="page-body">
      {collection ? <Book collection={collection} admin={admin} grade={grade} onGrade={setGrade} onOpen={setOpen} onPlay={onPlay}/>
        : collectionFailed ? <div className="card doll-book-failed" role="alert">
          <DollPicture id={DOLLS[1]!.id} shade/>
          <h2>도감을 펼치지 못했어요</h2>
          <p>모은 인형은 그대로 있어요. 연결을 확인하고 다시 불러와 주세요.</p>
          <div><button type="button" className="secondary-button cancel-button" onClick={onBack}>돌아가기</button>
            <button type="button" className="primary-button" onClick={() => void loadCollection()}>다시 불러오기</button></div>
        </div>
        : <Opening/>}
    </div>
    {open && collection && <Detail doll={open} collection={collection} admin={admin} onClose={() => setOpen(null)} onPlay={onPlay} onShow={onShow}/>}
  </section>;
}

const Opening = () => <div className="doll-book-opening">
  <div className="card"><i/><i/><span>{GRADES.map(grade => <i key={grade}/>)}</span></div>
  <div className="doll-cards">{Array.from({ length: 9 }, (_, i) => <i key={i}/>)}</div>
  <p role="status">도감을 펼치고 있어요…</p>
</div>;

function Book({ collection, admin, grade, onGrade, onOpen, onPlay }: {
  collection: ClawCollection; admin: boolean; grade: DollGrade | null; onGrade: (grade: DollGrade | null) => void; onOpen: (doll: DollKind) => void; onPlay: () => void;
}) {
  const compact = useMedia(COMPACT);
  const had = (doll: DollKind) => collection.counts[doll.id] ?? 0;
  const met = DOLLS.filter(doll => had(doll) > 0).length, share = Math.floor(met / DOLLS.length * 100), all = sum(DOLLS.map(had));
  const bar = (part: number, whole: number) => <span className="doll-bar" aria-hidden="true"><i style={{ width: `${whole ? part / whole * 100 : 0}%` }}/></span>;
  const card = (doll: DollKind) => {
    const count = had(doll), gradeName = DOLL_GRADES[doll.grade].name;
    return <li key={doll.id}><button type="button" className={count ? undefined : "is-unmet"} data-grade={doll.grade}
      aria-label={count ? `${doll.name}, ${gradeName}, ${count}개` : `${doll.id}번 인형, ${gradeName}, 아직 못 만났어요`} onClick={() => onOpen(doll)}>
      <DollPicture id={doll.id} shade={!count}/>
      <strong>{count ? doll.name : number(doll.id)}</strong>
      <span><Stars grade={doll.grade} size={10}/>{count ? `${count.toLocaleString("ko-KR")}개` : "아직"}</span>
    </button></li>;
  };
  return <>
    <div className="doll-book-side">
      <section className="card doll-summary" aria-label="모은 인형">
        {compact ? <div><strong>모은 종류 {met}/{DOLLS.length}</strong><b>{share}% · 총 {all.toLocaleString("ko-KR")}개</b></div>
          : <div><p>모은 종류<strong>{met}<small>/{DOLLS.length}</small></strong></p><p><b>수집률 {share}%</b><span>총 {all.toLocaleString("ko-KR")}개</span></p></div>}
        {bar(met, DOLLS.length)}
        <ul>{GRADES.map(each => {
          const dolls = DOLLS.filter(doll => doll.grade === each), found = dolls.filter(doll => had(doll) > 0).length;
          return <li key={each} data-grade={each}><Stars grade={each} size={9}/><span>{DOLL_GRADES[each].name} {found}/{dolls.length}</span>{!compact && bar(found, dolls.length)}</li>;
        })}</ul>
        {admin ? <p className="doll-summary-say">운영자 테스트로 뽑은 인형은 도감에 남지 않아요.</p>
          : !met ? <p className="doll-summary-say">첫 인형을 만나러 가 볼까요?</p>
          : met === DOLLS.length && <p className="doll-summary-say">인형 {DOLLS.length}종을 모두 만났어요!</p>}
      </section>
      {!met && !admin && <button type="button" className="primary-button" onClick={onPlay}>인형 뽑으러 가기</button>}
      <div className="doll-filter" role="group" aria-label="등급으로 골라 보기">{([null, ...GRADES] as const).map(each =>
        <button key={each ?? 0} type="button" aria-pressed={grade === each} onClick={() => onGrade(each)}>{each ? DOLL_GRADES[each].name : "전체"}</button>)}</div>
    </div>
    <div className="doll-sets" data-single={DOLL_SETS.length === 1}>{DOLL_SETS.map(set => {
      const visible = set.dolls.filter(doll => !grade || doll.grade === grade);
      if (!visible.length) return null;
      return <section key={set.name} aria-label={set.name}>
        <h2>{set.name}</h2>
        <ul className="doll-cards" aria-label="인형">{visible.map(card)}</ul>
      </section>;
    })}</div>
  </>;
}

/** What to look for in the machine (the line and the stars that render.ts paints). */
const SIGNS: Record<DollGrade, string> = { 1: "회색 별 한 개", 2: "파란색 테두리와 별 두 개", 3: "보라색 테두리와 별 세 개", 4: "금색 테두리와 별 네 개" };
function Detail({ doll, collection, admin, onClose, onPlay, onShow }: {
  doll: DollKind; collection: ClawCollection; admin: boolean; onClose: () => void; onPlay: () => void; onShow: (doll: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { const close = openSheet(dialog.current!); heading.current?.focus({ preventScroll: true }); return close; }, []);
  const count = collection.counts[doll.id] ?? 0, first = collection.first?.[doll.id], shown = collection.shown && Math.min(count, collection.shown[doll.id] ?? 0);
  return <dialog ref={dialog} className="doll-detail" aria-labelledby="doll-detail-title" data-grade={doll.grade}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="doll-detail-window">
      <header><span>{number(doll.id)}</span><button type="button" aria-label="닫기" onClick={onClose}><CloseIcon/></button></header>
      <div className={`doll-detail-art${count ? "" : " is-unmet"}`}><DollPicture id={doll.id} shade={!count} eager/></div>
      <div className="doll-detail-text">
        <GradeChip grade={doll.grade}/>
        <h2 id="doll-detail-title" ref={heading} tabIndex={-1}>{count ? doll.name : "아직 못 만났어요"}</h2>
        {count ? <>
          <dl>
            <div><dt>처음 만난 날</dt><dd>{first ? formatDate(first) : "기록 없음"}</dd></div>
            <div><dt>지금까지 뽑은 수</dt><dd>{count.toLocaleString("ko-KR")}개</dd></div>
            {shown !== undefined && <><div><dt>전시 중</dt><dd>{shown.toLocaleString("ko-KR")}개</dd></div>
              <div><dt>더 전시할 수 있어요</dt><dd>{(count - shown).toLocaleString("ko-KR")}개</dd></div></>}
          </dl>
          {!first && <p>날짜를 남기기 전에 만난 인형이에요.</p>}
          <button type="button" className="primary-button" onClick={() => onShow(doll.id)}>마이룸에 전시하기</button>
        </> : <>
          <p>{!doll.active ? "지금은 기계에 들어가지 않는 인형이에요."
            : <>기계에서 {SIGNS[doll.grade]}를 찾아보세요.<br/>한 자리에 들어갈 확률은 {percent(chanceOf(doll))}예요.</>}</p>
          {doll.active && !admin && <button type="button" className="primary-button" onClick={onPlay}>인형 뽑으러 가기</button>}
        </>}
      </div>
    </div>
  </dialog>;
}
