import { createRoot } from 'react-dom/client';
import type { EscapeRun } from '../../shared/escape';
import '../../src/styles.css';
// The same order as in the app: the shared sheets first, the new season's own after them.
import '../../src/escape/escape.css';
import '../../src/escape/season.css';
import { useSounds } from '../../src/escape/audio';
import HouseGame from '../../src/escape/house/HouseGame';
import { earned, playCase } from '../../worker/case';

/** The new season as one page that needs no server or login. The screens and the judging are the
 * real ones; only the save lives in this browser. Built by scripts/escape-preview.mjs. */
const KEY = 'escape.preview';
let run: EscapeRun | null = null;
try { run = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* start fresh */ }

const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (!String(input).includes('/api/escape/')) return real(input, init);
  const now = Date.now();
  const state = () => ({ run, now, names: ['시원', '민지', '예서'], canPlay: true, best: null, top: [], progress: {}, pages: earned(101, run) });
  if (init?.method !== 'POST') return answer(state());
  const action = JSON.parse(String(init.body)) as Record<string, unknown>;
  try {
    let reply;
    if (action.type === 'start') run = { id: crypto.randomUUID(), revision: 1, phase: 'chest', started: now, finished: null, name: '미리 보기', hints: 0, tips: [], found: [],
      workshop: { seed: crypto.getRandomValues(new Uint32Array(1))[0]!, completed: [], tips: {} } };
    else ({ run, reply } = playCase(101, run!, action, now, (code, message) => { throw Object.assign(new Error(message), { code }); }));
    try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { /* this visit only */ }
    return answer({ ...state(), ...(reply ? { reply } : {}) });
  } catch (e) {
    return answer({ error: { code: (e as { code?: string }).code, message: (e as Error).message } }, 400);
  }
};

function Preview() {
  const sounds = useSounds(101);
  return <HouseGame account="preview" sounds={sounds} onLeave={() => {}} />;
}
createRoot(document.getElementById('root')!).render(<Preview />);
