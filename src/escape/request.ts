import type { EscapeState } from '../../shared/escape';

/** The server answered, and said no. */
export class Refusal extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}
/** A request that never answers must give the screen back, not freeze it. */
const ANSWER_MS = 12_000;

export async function ask<Extra = object>(endpoint: string, account: string | undefined, data?: object, signal?: AbortSignal) {
  const cancel = new AbortController(), stop = () => cancel.abort();
  signal?.addEventListener('abort', stop);
  const timer = setTimeout(stop, ANSWER_MS);
  try {
    const response = await fetch(endpoint, {
      method: data ? 'POST' : 'GET', cache: 'no-store', signal: cancel.signal,
      headers: { ...(account ? { 'X-Expected-User-Id': account } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = await response.json() as Partial<EscapeState> & { error?: { code?: string; message?: string } };
    if (!response.ok) throw new Refusal(result.error?.message ?? '게임을 불러오지 못했어요.', response.status, result.error?.code);
    return result as Pick<EscapeState, 'run' | 'now'> & Partial<EscapeState> & Partial<Extra>;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}
