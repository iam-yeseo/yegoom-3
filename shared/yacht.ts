import { YACHT_RULES, placeReward } from './balance';
import { rulesAt } from './live';
import type { CatchmindPlayer } from './types';

const UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'] as const;
export const YACHT_CATEGORIES = [...UPPER, 'choice', 'fourKind', 'fullHouse', 'smallStraight', 'largeStraight', 'yacht'] as const;
export type YachtCategory = typeof YACHT_CATEGORIES[number];
/** Missing entries are open. A recorded zero uses up the category. */
export type YachtCard = Partial<Record<YachtCategory, number>>;
export interface YachtSeat {
  player: CatchmindPlayer; card: YachtCard;
  /** Keep the proxy's name available on the card after the next turn. */
  playedBy?: Partial<Record<YachtCategory, string>>;
  /** Recorded at settlement for players who left during the game. */
  inactive?: boolean;
}
export interface YachtGame {
  id: string; seats: YachtSeat[]; status: 'playing' | 'ended'; round: number;
  /** turnId owns the card. Only controllerId can roll, hold and record a score. */
  turnId: string | null; controllerId: string | null; lastActionAt: number;
  /** The rewards are the rules of this moment. Games from before it was kept pay the written ones. */
  startedAt?: number;
  dice: number[]; held: boolean[]; rolls: number;
  lastScore: { by: string; for: string; category: YachtCategory; score: number; dice: number[] } | null;
}
export type YachtMove = { action: 'roll' | 'takeover' } | { action: 'hold'; index: number } | { action: 'score'; category: YachtCategory };
/** `restart` is solo only: it drops the unfinished card and starts over like `start`. */
export type YachtInput = ({ action: 'start' } | { action: 'restart' } | YachtMove) & { version: number };
export interface YachtLeader { player: CatchmindPlayer; best: number; rank: number }
export interface YachtState {
  version: number; enabled: boolean; game: YachtGame | null; players: CatchmindPlayer[];
  /** Private card only. rewardDate is the KST day of the last first-roll award. */
  single?: { best: number | null; rewardDate: string | null; leaders?: YachtLeader[] };
}
export interface YachtResponse { yacht: YachtState; serverTime: string }
export type YachtPollResponse = YachtResponse | { unchanged: true; serverTime: string };
export interface YachtSummary {
  enabled: boolean;
  status: 'idle' | 'playing' | 'ended'; round: number; turn: CatchmindPlayer | null; controller: CatchmindPlayer | null; points: number;
}

export class YachtRuleError extends Error {}

export function yachtScore(category: YachtCategory, dice: readonly number[]): number {
  if (dice.length !== YACHT_RULES.dice) return 0;
  const sum = dice.reduce((total, die) => total + die, 0);
  const counts = UPPER.map((_, index) => dice.filter(die => die === index + 1).length);
  switch (category) {
    case 'choice': return sum;
    case 'fourKind': return Math.max(...counts) >= 4 ? sum : 0;
    case 'fullHouse': return counts.includes(5) || (counts.includes(3) && counts.includes(2)) ? sum : 0;
    case 'smallStraight':
    case 'largeStraight': {
      // A duplicate can sit alongside a four-die run without breaking it.
      const faces = counts.map(count => count ? '1' : '0').join('');
      const run = category === 'smallStraight' ? '1111' : '11111';
      return faces.includes(run) ? YACHT_RULES[category] : 0;
    }
    case 'yacht': return counts.includes(5) ? YACHT_RULES.yacht : 0;
    default: {
      const face = UPPER.indexOf(category) + 1;
      return face * counts[face - 1]!;
    }
  }
}

export function yachtTotals(card: YachtCard) {
  const sum = (categories: readonly YachtCategory[]) => categories.reduce((total, category) => total + (card[category] ?? 0), 0);
  const upper = sum(UPPER);
  const bonus = upper >= YACHT_RULES.bonusThreshold ? YACHT_RULES.bonus : 0;
  return { upper, bonus, total: sum(YACHT_CATEGORIES) + bonus };
}

/** One completed personal best per active player. Break ties only for display. */
export function yachtLeaders(records: readonly Omit<YachtLeader, 'rank'>[]): YachtLeader[] {
  const ordered = [...records].sort((a, b) => b.best - a.best || a.player.username.localeCompare(b.player.username));
  let rank = 0;
  return ordered.map((record, index) => {
    if (record.best !== ordered[index - 1]?.best) rank = index + 1;
    return { ...record, rank };
  });
}

/** Equal totals share a place and the next place skips all tied players. */
export function yachtResults(game: YachtGame) {
  const ordered = game.seats.filter(seat => !seat.inactive)
    .map(seat => ({ userId: seat.player.id, total: yachtTotals(seat.card).total }))
    .sort((a, b) => b.total - a.total);
  const rules = rulesAt(YACHT_RULES, game.startedAt ?? 0), paid = game.status === 'ended' && game.seats.length >= Math.max(YACHT_RULES.minPlayers, rules.paidPlayers);
  let rank = 0;
  return ordered.map((entry, index) => {
    if (entry.total !== ordered[index - 1]?.total) rank = index + 1;
    const tied = ordered.filter(other => other.total === entry.total).length;
    return { ...entry, rank, points: paid ? placeReward(rules.rankScores, rank, tied, rules.tie, .5) : 0, gold: paid ? placeReward(rules.rankGold, rank, tied, rules.tie) : 0 };
  });
}

export function yachtSummary(game: YachtGame | null, me: string, enabled = true): YachtSummary {
  const person = (id: string | null) => game?.seats.find(seat => seat.player.id === id)?.player ?? null;
  return {
    enabled, status: game?.status ?? 'idle', round: game?.round ?? 0,
    turn: person(game?.turnId ?? null), controller: person(game?.controllerId ?? null),
    points: game?.status === 'ended' ? yachtResults(game).find(row => row.userId === me)?.points ?? 0 : 0,
  };
}

const freshDice = () => ({ dice: [] as number[], held: Array<boolean>(YACHT_RULES.dice).fill(false), rolls: 0 });

export function startYacht(id: string, players: readonly CatchmindPlayer[], starter: string, now: number): YachtGame {
  if (players.length < YACHT_RULES.minPlayers || new Set(players.map(player => player.id)).size !== players.length) {
    throw new YachtRuleError(`플레이어가 ${YACHT_RULES.minPlayers}명 이상 있어야 시작할 수 있어요.`);
  }
  const order = [...players].sort((a, b) => a.username < b.username ? -1 : a.username > b.username ? 1 : 0);
  const first = order.findIndex(player => player.id === starter);
  if (first < 0) throw new YachtRuleError('참가자만 시작할 수 있어요.');
  const seats = [...order.slice(first), ...order.slice(0, first)].map(player => ({ player, card: {} }));
  return newGame(id, seats, starter, now);
}

export function startSingleYacht(id: string, player: CatchmindPlayer, now: number, rollDie: () => number): YachtGame {
  const game = newGame(id, [{ player, card: {} }], player.id, now);
  return moveYacht(game, player.id, { action: 'roll' }, now, rollDie);
}

function newGame(id: string, seats: YachtSeat[], starter: string, now: number): YachtGame {
  return {
    id, seats, status: 'playing', round: 1, turnId: starter, controllerId: starter,
    startedAt: now, lastActionAt: now, ...freshDice(), lastScore: null,
  };
}

/** Shared by the Worker and the preview. The caller supplies the clock and die
 * rolls. No client-provided dice, scores or target player enter the game. */
export function moveYacht(game: YachtGame, actor: string, move: YachtMove, now: number, rollDie: () => number): YachtGame {
  if (game.status !== 'playing' || !game.turnId) throw new YachtRuleError('이미 끝난 판이에요.');
  if (!game.seats.some(seat => seat.player.id === actor)) throw new YachtRuleError('이번 판의 참가자만 할 수 있어요.');
  if (!move || typeof move !== 'object') throw new YachtRuleError('올바른 동작을 선택해 주세요.');
  const next = { ...game, lastActionAt: now };
  if (move.action === 'takeover') {
    if (game.controllerId === actor) throw new YachtRuleError('이미 내 차례예요.');
    if (now - game.lastActionAt < YACHT_RULES.skipAfterMs) throw new YachtRuleError(`${YACHT_RULES.skipAfterMs / 60_000}분 동안 움직임이 없으면 대신 할 수 있어요.`);
    return { ...next, controllerId: actor };
  }
  if (game.controllerId !== actor) throw new YachtRuleError('지금은 내 차례가 아니에요.');
  switch (move.action) {
    case 'roll': {
      if (game.rolls >= YACHT_RULES.rolls) throw new YachtRuleError('굴릴 기회를 다 썼어요. 족보를 골라 주세요.');
      if (game.held.every(Boolean)) throw new YachtRuleError('주사위를 하나 이상 풀어 주세요.');
      const dice = game.held.map((held, i) => held ? game.dice[i]! : rollDie());
      if (dice.some(die => !Number.isInteger(die) || die < 1 || die > 6)) throw new YachtRuleError('주사위를 다시 굴려 주세요.');
      return { ...next, dice, rolls: game.rolls + 1 };
    }
    case 'hold': {
      if (!game.rolls || game.rolls >= YACHT_RULES.rolls) throw new YachtRuleError('다시 굴릴 수 있을 때만 고정할 수 있어요.');
      if (!Number.isInteger(move.index) || move.index < 0 || move.index >= game.dice.length) throw new YachtRuleError('주사위를 골라 주세요.');
      return { ...next, held: game.held.map((held, i) => i === move.index ? !held : held) };
    }
    case 'score': {
      if (!game.rolls) throw new YachtRuleError('먼저 주사위를 굴려 주세요.');
      const { category } = move;
      if (!YACHT_CATEGORIES.includes(category)) throw new YachtRuleError('족보에서 한 칸을 골라 주세요.');
      const current = game.seats.findIndex(seat => seat.player.id === game.turnId);
      const owner = game.seats[current]!;
      if (owner.card[category] !== undefined) throw new YachtRuleError('이미 채운 칸이에요.');
      const score = yachtScore(category, game.dice);
      const seats = [...game.seats];
      seats[current] = { ...owner, card: { ...owner.card, [category]: score } };
      if (actor !== game.turnId) seats[current]!.playedBy = { ...owner.playedBy, [category]: actor };
      const following = (current + 1) % seats.length;
      const ended = following === 0 && game.round === YACHT_CATEGORIES.length;
      const turnId = ended ? null : seats[following]!.player.id;
      return {
        ...next, seats, ...freshDice(), status: ended ? 'ended' : 'playing',
        round: following === 0 && !ended ? game.round + 1 : game.round, turnId, controllerId: turnId,
        lastScore: { by: actor, for: game.turnId, category, score, dice: game.dice },
      };
    }
    default: throw new YachtRuleError('올바른 동작을 선택해 주세요.');
  }
}
