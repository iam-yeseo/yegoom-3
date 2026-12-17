import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { MusicIcon, SoundIcon } from "../components/SoundIcon";
import { createInvestigationSound, type Channel } from "./audio";

const AudioSettings = createContext<{
  sound: ReturnType<typeof createInvestigationSound>;
  music: boolean; effects: boolean; toggle: (channel: Channel) => void;
} | null>(null);
export const useInvestigationSound = () => useContext(AudioSettings)!;

export function EpisodeAudio({ season, children }: { season: string; children: ReactNode }) {
  const [sound] = useState(() => createInvestigationSound(season));
  const [settings, setSettings] = useState({ ...sound.on });
  useEffect(() => () => sound.stop(), [sound]);
  function toggle(channel: Channel) {
    sound.toggle(channel);
    setSettings({ ...sound.on });
  }
  return <AudioSettings.Provider value={{ sound, ...settings, toggle }}>{children}</AudioSettings.Provider>;
}

export function AudioControls({ compact = false }: { compact?: boolean }) {
  const settings = useInvestigationSound();
  return <div className={'mystery-audio' + (compact ? ' is-compact' : '')} role="group" aria-label="소리 설정">
    {(["music", "effects"] as const).map(channel => {
      const on = settings[channel], label = channel === "music" ? "배경음악" : "효과음";
      const action = label + (on ? " 끄기" : " 켜기");
      return <button key={channel} type="button" className={compact ? "play-icon-button" : "mystery-chip-button"}
        data-on={on} aria-label={action} title={action} onClick={() => settings.toggle(channel)}>
        {channel === "effects" ? <SoundIcon muted={!on} /> : <MusicIcon muted={!on} />}
        {!compact && <span>{label} {on ? "켜짐" : "꺼짐"}</span>}
      </button>;
    })}
  </div>;
}
