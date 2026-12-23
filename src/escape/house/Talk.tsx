import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Friend, Line, Speaker } from '../../../shared/case';
import type { Sound } from '../audio';
import { art } from '../pictures';

export interface Choice { label: string; act: () => void; heard?: boolean; icon?: string; quiet?: boolean }
/** With `menu`, the choices are that friend's questions. */
export interface Script { lines: Line[]; choices?: Choice[]; menu?: Friend; done?: () => void; skip?: () => void }
const TICK_MS = 26;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One speech at a time, then whatever can be said back. The whole line is always in the page,
 * and only its colour waits, so a screen reader and the layout never see half a sentence. */
export function Talk({ script, names, who, busy, play, size }: {
  script: Script; names: (text: string) => string; who: (id: Speaker) => string; busy: boolean;
  play: (sound: Sound) => void; size: (height: number) => void;
}) {
  const { lines, choices, done, skip } = script;
  // Kept together with what they count, so a new script or line starts from zero at once.
  const [page, turn] = useState({ lines, at: 0 }), [ink, write] = useState<{ line: Line | null; n: number }>({ line: null, n: 0 });
  const at = page.lines === lines ? page.at : 0;
  const box = useRef<HTMLElement>(null), next = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  const line = lines[at]!, text = names(line.text), typed = ink.line === line ? ink.n : 0, full = typed >= text.length;
  const type = (n: number) => write({ line, n });
  const last = at >= lines.length - 1, asking = last && full && !!choices?.length;
  const sound = useRef(play);
  sound.current = play;
  useEffect(() => {
    if (line.sound) sound.current(line.sound);
    if (calm()) { type(text.length); return; }
    type(0);
    let n = 0;
    const timer = setInterval(() => {
      n += 1; type(n);
      if (n % 3 === 1 && line.who) sound.current('blip');
      if (n >= text.length) clearInterval(timer);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [line, text]);
  useEffect(() => {
    if (busy) return;
    if (asking) list.current?.querySelector('button')?.focus({ preventScroll: true });
    else next.current?.focus({ preventScroll: true });
  }, [asking, busy, line]);
  useLayoutEffect(() => {
    const el = box.current!, report = () => size(el.offsetHeight);
    const observer = new ResizeObserver(report);
    observer.observe(el); report();
    return () => { observer.disconnect(); size(0); };
  }, []);
  function forward() {
    if (busy) return;
    if (!full) { type(text.length); return; }
    if (!last) { turn({ lines, at: at + 1 }); return; }
    if (!choices?.length) done?.();
  }
  const speaker = line.who, face = speaker && speaker !== 'moru' ? `c1-${speaker}${line.face ?? 0}` : null;
  return <div className={'hs-talk' + (line.pic ? ' seen' : '')} onClick={e => { if (!asking && !(e.target as Element).closest('button')) forward(); }}>
    {line.pic && <figure className={'hs-shot' + (['open', 'butler', 'flee', 'cellar', 'cover'].includes(line.pic) ? ' wide' : '')} key={line.pic}>
      <img src={art('c1-' + line.pic)} alt="" /></figure>}
    <section className="hs-box" ref={box} role="dialog" aria-label="대화">
      {!line.pic && speaker && <img className={'hs-face ' + speaker} key={speaker} src={art(face ?? 'courier0')} alt="" />}
      {(speaker || line.name) && <b className={'hs-name ' + (speaker ?? 'thing')}>{speaker ? who(speaker) : line.name}</b>}
      <p className={'hs-line' + (speaker ? '' : ' told')} aria-live="polite">
        {text.slice(0, typed)}<span className="hs-wait">{text.slice(typed)}</span></p>
      {asking ? <div className="hs-choices" ref={list}>{choices!.map(c => <button type="button" key={c.label} disabled={busy}
        className={(c.heard ? 'heard' : '') + (c.quiet ? ' quiet' : '')} onClick={c.act}>
        {c.icon && <img src={art(c.icon)} alt="" />}{names(c.label)}</button>)}</div>
        : <div className="hs-foot">
          {skip && <button type="button" className="eg-link" disabled={busy} onClick={skip}>이야기 건너뛰기</button>}
          <button type="button" className="hs-next" ref={next} disabled={busy} onClick={forward}>{busy ? '…' : last && !choices?.length ? '닫기' : '다음'}</button>
        </div>}
    </section>
  </div>;
}
