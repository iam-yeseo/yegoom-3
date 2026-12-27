import { useEffect, useState, type ReactNode } from 'react';
import type { SavedRoom } from '../../shared/myroom';
import { formatRecent } from '../format';
import { bare, readDisplay, type Doll } from './dolls';
import { readRoom, type Layout } from './layout';
import type { Picture } from './PictureFrame';
import { homeCamera, Scene } from './Scene';
import { Ask } from './Window';

/** One of two rooms, of which the account can keep only one. */
export interface Candidate {
  layout: Layout;
  dolls: readonly Doll[];
  picture: Picture | null;
  name: string;
  /** When or where it was decorated. */
  from: string;
}
export const candidate = ({ savedAt, room }: SavedRoom, picture: Picture | null): Candidate => ({
  layout: readRoom(room.layout), dolls: (readDisplay(JSON.stringify(room.dolls)) ?? bare).dolls, picture,
  name: '먼저 저장한 방', from: formatRecent(savedAt),
});

const nothing = () => { /* A picture of a room is not a room to walk in. */ };
function RoomPicture({ layout, dolls, picture }: Candidate) {
  return <span className="mr-mini" inert>
    <Scene layout={layout} selected={null} edit={false} still={false} walk={null} sit={null} visit={null}
      looks={{ framed: !!picture }} dolls={dolls} picture={picture} view={homeCamera} bad={[]}
      stopWalk={nothing} onWalk={nothing} onGreet={nothing} onView={nothing} onSelect={nothing} onDraft={nothing}
      onCovered={nothing} onCommit={nothing} onSteps={nothing}/>
  </span>;
}

export function Choice({ theirs, mine, revision, busy, trouble, back, onBack, onTheirs, onMine, children }: {
  theirs: Candidate;
  mine: Candidate;
  /** Which room of the account this is about. */
  revision: number;
  busy: boolean;
  trouble?: string;
  back: string;
  onBack: () => void;
  onTheirs: () => void;
  onMine: () => void;
  children: ReactNode;
}) {
  const [picked, pick] = useState<'theirs' | 'mine' | null>(null);
  // Yet another room was kept meanwhile. What was chosen was chosen over the one before.
  useEffect(() => pick(null), [revision]);
  return <Ask title="어느 방을 남길까요?" kind="mr-choose" back={back} go={busy ? '남기는 중' : '이 방 남기기'} ready={!!picked} busy={busy}
    onBack={onBack} onGo={() => { if (picked === 'mine') onMine(); else if (picked) onTheirs(); }} more={<>
      <ul className="mr-choices mr-rooms">
        {([['theirs', theirs], ['mine', mine]] as const).map(([id, room]) => <li key={id}>
          <button type="button" aria-pressed={picked === id} disabled={busy} onClick={() => pick(id)}>
            <RoomPicture {...room}/>
            <strong>{room.name}</strong>
            <small><span>{room.from}</span><span>{room.layout.size}×{room.layout.size}칸</span></small>
          </button>
        </li>)}
      </ul>
      {trouble && <p className="mr-trouble" role="alert">{trouble}</p>}
    </>}>{children}</Ask>;
}
