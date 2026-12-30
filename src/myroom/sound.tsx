import { createContext, useContext, type ReactNode } from 'react';
import { SoundButton } from '../components/SoundSettings';
import { useGameSound, type GameSound, type SoundPlayer, type SoundSettings } from '../audio/game-sound';

// What is heard in the rooms (docs/sound-sources.md). Decorating can take an hour, so all of it is quiet.
export type RoomCue = 'step' | 'sit' | 'wave' | 'place' | 'turn' | 'style' | 'inspect' | 'saved' | 'visit';
const sounds: GameSound<RoomCue> = {
  game: 'myroom',
  folder: '/myroom/audio/',
  music: { src: '/myroom/audio/music.mp3', gain: .17, music: true, loop: { start: .25, end: .25 + 43.643 } },
  gains: { step: .38, sit: .52, wave: .21, place: .3, turn: .22, style: .22, inspect: .28, saved: .27, visit: .25 },
  vary: ['step', 'place', 'turn', 'style'],
  sample: 'place',
};

const Sounds = createContext<(SoundSettings & SoundPlayer<RoomCue>) | null>(null);
/** Null on the screens that are not part of the game: before signing in, and for operators. */
export const useRoomSound = () => useContext(Sounds);
/** Around the player's own room, the list of rooms and the room of another player, so that the
 * music goes on from one to the next. */
export function RoomSound({ children }: { children: ReactNode }) {
  return <Sounds.Provider value={useGameSound(sounds)}>{children}</Sounds.Provider>;
}
/** 소리와 음악, next to the way back. */
export function RoomSoundButton({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const sound = useRoomSound();
  return sound && <SoundButton sound={sound} open={open} setOpen={setOpen}/>;
}
