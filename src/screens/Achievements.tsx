import { useEffect, useMemo, useRef, useState } from "react";
import { ACHIEVEMENT_GROUPS, ACHIEVEMENT_REPEAT_LABEL, ACHIEVEMENTS, type AchievementGroup, type AchievementView, type AchievementsResponse } from "../../shared/achievements";
import { achieved, achievementSummary, waitingAchievements, collectAchievements, rememberAchieved, type AchievementClient } from "../achievement-claims";
import { Chevron, Coin } from "../components/UI";
import { anim, coinFly, pop, toast } from "../motion";
import { ExpandButton, Section, useExpanded, useListMotion } from "./GameTiles";
import "../tabs.css";

export type { AchievementClient } from "../achievement-claims";
/** The groups in reading order, each with its bar's colour. */
const GROUPS: readonly [AchievementGroup, string][] = [
  ["welcome", "#8FD9C0"], ["games", "#F47C66"], ["attendance", "#FFD866"], ["shop", "#B9A3F0"],
  ["claw", "#8CC8F2"], ["ranking", "#FFD866"], ["stock", "#8FD9C0"], ["misc", "#B9A3F0"],
];
const gold = (value: number) => `${value.toLocaleString("ko-KR")}G`;
const WAITING_SHOWN = 5;

/** The condition, then how often it comes back. A one-time achievement keeps
 * its condition secret until it is earned; daily and weekly ones show it,
 * since they are meant to be repeated. */
function condition({ status, repeat, condition: text, claimedCount }: AchievementView, owed = 1) {
  if (status === "locked" && repeat === "once") return "달성하면 조건이 공개돼요";
  // "(10분 이내)" stays on one line.
  const kept = text.replace(/\([^)]*\)/g, part => part.replaceAll(" ", "\u00a0"));
  return [kept, ACHIEVEMENT_REPEAT_LABEL[repeat], status !== "unlocked" && repeat !== "once" && claimedCount > 0 && `${claimedCount}회 받음`, owed > 1 && `보상 ${owed}개`].filter(Boolean).join("\u00a0·\u00a0");
}

function WaitingRow({ item, owed, busy, onClaim }: { item: AchievementView; owed: number; busy: boolean; onClaim: (button: HTMLButtonElement) => void }) {
  return <div className="achievement-row unlocked" data-key={item.key}>
    <span className="achievement-mark" aria-hidden="true"><Coin /></span>
    <span className="achievement-text"><strong>{item.title}</strong><small>{condition(item, owed)}</small></span>
    <button type="button" className="achievement-claim" disabled={busy} onClick={event => onClaim(event.currentTarget)}
      aria-label={`${item.title} 보상 ${gold(item.reward)} 받기`}>{gold(item.reward)}</button>
  </div>;
}

/** Groups opened or closed by hand stay that way while the app runs. */
let openGroups: ReadonlySet<AchievementGroup> | null = null;

/** 게임 탭 › 도전과제: rewards waiting to be taken first (one by one, or 모두
 * 받기), then every achievement folded by group. */
export function Achievements({ client, viewerId }: { client: AchievementClient; viewerId: string }) {
  const [data, setData] = useState<AchievementsResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<AchievementGroup> | null>(openGroups);
  const [allWaiting, toggleWaiting] = useExpanded("achievements-waiting");
  const pending = useRef(false);
  const page = useRef<HTMLDivElement>(null);
  const waitingList = useRef<HTMLDivElement>(null);
  const groupList = useRef<HTMLDivElement>(null);
  // The client object is rebuilt on every app render (each balance refresh);
  // reading it through a ref keeps the list from reloading and blinking.
  const clientRef = useRef(client); clientRef.current = client;
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    setData(null); setError("");
    clientRef.current.load().then(next => { if (generation.current === current) setData(next); }, (cause: unknown) => {
      if (generation.current === current) setError(cause instanceof Error ? cause.message : "도전과제를 불러오지 못했어요.");
    });
    return () => { generation.current++; };
  }, [viewerId]);
  const { views, unlocked, count, waiting } = useMemo(() => achievementSummary(data), [data]);
  useEffect(() => { if (data) rememberAchieved(viewerId, count); }, [data, viewerId, count]);
  async function claim(items: AchievementView[], from: HTMLElement | null) {
    if (pending.current || !items.length) return;
    pending.current = true; setBusy(true); setError("");
    const current = ++generation.current;
    try {
      const receipt = await collectAchievements(clientRef.current, items, () => generation.current === current);
      if (!receipt || generation.current !== current) return;
      const { next, earned } = receipt;
      if (!earned) {
        setData(next);
        toast("이미 받은 도전과제 보상이에요.");
        return;
      }
      // Coins leave the button for the wallet in the header first; the list
      // changes once, as they land.
      const wallet = document.querySelector(".tab-header .gold");
      await new Promise<void>(resolve => coinFly(from?.isConnected ? from : page.current, wallet, resolve, Math.min(10, 4 + items.length)));
      if (generation.current !== current) return;
      setData(next);
      pop(wallet, 1.15);
      toast(`+${gold(earned)} 받았어요`);
    } catch (cause) {
      if (generation.current !== current) return;
      setError(cause instanceof Error ? cause.message : "보상을 받지 못했어요. 다시 시도해 주세요.");
      // The list may have moved on (another device claimed it); show the truth.
      clientRef.current.load().then(fresh => { if (generation.current === current) setData(fresh); }, () => undefined);
    } finally { pending.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (data) anim(page.current, [{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], { dur: 220, ease: "out", fill: "none" });
  }, [data === null]);
  const ready = data ? waitingAchievements(data) : [];
  const shown = allWaiting ? ready : ready.slice(0, WAITING_SHOWN);
  const groups = GROUPS.map(([id, color]) => ({ id, color, items: views.filter(item => item.group === id) })).filter(group => group.items.length);
  // Until the reader folds something, the first group with something left to earn stands open.
  const opened = open ?? new Set(groups.filter(group => !group.items.every(achieved)).slice(0, 1).map(group => group.id));
  const toggle = (id: AchievementGroup) => {
    const next = new Set(opened);
    if (!next.delete(id)) next.add(id);
    openGroups = next;
    setOpen(next);
  };
  useListMotion(waitingList, shown.map(({ item }) => item.key).join());
  useListMotion(groupList, [...opened].join());
  return <div className="tab-body achievements" aria-label="도전과제" ref={page}>
    {error && <p className="form-message error" role="alert">{error}</p>}
    {data === null ? !error && <p className="subtle-note" role="status">도전과제를 불러오는 중…</p> : <>
      <section className="card achievement-summary" aria-label="달성한 도전과제">
        <p><strong className="achievement-count">{count}</strong> / {ACHIEVEMENTS.length}개 달성</p>
        <span className="tab-bar-track"><i style={{ width: `${(count / ACHIEVEMENTS.length) * 100}%` }} /></span>
      </section>
      {ready.length > 0 && <Section title="받을 수 있어요" note={`${unlocked.length}개`}>
        <div className="card achievement-waiting">
          <div id="achievements-waiting" ref={waitingList}>
            {shown.map(({ item, owed }) => <WaitingRow key={item.key} item={item} owed={owed} busy={busy} onClaim={button => void claim([item], button)} />)}
          </div>
          {ready.length > WAITING_SHOWN && <ExpandButton label={`${ready.length - WAITING_SHOWN}개 더 펼치기`} open={allWaiting} controls="achievements-waiting" onClick={toggleWaiting} />}
          <button type="button" className="primary-button achievement-claim-all" disabled={busy} onClick={event => void claim(unlocked, event.currentTarget)}>
            {busy ? "받는 중…" : `모두 받기 · ${gold(waiting)}`}</button>
        </div>
      </Section>}
      <Section title="모아 보기">
        <div className="card achievement-groups" ref={groupList}>
          {groups.map(({ id, color, items }) => {
            const done = items.filter(achieved).length;
            const rest = items.filter(item => item.status !== "unlocked");
            return <div className="achievement-group" key={id} data-group={id}>
              <button type="button" className="achievement-group-head" aria-expanded={opened.has(id)} aria-controls={`achievements-${id}`} onClick={() => toggle(id)}>
                <strong>{ACHIEVEMENT_GROUPS[id]}</strong>
                <span>{done} / {items.length}</span>
                <Chevron direction="right" size={18} />
                <span className="tab-bar-track"><i style={{ width: `${(done / items.length) * 100}%`, background: color }} /></span>
              </button>
              {opened.has(id) && <div className="achievement-list" id={`achievements-${id}`}>
                {rest.map(item => <div className={`achievement-row ${item.status}`} data-key={item.key} key={item.key}>
                  <span className="achievement-text"><strong>{item.title}</strong><small>{condition(item)}</small></span>
                  <span className={`achievement-reward ${item.status}`}>
                    {item.status === "claimed" && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="받음"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                    {gold(item.reward)}
                  </span>
                </div>)}
                {!rest.length && <p className="achievement-none">보상이 위에서 기다리고 있어요</p>}
              </div>}
            </div>;
          })}
        </div>
      </Section>
      <p className="subtle-note">매일·매주 과제는 날이 바뀌면 다시 도전할 수 있어요. 받지 않은 보상은 사라지지 않아요.</p>
    </>}
  </div>;
}
