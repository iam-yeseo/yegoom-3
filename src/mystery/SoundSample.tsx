import { useCallback, useEffect, useRef, useState } from "react";
import type { SoundCue } from "./episodes/types";

// Short listening examples, not a real-time clock. Captions are always visible.
// The bells keep their three-second interval. Long silences between excerpts are cut.
const SAMPLES: Record<SoundCue, {
  caption: string;
  beats: [offset: number, hz: number, decay: number, gain: number][];
}> = {
  tick: { caption: "삑", beats: [[0, 1046, .18, .07]] },
  paper: { caption: "부스럭", beats: [] },
  clock: { caption: "댕―", beats: [[0, 294, 2.1, .11], [0, 296, 1.6, .055]] },
  bike: { caption: "따릉, 딱", beats: [[0, 1479, .52, .06], [.085, 1568, .6, .065], [.42, 570, .085, .12]] },
  tin: { caption: "톡, 톡, 또옥―", beats: [[0, 880, .16, .10], [.37, 880, .16, .10], [.8, 440, 1.3, .13]] },
  bell: { caption: "딩", beats: [[0, 1175, 1.7, .085], [0, 1181, 1.2, .045]] },
};

function playSamples(ctx: AudioContext, cues: readonly SoundCue[], end: () => void) {
  let at = ctx.currentTime + .035, lastTime = 0;
  let last: AudioScheduledSourceNode | undefined;
  for (const [index, cue] of cues.entries()) {
    if (cue === "paper") {
      // A short cluster of dry crackles from the room, mixed in with the first sample.
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * .45), ctx.sampleRate);
      const data = source.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const t = i / ctx.sampleRate;
        data[i] = (Math.random() - .5) * .13 * Math.exp(-45 * (t % .112)) * (1 - t / .45);
      }
      source.connect(ctx.destination);
      source.start(at);
      last = source;
      lastTime = at + .45;
    }
    for (const [offset, hz, duration, level] of SAMPLES[cue].beats) {
      // Unevenly spaced partials give each strike a metallic edge.
      for (const [ratio, amplitude] of [[1, 1], [2.71, .32], [4.1, .13]]) {
        const tone = ctx.createOscillator(), volume = ctx.createGain();
        const start = at + offset, stop = start + duration / Math.sqrt(ratio);
        tone.frequency.value = hz * ratio;
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(level * amplitude, start + .004);
        volume.gain.exponentialRampToValueAtTime(.00001, stop);
        tone.connect(volume).connect(ctx.destination);
        tone.start(start);
        tone.stop(stop);
        if (stop > lastTime) { lastTime = stop; last = tone; }
      }
    }
    if (cue === "clock") at += cues[index + 1] === "paper" ? 2 : 3;
    else if (cue === "paper") at += 1;
    else at = lastTime + .35;
  }
  if (last) last.onended = end;
  else end();
}

export function SoundSample({ cues }: { cues: readonly SoundCue[] }) {
  const audio = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const stop = useCallback(() => {
    const ctx = audio.current;
    audio.current = null;
    if (ctx) void ctx.close().catch(() => {});
    setPlaying(false);
  }, []);
  useEffect(() => {
    const pause = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", pause);
    return () => { document.removeEventListener("visibilitychange", pause); stop(); };
  }, [stop]);
  async function play() {
    if (audio.current) return stop();
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      audio.current = ctx;
      setPlaying(true);
      setFailed(false);
      if (ctx.state === "suspended") await ctx.resume();
      if (audio.current !== ctx) return;
      playSamples(ctx, cues, () => { if (audio.current === ctx) stop(); });
    } catch {
      if (audio.current === ctx) { stop(); setFailed(true); }
    }
  }
  return <div className="mystery-sample">
    <button type="button" className="mystery-chip-button" onClick={() => void play()}>
      <span aria-hidden="true">{playing ? "■" : "▶"}</span> {playing ? "재생 중지" : "소리 재생"}
    </button>
    <div><small>{cues.length > 1 ? "주요 소리 모아 듣기" : "소리 들어 보기"}</small>
      <strong>{cues.map(id => SAMPLES[id].caption).join("  ·  ")}</strong></div>
    {failed && <small role="status">재생할 수 없어요. 글로도 조사할 수 있어요.</small>}
  </div>;
}
