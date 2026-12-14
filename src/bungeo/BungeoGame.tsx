import { useEffect, useMemo, useState } from 'react';
import { Toolbar } from '../components/UI';
import { SoundIcon } from '../components/SoundIcon';
import { disposeBungeoSound, playBungeoSound, setBungeoMuted } from '../bungeoSound';
import { Session, type Screen } from './session';
import Lobby, { BungeoReport } from './Lobby';
import Counter from './Counter';
import './counter.css';

type Props = { nickname: string; userId: string; preview: boolean; onBack: () => void };
const soundKey = 'yegoom.bungeo.muted';
function mutedPreference() {
  try { return localStorage.getItem(soundKey) === '1'; } catch { return false; }
}

export default function BungeoGame(props: Props) {
  return <Shop key={props.userId + ':' + props.preview} {...props} />;
}

function Shop({nickname, userId, preview, onBack}: Props) {
  const session = useMemo(() => new Session(userId, preview), [userId, preview]);
  const [state, display] = useState<Screen>({now:Date.now(), active:false, busy:true, error:'', pending:false});
  const [muted, mute] = useState(mutedPreference);
  useEffect(() => session.connect(display), [session]);
  useEffect(() => {
    setBungeoMuted(mutedPreference());
    return disposeBungeoSound;
  }, []);
  useEffect(() => {
    if (state.report) playBungeoSound('end');
  }, [state.report]);
  const sound = <button className={state.active ? 'play-icon-button' : 'icon-button'}
    aria-label={muted ? '효과음 켜기' : '효과음 끄기'} onClick={() => {
      mute(!muted);
      setBungeoMuted(!muted);
      if (muted) playBungeoSound('open');
      try { localStorage.setItem(soundKey, muted ? '0' : '1'); } catch { /* in-memory preference */ }
    }}><SoundIcon muted={muted} /></button>;
  const {view, active, error, busy, now} = state;
  const badge = <span className="bun-lab">실험실</span>;
  if (active && view?.run) return <Counter now={now} run={view.run} profile={view.profile} nickname={nickname}
    pause={session.pause} play={session.play} sound={sound} badge={badge} error={error} />;
  return <section className="bun-page">
    <Toolbar title="붕어빵 타이쿤" onBack={onBack} right={<div className="bun-tools">{badge}{sound}</div>} />
    {error && <div className="card bun-status" role="alert">{error}
      <button className="text-button" disabled={busy} onClick={session.retry}>다시 확인</button></div>}
    {view ? <Lobby view={view} nickname={nickname} now={now} busy={busy} pending={state.pending} setup={session.setup}
      retry={session.retry} start={() => { playBungeoSound('open'); session.start(); }} />
      : busy && <div className="bun-opening" role="status"><img width="86" src="/bungeo/icon.webp" alt="" />가게를 준비하고 있어요</div>}
    {state.report && <BungeoReport entry={state.report} onClose={session.dismiss} />}
  </section>;
}
