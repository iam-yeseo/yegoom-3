import { readRecord, ROOM_FORMAT, type RoomRecord, type SavedRoom } from '../../shared/myroom';
import type { RoomState } from '../../shared/types';
import { api, ApiFailure, nothingKept, refusedByServer } from '../api';
import { readDisplay } from './dolls';
import { loadRoom, readRoom, stepsKey, type Layout } from './layout';
import { isWritten, read, remember, write } from './storage';

// The room of a signed-in player is kept with the account. This browser has a copy of it, so
// that the room opens without a connection, and what it last had in common with the account:
// with that it can tell what was changed here from what was changed on another device.

/** The three records a room is made of, just as they are written in the browser. */
interface Texts { layout: string | null; dolls: string | null; frame: string | null }
interface Common extends Texts {
  revision: number;
  /** What may hang in the frame of the account since then. It was sent, the last one at the end, but no answer came. */
  doubt?: (string | null)[];
}
const parts = ['layout', 'dolls', 'frame'] as const;
const keyOf = (key: string, part: keyof Texts) => part === 'layout' ? key : `${key}:${part}`;
const commonKey = (key: string) => key + ':account';

const here = (key: string): Texts => ({ layout: read(key), dolls: read(keyOf(key, 'dolls')), frame: read(keyOf(key, 'frame')) });
const written = ({ layout, dolls, frame }: RoomRecord): Texts =>
  ({ layout: layout && JSON.stringify(layout), dolls: dolls && JSON.stringify(dolls), frame });
function common(key: string): Common | null {
  try {
    const saved = JSON.parse(read(commonKey(key)) ?? 'null') as Common | null;
    return saved && Number.isSafeInteger(saved.revision) ? saved : null;
  } catch { return null; }
}
/** Something here has not reached the account yet. */
export function unsent(key: string): string | null {
  const now = here(key), base = common(key);
  return parts.some(part => now[part] !== (base?.[part] ?? null)) ? JSON.stringify(now) : null;
}
/** Whether the account has never had a decorated room, but this browser does. */
export const isNew = (key: string) => read(key) !== null && !common(key)?.layout;
export const isLatest = (key: string, saved: SavedRoom) => common(key)?.revision === saved.revision;
/** What hung in the frame of the account when this browser last heard of it. */
export const knownFrame = (key: string): string | null => common(key)?.frame ?? null;
/** What was sent to the frame of the account last, while nobody has said whether it hangs there (null: that
 * nothing does). undefined: there is no such doubt. */
export const doubtOf = (key: string): string | null | undefined => common(key)?.doubt?.at(-1);
function setDoubt(key: string, doubt: Common['doubt']) {
  const base = common(key) ?? { layout: null, dolls: null, frame: null, revision: 0 };
  if (!doubt && !base.doubt) return;
  write(commonKey(key), JSON.stringify({ ...base, doubt }));
}
/** The account has answered, and it is still the room that is known here: what was sent did not arrive. */
export const clearDoubt = (key: string) => setDoubt(key, undefined);
/** Whether what was changed here will still be here after the app was closed. */
export const isOnDevice = (key: string) => parts.every(part => isWritten(keyOf(key, part)));

/** Asks what the account has now. While the answer was on its way a newer room may have been kept
 * from here: an answer that does not know about it yet is an old one, and there is none (null). */
export async function ask(owner: string, keyOf: (lab: boolean) => string): Promise<RoomState | null> {
  const before = [true, false].map(lab => read(commonKey(keyOf(lab))));
  const state = await api.room(owner), key = keyOf(state.lab), kept = common(key);
  const revision = state.saved?.revision ?? 0;
  const old = kept && read(commonKey(key)) !== before[state.lab ? 0 : 1] && (revision < kept.revision || (!!kept.doubt && revision === kept.revision));
  return old ? null : state;
}

function keep(key: string, next: Texts, base: Common) {
  const moved = next.layout !== read(key);
  // Written last, and only when everything else could be: with an older one here the next
  // visit compares the rooms again, and nothing is taken for what it is not.
  const all = parts.map(part => write(keyOf(key, part), next[part])).every(Boolean);
  if (moved) write(stepsKey(key), null);
  if (all) write(commonKey(key), JSON.stringify(base)); else remember(commonKey(key), JSON.stringify(base));
}
/** The room of the account takes the place of the one in this browser. */
export function adopt(key: string, saved: SavedRoom) {
  const theirs = written(saved.room);
  keep(key, theirs, { revision: saved.revision, ...theirs });
}

/** What a room looks like. Where she stands is no part of that. */
function outfit(text: string | null): string | null {
  if (text === null) return null;
  let saved: unknown = null;
  try { saved = JSON.parse(text); } catch { /* A room that cannot be read is the first room. */ }
  const { girl: _, ...rest } = readRecord({ layout: readRoom(saved as Record<string, unknown> | null), dolls: null, frame: null })!.layout!;
  return JSON.stringify(rest);
}
/** The dolls and the drawing, each from where it was changed. Changed in both places, the
 * account keeps what it has. */
function merge(mine: Texts, base: Common | null, theirs: Texts) {
  const pick = (part: 'dolls' | 'frame') => {
    const before = base?.[part] ?? null;
    return mine[part] !== before && theirs[part] === before ? mine[part] : theirs[part];
  };
  return { dolls: pick('dolls'), frame: pick('frame') };
}
/** Brings the room of the account into this browser. What was only changed here is left as it
 * is, to be sent. False when both rooms were decorated: then the player has to choose. */
export function receive(key: string, saved: SavedRoom | null): boolean {
  const mine = here(key), base = common(key);
  if (!saved) { if (base) write(commonKey(key), null); return true; }
  if (base?.revision === saved.revision && (mine.layout !== null || !saved.room.layout)) { clearDoubt(key); return true; }
  const theirs = written(saved.room);
  if (mine.layout !== null && mine.layout !== base?.layout && theirs.layout !== null
    && outfit(mine.layout) !== outfit(theirs.layout)) return false;
  keep(key, { layout: theirs.layout ?? mine.layout, ...merge(mine, base, theirs) }, { revision: saved.revision, ...theirs });
  return true;
}

export type Sent = { kind: 'kept' } | { kind: 'other'; saved: SavedRoom } | { kind: 'refused'; message: string }
  /** `sure`: the account has said that it does not have it. */
  | { kind: 'failed'; sure?: true }
  /** It was sent, and nobody has said what became of it. The others may see it already. */
  | { kind: 'unknown' };
interface Sending {
  owner: string; key: string; lab: boolean;
  /** The room on the screen. Without it, what this browser has kept is sent. */
  layout?: Layout;
  /** The room of the account that the player has chosen to give up for this one. */
  over?: SavedRoom;
}
const reopened: Sent = { kind: 'refused', message: '내 방이 새로 열렸어요. 화면을 새로고침해 주세요.' };
/** How often changes that fit into one room are put together before the player is asked after all. */
const MERGES = 3;
/** A line that broke does not stop the account from keeping what it has received just then. */
const SETTLING = 700;
/** A room as the account writes it down. */
const plain = (room: RoomRecord) => JSON.stringify(readRecord(JSON.parse(JSON.stringify(room))));
const newest = (owner: string): Promise<RoomState | null> => api.room(owner).catch(() => null);

async function deliver(what: Sending, mixed?: Pick<Texts, 'dolls' | 'frame'>, latest = what.over, merges = 0): Promise<Sent> {
  const { owner, key, lab, layout } = what, base = common(key), revision = (latest ?? base)?.revision ?? 0;
  const own = { ...(layout && { layout: JSON.stringify(layout) }), ...mixed }, texts: Texts = { ...here(key), ...own };
  const room = { layout: layout ?? (texts.layout === null ? null : loadRoom(key)), dolls: readDisplay(texts.dolls), frame: texts.frame };
  function kept(saved: SavedRoom): Sent {
    // What was changed here meanwhile stays, and goes out the next time.
    keep(key, { ...here(key), ...own }, { revision: saved.revision, ...texts });
    return { kind: 'kept' };
  }
  let saved: SavedRoom | null | undefined;
  try {
    ({ saved } = await api.saveRoom(owner, { lab, revision, format: ROOM_FORMAT, room }));
    return saved ? kept(saved) : { kind: 'failed' };
  } catch (error) {
    const { code } = error as ApiFailure, clash = code === 'ROOM_CONFLICT';
    if (!clash && refusedByServer(error)) return { kind: 'refused', message: (error as ApiFailure).message };
    if (!clash && nothingKept(error)) return { kind: 'failed' };
    // No answer is not a no. Only the account can say what it has now.
    for (let again = false; ; again = true) {
      if (again) await new Promise(resolve => setTimeout(resolve, SETTLING));
      const state = await newest(owner);
      if (!state) return clash ? { kind: 'failed' } : { kind: 'unknown' };
      if (state.lab !== lab) return reopened;
      saved = state.saved;
      if (clash || again || (saved?.revision ?? 0) !== revision) break;
    }
    if (!clash) {
      if (saved && plain(saved.room) === plain(room)) return kept(saved);
      // After such a long wait it can still be on its way.
      if ((saved?.revision ?? 0) === revision) return code === 'TIMEOUT' ? { kind: 'unknown' } : { kind: 'failed', sure: true };
    }
    if (!saved) return { kind: 'failed' };
    const theirs = written(saved.room), decorated = outfit(theirs.layout);
    // The other device has only put up dolls or a drawing. Both changes fit into one room, also
    // when the account had none before: then what they had in common is an empty one.
    if (layout && !what.over && merges < MERGES && (decorated === null || decorated === outfit(base?.layout ?? null) || decorated === outfit(texts.layout))) {
      return deliver(what, merge(here(key), base, theirs), saved, merges + 1);
    }
    return { kind: 'other', saved };
  }
}
// One after the other: each is made from the room that the one before it has kept.
let line: Promise<unknown> = Promise.resolve();
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const sent = line.then(job);
  line = sent.catch(() => { /* The next one goes out all the same. */ });
  return sent;
}
export const send = (what: Sending) => inLine(() => deliver(what));

/** `rival`: not the frame but the furniture was changed in both places. The player chooses between the rooms. */
export type Hung = Sent | { kind: 'rival'; saved: SavedRoom };
/** Puts something into the frame, and says so only once the account has it: until then the frame shows what it did
 * before. `seen` is what the player was shown to hang there when they decided. Should there be something else by
 * now, nothing happens yet: they have not seen that. Whatever else is new in the room of the account comes in here. */
export const hang = (owner: string, key: string, lab: boolean, frame: string | null, seen: string | null) => inLine(async (): Promise<Hung> => {
  let doubt = common(key)?.doubt, latest: SavedRoom | null | undefined;
  const known = [seen, ...doubt ?? []];
  if (knownFrame(key) !== seen) {
    const state = await newest(owner);
    if (!state) return { kind: 'failed' };
    if (state.lab !== lab) return reopened;
    latest = state.saved;
  }
  for (let merges = 0; ; merges++) {
    if (latest) {
      const there = latest.room.frame;
      if (there !== frame && !known.includes(there)) return { kind: 'other', saved: latest };
      if (!receive(key, latest)) return { kind: 'rival', saved: latest };
      if (there === frame) return { kind: 'kept' };
      doubt = undefined;
    }
    // Written down before it goes out: the app can be closed before the answer comes.
    setDoubt(key, [...doubt ?? [], frame]);
    const sent = await deliver({ owner, key, lab }, { dolls: here(key).dolls, frame });
    // An answer that was asked for before this one was sent may have taken the doubt away meanwhile.
    if (sent.kind === 'unknown') setDoubt(key, [...doubt ?? [], frame]);
    else if (sent.kind !== 'kept') setDoubt(key, sent.kind === 'other' || (sent.kind === 'failed' && sent.sure) ? undefined : doubt);
    if (sent.kind !== 'other' || merges === MERGES) return sent.kind === 'other' ? { kind: 'failed' } : sent;
    latest = sent.saved;
  }
});
/** Asks the account what became of `wanted`, and brings its room in here. When it is not `kept`, there still hangs
 * what did before (`failed`), or something that another device has put there (`other`). */
export const check = (owner: string, key: string, lab: boolean, wanted: string | null, seen: string | null) => inLine(async (): Promise<Hung> => {
  const state = await newest(owner);
  if (!state) return { kind: 'unknown' };
  if (state.lab !== lab) return reopened;
  const { saved } = state, there = saved?.room.frame ?? null, known = [seen, ...common(key)?.doubt ?? []];
  if (!receive(key, saved ?? null)) return { kind: 'rival', saved: saved! };
  if (there === wanted) return { kind: 'kept' };
  return known.includes(there) || !saved ? { kind: 'failed', sure: true } : { kind: 'other', saved };
});
/** The player leaves in the frame what they were shown to hang there. */
export const letHang = (owner: string, key: string, lab: boolean, shown: string | null) => inLine(async (): Promise<Hung> => {
  const state = await newest(owner);
  if (!state) return { kind: 'failed' };
  if (state.lab !== lab || !state.saved) return reopened;
  if (state.saved.room.frame !== shown) return { kind: 'other', saved: state.saved };
  return receive(key, state.saved) ? { kind: 'kept' } : { kind: 'rival', saved: state.saved };
});
/** The player gives up the room here for the one of the account that they were shown. Should
 * that one have changed meanwhile, nothing happens yet: they have not seen the other one. */
export const take = (owner: string, key: string, lab: boolean, shown: SavedRoom) => inLine(async (): Promise<Sent> => {
  const state = await newest(owner);
  if (!state) return { kind: 'failed' };
  if (state.lab !== lab || !state.saved) return reopened;
  if (state.saved.revision !== shown.revision) return { kind: 'other', saved: state.saved };
  adopt(key, state.saved);
  return { kind: 'kept' };
});
