/** How an episode is put together: what can be found out, in what order, and the rules of its puzzles.
 * Shared, so the screen can offer only what the server will accept. Answers stay in worker/case.ts. */
import type { EscapeRun, Names } from './escape';
import type { Episode } from './season';

export type Friend = 'si' | 'min' | 'ye';
export type Speaker = Friend | 'goi' | 'moru';
export interface Line {
  /** Absent: the narrator, or a device named by `name`. */
  who?: Speaker;
  /** 0 calm, 1 caught out, 2 delighted. */
  face?: 0 | 1 | 2;
  name?: string;
  text: string;
  pic?: string;
  sound?: 'chime' | 'heels' | 'pickup' | 'door' | 'unlock';
}
export type Item = 'letter' | 'coin' | 'boots' | 'book' | 'rain' | 'key';

export interface Fact {
  id: string;
  kind: 'look' | 'talk' | 'show' | 'wires' | 'clock' | 'door';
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
};
export const knows = (run: EscapeRun, ids: string) => [...ids].every(id => run.known.includes(id));
export const holds = (run: EscapeRun, item: Item) => ({
  letter: true, coin: knows(run, 'F') && !knows(run, 'G'), boots: knows(run, 'H'),
  book: knows(run, 'G'), rain: knows(run, 'I'), key: knows(run, 'J'),
})[item];

/** What a save is missing, in the order hints follow. The last one ends the episode. */
export const stages: Record<Episode, string[]> = { 101: ['A', 'CDE', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N'] };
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

const order: Friend[] = ['si', 'min', 'ye'];
export const castName = (who: Speaker, names: Names) =>
  who === 'moru' ? '모루' : who === 'goi' ? '고이 실장' : names[order.indexOf(who)]!;
const particles: Record<string, string> = { 은: '는', 이: '가', 을: '를', 과: '와', 아: '야', 이랑: '랑', 이라: '라' };
const closed = (word: string) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code < 11172 && code % 28 > 0; };
/** Names differ by audience, so lines carry a slot such as {si은} and take the particle that fits. */
export const fill = (text: string, names: Names) => text.replace(/\{(si|min|ye)([가-힣]*)\}/g, (_, who: Friend, tail: string) => {
  const name = castName(who, names);
  return name + (closed(name) ? tail : particles[tail] ?? tail);
});
