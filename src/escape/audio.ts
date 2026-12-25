import { useEffect, useRef, useState } from 'react';

import type { Episode } from '../../shared/season';
import { openAudio, type OpenAudio } from '../audio/context';
import { soundFile } from './pictures';

const levels = { step: .24, tap: .32, turn: .55, paper: .56, unlock: .86, door: .72, pickup: .64, oops: .3, clear: .55,
  clack: .46, glint: .5, chime: .6, heels: .7, blip: .13, phone: .5, belt: .5, drawer: .6,
  quack: .62, bell: .5, sold: .55, stamp: .62, ding: .5, reel: .5, pour: .5, popper: .62, ring: .42, roll: .55, munch: .62, swing: .5, lift: .5, pen: .5, blow: .5,
  wake: .34, cold: .34, live: .44, civil: .36, rest: .36, line: .32, stacks: .34, model: .36, office: .34, dawn: .4 };
type Track = 'wake' | 'cold' | 'live' | 'civil' | 'rest' | 'line' | 'stacks' | 'model' | 'office' | 'dawn';
export type Sound = Exclude<keyof typeof levels, Track>;
/** Each episode's own music, and the effects only it uses. */
const scores: Record<Episode, { track: Track; effects: Sound[] }> = {
  101: { track: 'wake', effects: ['chime', 'heels', 'blip'] },
  102: { track: 'cold', effects: ['chime', 'heels', 'blip', 'phone', 'belt', 'drawer'] },
  103: { track: 'live', effects: ['chime', 'blip', 'quack', 'bell', 'sold'] },
  104: { track: 'civil', effects: ['blip', 'ding', 'stamp', 'reel', 'pen'] },
  105: { track: 'rest', effects: ['blip', 'pour', 'popper', 'paper', 'chime'] },
  106: { track: 'line', effects: ['blip', 'heels', 'ring', 'phone', 'popper', 'lift'] },
  107: { track: 'stacks', effects: ['blip', 'roll', 'munch', 'pour', 'pen', 'lift', 'heels'] },
  108: { track: 'model', effects: ['blip', 'popper', 'swing', 'glint', 'ding', 'lift', 'heels'] },
  109: { track: 'office', effects: ['blip', 'lift', 'ding', 'pen', 'chime', 'swing', 'drawer', 'heels'] },
  110: { track: 'dawn', effects: ['chime', 'heels', 'clack', 'reel', 'pen', 'stamp', 'drawer', 'popper', 'blow', 'phone'] },
};
// The front page needs its own clicks and the episode's music. The rest waits until it is entered.
const menu: Sound[] = ['tap', 'turn'];
const common: Sound[] = ['step', 'tap', 'turn', 'paper', 'unlock', 'door', 'pickup', 'oops', 'clear', 'clack', 'glint'];
type Channel = 'music' | 'effects';
/** How much of the soundscape to download. */
export type SoundSet = 'none' | 'menu' | 'room';

function enabled(channel: Channel) {
  try { return localStorage.getItem('escape.' + channel) !== 'off'; } catch { return true; }
}

// One set of decoded effects for the whole visit: changing episodes only fetches the
// new track. The music plays from the front page on, and is silent for an ending.
export function useSounds(episode: Episode) {
  const { track } = scores[episode];
  const [prefs, setPrefs] = useState(() => ({ music: enabled('music'), effects: enabled('effects') }));
  const [active, setActive] = useState(true);
  const [wanted, load] = useState<SoundSet>('none');
  const audio = useRef<OpenAudio | null>(null);
  const clips = useRef(new Map<string, AudioBuffer>());
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    const opened = audio.current = openAudio(), decoded = clips.current;
    return () => { audio.current = null; decoded.clear(); opened?.close(); };
  }, []);
  useEffect(() => {
    // Free the old episode's track: one takes about 5 MB once decoded.
    setActive(true); load('none'); setReady(null);
    return () => { clips.current.delete(track); };
  }, [track]);
  useEffect(() => {
    const ac = audio.current?.ctx;
    if (!ac || wanted === 'none') return;
    const cancel = new AbortController();
    const names = wanted === 'menu' ? [...menu, track] : [...common, track, ...scores[episode].effects];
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

  function start(key: keyof typeof levels, clip: AudioBuffer, { ctx, out }: OpenAudio) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = clip;
    source.connect(gain).connect(out);
    gain.gain.value = levels[key];
    return { source, gain: gain.gain };
  }
  function play(key: Sound, rate = 1, volume = 1) {
    const clip = clips.current.get(key);
    if (!audio.current?.audible || !clip || !prefs.effects) return;
    const { source, gain } = start(key, clip, audio.current);
    gain.value *= volume;
    source.playbackRate.value = key === 'step' ? .93 + Math.random() * .16 : rate;
    source.start();
  }
  useEffect(() => {
    const clip = clips.current.get(track), open = audio.current;
    if (ready !== track || !active || !prefs.music || !clip || !open) return;
    const { ctx } = open, { source, gain } = start(track, clip, open);
    source.loop = true;
    gain.setValueAtTime(0, ctx.currentTime);
    gain.setTargetAtTime(levels[track], ctx.currentTime, .4);
    source.start();
    return () => {
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setTargetAtTime(0, ctx.currentTime, .12);
      source.stop(ctx.currentTime + .6);
    };
  }, [ready, active, prefs.music, track]);
  return {
    prefs, play, setActive, load,
    toggle(channel: Channel) {
      try { localStorage.setItem('escape.' + channel, prefs[channel] ? 'off' : 'on'); } catch { /* visit only */ }
      setPrefs({ ...prefs, [channel]: !prefs[channel] });
    },
  };
}
export type Sounds = ReturnType<typeof useSounds>;
