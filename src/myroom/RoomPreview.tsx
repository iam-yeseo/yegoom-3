import { useEffect, useMemo, useRef, useState } from 'react';
import { ROOM_RULES } from '../../shared/balance';
import { readLook } from '../../shared/room-looks';
import type { VisitCard } from '../../shared/myroom';
import { api } from '../api';
import { RoomPicture, showing } from './Choice';
import { bare, readDisplay } from './dolls';
import { initial, loadRoom, readOutside, readRoom, roomKeyOf } from './layout';
import { read } from './storage';
import './myroom.css';

type Snapshot = Pick<Parameters<typeof RoomPicture>[0], 'layout' | 'dolls' | 'dome'>;

/** A preview never writes to the room, reconciles a save or fetches a private photo. */
export function useMyRoomView(userId: string, demo: boolean) {
  const cached = useMemo(() => {
    const key = roomKeyOf(demo ? null : userId, ROOM_RULES.lab);
    return { layout: loadRoom(key), ...showing(readDisplay(read(key + ':dolls')) ?? bare) };
  }, [userId, demo]);
  const [saved, setSaved] = useState<{ owner: string; view: Snapshot } | null>(null);
  useEffect(() => {
    if (demo) return;
    let active = true;
    api.room(userId).then(({ saved }) => {
      if (!active || !saved) return;
      const { layout, dolls } = saved.room;
      setSaved({ owner: userId, view: { layout: readRoom(layout), ...showing(readDisplay(JSON.stringify(dolls)) ?? bare) } });
    }, () => { /* The local copy is still useful offline. */ });
    return () => { active = false; };
  }, [userId, demo]);
  return !demo && saved?.owner === userId ? saved.view : cached;
}

export function MyRoomPreview({ userId, demo }: { userId: string; demo: boolean }) {
  const view = useMyRoomView(userId, demo);
  return <RoomPicture {...view} frame={null} picture={null}/>;
}

/** Load only visible cards; the list endpoint deliberately contains no room objects. */
export function RoomPreview({ userId, room }: { userId?: string; room?: VisitCard }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState<{ roomId: string; image: Snapshot } | null>(null);
  const [visible, setVisible] = useState(!room);
  const fallback = useMemo(() => ({ layout: { ...initial, look: readLook(room?.look) }, ...showing(bare) }), [room?.look]);
  useEffect(() => {
    if (!room) return;
    let active = true;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || !active) return;
      watch.disconnect();
      setVisible(true);
      if (!room.savedAt || !userId) return;
      api.visitRoom(userId, room.roomId).then(answer => {
        if (!active || !('room' in answer)) return;
        const { layout, dolls, dome } = answer.room;
        setView({ roomId: room.roomId, image: { layout: readOutside(layout), dolls: dolls ?? bare.dolls, dome } });
      }, () => { /* A card can still be opened to try again. */ });
    });
    watch.observe(ref.current!);
    return () => { active = false; watch.disconnect(); };
  }, [userId, room?.roomId, room?.savedAt]);
  return <span ref={ref} className="mr-preview">
    {visible && <RoomPicture {...(view && view.roomId === room?.roomId ? view.image : fallback)} frame={null} picture={null}/>}
  </span>;
}
