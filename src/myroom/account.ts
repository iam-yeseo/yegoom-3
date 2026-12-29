import { readRecord, ROOM_FORMAT, type RoomRecord, type SavedRoom } from '../../shared/myroom';
import { visible } from '../../shared/room-layout';
import type { RoomState } from '../../shared/types';
import { api, ApiFailure, nothingKept, refusedByServer } from '../api';
import { readDisplay } from './dolls';
import { loadRoom, readRoom, stepsKey, type Layout } from './layout';
import * as disk from './storage';
import { isWritten, put, read, remember, write } from './storage';

// The room of a signed-in player is kept with the account. This browser has a copy of it, so
// that the room opens without a connection, and what it last had in common with the account:
// with that it can tell what was changed here from what was changed on another device.

/** The three records a room is made of, just as they are written in the browser. */
interface Texts { layout: string | null; dolls: string | null; frame: string | null }
interface Common extends Texts {
  revision: number;
  /** What was sent to the frame of the account since then, the last one at the end, while no answer came. The account
   * keeps a room only over the revision that it was made from. As long as it still has this one, each of these can
   * hang there at any moment; once it has a later one, whatever had not arrived by then never will. */
  doubt?: (string | null)[];
  /** The dolls that were sent since then while no answer came, just like `doubt`. Should one of these turn out to be what
   * the account has, then it came from here, and what the player has done since counts: also when that was to take it back. */
  dollsSent?: (string | null)[];
}
/** What is still on its way. */
type Open = Pick<Common, 'doubt' | 'dollsSent'>;
const parts = ['layout', 'dolls', 'frame'] as const;
const keyOf = (key: string, part: keyof Texts) => part === 'layout' ? key : `${key}:${part}`;
const commonKey = (key: string) => key + ':account';
/** Everything that is written about a room, in the order that it is written in. */
const names = (key: string) => [...parts.map(part => keyOf(key, part)), commonKey(key)];

const written = ({ layout, dolls, frame }: RoomRecord): Texts =>
  ({ layout: layout && JSON.stringify(layout), dolls: dolls && JSON.stringify(dolls), frame });
function parsed<T>(text: string | null): T | null {
  try { return JSON.parse(text ?? 'null') as T | null; } catch { return null; }
}
function common(key: string): Common | null {
  const name = commonKey(key), valid = (saved: Common | null) => saved && Number.isSafeInteger(saved.revision) ? saved : null;
  const saved = valid(parsed(read(name)));
  if (isWritten(name)) return saved;
  // It could only be remembered here. Another window may have written down a later room since: then that one counts.
  const later = valid(parsed(disk.written(name)));
  if (!later || later.revision <= (saved?.revision ?? 0)) return saved;
  for (const each of names(key)) disk.forget(each);
  return later;
}
function here(key: string): Texts {
  common(key);
  return { layout: read(key), dolls: read(keyOf(key, 'dolls')), frame: read(keyOf(key, 'frame')) };
}
/** Something here has not reached the account yet, or something that was given up here can still arrive there. */
export function unsent(key: string): string | null {
  const now = here(key), base = common(key);
  return base?.dollsSent || parts.some(part => now[part] !== (base?.[part] ?? null)) ? JSON.stringify(now) : null;
}
/** Whether the account has never had a decorated room, but this browser does. */
export const isNew = (key: string) => read(key) !== null && !common(key)?.layout;
/** The dolls that are on show in the room of the account, as this browser last heard of it. null: nothing was ever chosen there. */
export const knownDolls = (key: string) => readDisplay(common(key)?.dolls ?? null);
export const isLatest = (key: string, saved: SavedRoom) => common(key)?.revision === saved.revision;
/** What hung in the frame of the account when this browser last heard of it. */
export const knownFrame = (key: string): string | null => common(key)?.frame ?? null;
/** What was sent to the frame of the account last, while nobody has said whether it hangs there (null: that
 * nothing does). undefined: there is no such doubt. */
export const doubtOf = (key: string): string | null | undefined => common(key)?.doubt?.at(-1);
/** Everything that was sent to the frame without an answer, from any window of this browser. */
export const doubtsOf = (key: string): readonly (string | null)[] => common(key)?.doubt ?? [];
/** Whether the frame waits in the cabinet, in the room that the account has: then nobody else sees what is in it. This is
 * what the server goes by as well. */
export const isPutAway = (key: string): boolean => !!visible(parsed(common(key)?.layout ?? null)).drawing.stored;
const revisionOf = (key: string) => common(key)?.revision ?? 0;

/** Writes down what could only be remembered so far. Whether all of it will still be here after the app was closed. */
const store = (key: string) => { common(key); return names(key).every(name => isWritten(name) || put(name, read(name))); };
const noted = (key: string, open: Open) =>
  JSON.stringify({ ...common(key) ?? { layout: null, dolls: null, frame: null, revision: 0 }, ...open }, (_, value) => Array.isArray(value) && !value.length ? undefined : value);
/** Whether it could be written down. When it could not, nothing has changed. */
const note = (key: string, open: Open) => store(key) && put(commonKey(key), noted(key, open));
const setOpen = (key: string, open: Open) => { if (!note(key, open)) remember(commonKey(key), noted(key, open)); };
function setDoubt(key: string, doubt: Common['doubt']) {
  if (doubt?.length || common(key)?.doubt) setOpen(key, { doubt });
}
/** Whether it could be written down that something is on its way to the frame. Without that nobody would ask what became
 * of it once the app was closed, so nothing is hung then. */
export const canHang = (key: string) => store(key) && disk.hasSpace();
/** Whether something that was sent without an answer can still arrive at an account that has `saved`. */
const pending = (key: string, saved: SavedRoom | null) => {
  const base = common(key);
  return !!base?.doubt && base.revision === (saved?.revision ?? 0);
};
/** Whether what was changed here will still be here after the app was closed. */
export const isOnDevice = (key: string) => parts.every(part => isWritten(keyOf(key, part)));

/** Whether an answer that was asked for when the account was known as `before` is an old one: while it was on its way
 * this browser has heard of a later room, from here or in another window. The later one is never given up for it. */
const isOld = (key: string, before: string | null, saved: SavedRoom | null) =>
  read(commonKey(key)) !== before && (saved?.revision ?? 0) < revisionOf(key);
/** How often it is asked for once more when the answer was an old one. */
const ASKING = 3;
/** Asks what the account has now. null: every answer was an old one by the time it came. */
export async function ask(owner: string, keyOf: (lab: boolean) => string): Promise<RoomState | null> {
  for (let tries = 0; tries < ASKING; tries++) {
    const before = [true, false].map(lab => read(commonKey(keyOf(lab))));
    const state = await api.room(owner);
    if (!isOld(keyOf(state.lab), before[state.lab ? 0 : 1]!, state.saved)) return state;
  }
  return null;
}

function keep(key: string, next: Texts, base: Common) {
  const moved = next.layout !== read(key), before = common(key);
  // Reading the same room once more says nothing about what is on its way to it.
  if (before?.revision === base.revision) base = { ...base, doubt: before.doubt, dollsSent: before.dollsSent };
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
  // A room that cannot be read is the first room.
  const { girl: _, ...rest } = readRecord({ layout: readRoom(parsed(text)), dolls: null, frame: null })!.layout!;
  return JSON.stringify(rest);
}
/** The dolls and the drawing, each from where it was changed. Changed in both places, the
 * account keeps what it has, unless that is something that was sent from here before. */
function merge(mine: Texts, base: Common | null, theirs: Texts, sent = base?.dollsSent) {
  const pick = (part: 'dolls' | 'frame') => {
    const before = base?.[part] ?? null, ours = part === 'dolls' && !!sent?.includes(theirs.dolls);
    return ours || (mine[part] !== before && theirs[part] === before) ? mine[part] : theirs[part];
  };
  return { dolls: pick('dolls'), frame: pick('frame') };
}
/** Brings the room of the account into this browser. What was only changed here is left as it
 * is, to be sent. False when both rooms were decorated: then the player has to choose. */
export function receive(key: string, saved: SavedRoom | null): boolean {
  const mine = here(key), base = common(key);
  if (!saved) { if (base && (base.revision || !(base.doubt || base.dollsSent))) write(commonKey(key), null); return true; }
  if (base?.revision === saved.revision && (mine.layout !== null || !saved.room.layout)) return true;
  const theirs = written(saved.room);
  if (mine.layout !== null && mine.layout !== base?.layout && theirs.layout !== null
    && outfit(mine.layout) !== outfit(theirs.layout)) return false;
  keep(key, { layout: theirs.layout ?? mine.layout, ...merge(mine, base, theirs) }, { revision: saved.revision, ...theirs });
  return true;
}

export type Sent = { kind: 'kept' } | { kind: 'other'; saved: SavedRoom } | { kind: 'refused'; message: string }
  /** The account does not have it, and will not get it any more: it never left this device, or was turned away. */
  | { kind: 'failed' }
  /** It was sent, and nobody has said what became of it. The others may see it already, or later on. */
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
/** A line that broke does not stop the account from keeping what it has received just then. Mostly that is done by now. */
const SETTLING = 700;
/** A room as the account writes it down. */
const plain = (room: RoomRecord) => JSON.stringify(readRecord(JSON.parse(JSON.stringify(room))));
/** What the account has now. null: nobody can say. */
const newest = (owner: string, key: string): Promise<RoomState | null> => ask(owner, () => key).catch(() => null);

async function deliver(what: Sending, mixed?: Pick<Texts, 'dolls' | 'frame'>, latest = what.over, merges = 0): Promise<Sent> {
  const { owner, key, lab, layout } = what, base = common(key), revision = (latest ?? base)?.revision ?? 0;
  const local = here(key), own = { ...(layout && { layout: JSON.stringify(layout) }), ...mixed }, texts: Texts = { ...local, ...own };
  const room = { layout: layout ?? (texts.layout === null ? null : loadRoom(key)), dolls: readDisplay(texts.dolls), frame: texts.frame };
  function kept(saved: SavedRoom): Sent {
    // A frame save or a merge also sends the dolls. Another window may have moved them or taken
    // that move back meanwhile. Keep that choice here and only mark the sent version as received.
    const now = here(key), dolls = now.dolls === local.dolls ? texts.dolls : now.dolls;
    keep(key, { ...now, ...own, dolls }, { revision: saved.revision, ...texts });
    return { kind: 'kept' };
  }
  let saved: SavedRoom | null | undefined, clash = false, passed = false;
  // Written down before they go out: the app can be closed before the answer comes. What another device has put up is not ours.
  const sentBefore = base?.dollsSent ?? [], fresh = texts.dolls !== (base?.dolls ?? null) && texts.dolls === read(keyOf(key, 'dolls')) && !sentBefore.includes(texts.dolls);
  if (fresh) setOpen(key, { dollsSent: [...sentBefore, texts.dolls] });
  /** These never will arrive. Another window may have heard of a later room by now: with that they are forgotten already. */
  function never() {
    const now = common(key);
    if (fresh && now?.dollsSent && now.revision === (base?.revision ?? 0)) setOpen(key, { dollsSent: now.dollsSent.filter(sent => sent !== texts.dolls) });
  }
  const before = read(commonKey(key));
  try {
    ({ saved } = await api.saveRoom(owner, { lab, revision, format: ROOM_FORMAT, room }));
    if (!saved) { never(); return { kind: 'failed' }; }
    // It was kept, and by now there is a later one that another window has heard of. That one is what everybody sees.
    passed = isOld(key, before, saved);
    if (!passed) return kept(saved);
  } catch (error) {
    clash = (error as ApiFailure).code === 'ROOM_CONFLICT';
    if (clash || refusedByServer(error) || nothingKept(error)) never();
    if (!clash && refusedByServer(error)) return { kind: 'refused', message: (error as ApiFailure).message };
    if (!clash && nothingKept(error)) return { kind: 'failed' };
  }
  // No answer is not a no. Only the account can say what it has now.
  for (let again = false; ; again = true) {
    if (again) await new Promise(resolve => setTimeout(resolve, SETTLING));
    const state = await newest(owner, key);
    if (!state) return { kind: 'unknown' };
    if (state.lab !== lab) return reopened;
    saved = state.saved;
    if (clash || passed || again || (saved?.revision ?? 0) !== revision) break;
  }
  if (!clash && !passed) {
    if (saved && plain(saved.room) === plain(room)) return kept(saved);
    // Still the room that it was made from: it can be on its way however long that takes.
    if ((saved?.revision ?? 0) === revision) return { kind: 'unknown' };
  }
  if (!saved) return { kind: 'failed' };
  const theirs = written(saved.room), decorated = outfit(theirs.layout);
  if (passed) return layout && decorated === outfit(texts.layout) && receive(key, saved) ? { kind: 'kept' } : { kind: 'other', saved };
  // The other device has only put up dolls or a drawing. Both changes fit into one room, also
  // when the account had none before: then what they had in common is an empty one.
  if (layout && !what.over && merges < MERGES && (decorated === null || decorated === outfit(base?.layout ?? null) || decorated === outfit(texts.layout))) {
    return deliver(what, merge(here(key), base, theirs, common(key)?.dollsSent), saved, merges + 1);
  }
  return { kind: 'other', saved };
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
export type Hung = Sent | { kind: 'rival'; saved: SavedRoom }
  /** Nothing was sent: this device has no space left to write down that it was. */
  | { kind: 'full' };
const EMPTY: RoomRecord = { layout: null, dolls: null, frame: null };
/** What the player knows of in the window that they decide in: what they were shown to hang there, and then what may have
 * arrived since because it was sent from that window. What another window has sent is not theirs to know: it is written
 * down for all of them, but nobody has shown it here. */
export type Known = readonly [shown: string | null, ...sent: (string | null)[]];
/** What the account has now, or why that cannot be said. `settle`: should something that was sent without an answer
 * still be able to arrive, it is given up first. The account keeps the room it has once more, just as it is. Its
 * revision has moved on then, and what comes later than that is turned away. */
async function ascertain(owner: string, key: string, lab: boolean, settle: boolean): Promise<{ saved: SavedRoom | null } | Sent> {
  for (let tries = 0; ; tries++) {
    const state = await newest(owner, key);
    if (!state) return { kind: 'unknown' };
    if (state.lab !== lab) return reopened;
    const { saved } = state;
    if (!settle || !pending(key, saved)) return { saved };
    if (tries) return { kind: 'unknown' };
    const before = read(commonKey(key));
    try {
      const { saved: again } = await api.saveRoom(owner, { lab, revision: saved?.revision ?? 0, format: ROOM_FORMAT, room: saved?.room ?? EMPTY });
      if (again && !isOld(key, before, again)) return { saved: again };
    } catch (error) {
      // Turned away because the one before has arrived just now, or no answer to this one either: ask what there is.
      if ((error as ApiFailure).code !== 'ROOM_CONFLICT' && refusedByServer(error)) return { kind: 'refused', message: (error as ApiFailure).message };
    }
  }
}
/** Puts something into the frame, and says so only once the account has it: until then the frame shows what it did
 * before. Should there be something by now that the player does not know of, nothing happens yet: they have not seen
 * that. Whatever else is new in the room of the account comes in here. */
export const hang = (owner: string, key: string, lab: boolean, frame: string | null, known: Known) => inLine(async (): Promise<Hung> => {
  let latest: SavedRoom | null | undefined;
  // With another one still on its way nobody can say that everything is as it was.
  const failed = (): Sent => ({ kind: common(key)?.doubt ? 'unknown' : 'failed' });
  if (knownFrame(key) !== known[0]) {
    const state = await newest(owner, key);
    if (!state) return failed();
    if (state.lab !== lab) return reopened;
    latest = state.saved;
  }
  for (let merges = 0, last = false; ; merges++) {
    if (latest) {
      const there = latest.room.frame;
      if (there !== frame && !known.includes(there)) return { kind: 'other', saved: latest };
      if (!receive(key, latest)) return { kind: 'rival', saved: latest };
      if (there === frame && !common(key)?.doubt) return { kind: 'kept' };
    }
    if (last) return failed();
    // Written down before it goes out: the app can be closed before the answer comes. Whatever cannot be written down is
    // not shown to anybody. Only to empty the frame there is always a way: it shows nobody more than they see already.
    const doubt = [...common(key)?.doubt ?? [], frame], revision = revisionOf(key);
    if (!note(key, { doubt })) { if (frame !== null) return { kind: 'full' }; setDoubt(key, doubt); }
    const sent = await deliver({ owner, key, lab }, { dolls: here(key).dolls, frame });
    // Another window has heard of a later room meanwhile, and what was sent from here was turned away or given up there.
    // Whatever it has noted since is its own, and nothing is sent once more behind the back of the player.
    const moved = revisionOf(key) !== revision, left = common(key)?.doubt ?? [];
    // This one never arrived. What is left can be what hangs there now: whoever has sent that is still to be told.
    if (!moved && (sent.kind === 'other' || sent.kind === 'failed' || sent.kind === 'refused')) setDoubt(key, left.filter((_, i) => i !== left.lastIndexOf(frame)));
    if (sent.kind === 'failed') return failed();
    if (sent.kind !== 'other') return sent;
    latest = sent.saved;
    last = moved || merges === MERGES;
  }
});
/** Asks the account what became of `wanted`, and brings its room in here. When it is not `kept`, there still hangs
 * what did before (`failed`), or something that the player does not know of (`other`): also `wanted` itself, when it was
 * another window that has sent it. As long as it can still arrive, that is `unknown`. `settle`: then it is given up, so
 * that there is an answer for good. Nothing is hung by it. */
export const check = (owner: string, key: string, lab: boolean, wanted: string | null, known: Known, settle = false) => inLine(async (): Promise<Hung> => {
  const state = await ascertain(owner, key, lab, settle);
  if ('kind' in state) return state;
  const { saved } = state, there = saved?.room.frame ?? null, open = pending(key, saved);
  if (!receive(key, saved)) return { kind: 'rival', saved: saved! };
  if (open) return { kind: 'unknown' };
  if (saved && !known.includes(there)) return { kind: 'other', saved };
  return { kind: there === wanted ? 'kept' : 'failed' };
});
/** The player leaves in the frame what they were shown to hang there. */
export const letHang = (owner: string, key: string, lab: boolean, shown: string | null) => inLine(async (): Promise<Hung> => {
  const state = await ascertain(owner, key, lab, true);
  if ('kind' in state) return state;
  const { saved } = state;
  if (!saved) return reopened;
  if (saved.room.frame !== shown) return { kind: 'other', saved };
  return receive(key, saved) ? { kind: 'kept' } : { kind: 'rival', saved };
});
/** The player gives up the room here for the one of the account that they were shown. Should
 * that one have changed meanwhile, nothing happens yet: they have not seen the other one. */
export const take = (owner: string, key: string, lab: boolean, shown: SavedRoom) => inLine(async (): Promise<Sent> => {
  const state = await newest(owner, key);
  if (!state) return { kind: 'failed' };
  if (state.lab !== lab || !state.saved) return reopened;
  if (state.saved.revision !== shown.revision) return { kind: 'other', saved: state.saved };
  adopt(key, state.saved);
  return { kind: 'kept' };
});
