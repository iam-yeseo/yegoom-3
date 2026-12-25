import { useCallback, useEffect, useRef, useState } from 'react';
import { ending } from '../../shared/case';
import type { EscapeAction, EscapeCommand, EscapeState } from '../../shared/escape';
import type { Episode } from '../../shared/season';
import { Clock } from './clock';
import { ask, Refusal, type Answer } from './request';

/** One episode's save on the server: reading it, acting on it, and what to say when either fails.
 * `refused` is told when an action was turned down but nothing is wrong with the save. */
export function useSave(episode: Episode, account: string | undefined, refused: () => void, onAccountChanged?: () => void) {
  const endpoint = (account === undefined ? '/api/escape/public' : '/api/escape/arcade') + '?episode=' + episode;
  const [state, setState] = useState<EscapeState | null>(null);
  const [clock] = useState(() => new Clock(`escape.clock.${account ?? 'guest'}.${episode}`));
  const [submittedAt, setSubmittedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [issue, setIssue] = useState('');
  const latest = useRef<EscapeState | null>(null), queue = useRef(Promise.resolve()), here = useRef(true);
  const interrupted = useRef<number | null>(null);
  const hooks = useRef({ refused, onAccountChanged });
  hooks.current = { refused, onAccountChanged };

  const accept = useCallback((next: Answer, resumedAt?: number) => {
    clock.saved(next.run, { resumedAt });
    latest.current = { ...latest.current, ...next } as EscapeState;
    if (!here.current) return;
    setState(latest.current);
  }, [clock]);
  const fail = useCallback((e: unknown, message: string) => {
    if (!here.current) return;
    setError(e instanceof Refusal ? e.message : message);
    // The app does not poll during a run, so a changed or ended login shows up here first.
    if (account && e instanceof Refusal && (e.status === 401 || e.code === 'ACCOUNT_CHANGED')) hooks.current.onAccountChanged?.();
  }, [account]);
  // Reads share the write queue. A return to the game must follow the previous
  // checkpoint and precede any input, even if only the time changed on another device.
  const read = useCallback((resumedAt?: number) => {
    const task = queue.current.then(async () => {
      const run = latest.current?.run;
      if (resumedAt !== undefined && (run?.finished !== null || interrupted.current !== null)) return;
      try {
        const result = await ask(endpoint, account);
        if (!here.current && resumedAt === undefined) return;
        if (resumedAt !== undefined && (result.run?.id !== run?.id || result.run?.finished !== null))
          throw new Refusal('다른 화면에서 이 판을 끝냈거나 새로 시작했어요. 최신 기록을 불러와 주세요.', 409);
        accept(result, resumedAt ?? interrupted.current ?? undefined);
        interrupted.current = null;
        if (here.current) {
          // Only an explicit reload can dismiss an earlier failure and reset the room.
          if (resumedAt === undefined) setError('');
          return latest.current!;
        }
      } catch (e) {
        // Keep the resume instant for a retry. No queued action may use a stale save.
        if (resumedAt !== undefined) interrupted.current = resumedAt;
        fail(e, '연결을 확인하고 다시 불러와 주세요.');
      }
    });
    queue.current = task.then(() => {});
    return task;
  }, [endpoint, account, accept, fail]);
  const load = useCallback(() => read(), [read]);
  useEffect(() => { here.current = true; void load(); return () => { here.current = false; }; }, [load]);

  /** Requests leave one at a time, each carrying the revision the last one returned. */
  const send = useCallback((action: EscapeCommand, at = clock.mark()): Promise<Answer | undefined> => {
    const attempt = latest.current?.run?.id;
    const task = queue.current.then(async () => {
      const run = latest.current?.run ?? null;
      if (interrupted.current !== null || attempt !== run?.id) return;
      const active = Math.round(clock.time(at));
      if (action.type === 'clock' && (!run || run.finished !== null || !active)) return;
      try {
        const answer = await ask(endpoint, account, { ...action, id: run?.id ?? null, revision: run?.revision ?? 0,
          active, total: (run?.played ?? 0) + active });
        accept(answer);
        return answer;
      } catch (e) {
        // A failed background flush leaves its total on this device for the next save.
        if (action.type === 'clock') return;
        if (!(e instanceof Refusal && [400, 422, 429].includes(e.status))) fail(e, '저장 여부를 확인할 수 없어요. 최신 기록을 불러와 주세요.');
        else if (here.current) { hooks.current.refused(); setIssue(e.message); }
      }
    });
    queue.current = task.then(() => {});
    return task;
  }, [clock, endpoint, account, accept, fail]);
  const watch = useCallback(() => clock.watch(
    () => { void send({ type: 'clock' }); },
    at => { void read(at); },
  ), [clock, send, read]);
  /** The same, holding the screen until the answer is in. */
  async function wait(action: EscapeAction) {
    setBusy(true); setIssue('');
    const at = clock.mark();
    if (action.type === 'operate' && action.station === ending(episode)) setSubmittedAt(at);
    const answer = await send(action, at);
    if (here.current) { setBusy(false); setSubmittedAt(null); }
    return answer;
  }
  return { state, clock, watch, submittedAt, busy, error, issue, setIssue, load, send, wait };
}
export type Save = ReturnType<typeof useSave>;
