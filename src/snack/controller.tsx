import { useCallback, useEffect, useRef, useState } from "react";
import { kstTimestamp, nextDate } from "../../shared/market-calendar";
import type { SnackResponse } from "../../shared/snack";
import type { User } from "../../shared/types";
import { accountChanged, api, ApiFailure } from "../api";
import { offsetFromAnswer } from "../clock";
import { SoundButton } from "../components/SoundSettings";
import { Toolbar } from "../components/UI";
import { Snack } from "../screens/Snack";
import { advancePreview, previewDay, previewOrder, resetPreview, type SnackPreview } from "./preview";
import { useSnackSound } from "./sound";

interface Props {
  user: User; demo: boolean; onBack: () => void; onHome: () => void; onAccountChanged: () => void; onRefresh: () => void;
  preview: SnackPreview | null; onPreview: (day: SnackPreview) => void;
  transact: (action: () => Promise<SnackResponse>) => Promise<SnackResponse>;
}

export default function SnackController(props: Props) {
  const { user, demo, preview, onPreview, onBack } = props;
  const [sample] = useState(() => demo ? preview ?? previewDay() : null);
  const [live, setLive] = useState<SnackResponse | null>(null);
  const data = demo ? preview ?? sample : live;
  const sound = useSnackSound(), [settings, setSettings] = useState(false);
  const left = <SoundButton sound={sound} open={settings} setOpen={setSettings} />;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef({ props, data });
  latest.current = { props, data };
  const offset = useRef<number | null>(null);
  const generation = useRef(0), writing = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  // A write supersedes a poll already on the wire. A sleeping tab reads once
  // when visible again. Only the server decides when to reveal the orders.
  const load = useCallback(async function request(order?: { roundDate: string; cards: number[]; request: number }): Promise<boolean> {
    if (writing.current || demo || (!order && document.hidden)) return false;
    const ticket = ++generation.current;
    window.clearTimeout(timer.current);
    const sent = Date.now();
    let delay = 30_000;
    if (order) {
      writing.current = true;
      setBusy(true);
    }
    try {
      const result = order
        ? await latest.current.props.transact(() => api.snackOrder(user.id, order.roundDate, order.cards, order.request))
        : await api.snack(user.id);
      if (ticket !== generation.current) return false;
      offset.current = offsetFromAnswer(offset.current, result.serverTime, sent, Date.now());
      const before = latest.current.data?.summary;
      const { summary } = result;
      setLive(result);
      setError("");
      if (before && (before.status !== summary.status || before.roundDate !== summary.roundDate)) {
        latest.current.props.onRefresh();
      }
      const open = summary.status === "open";
      const change = open ? Date.parse(summary.closesAt) : kstTimestamp(nextDate(summary.roundDate), "00:00");
      delay = Math.max(1000, Math.min(open ? 60_000 : 300_000, change - Date.now() - offset.current + 100));
      // An order that arrives as the round ends has nothing left to confirm.
      return open;
    } catch (e) {
      if (ticket !== generation.current) return false;
      if (accountChanged(e) || (e instanceof ApiFailure && e.status === 401)) latest.current.props.onAccountChanged();
      else if (e instanceof ApiFailure && (e.code === "SNACK_CLOSED" || e.code === "ROUND_CHANGED")) delay = 0;
      else setError(e instanceof Error ? e.message : "주문서를 불러오지 못했어요.");
      return false;
    } finally {
      if (ticket === generation.current) {
        writing.current = false;
        setBusy(false);
        timer.current = window.setTimeout(() => void request(), delay);
      }
    }
  }, [demo, user.id]);

  useEffect(() => {
    if (demo) return;
    const sync = () => { void load(); };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      generation.current++;
      window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [demo, load]);

  if (!data) return <section className="page snack-page" data-tone="lavender">
    <Toolbar title="예기요" onBack={onBack} left={left} gold={user.gold} />
    <div className="page-body">{error ? <div className="card tab-card" role="alert">
      <p>{error}</p><button className="small-button" onClick={() => void load()}>다시 확인</button>
    </div> : <p className="page-note" role="status">오늘의 메뉴를 가져오는 중…</p>}</div>
  </section>;

  const play = demo && user.role === "player";
  return <Snack user={user} data={data} sound={sound} left={left} onBack={onBack} onHome={props.onHome} busy={busy} error={error}
    onRetry={() => void load()} onOrder={async (cards, request) => {
      if (!demo) return load({ roundDate: data.summary.roundDate, cards, request });
      onPreview(previewOrder(data, cards, request));
      return true;
    }}
    onPreviewAdvance={play ? () => onPreview(advancePreview(data, user)) : undefined}
    onPreviewReset={play ? () => onPreview(resetPreview(data)) : undefined} />;
}
