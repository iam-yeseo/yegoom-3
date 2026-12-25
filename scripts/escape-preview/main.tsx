import { createRoot } from 'react-dom/client';
import type { EscapeRequest } from '../../shared/escape';
import type { Episode } from '../../shared/season';
import '../../src/styles.css';
import EscapeGame from '../../src/escape/EscapeGame';
import { openPreview } from './saves';

/** The season as one page that needs no server or login. The screens and the judging are the real
 * ones; only the saves live in this browser. Built by scripts/escape-preview.mjs. */
const preview = openPreview();

const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (!String(input).includes('/api/escape/')) return real(input, init);
  const episode = Number(new URL(String(input), location.href).searchParams.get('episode')) as Episode;
  try {
    const action = init?.method === 'POST' ? JSON.parse(String(init.body)) as EscapeRequest : undefined;
    return answer(await preview(episode, action));
  } catch (e) {
    const code = (e as { code?: string }).code;
    return answer({ error: { code, message: (e as Error).message } }, code === 'STALE_RUN' ? 409 : 400);
  }
};

createRoot(document.getElementById('root')!).render(<EscapeGame account="preview" />);
