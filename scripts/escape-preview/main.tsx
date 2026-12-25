import { createRoot } from 'react-dom/client';
import { score, type EscapeRun, type EscapeState, type Progress } from '../../shared/escape';
import { chapters, type Episode } from '../../shared/season';
import '../../src/styles.css';
import EscapeGame from '../../src/escape/EscapeGame';
import { earned, playCase } from '../../worker/case';

/** The season as one page that needs no server or login. The screens and the judging are the real
 * ones; only the saves live in this browser. Built by scripts/escape-preview.mjs. */
const KEY = 'escape.preview';
type Save = { run: EscapeRun | null; best: { ms: number; hints: number } | null };
let saves: Partial<Record<Episode, Save>> = {};
try { saves = JSON.parse(localStorage.getItem(KEY + '.2') ?? '{}'); } catch { /* start fresh */ }

const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (!String(input).includes('/api/escape/')) return real(input, init);
  const episode = Number(new URL(String(input), location.href).searchParams.get('episode')) as Episode;
  const now = Date.now(), save: Save = saves[episode] ?? { run: null, best: null };
  const state = (): EscapeState => {
    const progress: Progress = {};
    for (const { id } of chapters) if (saves[id]) progress[id] = { active: saves[id].run?.finished === null, best: saves[id].best?.ms ?? null };
    return { run: save.run, now, names: ['시원', '민지', '예서'], ranked: true, progress, pages: earned(episode, save.run),
      best: save.best && { ms: save.best.ms, rank: 1 }, top: save.best ? [{ name: '나', ...save.best, mine: true }] : [] };
  };
  if (init?.method !== 'POST') return answer(state());
  const action = JSON.parse(String(init.body)) as Record<string, unknown>;
  try {
    let reply;
    if (action.type === 'start') save.run = { id: crypto.randomUUID(), revision: 1, started: now, finished: null, played: 0, name: '나', hints: 0,
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!, known: [], tips: {} };
    else {
      const before = save.run!;
      ({ run: save.run, reply } = playCase(episode, before, action, now, (code, message) => { throw Object.assign(new Error(message), { code }); }));
      if (save.run !== before) save.run.played = (before.played ?? 0) + Number(action.active);
    }
    const ms = save.run.finished === null ? null : score(save.run);
    if (ms !== null && (!save.best || ms < save.best.ms)) save.best = { ms, hints: save.run.hints };
    saves[episode] = save;
    try { localStorage.setItem(KEY + '.2', JSON.stringify(saves)); } catch { /* this visit only */ }
    return answer({ ...state(), ...(reply ? { reply } : {}) });
  } catch (e) {
    return answer({ error: { code: (e as { code?: string }).code, message: (e as Error).message } }, 400);
  }
};

createRoot(document.getElementById('root')!).render(<EscapeGame account="preview" />);
