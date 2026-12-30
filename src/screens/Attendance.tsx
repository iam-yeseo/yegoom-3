import { useEffect, useRef, useState } from "react";
import { ATTENDANCE_RULES, attendanceRewardLabel } from "../../shared/balance";
import { useAttendance } from "../attendance";
import { formatDate } from "../format";
import { useLaunchGift, waitForAttendanceEffects } from "../launch-gift";
import { BottomBar } from "../components/BottomBar";
import { PageHero } from "../components/Page";
import { Chevron, Gold, Toolbar } from "../components/UI";
import { anim, coinFly, pop, sparkle, toast, useCountUp, useOnChange } from "../motion";
import "../attendance.css";

export function Attendance({ attendanceKey, gold, onBack }: {
  attendanceKey: string;
  gold: number;
  onBack: () => void;
}) {
  const { today, days, claimed, cycleDay, reward, monthCount, canClaim, claim, loadMonth } = useAttendance(attendanceKey);
  const gift = useLaunchGift();
  const root = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shownGold = useCountUp(gold);
  const shownCount = useCountUp(monthCount, 480);
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [year, monthNumber] = month.split("-").map(Number);
  const current = month === currentMonth;
  const [history, setHistory] = useState<{ month: string; days: string[] } | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (current) { setLoading(false); setHistoryError(""); return; }
    let active = true;
    setLoading(true);
    setHistoryError("");
    void loadMonth(month).then(result => {
      if (active) setHistory({ month: result.month, days: result.days });
    }).catch((e: unknown) => {
      if (active) setHistoryError(e instanceof Error ? e.message : "출석 기록을 불러오지 못했어요.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month, current, loadMonth, retry]);
  async function receive(button: HTMLElement) {
    if (pending.current || !canClaim) return;
    pending.current = true;
    const finishGiftWait = gift.beginAttendance();
    setBusy(true);
    setError("");
    try {
      const result = await claim();
      if (!mounted.current) return;
      if (result.awarded) {
        await new Promise<void>(resolve => coinFly(button, root.current?.closest(".app-shell")?.querySelector(".pc-header .gold, .game-toolbar .gold"), resolve));
        if (!mounted.current) return;
        toast(`+${attendanceRewardLabel(result.attendance.reward, result.attendance.today)} 받았어요`);
        await waitForAttendanceEffects(root.current);
      } else toast("오늘 출석은 이미 완료했어요");
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "출석하지 못했어요. 다시 시도해 주세요.");
    } finally {
      pending.current = false;
      finishGiftWait();
      if (mounted.current) setBusy(false);
    }
  }
  const completed = claimed ? cycleDay : cycleDay - 1;
  useOnChange(claimed, () => {
    if (!claimed || !root.current) return;
    anim(root.current.querySelector(".calendar-day i.today"), [
      { scale: "2", rotate: "-24deg", opacity: 0 },
      { scale: "1", rotate: "0deg", opacity: 1 },
    ], { dur: 480, ease: "out" });
    const node = root.current.querySelector(".streak-node.today span");
    pop(node, 1.25, { delay: 500 });
    if (cycleDay === ATTENDANCE_RULES.cycleLength) sparkle(node, { n: 8, r: 40, delay: 600 });
  });
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const calendarDays = current ? days : new Set(history?.month === month ? history.days : []);
  const shift = (delta: number) => setMonth(new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7));
  const calendarLoading = !current && (loading || !historyError && history?.month !== month);
  const label = attendanceRewardLabel(reward, today);
  return <div className="attendance page" data-tone="mint" ref={root}>
    <Toolbar title="출석 체크" onBack={onBack} right={<Gold value={shownGold} />} />
    <div className="page-body game-columns">
      <div className="game-panel">
        <PageHero caption={`${Number(currentMonth.slice(5))}월 출석`}><strong>{shownCount}<small>일</small></strong></PageHero>
        {error && <p className="form-message error" role="alert">{error}</p>}
        {gift.available && !busy && <button className="attendance-gift-button" type="button" onClick={gift.openGift}>선물 받기</button>}
        <section className="card tab-card streak-card">
          <div className="tab-card-head"><h2>오늘은 {cycleDay}일째, {reward}G</h2>{cycleDay !== ATTENDANCE_RULES.cycleLength && <span>{ATTENDANCE_RULES.cycleLength}일째 +{ATTENDANCE_RULES.cycleGold}G</span>}</div>
          {label !== `${reward}G` && <p className="attendance-reward">오늘의 보상 · {label}</p>}
          <ol className="streak-path" aria-label={`${ATTENDANCE_RULES.cycleLength}일 출석 진행`}>
            {Array.from({ length: ATTENDANCE_RULES.cycleLength }, (_, i) => {
              const isDone = i < completed;
              const avail = canClaim && i + 1 === cycleDay;
              const last = i + 1 === ATTENDANCE_RULES.cycleLength;
              return <li key={i} className={`streak-node ${isDone ? "done" : avail ? "avail" : last ? "bonus" : ""} ${claimed && i + 1 === cycleDay ? "today" : ""}`} aria-label={`${i + 1}일째 ${last ? ATTENDANCE_RULES.cycleGold : ATTENDANCE_RULES.dailyGold}G, ${isDone ? "출석 완료" : avail ? "출석 가능" : "출석 전"}`}>
                <span aria-hidden="true">{isDone ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : avail ? "G" : i + 1}</span>
                <small aria-hidden="true">{last ? ATTENDANCE_RULES.cycleGold : ATTENDANCE_RULES.dailyGold}</small>
              </li>;
            })}
          </ol>
          {claimed && !busy ? <p className="attendance-done">오늘 출석했어요. +{reward}G 받음</p>
            : !canClaim && !busy && <p className="page-note">운영자는 출석에 참여하지 않아요.</p>}
        </section>
        {/* Pinned to the bottom of a phone; beside the calendar on a PC. */}
        {(canClaim || busy) && <BottomBar desktopInline label="출석">
          <button className="primary-button" disabled={busy} onClick={e => void receive(e.currentTarget)}>
            {busy ? "받는 중…" : error ? `다시 시도하고 ${reward}G 받기` : `오늘 출석하고 ${reward}G 받기`}
          </button>
        </BottomBar>}
      </div>
      <div className="game-panel">
        <section className="card tab-card calendar" aria-busy={calendarLoading}>
          <div className="calendar-head">
            <button aria-label="이전 달" onClick={() => shift(-1)}><Chevron size={18} width={3.2} /></button>
            <h2>{year}년 {monthNumber}월</h2>
            <button aria-label="다음 달" disabled={current} onClick={() => shift(1)}><Chevron direction="right" size={18} width={3.2} /></button>
          </div>
          {calendarLoading ? <p className="subtle-note" role="status">출석 기록을 불러오는 중…</p> : historyError && !current ?
            <div><p className="form-message error" role="alert">{historyError}</p><button className="text-button" onClick={() => setRetry(n => n + 1)}>다시 시도</button></div> :
            <div className="calendar-grid">
              {["일", "월", "화", "수", "목", "금", "토"].map((name, i) => <span key={name} className={`dow ${i === 0 ? "sun" : ""}`}>{name}</span>)}
              {Array.from({ length: firstWeekday }, (_, i) => <span key={`blank-${i}`} />)}
              {Array.from({ length }, (_, i) => {
                const day = i + 1;
                const date = `${month}-${String(day).padStart(2, "0")}`;
                const attended = calendarDays.has(date);
                const isToday = date === today;
                const past = date < today;
                const state = attended ? isToday ? "attended today" : "attended" : isToday ? "today" : past ? "missed" : "";
                return <span key={day} className="calendar-day" aria-label={`${formatDate(date)} ${attended ? "출석" : "미출석"}`}><i className={state}>{day}</i></span>;
              })}
            </div>}
        </section>
      </div>
    </div>
  </div>;
}
