import type { SantaRecap } from "../../shared/types";
import { SANTA_RULES } from "../../shared/balance";

const number = (n: number) => n.toLocaleString("ko-KR");
const percent = (n: number, total: number) => total ? `${Math.round(n * 1000 / total) / 10}%` : "—";

/** A seasonal caption on the card, independent of profile tags and achievements. */
export function santaTitle({ hits, visits, completedRuns, misses }: SantaRecap) {
  if (!visits) return "";
  if (hits / visits >= .95) return "굴뚝의 신";
  if (hits / visits >= .85) return "굴뚝 저격수";
  if (completedRuns >= 30) return "성실한 산타";
  const most = Math.max(misses.early, misses.late, misses.rim, misses.pass);
  if (misses.rim === most) return "굴뚝과 밀당 중";
  if (misses.early === most) return "성격 급한 산타";
  if (misses.late === most) return "지각 전문 산타";
  return "썰매 드라이브 마니아";
}

function HalfDay({ label, stats }: { label: string; stats: SantaRecap["morning"] }) {
  const { hits, visits } = stats;
  const rate = percent(hits, visits);
  return <div className="santa-half">
    <span>{label}</span>
    <div><i style={{ width: visits ? rate : "0%" }} /></div>
    <b>{rate}</b>
    <small>{visits ? `${hits}/${visits}곳` : "기록 없음"}</small>
  </div>;
}

export function ChristmasRecap({ recap, name }: { recap: SantaRecap; name: string }) {
  const { visits, hits, completedRuns, longestStreak, perfectRuns, points, gold, morning, afternoon, misses, bestDay, totalHits } = recap;
  const best = bestDay?.date.split("-").map(Number);
  return <article className="santa-recap" aria-label="2026 산타 활동 보고서">
    <section className="card santa-ticket">
      <header>
        <span>2026 산타 활동 보고서</span>
        <h2>{name} 산타님</h2>
        {visits > 0 && <strong>{santaTitle(recap)}</strong>}
        <img src="/santa/sleigh.webp" alt="" />
      </header>
      {visits ? <>
        <div className="santa-delivered">
          <p>집 {number(visits)}곳을 지나며 굴뚝에 넣은 선물</p>
          <strong><img src="/santa/gift-red.webp" alt="" />{number(hits)}개</strong>
          <p>배달 성공률 <b>{percent(hits, visits)}</b> · 완주 <b>{completedRuns}번</b></p>
          {totalHits > 0 && <small>다 함께 배달한 {number(totalHits)}개 중 내 몫은 <b>{percent(hits, totalHits)}</b></small>}
        </div>
        <dl className="santa-paid">
          <div><dt>받은 점수</dt><dd>{number(points)}점</dd></div>
          <div><dt>받은 골드</dt><dd>{number(gold)}G</dd></div>
        </dl>
      </> : <div className="santa-delivered">
        <h3>올해는 썰매가 쉬어 갔어요</h3>
        <p>저장된 배달 기록이 없어요. 내년에는 루돌프와 함께 달려요!</p>
      </div>}
    </section>

    {visits > 0 && <>
      <section className="card santa-highlights">
        <h3>올해의 명장면</h3>
        <img src="/santa/result.webp" alt="" />
        <dl>
          <div><dt>최장 연속 성공</dt><dd>{longestStreak}곳</dd></div>
          <div><dt>{SANTA_RULES.houses}곳 모두 성공</dt><dd>{perfectRuns}번</dd></div>
          {bestDay && best && <div><dt>최고의 날</dt><dd>{best[1]}월 {best[2]}일 · {bestDay.hits}곳</dd></div>}
        </dl>
      </section>
      <section className="card santa-breakdown">
        <h3>시간대별 배달 성공률</h3>
        <HalfDay label="오전" stats={morning} />
        <HalfDay label="오후" stats={afternoon} />
        <h3>아쉽게 놓친 집 <b>{visits - hits}곳</b></h3>
        {hits === visits ? <p>한 집도 놓치지 않았어요. 루돌프가 감탄했어요!</p> :
          <dl>
            <div><dt>굴뚝 테두리에 걸렸어요</dt><dd>{misses.rim}곳</dd></div>
            <div><dt>너무 일찍 던졌어요</dt><dd>{misses.early}곳</dd></div>
            <div><dt>너무 늦게 던졌어요</dt><dd>{misses.late}곳</dd></div>
            <div><dt>던지지 않고 지나쳤어요</dt><dd>{misses.pass}곳</dd></div>
          </dl>}
      </section>
    </>}
    <footer>{visits > 0 && <p>루돌프가 내년에도 같이 일하고 싶대요!</p>}12월 29일 0시 10분까지 공개 · 한국 시간</footer>
  </article>;
}
