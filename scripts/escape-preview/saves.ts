import type { Line } from '../../shared/case';
import { score, type EscapeRequest, type EscapeRun, type EscapeState, type Progress } from '../../shared/escape';
import { chapters, type Episode } from '../../shared/season';
import { earned, playCase } from '../../worker/case';

type Save = { run: EscapeRun | null; best: { ms: number; hints: number } | null };
type Saves = Partial<Record<Episode, Save>>;
export const KEY = 'escape.preview.2';

/** An empty store can be written to. An unreadable one must be left alone. */
export function loadSaves(): Saves | null {
  try {
    const saves: Saves = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!saves || typeof saves !== 'object' || Array.isArray(saves)) return null;
    for (const { run } of Object.values(saves)) {
      if (run !== null && !Array.isArray(run?.known)) return null;
      // Older previews did not store the date of the last action. Only a finished
      // run has a known duration. Never count the time an unfinished one was away.
      if (run && !Number.isFinite(run.played)) {
        run.played = run.finished === null ? 0 : Math.max(0, run.finished - run.started);
      }
    }
    return saves;
  } catch { return null; }
}

export function advance(episode: Episode, before: EscapeRun, action: Record<string, unknown>, now: number) {
  const total = typeof action.total === 'number' ? action.total : before.played + Number(action.active ?? 0);
  if (action.type === 'clock') return { run: total > before.played ? { ...before, played: total } : before };
  const result = playCase(episode, before, action, now, (code, message) => { throw Object.assign(new Error(message), { code }); });
  if (result.run !== before) result.run.played = Math.max(before.played, total);
  return result;
}

// The standalone page has no server. Keep all episodes in one IndexedDB record so that
// the revision check and update cannot interleave with a second tab, even if the two
// renderers still see different localStorage values.
interface Snapshot { current?: Saves; changed?: Saves }

function database(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    try {
      const opening = window.indexedDB.open(KEY, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore('games');
      opening.onsuccess = () => {
        const db = opening.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      opening.onerror = () => resolve(null);
    } catch { resolve(null); } // Private or sandboxed page.
  });
}

export function openPreview() {
  const opening = database(), play = createPreview();
  let privateCopy: Saves | undefined;
  return async (episode: Episode, action?: EscapeRequest) => {
    const db = await opening;
    if (privateCopy) return play(episode, action, { current: privateCopy });
    if (!db) return play(episode, action);
    return new Promise<EscapeState>((resolve, reject) => {
      const tx = db.transaction('games', action ? 'readwrite' : 'readonly');
      const store = tx.objectStore('games'), read = store.get(KEY);
      let result: EscapeState;
      const snapshot: Snapshot = {};
      read.onsuccess = () => {
        try {
          snapshot.current = read.result;
          result = play(episode, action, snapshot);
        } catch (e) { reject(e); tx.abort(); return; }
        if (snapshot.changed) {
          try { store.put(snapshot.changed, KEY); } catch { tx.abort(); }
        }
      };
      tx.onabort = () => {
        if (!result || !snapshot.changed) return reject(tx.error);
        // The action was valid but could not be committed (e.g. quota). Continue
        // in this tab without ever replacing another tab's records with our copy.
        privateCopy = snapshot.changed;
        resolve(result);
      };
      tx.oncomplete = () => {
        // Keep the old standalone format readable. Once imported, only the database
        // is authoritative, regardless of how long another tab takes to see this copy.
        if (snapshot.changed) {
          try { localStorage.setItem(KEY, JSON.stringify(snapshot.changed)); } catch { /* already committed */ }
        }
        resolve(result);
      };
    });
  };
}

export function createPreview() {
  let saves: Saves = {}, memoryOnly = false;
  return (episode: Episode, action?: EscapeRequest, snapshot?: Snapshot): EscapeState => {
    const stored = memoryOnly ? null : snapshot?.current ?? loadSaves();
    if (stored) saves = stored;
    const now = Date.now(), save: Save = saves[episode] ?? { run: null, best: null };
    let reply: Line[] | undefined;
    if (action) {
      const before = save.run;
      if (action.id !== (before?.id ?? null) || action.revision !== (before?.revision ?? 0)
        || (action.type !== 'start' && before?.finished !== null)) {
        throw Object.assign(new Error('진행 상황이 바뀌었어요. 최신 기록을 다시 불러와 주세요.'), { code: 'STALE_RUN' });
      }
      if (action.type === 'start') save.run = { id: crypto.randomUUID(), revision: 1, started: now, finished: null, played: 0, name: '나', hints: 0,
        seed: crypto.getRandomValues(new Uint32Array(1))[0]!, known: [], tips: {} };
      else ({ run: save.run, reply } = advance(episode, before!, action, now));
      if (save.run !== before) {
        const ms = save.run.finished === null ? null : score(save.run);
        if (ms !== null && (!save.best || ms < save.best.ms)) save.best = { ms, hints: save.run.hints };
        saves[episode] = save;
        // Keep playing here if storage fails. Never flush this private copy over another tab's saves.
        if (!stored) memoryOnly = true;
        else if (snapshot) snapshot.changed = saves;
        else try { localStorage.setItem(KEY, JSON.stringify(saves)); } catch { memoryOnly = true; }
      }
    }
    const progress: Progress = {};
    for (const { id } of chapters) if (saves[id]) progress[id] = { active: saves[id].run?.finished === null, best: saves[id].best?.ms ?? null };
    return { run: save.run, now, names: ['시원', '민지', '예서'], ranked: true, progress, pages: earned(episode, save.run), reply,
      best: save.best && { ms: save.best.ms, rank: 1 }, top: save.best ? [{ name: '나', ...save.best, mine: true }] : [] };
  };
}
