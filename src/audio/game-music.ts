import { useEffect, useState } from "react";
import { createClips, type SoundClip } from "./clips";
import { openAudio } from "./context";
import { createMusic } from "./music";

/** Games with one switch keep it here; their effects read it as they start. */
export function soundOff(storageKey: string) {
  try { return localStorage.getItem(storageKey) === "1"; } catch { return false; }
}
export interface GameSound { muted: boolean; toggle(): void }

/** A game's music, from the moment its page opens until it is left, and the
 * game's one sound switch. The effects belong to the game itself. */
export function useGameMusic(storageKey: string, track: SoundClip): GameSound {
  const [muted, setMuted] = useState(() => soundOff(storageKey));
  useEffect(() => {
    const audio = muted ? null : openAudio(.7);
    if (!audio) return;
    const clips = createClips({ music: track }), music = createMusic(clips);
    clips.load(audio.ctx);
    music.start(audio.ctx, audio.out);
    return () => { music.dispose(); clips.close(); audio.close(); };
  }, [muted, track]);
  return {
    muted,
    toggle() {
      setMuted(!muted);
      try { localStorage.setItem(storageKey, muted ? "0" : "1"); } catch { /* This visit only. */ }
    },
  };
}
