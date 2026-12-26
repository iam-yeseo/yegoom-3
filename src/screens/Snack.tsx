import { useEffect, useState, type ReactNode } from "react";
import type { SnackResponse } from "../../shared/snack";
import type { User } from "../../shared/types";
import { BottomBar } from "../components/BottomBar";
import { InfoRow } from "../components/Page";
import { SettingRow } from "../components/SettingSheet";
import { Toolbar } from "../components/UI";
import { Order } from "../snack/Order";
import { History, Market, monthDay, Results } from "../snack/Results";
import "../snack/snack.css";

interface SnackProps {
  user: User; onBack: () => void; data: SnackResponse; busy: boolean; error: string;
  onOrder: (cards: number[], request: number) => Promise<boolean>;
  onRetry: () => void; onPreviewAdvance?: () => void; onPreviewReset?: () => void;
}

function Rules() {
  return <>
    <ol className="rule-list">
      <li>월요일부터 금요일까지 매일 새로운 메뉴 다섯 가지가 열려요. <strong>밤 9시 전</strong>까지 주문하고 수정할 수 있어요.</li>
      <li>메뉴마다 1~5 카드를 한 장씩 담아요. 이미 쓴 카드를 고르면 두 메뉴의 카드가 바뀌어요.</li>
      <li>밤 9시에 같은 메뉴에 <strong>겹친 숫자는 모두 탈락</strong>해요. 남은 숫자 중 가장 큰 카드를 낸 사람이 메뉴 점수를 받아요.</li>
      <li>5 · 5 · 3 · 1이면 3이 이겨요. 5 · 5 · 3 · 3처럼 모두 겹치면 그 메뉴는 배달 취소예요.</li>
      <li>받은 메뉴 점수의 합이 랭킹에 들어가요. 주문한 사람이 두 명 미만이면 판을 취소하고 주문은 공개하지 않아요.</li>
    </ol>
    <h3>야식과 주가</h3>
    <p className="rule-text">배달이 성사된 메뉴는 겹친 카드까지 모두 평균을 내요. <strong>평균에서 3을 뺀 값</strong>만큼 그 가게의 주가에 반영해요. 5 · 5 · 5 · 1이면 평균 4라서 +1%예요. 배달 취소와 동네 맛집은 주가에 영향이 없어요.</p>
    <p className="rule-text">다음 거래일 오전 9시에 다른 뉴스와 함께 반영해요. 평일에 주식 시장만 쉬면 그동안 쌓인 야식 효과를 합쳐요. 토요일과 일요일은 예기요도 쉬어요.</p>
  </>;
}

/** A new day or the 9 pm cutoff retires the whole unfinished order, including an open card picker. */
export function Snack(props: SnackProps) {
  const { roundDate, status } = props.data.summary;
  return <SnackDay key={`${props.user.id}:${roundDate}:${status}`} {...props} />;
}

function SnackDay({ data, user, busy, error, onOrder, onRetry, onBack, onPreviewAdvance, onPreviewReset }: SnackProps) {
  const { summary, menus, mine, history } = data;
  const [draft, setDraft] = useState<number[] | null>(null);
  const [request, setRequest] = useState(0);
  const [review, setReview] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [past, setPast] = useState<string | null>(null);
  const [market, setMarket] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const recent = revealed === 5 ? history : history.filter(r => r.roundDate !== summary.roundDate);
  const round = history.find(r => r.roundDate === (past ?? summary.roundDate));
  const weekend = summary.status === "weekend";
  const ordering = summary.status === "open" && !past;
  const admin = user.role === "admin";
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
    if (!busy && filled === 5 && await onOrder(cards, request)) undo();
  };
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step, market, past, summary.status, error]);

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
    view = <Order step={step} cards={cards} request={received ? mine.request : request}
      count={summary.players} menus={menus} demo={demo} onRequest={setRequest} busy={busy}
      onCards={admin || busy ? undefined : setDraft} orderNo={mine?.orderNo} />;
    if (admin) {
      note = "운영자는 구경만 할 수 있어요.";
      action = previous;
    } else if (received) {
      action = <button type="button" className="primary-button" disabled={busy}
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
  } else if (round) {
    if (market) {
      view = <Market round={round} />;
      action = <button type="button" className="primary-button" onClick={returnFromMarket}>결과로 돌아가기</button>;
    } else {
      view = <Results round={round} userId={user.id} shown={shown} past={!!past} />;
      if (!finished) {
        note = <><span>{shown} / 5 공개</span><button type="button" onClick={() => setRevealed(5)}>결과 한 번에 보기</button></>;
        action = <button type="button" className="primary-button" onClick={() => setRevealed(shown + 1)}>
          {shown ? `${shown + 1}점 봉투 열기` : "첫 봉투 열기"}
        </button>;
      } else {
        if (past) {
          action = <button type="button" className="primary-button" onClick={returnFromHistory}>돌아가기</button>;
          note = <><button type="button" onClick={openHistory}>다른 주문서 보기</button>
            <button type="button" onClick={() => setMarket(true)}>야식 증시 보기</button></>;
        } else {
          note = <><button type="button" onClick={() => setRevealed(0)}>같은 판 다시 보기</button>
            {onPreviewReset && <button type="button" onClick={onPreviewReset}>이 판 다시 주문</button>}</>;
          action = <button type="button" className="primary-button" onClick={() => setMarket(true)}>야식 증시 보기</button>;
          if (onPreviewAdvance) more = <button type="button" className="bottom-bar-more" onClick={onPreviewAdvance}>다음 날 메뉴 보기</button>;
        }
      }
    }
  } else {
    view = <section className="card snack-rest">
      <img src={weekend ? "/characters/moon.png" : "/snack/rider.webp"} alt="" width="164" height="164" />
      <h2>{weekend ? "토 · 일 정기 휴무" : "오늘은 배달이 취소됐어요"}</h2>
      <p>{weekend ? "주말에는 배달 기사님도 쉬어요." : "주문한 사람이 두 명 미만이라 점수와 주가에 영향이 없어요."}</p>
      <strong>{weekend ? "월요일" : monthDay(summary.nextOpenAt)} 0시에 다시 열어요.</strong>
    </section>;
    action = previous;
    if (onPreviewAdvance) more = <button type="button" className="bottom-bar-more" onClick={onPreviewAdvance}>{weekend ? "월요일 영업 미리보기" : "다음 날 메뉴 보기"}</button>;
  }

  return <section className="page" data-tone="lavender">
    <Toolbar title="예기요" onBack={back} gold={user.gold} />
    <div className="page-body">
      {error && <div className="card tab-card snack-error" role="alert">{error}
        <button type="button" className="small-button" disabled={busy} onClick={onRetry}>다시 확인</button>
      </div>}
      {view}
      {!market && !past && <section className="card setting-list">
        <InfoRow label="게임 방법과 주가"><Rules /></InfoRow>
        <SettingRow label="지난 주문서" onClick={openHistory} />
      </section>}
      {demo && <p className="page-note">미리보기 · {monthDay(summary.roundDate)}<br />실제 점수와 주가는 바뀌지 않아요.</p>}
    </div>
    <BottomBar label="예기요 진행" note={note} split more={more}>{action}</BottomBar>
    {historyOpen && <History rounds={recent} close={() => setHistoryOpen(false)}
      onPick={date => { setPast(date); setHistoryOpen(false); }} />}
  </section>;
}
