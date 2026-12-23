/** How an episode is put together: what can be found out, in what order, and the rules of its puzzles.
 * Shared, so the screen can offer only what the server will accept. Answers stay in worker/cases. */
import type { EscapeRun, Names } from './escape';
import type { Episode } from './season';

export type Friend = 'si' | 'min' | 'ye';
/** Everyone who can be talked to. Not all of them are in every episode. */
export type Guest = Friend | 'han' | 'dam';
export type Speaker = Guest | 'goi' | 'moru';
export interface Line {
  /** Absent: the narrator, or a device named by `name`. */
  who?: Speaker;
  /** 0 calm, 1 caught out, 2 delighted. */
  face?: 0 | 1 | 2;
  name?: string;
  text: string;
  pic?: string;
  sound?: 'chime' | 'heels' | 'pickup' | 'door' | 'unlock' | 'phone' | 'belt' | 'drawer' | 'quack' | 'bell' | 'sold';
  /** A button that must be left alone until the line has passed, and what follows if it is not. */
  hold?: { label: string; slip: string };
}
/** The narrator, or a thing with a name. */
export const n = (text: string, more: Partial<Line> = {}): Line => ({ text, ...more });
export const say = (who: Speaker, text: string, face: 0 | 1 | 2 = 0, more: Partial<Line> = {}): Line => ({ who, face, text, ...more });

export interface Fact {
  id: string;
  kind: 'look' | 'talk' | 'show' | 'wires' | 'clock' | 'door' | 'form';
  /** Facts that must be known first. */
  needs: string;
  /** Not required to finish. */
  extra?: true;
}
const fact = (id: string, kind: Fact['kind'], needs = '', extra?: true): Fact => ({ id, kind, needs, ...(extra ? { extra } : {}) });
export const facts: Record<Episode, Fact[]> = {
  101: [
    fact('A', 'look'), // the exit terminal: 06:00 only
    fact('B', 'look', '', true), // the portrait
    fact('C', 'talk'), fact('D', 'talk'), fact('E', 'talk'), // three claims
    fact('P', 'talk', 'D', true), // what the first mourner has to pay
    fact('F', 'look'), // 500 won in the sofa
    fact('G', 'talk', 'F'), // the guest book, after paying
    fact('H', 'look'), // dry boots
    fact('I', 'look'), // when the rain began
    fact('J', 'show', 'CDEGHI'), // a claim meets the thing that denies it
    fact('K', 'wires', 'A'),
    fact('L', 'clock', 'JK'),
    fact('M', 'door', 'L'),
    fact('N', 'door', 'M'), // the way out
    fact('Q', 'look', 'K', true), fact('R', 'look', '', true), fact('S', 'look', '', true), fact('T', 'look', '', true),
  ],
  102: [
    fact('A', 'talk'), // the shutter, the breakers, and a scale that asks what is leaving
    fact('B', 'look'), // two lights at most, and the chief walks to the newest
    fact('C', 'talk', 'A'), // three refused forms, one rule in each
    fact('D', 'talk', '', true), // 2,000 won left
    fact('F', 'look', 'B'), // a blank form
    fact('G', 'look', 'B'), // when each truck leaves, and with what
    fact('I', 'form', 'CFG'),
    fact('J', 'show', 'I'), // the chief mourner signs
    fact('K', 'look', 'J'), // overheard from drawer 18
    fact('L', 'talk', 'K'), // how to be a doll
    fact('M', 'door', 'L'), // onto the belt
    fact('N', 'door', 'M'), // out, without having moved
    fact('H', 'look', 'K', true), // drawer 1
    fact('Q', 'show', '', true), // what the neighbour makes of the envelope
    ...[...'EPRSTU'].map(id => fact(id, 'look', '', true)),
  ],
  103: [
    fact('A', 'talk'), // the foreman: the dead own nothing, and four photos from before the clearing
    ...[...'CDEF'].map(id => fact(id, 'look', 'A')), // living room, kitchen, bathroom, bedroom: what is missing
    fact('G', 'look'), // 120 g on arrival
    fact('H', 'talk', 'A'), // what everything weighs
    fact('I', 'look'), // the bathroom scale
    fact('J', 'talk', 'AEI'), // the scale is sold with a demonstration: 202 g
    fact('K', 'form', 'CDEFGHJ'), // three things in two cheeks
    fact('L', 'show', 'K'), // the one thing here that is his own
    fact('M', 'door', 'L'), // the attic
    fact('N', 'look', 'M'), fact('R', 'look', 'M'), // whoever came first
    fact('P', 'look', 'MNR'), // the wallet, voices below, and the stage
    fact('S', 'form', 'P'), fact('T', 'form', 'S'), fact('U', 'form', 'T'), // three borrowed things meet their owners
    fact('W', 'door', 'U'), // a hole in a card
    fact('O', 'look', 'M', true), fact('Z', 'look', 'U', true),
    fact('2', 'look', 'A', true), fact('3', 'look', 'A', true), // already so before the clearing
    fact('B', 'talk', '', true), fact('V', 'talk', '', true), fact('X', 'talk', '', true), // lent, and never seen again
    fact('Q', 'look', '', true), fact('Y', 'look', '', true),
    fact('1', 'show', '', true), // what the foreman makes of the envelope
  ],
};
export const knows = (run: EscapeRun, ids: string) => [...ids].every(id => run.known.includes(id));
/** What is in the bag: the fact that puts it there, and the one that takes it away again. */
const bags: Record<Episode, Record<string, [string, string?]>> = {
  101: { letter: [''], coin: ['F', 'G'], boots: ['H'], book: ['G'], rain: ['I'], key: ['J'] },
  102: { letter: [''], papers: ['C'], blank: ['F', 'I'], times: ['G'], form: ['I'] },
  103: { letter: [''], warm: ['', 'L'], snaps: ['A', 'K'], list: ['H', 'K'], key: ['L', 'M'], wallet: ['P'] },
};
export const holds = (episode: Episode, run: EscapeRun, item: string) => {
  const [from, until] = Object.hasOwn(bags[episode], item) ? bags[episode][item]! : [null];
  return from !== null && knows(run, from!) && !(until && knows(run, until));
};

/** What a save is missing, in the order hints follow. The last one ends the episode. */
export const stages: Record<Episode, string[]> = {
  101: ['A', 'CDE', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N'],
  102: ['A', 'B', 'C', 'FG', 'I', 'J', 'K', 'L', 'M', 'N'],
  103: ['A', 'CDEF', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'NR', 'P', 'S', 'T', 'U', 'W'],
};
export const ending = (episode: Episode) => stages[episode][stages[episode].length - 1]!;
export const stageOf = (episode: Episode, run: EscapeRun) => stages[episode].find(ids => !knows(run, ids)) ?? ending(episode);

/** Three loose wires on a five by five board. Same colours meet, and no two wires share a cell. */
export interface Board { size: number; ends: [number, number][]; wall: number[] }
const boards: Board[] = [
  { size: 5, ends: [[23, 14], [0, 9], [12, 3]], wall: [7, 21] },
  { size: 5, ends: [[23, 9], [5, 22], [7, 21]], wall: [16, 24] },
];
export const flip = (cell: number, size: number) => cell - cell % size + size - 1 - cell % size;
export function boardFor(seed: number): Board {
  const board = boards[(seed >>> 1) % boards.length]!, turn = (cell: number) => seed & 1 ? flip(cell, board.size) : cell;
  return { size: board.size, ends: board.ends.map(([a, b]) => [turn(a), turn(b)]), wall: board.wall.map(turn) };
}
export const beside = (a: number, b: number, size: number) =>
  Math.abs(a % size - b % size) + Math.abs(Math.floor(a / size) - Math.floor(b / size)) === 1;
export function wired(board: Board, wires: number[][]) {
  const used = new Set<number>(board.wall);
  return wires.length === board.ends.length && wires.every((wire, i) => {
    const [a, b] = board.ends[i]!, last = wire[wire.length - 1];
    if (!(wire[0] === a && last === b || wire[0] === b && last === a)) return false;
    return wire.every((cell, n) => {
      if (!Number.isInteger(cell) || cell < 0 || cell >= board.size ** 2 || used.has(cell)) return false;
      used.add(cell);
      return !n || beside(wire[n - 1]!, cell, board.size);
    });
  });
}
/** A finished board fits the ordinary list of moves: the wires, one after another, split by -1. */
export const pack = (wires: number[][]) => wires.flatMap((wire, i) => i ? [-1, ...wire] : wire);
export function unpack(moves: unknown[]) {
  const wires: number[][] = [[]];
  for (const n of moves) if (n === -1) wires.push([]); else wires[wires.length - 1]!.push(n as number);
  return wires;
}

/** The form that sends a thing out of the building. An answer is one choice from each row, by number. */
export const form: { id: string; name: string; choices: string[] }[] = [
  { id: 'what', name: '품명', choices: ['배달부', '곰', '곰 인형', '모루'] },
  { id: 'from', name: '보내는 이', choices: ['모루', '{si}', '{min}', '{ye}', '오한기', '오래오 대표'] },
  { id: 'to', name: '받는 곳', choices: ['꽃시장', '고인 자택', '소각장'] },
  { id: 'fee', name: '운임', choices: ['선불 3만 원', '착불'] },
];

/** Small things that are in the photos and no longer in the rooms, with what each weighs in grams. */
export const missing = [
  { id: 'key', name: '다락 열쇠', g: 35 }, { id: 'duck', name: '고무 오리', g: 28 }, { id: 'opener', name: '병따개', g: 19 },
  { id: 'clock', name: '알람 시계', g: 46 }, { id: 'clipper', name: '손톱깎이', g: 12 },
] as const;
/** The foreman on arrival, and after a night of being tidy. */
export const weighed = { before: 120, after: 202 } as const;
/** Borrowed, never returned. Three of them belong to someone in the room. */
export const borrowed = [
  { id: 'umbrella', name: '하늘색 우산' }, { id: 'steamer', name: '만두 찜기' }, { id: 'mic', name: '마이크' },
  { id: 'book', name: '도서관 책' }, { id: 'cactus', name: '옆집 화분' },
] as const;

const order: Friend[] = ['si', 'min', 'ye'];
export const castName = (who: Speaker, names: Names) =>
  who === 'moru' ? '모루' : who === 'goi' ? '고이 실장' : who === 'han' ? '오한기' : who === 'dam' ? '다담아 반장' : names[order.indexOf(who)]!;
const particles: Record<string, string> = { 은: '는', 이: '가', 을: '를', 과: '와', 아: '야', 이랑: '랑', 이라: '라' };
const closed = (word: string) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code < 11172 && code % 28 > 0; };
/** "…와 함께", with the particle that fits the name. */
export const withName = (name: string) => name + (closed(name) ? '이랑' : '랑');
/** Names differ by audience, so lines carry a slot such as {si은} and take the particle that fits. */
export const fill = (text: string, names: Names) => text.replace(/\{(si|min|ye)([가-힣]*)\}/g, (_, who: Friend, tail: string) => {
  const name = castName(who, names);
  return name + (closed(name) ? tail : particles[tail] ?? tail);
});
