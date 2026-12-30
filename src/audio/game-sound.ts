// Music and sound effects of one game page: two switches that stay on this device, one looping
// track and short cues (docs/sound-sources.md). The room and 예기요 describe theirs in a GameSound;
// fetching, the shared context and the track itself come from clips.ts, context.ts and music.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClips, type SoundClip } from "./clips";
import { openAudio } from "./context";
import { createMusic } from "./music";

export interface GameSound<Cue extends string> {
  /** Names the switches on this device: yegoom:<game>:mute:music and :effects. */
  game: string;
  /** Where the files are served, each cue as <cue>.mp3. */
  folder: string;
  music: SoundClip;
  /** How loud each cue plays, before EFFECTS_VOLUME. */
  gains: Readonly<Record<Cue, number>>;
  /** Cues that come often, so their pitch differs a little each time. */
  vary: readonly Cue[];
  /** Heard once as the effects are switched on. */
  sample: Cue;
}
export type Channel = "music" | "effects";
export interface SoundSettings { music: boolean; effects: boolean; toggle: (channel: Channel) => void }
export interface SoundPlayer<Cue extends string> {
  /** Plays a cue, `delay` seconds from now. */
  play: (cue: Cue, delay?: number) => void;
  /** Ends what sounds and drops what was still to come: something newer has begun. */
  hush: () => void;
}
/** A cue whose file arrives later than this belongs to a moment that has passed. */
const LATE_MS = 600;

const key = (game: string, channel: Channel) => `yegoom:${game}:mute:${channel}`;
function enabled(game: string, channel: Channel) {
  try { return localStorage.getItem(key(game, channel)) !== "1"; } catch { return true; }
}

// Made as the game opens, unless both switches are off: then none of its files is asked for.
function createSound<Cue extends string>({ folder, music: track, gains, vary }: GameSound<Cue>) {
  const audio = openAudio();
  if (!audio) return null;
  const { ctx, out } = audio, cues = Object.keys(gains) as Cue[];
  const bank = createClips({
    ...Object.fromEntries(cues.map(cue => [cue, { src: `${folder}${cue}.mp3`, gain: gains[cue] }])), music: track,
  }, { eager: false });
  const music = createMusic(bank);
  let musicOn = false, effectsOn = false;
  /** Everything since the last hush() goes through one gain, so that it can end together. */
  let lane: GainNode | null = null, playing = new Set<AudioBufferSourceNode>(), round = 0;
  function hush(at = .03) {
    round++;
    const old = lane, sources = playing;
    lane = null; playing = new Set();
    if (!old) return;
    // A cue that was to start after this never does. One that sounds fades instead of clicking.
    old.gain.setTargetAtTime(0, ctx.currentTime, at / 4);
    for (const source of sources) try { source.stop(ctx.currentTime + at); } catch { /* It has ended already. */ }
    // The clock stands still behind a hidden page, so there it is cut off at once.
    if (at) window.setTimeout(() => old.disconnect(), 200); else old.disconnect();
  }
  const onVisibility = () => { if (document.hidden) hush(0); };
  document.addEventListener("visibilitychange", onVisibility);
  return {
    update({ music: wanted, effects }: { music: boolean; effects: boolean }) {
      musicOn = wanted; effectsOn = effects;
      if (effects) bank.load(ctx, cues); else hush();
      if (wanted) music.start(ctx, out); else music.stop();
    },
    play(cue: Cue, delay = 0) {
      if (!audio.audible) return;
      // Its file may have failed as the page opened.
      if (musicOn) music.start(ctx, out);
      if (!effectsOn) return;
      bank.load(ctx, [cue]);
      const asked = performance.now(), mine = round;
      void bank.ready(cue).then(buffer => {
        const late = performance.now() - asked;
        if (!buffer || !effectsOn || document.hidden || mine !== round || late > LATE_MS) return;
        if (!lane) { lane = ctx.createGain(); lane.connect(out); }
        const source = bank.play(ctx, lane, cue, { at: Math.max(0, delay - late / 1000), vary: vary.includes(cue) }), own = playing;
        if (!source) return;
        own.add(source);
        source.onended = () => { own.delete(source); };
      }).catch(() => { /* Sound never changes what happens in a game. */ });
    },
    hush,
    dispose() {
      document.removeEventListener("visibilitychange", onVisibility);
      hush();
      music.dispose();
      bank.close();
      audio.close();
    },
  };
}

export function useGameSound<Cue extends string>(sound: GameSound<Cue>): SoundSettings & SoundPlayer<Cue> {
  const [settings, setSettings] = useState(() => ({ music: enabled(sound.game, "music"), effects: enabled(sound.game, "effects") }));
  const graph = useRef<ReturnType<typeof createSound<Cue>>>(null), now = useRef(settings);
  function apply(next: typeof settings) {
    if (next.music || next.effects) graph.current ??= createSound(sound);
    graph.current?.update(next);
  }
  useEffect(() => {
    apply(now.current);
    return () => { graph.current?.dispose(); graph.current = null; };
  }, [sound]);
  const play = useCallback((cue: Cue, delay?: number) => graph.current?.play(cue, delay), []);
  const hush = useCallback(() => graph.current?.hush(), []);
  const toggle = useCallback((channel: Channel) => {
    const next = { ...now.current, [channel]: !now.current[channel] };
    now.current = next;
    setSettings(next);
    try { localStorage.setItem(key(sound.game, channel), next[channel] ? "0" : "1"); } catch { /* Then only for as long as the game is open. */ }
    apply(next);
    if (channel === "effects" && next.effects) graph.current?.play(sound.sample);
  }, [sound]);
  return useMemo(() => ({ ...settings, toggle, play, hush }), [settings, toggle, play, hush]);
}
