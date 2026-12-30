import { useState, type ReactNode, type Ref } from 'react';
import { ROOM_RULES } from '../../shared/balance';
import { Icon } from './Icons';
import { RoomSoundButton } from './sound';
import { useBackKey } from './useBackKey';
import './myroom.css';
import './window.css';

/** A screen that belongs to the rooms, under the same sky, but is a list or only has something to say. */
export function Page({ title, hint, back = '뒤로', onBack, busy = false, scroll, said = '', children }: {
  title: string; hint?: string; back?: string; onBack?: () => void; busy?: boolean; scroll?: Ref<HTMLDivElement>;
  /** What has just been done, for a moment at the foot of the screen. */
  said?: string;
  children: ReactNode;
}) {
  const [sounds, setSounds] = useState(false);
  useBackKey(sounds ? 1 : 0, () => setSounds(false));
  return <main className="myroom mr-page" aria-label={title} aria-busy={busy || undefined}>
    <span className="mr-hill" aria-hidden="true"/>
    <div className="mr-page-scroll" ref={scroll}><div className="mr-column">{children}</div></div>
    <header className="mr-top">
      <div className="mr-left">
        {onBack && <button type="button" className="mr-icon" aria-label={back} onClick={onBack}><Icon name="back"/></button>}
        <RoomSoundButton open={sounds} setOpen={setSounds}/>
      </div>
      <h1>{title}</h1>
      {hint && <><small>{hint}</small>{ROOM_RULES.lab && <span className="mr-example">실험실</span>}</>}
    </header>
    <div className="mr-notice" role="status">{said && <span data-tone="done">{said}</span>}</div>
  </main>;
}

/** The one card on a screen without anything else, and what can be done from there. */
export function Card({ title, alert = false, children, actions }: {
  title: string; alert?: boolean; children: ReactNode;
  /** The first of them is what most will want. */
  actions: { name: string; go: () => void }[];
}) {
  return <section className="mr-card" role={alert ? 'alert' : undefined}>
    <h2>{title}</h2>
    <p>{children}</p>
    {actions.map(({ name, go }, i) => <button type="button" key={name} className={`mr-button${i ? ' quiet' : ''}`} onClick={go}>{name}</button>)}
  </section>;
}

/** Cards that are still on their way. */
export function CardsComing({ children }: { children: string }) {
  return <>
    <p className="mr-count" role="status">{children}</p>
    <div className="mr-cards" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <span key={i} className="mr-visit mr-coming"><i/><span><b/><u/></span></span>)}</div>
  </>;
}
