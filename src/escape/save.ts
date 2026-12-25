import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [issue, setIssue] = useState('');
  const latest = useRef<EscapeState | null>(null), queue = useRef(Promise.resolve()), here = useRef(true);
  const hooks = useRef({ refused, onAccountChanged });
  hooks.current = { refused, onAccountChanged };

  const accept = useCallback((next: Answer) => {
    clock.saved(next.run);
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
  const load = useCallback(async () => {
    setError('');
    try {
      await queue.current;
      const result = await ask(endpoint, account);
      if (!here.current) return;
      accept(result);
      return latest.current!;
    } catch (e) { fail(e, '연결을 확인하고 다시 불러와 주세요.'); }
  }, [endpoint, account, accept, fail]);
  useEffect(() => { here.current = true; void load(); return () => { here.current = false; }; }, [load]);

  /** Requests leave one at a time, each carrying the revision the last one returned. */
  const send = useCallback((action: EscapeCommand): Promise<Answer | undefined> => {
    const task = queue.current.then(async () => {
      const run = latest.current?.run ?? null, active = Math.round(clock.time());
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
  const watch = useCallback(() => clock.watch(() => { void send({ type: 'clock' }); }), [clock, send]);
  /** The same, holding the screen until the answer is in. */
  async function wait(action: EscapeAction) {
    setBusy(true); setIssue('');
    const answer = await send(action);
    if (here.current) setBusy(false);
    return answer;
  }
  return { state, clock, watch, busy, error, issue, setIssue, load, send, wait };
}
export type Save = ReturnType<typeof useSave>;
