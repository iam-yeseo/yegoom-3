import { useEffect, useRef, useState } from 'react';

import type { Episode } from '../../shared/escape';

const tracks = { 1: 'night', 2: 'garden', 3: 'tide', 4: 'rail', 5:'sugar', 6:'coast', 7:'wind', 8:'tick', 9:'curtain', 10:'orbit' } as const;
const extra = { 1: [], 2: ['drip'], 3: ['bell'], 4: ['punch'], 5:['drip'], 6:[], 7:['drip'], 8:['bell'], 9:['bell'], 10:['bell'] } as const;
const levels = { step: .24, tap: .32, turn: .55, paper: .56, unlock: .86, drawer: .65, door: .72,
  pickup: .64, oops: .3, clear: .55, drip: .57, bell: .46, punch: .66, night: .22, garden: .24, tide: .21, rail: .21, sugar:.19, coast:.23, wind:.18, tick:.19, curtain:.2, orbit:.2, clack:.46, slide:.55, glint:.5 };
export type Sound = Exclude<keyof typeof levels, typeof tracks[Episode]>;
const common: Sound[] = ['step', 'tap', 'turn', 'paper', 'unlock', 'drawer', 'door', 'pickup', 'oops', 'clear', 'clack','slide','glint'];
type Channel = 'music' | 'effects';

function enabled(channel: Channel) {
  try { return localStorage.getItem('escape.' + channel) !== 'off'; } catch { return true; }
}

// Decode once. Web Audio can overlap rapid clicks and unlock on the very first gesture on iOS.
export function useSounds(episode: Episode) {
  const track = tracks[episode];
  const [prefs, setPrefs] = useState(() => ({ music: enabled('music'), effects: enabled('effects') }));
  const [active, setActive] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const clips = useRef(new Map<string, AudioBuffer>());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!window.AudioContext) return;
    const ac = new AudioContext();
    context.current = ac;
    const cancel = new AbortController();
    for (const key of [...common, track, ...extra[episode]]) {
      void fetch('/escape/audio/' + key + '.mp3', { signal: cancel.signal })
        .then(res => res.arrayBuffer()).then(bytes => ac.decodeAudioData(bytes)).then(buffer => {
          if (cancel.signal.aborted) return;
          clips.current.set(key, buffer);
          if (key === track) setReady(true);
        }).catch(() => { /* Pictures and captions work independently of sound. */ });
    }
    const visibility = () => {
      if (document.hidden) void ac.suspend().catch(() => {});
      else if (ac.state === 'suspended') void ac.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancel.abort(); document.removeEventListener('visibilitychange', visibility);
      context.current = null; void ac.close();
    };
  }, [episode, track]);

  function play(key: keyof typeof levels, rate = 1) {
    const ac = context.current, clip = clips.current.get(key);
    if (!ac || !clip || (key !== track && !prefs.effects)) return;
    const source = ac.createBufferSource(), gain = ac.createGain();
    source.buffer = clip;
    source.loop = key === track;
    gain.gain.value = levels[key];
    source.playbackRate.value = key === 'step' ? .93 + Math.random() * .16 : rate;
    source.connect(gain).connect(ac.destination);
    source.start();
    return source;
  }
  useEffect(() => {
    if (!ready || !active || !prefs.music) return;
    const loop = play(track);
    return () => loop?.stop();
  }, [ready, active, prefs.music, track]);
  return {
    prefs, play, setActive,
    unlock() {
      if (context.current?.state === 'suspended') void context.current.resume().catch(() => {});
    },
    toggle(channel: Channel) {
      try { localStorage.setItem('escape.' + channel, prefs[channel] ? 'off' : 'on'); } catch { /* visit only */ }
      setPrefs({ ...prefs, [channel]: !prefs[channel] });
    },
  };
}
