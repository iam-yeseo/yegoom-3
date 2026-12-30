import type { SoundSettings } from "../audio/game-sound";
import { SettingSheet } from "./SettingSheet";
import "./sound.css";

/** How the two switches stand, in words. */
export const soundState = ({ music, effects }: Pick<SoundSettings, "music" | "effects">) =>
  music && effects ? "켜짐" : music ? "음악만 켜짐" : effects ? "효과음만 켜짐" : "꺼짐";

export function SoundSwitches({ sound }: { sound: SoundSettings }) {
  return <div className="sound-switches">
    {([["music", "배경음악"], ["effects", "효과음"]] as const).map(([channel, label]) => <button key={channel} type="button" role="switch" aria-checked={sound[channel]}
      onClick={() => sound.toggle(channel)}>{label}<span aria-hidden="true" /></button>)}
  </div>;
}

/** The note next to the way back, crossed out while nothing can be heard, and the window behind it.
 * The screen keeps whether that is open: it also answers to the back button of the phone. */
export function SoundButton({ sound, open, setOpen, disabled }: { sound: SoundSettings; open: boolean; setOpen: (open: boolean) => void; disabled?: boolean }) {
  const state = soundState(sound);
  return <>
    <button type="button" className="sound-button" aria-haspopup="dialog" aria-label={`소리와 음악, ${state}`} disabled={disabled} onClick={() => setOpen(true)}>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 17.5V6.2l10-2v11.3" /><circle cx="6.5" cy="17.5" r="2.5" /><circle cx="16.5" cy="15.5" r="2.5" />
        {!sound.music && !sound.effects && <path d="m4 4 16 16" />}
      </svg>
    </button>
    {open && <SettingSheet title="소리와 음악" side={<span className="sound-state" role="status">{state}</span>} onClose={() => setOpen(false)}><SoundSwitches sound={sound} /></SettingSheet>}
  </>;
}
