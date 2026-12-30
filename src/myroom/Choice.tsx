import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { SavedRoom } from '../../shared/myroom';
import { formatDayAndTime } from '../format';
import { dollName } from '../../shared/dolls';
import { COMPACT, useMedia } from '../claw/Grade';
import { bare, readDisplay, type Display, type Doll } from './dolls';
import { board, readRoom, SIDE, type Layout } from './layout';
import { hungName, type Picture } from './picture';
import { homeCamera, Scene } from './Scene';
import { Ask } from './Window';

/** The dolls that are on show in a room, as `Candidate` has them. */
export const showing = ({ dolls, dome }: Display): Pick<Candidate, 'dolls' | 'dome'> => ({ dolls, dome: dome ?? null });
/** One of two rooms, of which the account can keep only one. */
export interface Candidate {
  layout: Layout;
  dolls: readonly Doll[];
  /** What is in the glass case. */
  dome: Doll;
  /** What hangs in the frame: which one, and as much of it as is known here. */
  frame: string | null;
  picture: Picture | null;
  name: string;
  /** When or where it was decorated, in lines that are short enough for the card. */
  from: string;
  at?: string;
}
export function candidate({ savedAt, room }: SavedRoom, picture: Picture | null): Candidate {
  const [from, at] = formatDayAndTime(savedAt);
  return { layout: readRoom(room.layout), ...showing(readDisplay(JSON.stringify(room.dolls)) ?? bare), frame: room.frame, picture,
    name: '먼저 저장한 방', from, at };
}
/** What is on show in a room, in words that fit into one line each. */
const shown = ({ dolls, dome, frame, picture }: Candidate, cased: boolean, compact: boolean) => {
  const count = dolls.filter(Boolean).length;
  return [cased ? `진열장 인형 ${count}개` : count ? `인형 ${count}개` : '인형 없음', ...cased ? [`${compact ? '' : '유리 '}진열대 ${dome ? dollName(dome) : '없음'}`] : [], `액자 · ${hungName(frame, picture)}`];
};
type InPicture = Pick<Candidate, 'layout' | 'dolls' | 'dome' | 'frame' | 'picture'>;

/** The wall with the frame, close enough to see what is in it. */
export function Wall({ layout, ...rest }: InPicture) {
  const { x, y, side } = board(layout.size), at = layout.drawing;
  const share = (n: number) => -100 * n / side + '%';
  return <span className="mr-wall" style={{ '--wide': 3.3 * side / SIDE } as CSSProperties} aria-hidden="true">
    <span style={{ transform: `translate(${share(at.x - x)}, ${share(at.y - y)})` }}><RoomPicture layout={{ ...layout, drawing: { ...at, stored: undefined } }} {...rest}/></span>
  </span>;
}

const nothing = () => { /* A picture of a room is not a room to walk in. */ };
export function RoomPicture({ layout, dolls, dome, frame, picture }: InPicture) {
  return <span className="mr-mini" inert>
    <Scene layout={layout} selected={null} edit={false} still={false} walk={null} sit={null} visit={null}
      looks={{ framed: frame !== null }} dolls={dolls} dome={dome} picture={picture} view={homeCamera} bad={[]}
      stopWalk={nothing} onWalk={nothing} onGreet={nothing} onView={nothing} onSelect={nothing} onDraft={nothing}
      onCovered={nothing} onCommit={nothing} onSteps={nothing}/>
  </span>;
}

export function Choice({ theirs, mine, revision, again, busy, trouble, back, onBack, onTheirs, onMine, children }: {
  theirs: Candidate;
  mine: Candidate;
  /** Which room of the account this is about. */
  revision: number;
  /** It is not the room any more that the player was first asked about. */
  again: boolean;
  busy: boolean;
  trouble?: string;
  back: string;
  onBack: () => void;
  onTheirs: () => void;
  onMine: () => void;
  children: ReactNode;
}) {
  const [picked, pick] = useState<'theirs' | 'mine' | null>(null), compact = useMedia(COMPACT);
  // Yet another room was kept meanwhile. What was chosen was chosen over the one before.
  useEffect(() => pick(null), [revision]);
  const differ = theirs.frame !== mine.frame || theirs.dome !== mine.dome || theirs.dolls.join() !== mine.dolls.join(), cased = !!(theirs.dome || mine.dome);
  return <Ask title={again ? <>그사이 방이 또 바뀌었어요<span className="sr-only">. 어느 방을 남길까요?</span></> : '어느 방을 남길까요?'} kind="mr-choose" back={back} go={busy ? '남기는 중' : '이 방 남기기'} ready={!!picked} busy={busy}
    onBack={onBack} onGo={() => { if (picked === 'mine') onMine(); else if (picked) onTheirs(); }} more={<>
      <ul className="mr-choices mr-rooms">
        {([['theirs', theirs], ['mine', mine]] as const).map(([id, room]) => <li key={id}>
          <button type="button" aria-pressed={picked === id} disabled={busy} onClick={() => pick(id)}>
            <RoomPicture {...room}/>
            <strong>{room.name}</strong>
            <small><span>{room.from}</span><span>{room.at && room.at + ' · '}{room.layout.size}×{room.layout.size}칸</span></small>
          </button>
        </li>)}
      </ul>
      {differ && <div className="mr-differ">
        <strong>진열도 서로 달라요</strong>
        {[theirs, mine].map((room, i) => <p key={i}><span className="sr-only">{room.name}: </span>{shown(room, cased, compact).map(line => <span key={line}>{line}</span>)}</p>)}
      </div>}
      {trouble && <p className="mr-trouble" role="alert">{trouble}</p>}
    </>}>{again ? <>다른 기기에서 한 번 더 저장했어요.<br/>새로 바뀐 방을 보고 다시 골라 주세요.</> : children}</Ask>;
}
