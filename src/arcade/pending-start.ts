/** Keep only starts whose response has not yet opened the game in this tab.
 * An intentional exit or a previously played set must remain unfinished. */
interface StartState {
  slot: number;
  current: { requestId: string; slot: number; completed: boolean; finished: boolean } | null;
}
interface StartAttempt { requestId: string; expectedSlot: number; expectedUserId: string }

export function pendingStart(game: string, account: string, preview: boolean) {
  const key = `yegoom3:start:${preview ? "preview" : "player"}:${game}:${account}`;
  let memory: StartAttempt | null = null;
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (stored?.expectedUserId === account && Number.isSafeInteger(stored.expectedSlot) && typeof stored.requestId === "string") memory = stored;
  } catch { /* Storage may be unavailable. */ }
  function recoverable(state: StartState | null) {
    const current = state?.current;
    return !!(memory && current && current.requestId === memory.requestId && current.slot === memory.expectedSlot && !current.completed && !current.finished);
  }
  return {
    recoverable,
    begin(state: StartState): { attempt: StartAttempt; retrying: boolean } {
      // A pause can reject a retry before the server checks the original receipt.
      if (memory && (state.slot === memory.expectedSlot || recoverable(state))) return { attempt: memory, retrying: true };
      memory = { requestId: crypto.randomUUID(), expectedSlot: state.slot, expectedUserId: account };
      try { sessionStorage.setItem(key, JSON.stringify(memory)); } catch { /* Use memory for this visit. */ }
      return { attempt: memory, retrying: false };
    },
    clear(requestId: string) {
      if (memory?.requestId !== requestId) return;
      memory = null;
      try { sessionStorage.removeItem(key); } catch { /* No persisted attempt. */ }
    },
  };
}
