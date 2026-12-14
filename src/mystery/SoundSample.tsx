import { useEffect, useRef, useState } from "react";
import { useInvestigationSound } from "./AudioControls";
import type { SoundCue } from "./episodes/types";
import { recording, type Excerpt } from "./listening";

export function SoundSample({ cues }: { cues: readonly SoundCue[] }) {
  const [repeat, setRepeat] = useState(false);
  return <>
    {cues.includes("paper") && <div className="mystery-choice-group mystery-passes" role="group" aria-label="재생 기록">
      {["첫 번째", "두 번째"].map((label, i) => <button key={label} type="button"
        aria-pressed={repeat === !!i} onClick={() => setRepeat(!!i)}>{label}</button>)}
    </div>}
    <Listen key={cues.join("|") + String(repeat)} excerpt={recording(cues, repeat)} />
  </>;
}

export function Listen({ excerpt, preview = false }: { excerpt: Excerpt; preview?: boolean }) {
  const { sound, effects, toggle } = useInvestigationSound();
  const stop = useRef<(() => void) | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => stop.current?.(), []);
  function play() {
    if (playing) return stop.current?.();
    if (!effects) return toggle("effects");
    setDuration(0);
    setFailed(false);
    setPlaying(true);
    stop.current = sound.listen(excerpt.beats, setDuration, failure => {
      setFailed(failure);
      setPlaying(false);
      stop.current = undefined;
    });
  }
  return <div className="mystery-sample">
    <button type="button" className="mystery-chip-button" onClick={play}>
      <span aria-hidden="true">{playing ? "■" : "▶"}</span> {!effects ? "효과음 켜기" : playing ? "재생 중지" : preview ? "선택 듣기" : "소리 재생"}
    </button>
    <div><small>{excerpt.label}</small><strong>{excerpt.caption}</strong></div>
    {playing && duration > 0 && <div className="mystery-listening-time" aria-hidden="true">
      <i style={{ animationDuration: duration + "s" }} />
    </div>}
    {failed && <small role="status">재생할 수 없어요. 글로도 조사할 수 있어요.</small>}
  </div>;
}
