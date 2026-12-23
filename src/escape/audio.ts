import { useCallback, useEffect, useRef, useState } from 'react';

import type { CaseEpisode } from '../../shared/case';
import type { Episode } from '../../shared/escape';
import { soundFile } from './pictures';

const tracks = { 1: 'night', 2: 'garden', 3: 'tide', 4: 'rail', 5:'sugar', 6:'coast', 7:'wind', 8:'tick', 9:'curtain', 10:'orbit', 101:'wake' } as const;
const extra = { 1: [], 2: ['drip'], 3: ['bell'], 4: ['punch'], 5:['drip'], 6:[], 7:['drip'], 8:['bell'], 9:['bell'], 10:['bell'], 101:['chime','heels','blip'] } as const;
const levels = { step: .24, tap: .32, turn: .55, paper: .56, unlock: .86, drawer: .65, door: .72,
  pickup: .64, oops: .3, clear: .55, drip: .57, bell: .46, punch: .66, night: .22, garden: .24, tide: .21, rail: .21, sugar:.19, coast:.23, wind:.18, tick:.19, curtain:.2, orbit:.2, clack:.46, slide:.55, glint:.5, wake:.34, chime:.6, heels:.7, blip:.13 };
export type Sound = Exclude<keyof typeof levels, typeof tracks[keyof typeof tracks]>;
// The front page needs only its own clicks. The rest waits until a room is entered.
const menu: Sound[] = ['tap', 'turn'];
const common: Sound[] = ['step', 'tap', 'turn', 'paper', 'unlock', 'drawer', 'door', 'pickup', 'oops', 'clear', 'clack','slide','glint'];
type Channel = 'music' | 'effects';
/** How much of the soundscape to download. */
export type SoundSet = 'none' | 'menu' | 'room';

function enabled(channel: Channel) {
  try { return localStorage.getItem('escape.' + channel) !== 'off'; } catch { return true; }
}

// One context and one set of decoded effects for the whole visit: changing episodes
// only fetches the new track. Web Audio can overlap rapid clicks and unlock on the
// very first gesture on iOS.
export function useSounds(episode: Episode | CaseEpisode) {
  const track = tracks[episode];
  const [prefs, setPrefs] = useState(() => ({ music: enabled('music'), effects: enabled('effects') }));
  const [active, setActive] = useState(false);
  const [wanted, load] = useState<SoundSet>('none');
  const context = useRef<AudioContext | null>(null);
  const clips = useRef(new Map<string, AudioBuffer>());
  const [ready, setReady] = useState<string | null>(null);
  // Anything but "running" may need a nudge: iOS reports "interrupted" after a call or Siri.
  const wake = useCallback(() => {
    const ac = context.current;
    if (ac && ac.state !== 'running' && !document.hidden) void ac.resume().catch(() => {});
  }, []);
  useEffect(() => {
    if (!window.AudioContext) return;
    const ac = new AudioContext(), decoded = clips.current;
    context.current = ac;
    const visibility = () => {
      if (document.hidden) void ac.suspend().catch(() => {});
      else wake();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      context.current = null; decoded.clear(); void ac.close();
    };
  }, [wake]);
  useEffect(() => {
    // Leave the old room silent, and free its track: one takes about 5 MB once decoded.
    setActive(false); load('none'); setReady(null);
    return () => { clips.current.delete(track); };
  }, [track]);
  useEffect(() => {
    const ac = context.current;
    if (!ac || wanted === 'none') return;
    const cancel = new AbortController();
    const names = wanted === 'menu' ? menu : [...common, track, ...extra[episode]];
    for (const key of names) {
      if (clips.current.has(key)) continue;
      void fetch(soundFile(key), { signal: cancel.signal, priority: 'low' })
        .then(res => res.arrayBuffer()).then(bytes => ac.decodeAudioData(bytes)).then(buffer => {
          if (cancel.signal.aborted) return;
          clips.current.set(key, buffer);
          if (key === track) setReady(track);
        }).catch(() => { /* Pictures and captions work independently of sound. */ });
    }
    return () => cancel.abort();
  }, [wanted, episode, track]);

  function play(key: keyof typeof levels, rate = 1, volume = 1) {
    const ac = context.current, clip = clips.current.get(key);
    if (!ac || !clip || (key !== track && !prefs.effects)) return;
    const source = ac.createBufferSource(), gain = ac.createGain();
    source.buffer = clip;
    source.loop = key === track;
    gain.gain.value = levels[key] * volume;
    source.playbackRate.value = key === 'step' ? .93 + Math.random() * .16 : rate;
    source.connect(gain).connect(ac.destination);
    source.start();
    return source;
  }
  useEffect(() => {
    if (ready !== track || !active || !prefs.music) return;
    const loop = play(track);
    return () => loop?.stop();
  }, [ready, active, prefs.music, track]);
  return {
    prefs, play, setActive, load, unlock: wake,
    toggle(channel: Channel) {
      try { localStorage.setItem('escape.' + channel, prefs[channel] ? 'off' : 'on'); } catch { /* visit only */ }
      setPrefs({ ...prefs, [channel]: !prefs[channel] });
    },
  };
}
export type Sounds = ReturnType<typeof useSounds>;
