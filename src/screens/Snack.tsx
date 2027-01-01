import { openingDay } from "../format";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { rewardText } from "../../shared/balance";
import { resolveSnack, SNACK_RULES, snackRulesOn, type SnackResponse } from "../../shared/snack";
import type { User } from "../../shared/types";
import { useDesktop } from "../desktop/viewport";
import { BottomBar } from "../components/BottomBar";
import { InfoRow } from "../components/Page";
import { SettingRow } from "../components/SettingSheet";
import { Toolbar } from "../components/UI";
import { dur, fadeIn, reduced } from "../motion";
import { Order } from "../snack/Order";
import { History, Market, monthDay, Results } from "../snack/Results";
import type { SnackSound } from "../snack/sound";
import "../snack/snack.css";
import "../snack/desktop.css";

interface SnackProps {
  user: User; onBack: () => void; onHome: () => void; data: SnackResponse; busy: boolean; error: string;
  sound: SnackSound; left: ReactNode;
  onOrder: (cards: number[], request: number) => Promise<boolean>;
  onRetry: () => void; onPreviewAdvance?: () => void; onPreviewReset?: () => void;
}

/** People are counted in words where the sentence reads them aloud. */
const PEOPLE = ["", "한 명", "두 명", "세 명", "네 명", "다섯 명"];
function Rules() {
  const { points, gold, minPlayers, percentPerCard, maxPercent } = SNACK_RULES;
  return <>
    <ol className="rule-list">
      <li>월요일부터 금요일까지 매일 새로운 메뉴 다섯 가지가 열려요. <strong>밤 9시 전</strong>까지 주문하고 수정할 수 있어요.</li>
      <li>메뉴마다 1~5 카드를 한 장씩 담아요. 이미 쓴 카드를 고르면 두 메뉴의 카드가 바뀌어요.</li>
      <li>밤 9시에 같은 메뉴에 <strong>겹친 숫자는 모두 탈락</strong>해요. 남은 숫자 중 가장 큰 카드를 낸 사람이 메뉴 점수를 받아요.</li>
      <li>5 · 5 · 3 · 1이면 3이 이겨요. 5 · 5 · 3 · 3처럼 모두 겹치면 그 메뉴는 배달 취소예요.</li>
      <li>메뉴는 위에서부터 {points.map((point, i) => rewardText(point, gold[i] ?? 0)).join(", ")}예요. 받은 점수의 합이 랭킹에 들어가요.</li>
      <li>주문한 사람이 {PEOPLE[minPlayers] ?? `${minPlayers}명`} 미만이면 판을 취소하고 주문은 공개하지 않아요.</li>
    </ol>
    <h3>야식과 주가</h3>
    <p className="rule-text">배달이 성사된 메뉴는 겹친 카드까지 모두 평균을 내요. {percentPerCard ? <><strong>평균에서 3을 뺀 값</strong>{percentPerCard === 1 ? "만큼" : `마다 ${percentPerCard}%씩`} 그 가게의 주가에 반영해요. 5 · 5 · 5 · 1이면 평균 4라서 +{Math.min(percentPerCard, maxPercent)}%예요.</> : "지금은 주가를 움직이지 않아요."} 배달 취소와 동네 맛집은 주가에 영향이 없어요.</p>
    <p className="rule-text">다음 거래일 오전 9시에 다른 뉴스와 함께 반영해요. 평일에 주식 시장만 쉬면 그동안 쌓인 야식 효과를 합쳐요. 토요일과 일요일은 예기요도 쉬어요.</p>
  </>;
}

/** A new day or the 9 pm cutoff retires the whole unfinished order, including an open card picker. */
export function Snack(props: SnackProps) {
  const { roundDate, status } = props.data.summary;
  return <SnackDay key={`${props.user.id}:${roundDate}:${status}`} {...props} />;
}

function SnackDay({ data, user, busy, error, sound, left, onOrder, onRetry, onBack, onHome, onPreviewAdvance, onPreviewReset }: SnackProps) {
  const { summary, menus, mine, history } = data;
  const [draft, setDraft] = useState<number[] | null>(null);
  const [request, setRequest] = useState(0);
  const [review, setReview] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [past, setPast] = useState<string | null>(null);
  const [market, setMarket] = useState(false);
  const [revealed, setRevealed] = useState(0);
  // The row that was opened last. While its cards turn, nothing else says yet who has won it.
  const [fresh, setFresh] = useState(0), [turning, setTurning] = useState(false);
  const [replay, setReplay] = useState(false);
  const [saved, setSaved] = useState<"new" | "edited" | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const recent = revealed === 5 ? history : history.filter(r => r.roundDate !== summary.roundDate);
  const round = history.find(r => r.roundDate === (past ?? summary.roundDate));
  const resting = summary.status === "rest";
  const ordering = summary.status === "open" && !past;
  const admin = user.role === "admin";
  const desktop = useDesktop();
  const sidePanel = desktop && ordering && menus.length > 0 && !admin;
  const received = !!mine && !draft;
  const cards = draft ?? mine?.cards ?? menus.map(() => 0);
  const filled = cards.filter(Boolean).length;
  const step = received ? "received" : review ? "review" : "menu";
  const shown = past ? 5 : revealed;
  const finished = shown === 5;
  const demo = !!onPreviewAdvance;
  const returnFromMarket = () => setMarket(false);
  const returnFromHistory = () => setPast(null);
  const editCards = () => setReview(false);
  const undo = () => { setDraft(null); setReview(false); };
  const back = market ? returnFromMarket : past ? returnFromHistory : ordering && review ? editCards
    : ordering && draft && mine ? undo : onBack;
  const openHistory = () => setHistoryOpen(true);
  const save = async () => {
    if (busy || filled !== 5 || !await onOrder(cards, request)) return;
    undo();
    setSaved(mine ? "edited" : "new");
    sound.play("stamp");
  };
  /** Opens this many envelopes. Whatever the last one still had to show or say ends here. */
  const reveal = (count: number, row: number) => {
    setRevealed(count); setFresh(row); setTurning(!!row && !reduced());
    sound.hush();
  };
  const openNext = () => {
    const next = shown + 1;
    reveal(next, next);
    sound.play("envelope");
    if (replay || !round) return;
    const { winner } = resolveSnack(round.menus, round.orders, snackRulesOn(round.roundDate)).rows[menus.length - next];
    sound.play(next === 5 ? "finish" : winner < 0 ? "void" : "point", dur.m / 1000);
  };
  const openAll = () => {
    reveal(5, 0);
    if (!replay) sound.play("finish");
    // The headline says it all, also after some rows further down were opened one by one.
    window.scrollTo({ top: 0, behavior: reduced() ? "instant" : "smooth" });
  };
  const openAgain = () => { reveal(0, 0); setReplay(true); };
  const openMarket = () => { if (!past) reveal(revealed, 0); setMarket(true); };
  useEffect(() => {
    if (!turning) return;
    const settled = window.setTimeout(() => setTurning(false), dur.m);
    return () => window.clearTimeout(settled);
  }, [turning, revealed]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step, market, past, summary.status, error]);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) fadeIn(body.current, { dur: dur.xs, fill: "none" });
    opened.current = true;
  }, [step, market, past]);

  let view: ReactNode, action: ReactNode, note: ReactNode, more: ReactNode;
  const previous = <button type="button" className="primary-button" onClick={openHistory}>지난 주문서 보기</button>;
  if (ordering && !menus.length) {
    view = <section className="card snack-rest">
      <img src="/snack/rider.webp" alt="" width="164" height="164" />
      <h2>아직 오늘의 메뉴가 없어요</h2>
      <p>영업을 시작하면 오늘의 메뉴가 나와요.</p>
    </section>;
    action = previous;
  } else if (ordering) {
    if (admin) {
      note = "운영자는 구경만 할 수 있어요.";
      action = previous;
    } else if (received) {
      action = <button type="button" className={sidePanel ? "secondary-button" : "primary-button"} disabled={busy}
        onClick={() => { setDraft(mine.cards); setRequest(mine.request); }}>주문 수정</button>;
      if (onPreviewAdvance) more = <button type="button" className="bottom-bar-more" onClick={onPreviewAdvance}>밤 9시로 건너뛰기</button>;
    } else if (review) {
      note = <><button type="button" disabled={busy} onClick={editCards}>카드 바꾸기</button><span>밤 9시 전까지 수정 가능</span></>;
      action = <button type="button" className="primary-button" onClick={() => void save()} disabled={busy}>
        {busy ? "주문 중…" : mine ? "수정한 주문 저장하기" : "주문하기 · 무료"}
      </button>;
    } else {
      note = <><span>겹치지 않은 가장 큰 수가 이겨요.</span><span>{filled} / 5</span></>;
      action = <button type="button" className="primary-button" disabled={filled !== 5 || busy} onClick={() => setReview(true)}>주문서 확인하기</button>;
      if (mine) more = <button type="button" className="bottom-bar-more" onClick={undo}>수정 취소</button>;
    }
    const controls = sidePanel && <>
      {received && <button type="button" className="primary-button" onClick={onHome}>홈으로 돌아가기</button>}
      {action}
      {review && <button type="button" className="secondary-button" disabled={busy} onClick={editCards}>카드 다시 고르기</button>}
    </>;
    view = <Order step={step} cards={cards} request={received ? mine.request : request}
      count={summary.players} menus={menus} demo={demo} onRequest={setRequest} busy={busy} sound={sound} saved={saved}
      onCards={admin || busy ? undefined : setDraft} orderNo={mine?.orderNo} controls={controls} />;
  } else if (round) {
    if (market) {
      view = <Market round={round} />;
      action = <button type="button" className="primary-button" onClick={returnFromMarket}>결과로 돌아가기</button>;
    } else {
      view = <Results round={round} userId={user.id} shown={shown} past={!!past}
        fresh={past ? 0 : fresh} turning={turning && !past} />;
      if (!finished) {
        note = <><span>{shown} / 5 공개</span><button type="button" onClick={openAll}>결과 한 번에 보기</button></>;
        action = <button type="button" className="primary-button" onClick={openNext}>
          {shown ? `${shown + 1}점 봉투 열기` : "첫 봉투 열기"}
        </button>;
      } else {
        if (past) {
          action = <button type="button" className="primary-button" onClick={returnFromHistory}>돌아가기</button>;
          note = <><button type="button" onClick={openHistory}>다른 주문서 보기</button>
            <button type="button" onClick={openMarket}>야식 증시 보기</button></>;
        } else {
          note = <><button type="button" onClick={openAgain}>같은 판 다시 보기</button>
            {onPreviewReset && <button type="button" onClick={onPreviewReset}>이 판 다시 주문</button>}</>;
          action = <button type="button" className="primary-button" onClick={openMarket}>야식 증시 보기</button>;
          if (onPreviewAdvance) more = <button type="button" className="bottom-bar-more" onClick={onPreviewAdvance}>다음 날 메뉴 보기</button>;
        }
      }
    }
  } else {
    view = <section className="card snack-rest">
      <img src={resting ? "/characters/moon.png" : "/snack/rider.webp"} alt="" width="164" height="164" />
      <h2>{resting ? "오늘은 쉬는 날이에요" : "오늘은 배달이 취소됐어요"}</h2>
      <p>{resting ? "배달 기사님도 쉬어야 하니까요." : `주문한 사람이 ${PEOPLE[snackRulesOn(summary.roundDate).minPlayers] ?? `${snackRulesOn(summary.roundDate).minPlayers}명`} 미만이라 점수와 주가에 영향이 없어요.`}</p>
      <strong>{openingDay(summary.nextOpenAt)} 0시에 다시 열어요.</strong>
    </section>;
    action = previous;
    if (onPreviewAdvance) more = <button type="button" className="bottom-bar-more" onClick={onPreviewAdvance}>{resting ? "다음 영업일 미리보기" : "다음 날 메뉴 보기"}</button>;
  }

  const tools = !market && !past && <>
    <InfoRow label="게임 방법과 주가"><Rules /></InfoRow>
    <SettingRow label="지난 주문서" onClick={openHistory} />
  </>;
  return <section className="page snack-page" data-tone="lavender">
    <Toolbar title="예기요" onBack={back} left={left} gold={user.gold}
      right={desktop ? <div className="snack-tools">
        {sidePanel && <>오늘의 야식 주문 <span className="tab-chip lavender">평일 밤 9시 마감</span></>}
        <div className="snack-links">{tools}</div>
      </div> : undefined} />
    <div className="page-body" ref={body}>
      {error && <div className="card tab-card snack-error" role="alert">{error}
        <button type="button" className="small-button" disabled={busy} onClick={onRetry}>다시 확인</button>
      </div>}
      {view}
      {!desktop && tools && <section className="card setting-list">{tools}</section>}
      {sidePanel && more}
      {demo && <p className="page-note">미리보기 · {monthDay(summary.roundDate)}<br />실제 점수와 주가는 바뀌지 않아요.</p>}
    </div>
    {!sidePanel && <BottomBar label="예기요 진행" note={note} split more={more} keep=".snack-table .opened">{action}</BottomBar>}
    {historyOpen && <History rounds={recent} close={() => setHistoryOpen(false)}
      onPick={date => { reveal(revealed, 0); setPast(date); setHistoryOpen(false); }} />}
  </section>;
}
