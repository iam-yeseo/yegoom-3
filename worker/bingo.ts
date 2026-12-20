import { ADMIN_LIMITS, type AdminBingoConfig } from '../shared/admin';
import { BINGO_RULES, PLAY_RULES, playClosed, playWindow } from '../shared/balance';
import {
  bingoLines, bingoTopicProblem, bingoWordsProblem, cleanBingoTopic, cleanBingoWord, firstBingoTurn, nextBingoTurn,
  randomBingoBoard, settleBingoCall, validBingoShuffleId, type BingoSeat,
} from '../shared/bingo';
import { DEFAULT_BINGO_ITEM_COUNT, bingoMarks, bingoPlusView, endBingoTurn, newBingoPlus, playBingoPlus, validBingoItems, type BingoPlus } from '../shared/bingo-plus';
import { defaultCharacter, type ArtKey } from '../shared/characters';
import type { BingoAction, BingoCall, BingoGameView, BingoPollResponse, BingoResponse, BingoState, BingoStatus, BingoSummary, CatchmindPlayer } from '../shared/types';
import { ADMIN_GRANT_SQL, grantBindings, requireAdminGrant, type AdminGrant } from './admin-grant';
import type { BingoWordMaker } from './bingo-ai';
import { resumedAtSql, sinceResume } from './game-switches';
import { weekStart } from './rules';

// Bingo is one shared game at a time (docs/plan-bingo.md). Every change goes
// through bingo_state: a request reads the board, works out the next board in
// memory with shared/bingo.ts, and writes it only if the version it read is
// still the current one. Two requests at once never both apply.

interface Actor { id: string; role: 'player' | 'admin' }
interface StateRow { leader_id: string | null; game_id: string | null; waiting_since: string | null; generating: number; version: number; word_count: number; item_count: number }
interface GameRow {
  id: string; number: number; leader_id: string; topic: string; lines: number; words_json: string; source: 'ai' | 'manual'; status: BingoStatus;
  turn_id: string | null; turn_started_at: string | null; calls_json: string; created_at: string; started_at: string | null; ended_at: string | null;
}
interface BoardRow { user_id: string; cells_json: string; rank: number | null; points: number }
interface PersonRow { id: string; username: string; display_name: string; character: ArtKey | null; photo_version: number | null; active: number; role: string }
interface Loaded { state: StateRow; game: GameRow | null; boards: BoardRow[]; people: Map<string, PersonRow>;
  /** When bingo was last switched back on: the waits below count from then at the earliest. */
  resumedAt: string | null }

export class BingoError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const GAME_COLUMNS = 'g.id, g.number, g.leader_id, g.topic, g.lines, g.words_json, g.source, g.status, g.turn_id, g.turn_started_at, g.calls_json, g.created_at, g.started_at, g.ended_at';
const requestIdValid = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(value);
const active = (game: GameRow | null): game is GameRow => !!game && (game.status === 'filling' || game.status === 'playing');
const playing = (person: PersonRow | undefined) => !!person && person.active === 1 && person.role === 'player';
const after = (iso: string | null, { resumedAt }: Loaded) => (iso ? sinceResume(Date.parse(iso), resumedAt) + BINGO_RULES.skipAfterMs : NaN);
const creating = () => new BingoError(409, 'CREATE_PENDING', '빙고판을 준비하고 있어요. 잠시 후 다시 확인해 주세요.');
const changed = () => new BingoError(409, 'CHANGED', '그사이에 빙고판이 바뀌었어요. 새로 불러올게요.');
const invalidBoard = () => new BingoError(400, 'INVALID_BOARD', '빙고판을 다시 섞고 제출해 주세요.');
const randomUnit = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** The board as stored: the state row, its game, that game's boards, and every
 * active player plus anyone the game names. Three queries. */
async function load(db: D1Database): Promise<Loaded> {
  const row = await db.prepare(`SELECT s.leader_id AS state_leader, s.game_id, s.waiting_since,
      ai_claim IS NOT NULL AND ai_claim_until > unixepoch('now') * 1000 AS generating, s.version, s.word_count, s.item_count, ${resumedAtSql('bingo')} AS resumed_at, ${GAME_COLUMNS}
    FROM bingo_state s LEFT JOIN bingo_games g ON g.id = s.game_id WHERE s.id = 1`).first<StateRow & GameRow & { state_leader: string | null; resumed_at: string | null }>();
  if (!row) throw new Error('Missing bingo state');
  const state: StateRow = { leader_id: row.state_leader, game_id: row.game_id, waiting_since: row.waiting_since, generating: row.generating, version: row.version, word_count: row.word_count, item_count: row.item_count };
  const game: GameRow | null = row.id ? row : null;
  const [boards, people] = await Promise.all([
    game ? db.prepare('SELECT user_id, cells_json, rank, points FROM bingo_boards WHERE game_id = ?').bind(game.id).all<BoardRow>().then(result => result.results) : [],
    db.prepare(`SELECT id, username, display_name, character, active, role,
      CASE WHEN EXISTS (SELECT 1 FROM user_photos WHERE user_id = users.id) THEN photo_version ELSE NULL END AS photo_version
      FROM users WHERE (role = 'player' AND active = 1) OR id IN (?, ?, ?) OR id IN (SELECT user_id FROM bingo_boards WHERE game_id = ?)`)
      .bind(state.leader_id, game?.leader_id ?? null, game?.turn_id ?? null, game?.id ?? null).all<PersonRow>().then(result => result.results),
  ]);
  return { state, game, boards, people: new Map(people.map(person => [person.id, person])), resumedAt: row.resumed_at };
}
const viewOf = (person: PersonRow | undefined): CatchmindPlayer | null => person
  ? { id: person.id, username: person.username, displayName: person.display_name, photoVersion: person.photo_version, character: person.character ?? defaultCharacter(person.username) } : null;
const seatsOf = ({ boards, people }: Loaded): BingoSeat[] => boards.map(board => ({
  userId: board.user_id, username: people.get(board.user_id)?.username ?? board.user_id, cells: JSON.parse(board.cells_json) as string[],
  rank: board.rank, active: playing(people.get(board.user_id)),
}));
// A plain list belongs to a classic game, including one still filling at
// rollout. Only new games store the private item state alongside the calls.
interface BingoHistory { calls: BingoCall[]; plus?: BingoPlus }
function historyOf(game: GameRow): BingoHistory {
  const value = JSON.parse(game.calls_json) as BingoCall[] | { version: 1; calls: BingoCall[]; plus: BingoPlus };
  return Array.isArray(value) ? { calls: value } : value;
}
const storedHistory = (calls: BingoCall[], plus?: BingoPlus) => JSON.stringify(plus ? { version: 1, calls, plus } : calls);
/** The player who leads after `leaderId`: the next active one in username order. */
function nextLeader({ people }: Loaded, leaderId: string): string {
  const order = [...people.values()].filter(playing).sort((a, b) => (a.username < b.username ? -1 : 1));
  const name = people.get(leaderId)?.username ?? '';
  return (order.find(person => person.username > name) ?? order[0])?.id ?? leaderId;
}
/** The leader the board is waiting for, or null when anyone may open a game. */
const waitingLeader = (loaded: Loaded): string | null => (loaded.state.leader_id && playing(loaded.people.get(loaded.state.leader_id)) ? loaded.state.leader_id : null);

/** A deactivated turn can still be skipped when there are callers left.
 * A ranked turn or a round with no active unranked boards cannot advance. */
function needsRecovery({ game, boards, people }: Loaded): boolean {
  return game?.status === 'playing' && (!boards.some(board => board.user_id === game.turn_id && board.rank === null)
    || !boards.some(board => board.rank === null && playing(people.get(board.user_id))));
}

function stateView(loaded: Loaded, user: Actor, now: number): BingoState {
  const { state, game, boards, people } = loaded;
  const player = user.role === 'player', mine = boards.find(board => board.user_id === user.id);
  const live = active(game), leader = waitingLeader(loaded);
  const { calls, plus }: BingoHistory = game ? historyOf(game) : { calls: [] };
  const called = new Set(calls.map(call => call.word));
  const over = game?.status === 'ended';
  const view: BingoGameView | null = game ? {
    id: game.id, number: game.number, leader: viewOf(people.get(game.leader_id))!, topic: game.topic, lines: game.lines,
    itemCount: plus ? plus.itemCount ?? DEFAULT_BINGO_ITEM_COUNT : 0,
    words: JSON.parse(game.words_json) as string[], source: game.source, status: game.status,
    turn: viewOf(people.get(game.turn_id ?? '')), turnStartedAt: game.turn_started_at, calls,
    ...(plus ? { plus: bingoPlusView(plus, user.id) } : {}),
    seats: boards.map(board => {
      const cells = JSON.parse(board.cells_json) as string[];
      const person = people.get(board.user_id), inventory = plus?.players[board.user_id];
      const marks = bingoMarks(called, inventory), visible = over || board.user_id === user.id;
      return { player: viewOf(person)!, marked: cells.filter(cell => marks.has(cell)).length, lines: bingoLines(cells, marks),
        rank: board.rank, points: board.points, cells: visible ? cells : null,
        ...(inventory ? { active: playing(person), protected: !!inventory.protected, stamped: visible ? inventory.stamped : undefined } : {}) };
    }).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || (a.player.username < b.player.username ? -1 : 1)),
    createdAt: game.created_at, startedAt: game.started_at, endedAt: game.ended_at,
  } : null;
  const startAt = game?.status === 'filling' ? after(game.created_at, loaded) : NaN;
  const skipAt = game?.status === 'playing' ? after(game.turn_started_at, loaded) : !live && leader ? after(state.waiting_since, loaded) : NaN;
  const iso = (time: number) => (Number.isFinite(time) ? new Date(time).toISOString() : null);
  return {
    game: view, leader: live ? null : viewOf(people.get(leader ?? '')), waitingSince: live ? null : state.waiting_since,
    needsRecovery: player && needsRecovery(loaded),
    canCreate: player && !live && (!leader || leader === user.id),
    canFill: player && game?.status === 'filling',
    canStart: player && game?.status === 'filling' && boards.length >= BINGO_RULES.minPlayers && (game.leader_id === user.id || (!!mine && now >= startAt)),
    canCall: player && game?.status === 'playing' && game.turn_id === user.id && mine?.rank === null,
    canSkip: player && now >= skipAt && (game?.status === 'playing' ? !!mine && game.turn_id !== user.id : !live && !!leader && leader !== user.id),
    canCancel: player && game?.status === 'filling' && game.leader_id === user.id,
    startAvailableAt: iso(startAt), skipAvailableAt: iso(skipAt), wordCount: state.word_count, itemCount: state.item_count,
  };
}
const respond = (loaded: Loaded, user: Actor, now: Date): BingoResponse => ({
  bingo: stateView(loaded, user, now.getTime()), version: loaded.state.version, viewerId: user.id, serverTime: now.toISOString(), play: playWindow(now.getTime()),
});

/** Only authenticated admin routes call this. */
export async function readAdminBingoConfig(db: D1Database): Promise<AdminBingoConfig> {
  const config = await db.prepare('SELECT word_count AS wordCount, item_count AS itemCount FROM bingo_state WHERE id = 1').first<AdminBingoConfig>();
  if (!config) throw new Error('Missing bingo state');
  return config;
}
/** Settings are snapshotted when the leader opens a game. Only bump the
 * version when the table is idle: an administrator must not invalidate a
 * pending move or an in-flight AI request. */
export async function saveAdminBingoConfig(db: D1Database, user: Actor & AdminGrant, input: Record<string, unknown>, now: Date | number = Date.now()): Promise<AdminBingoConfig> {
  if (user.role !== 'admin') throw new BingoError(403, 'ADMIN_ONLY', '운영자만 빙고 설정을 바꿀 수 있어요.');
  const [minimum, maximum] = ADMIN_LIMITS.bingoWords;
  const [fewest, most] = ADMIN_LIMITS.bingoItems;
  const { wordCount, itemCount } = input;
  if (typeof wordCount !== 'number' || !Number.isInteger(wordCount) || wordCount < minimum || wordCount > maximum) {
    throw new BingoError(400, 'INVALID_BINGO_CONFIG', `빙고 단어 수는 ${minimum}개부터 ${maximum}개까지 고를 수 있어요.`);
  }
  if (itemCount !== undefined && (typeof itemCount !== 'number' || !Number.isInteger(itemCount) || itemCount < fewest || itemCount > most)) {
    throw new BingoError(400, 'INVALID_BINGO_CONFIG', `시작 아이템 수는 ${fewest}개부터 ${most}개까지 고를 수 있어요.`);
  }
  const previous = input.previous as Partial<AdminBingoConfig> | undefined;
  if (previous !== undefined && (!previous || !Number.isInteger(previous.wordCount) || !Number.isInteger(previous.itemCount))) {
    throw new BingoError(400, 'INVALID_BINGO_CONFIG', '저장된 빙고 설정을 다시 확인해 주세요.');
  }
  const id = crypto.randomUUID(), createdAt = (now instanceof Date ? now : new Date(now)).toISOString();
  // An older client only edits the word count. Preserve the current item count
  // in both the log and the update inside the same D1 transaction.
  const result = await db.batch<AdminBingoConfig>([
    db.prepare(`INSERT INTO admin_changes (id, admin_id, target, before_json, after_json, effective_from, created_at)
      SELECT ?, ?, 'bingo', json_object('wordCount', s.word_count, 'itemCount', s.item_count),
        json_object('wordCount', ?, 'itemCount', COALESCE(?, s.item_count)), ?, ? FROM bingo_state s WHERE s.id = 1
        AND (? IS NULL OR (s.word_count = ? AND s.item_count = ?)) AND ${ADMIN_GRANT_SQL}`)
      .bind(id, user.id, wordCount, itemCount ?? null, createdAt, createdAt,
        previous?.wordCount ?? null, previous?.wordCount ?? null, previous?.itemCount ?? null, ...grantBindings(user)),
    db.prepare(`UPDATE bingo_state SET word_count = ?, item_count = COALESCE(?, item_count), version = version + CASE
        WHEN EXISTS (SELECT 1 FROM bingo_games g WHERE g.id = bingo_state.game_id AND g.status IN ('filling', 'playing')) THEN 0
        WHEN ai_claim IS NOT NULL AND ai_claim_until > unixepoch('now') * 1000 THEN 0 ELSE 1 END
      WHERE id = 1 AND EXISTS (SELECT 1 FROM admin_changes WHERE id = ?)
      RETURNING word_count AS wordCount, item_count AS itemCount`)
      .bind(wordCount, itemCount ?? null, id),
  ]);
  const updated = result[1]!.results[0];
  if (!updated) {
    if (previous) {
      await requireAdminGrant(db, user);
      throw new BingoError(409, 'SETTING_CHANGED', '다른 곳에서 빙고 설정을 바꿨어요. 최신 값을 확인해 주세요.');
    }
    throw new BingoError(403, 'ADMIN_ONLY', '활성 운영자만 빙고 설정을 바꿀 수 있어요.');
  }
  return updated;
}

/** The home row. One query; nothing is written. */
export async function readBingoSummary(db: D1Database, user: Actor): Promise<BingoSummary> {
  const row = await db.prepare(`SELECT g.status, g.topic, s.leader_id AS next_leader,
      l.username AS leader_username, l.display_name AS leader_name, t.username AS turn_username, t.display_name AS turn_name,
      w.username AS winner_username, w.display_name AS winner_name,
      (SELECT COUNT(*) FROM bingo_boards b WHERE b.game_id = g.id) AS players,
      EXISTS (SELECT 1 FROM bingo_boards b WHERE b.game_id = g.id AND b.user_id = ?) AS joined
    FROM bingo_state s LEFT JOIN bingo_games g ON g.id = s.game_id
      LEFT JOIN users l ON l.id = CASE WHEN g.status IN ('filling', 'playing') THEN g.leader_id ELSE s.leader_id END AND l.active = 1 AND l.role = 'player'
      LEFT JOIN users t ON t.id = g.turn_id AND g.status = 'playing'
      LEFT JOIN users w ON w.id = (SELECT user_id FROM bingo_boards WHERE game_id = g.id AND rank = 1) AND g.status = 'ended'
    WHERE s.id = 1`).bind(user.id).first<{
      status: BingoStatus | null; topic: string | null; leader_username: string | null; leader_name: string | null; turn_username: string | null; turn_name: string | null;
      winner_username: string | null; winner_name: string | null; players: number; joined: number;
    }>();
  const person = (username: string | null | undefined, displayName: string | null | undefined) => (username ? { username, displayName: displayName ?? username } : null);
  return {
    status: !row?.status || row.status === 'cancelled' ? 'idle' : row.status, topic: row?.status && row.status !== 'cancelled' ? row.topic : null,
    leader: person(row?.leader_username, row?.leader_name), turn: person(row?.turn_username, row?.turn_name), winner: person(row?.winner_username, row?.winner_name),
    joined: !!row?.joined, players: row?.players ?? 0,
  };
}

// Disabling or resuming bingo does not bump its board version. Check the
// switch both before starting a paid request and when its answer arrives.
const SWITCH_UNCHANGED = `NOT EXISTS (
  SELECT 1 FROM game_switches WHERE game_id = 'bingo' AND (enabled = 0 OR updated_at IS NOT ?)
)`;

/** Applies `statements` only if the board is still at `version` and the player is
 * still active. `guard` is the SQL every statement must carry in its WHERE. */
async function commit(db: D1Database, user: Actor, loaded: Loaded, statements: (guard: string, token: string) => D1PreparedStatement[], createClaim?: string | null): Promise<void> {
  const token = crypto.randomUUID();
  // A roster edit changes eligibility without changing the board version.
  const roster = JSON.stringify([...loaded.people.values()].filter(playing).map(person => person.id).sort());
  const claimGuard = createClaim === undefined ? '' : createClaim === null
    ? "AND (ai_claim IS NULL OR ai_claim_until <= unixepoch('now') * 1000)" : 'AND ai_claim = ?';
  const [applied] = await db.batch([
    db.prepare(`UPDATE bingo_state SET version = version + 1, token = ?, ai_claim = NULL, ai_request = NULL, ai_claim_until = NULL WHERE id = 1 AND version = ? ${claimGuard}
      AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1)
      AND ? = (SELECT json_group_array(id) FROM (SELECT id FROM users WHERE role = 'player' AND active = 1 ORDER BY id))
      AND ${SWITCH_UNCHANGED}`)
      .bind(token, loaded.state.version, ...(createClaim ? [createClaim] : []), user.id, roster, loaded.resumedAt),
    ...statements('EXISTS (SELECT 1 FROM bingo_state WHERE id = 1 AND token = ?)', token),
  ]);
  if (applied!.meta.changes === 1) return;
  const still = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
  if (!still) throw new BingoError(403, 'CANNOT_PLAY', '활성 플레이어만 빙고에 참여할 수 있어요.');
  throw changed();
}
const aiUnavailable = (count: number) => new BingoError(503, 'AI_UNAVAILABLE', `AI가 단어를 만들지 못했어요. 단어 ${count}개를 직접 적어서 열 수 있어요.`);

/** A retransmission of a still-running create waits for that receipt. A different
 * request can immediately refresh the shared board. Only duplicates poll. */
async function awaitCreatingGame(db: D1Database, userId: string, requestId: string, key: string, count: number): Promise<void> {
  let joined = false;
  const timeout = BINGO_RULES.ai.timeoutMs * 2;
  let waited = 0;
  for (let delay = 500; waited < timeout; delay = Math.min(delay * 2, 6000)) {
    const state = await db.prepare(`SELECT ai_request, ai_claim_until > unixepoch('now') * 1000 AS live,
      EXISTS (SELECT 1 FROM bingo_games WHERE leader_id = ? AND request_id = ?) AS done
      FROM bingo_state WHERE id = 1`).bind(userId, requestId).first<{ ai_request: string | null; live: number; done: number }>();
    if (state?.done) return;
    if (!state?.live || state.ai_request !== key) throw joined ? aiUnavailable(count) : changed();
    joined = true;
    const pause = Math.min(delay, timeout - waited);
    await new Promise(resolve => setTimeout(resolve, pause));
    waited += pause;
  }
  throw aiUnavailable(count);
}
const notify = (db: D1Database, guard: string, token: string, userId: string, game: 'bingo' | 'bingo-lead', reference: string, at: string) =>
  db.prepare(`INSERT OR IGNORE INTO notifications (kind, audience, user_id, actor_id, payload_json, created_at, reference)
    SELECT 'game', 'user', ?, ?, ?, ?, ? WHERE ${guard}`).bind(userId, userId, JSON.stringify({ kind: 'turn', game }), at, reference, token);
/** Opens play: the leader calls first (or whoever follows them, if they have no board). */
function startStatements(db: D1Database, guard: string, token: string, loaded: Loaded, game: GameRow, seats: BingoSeat[], at: string): D1PreparedStatement[] {
  const first = firstBingoTurn(seats, loaded.people.get(game.leader_id)?.username ?? '') ?? seats[0]!;
  return [
    db.prepare(`UPDATE bingo_games SET status = 'playing', turn_id = ?, turn_started_at = ?, started_at = ? WHERE id = ? AND status = 'filling' AND ${guard}`)
      .bind(first.userId, at, at, game.id, token),
    notify(db, guard, token, first.userId, 'bingo', `notification:bingo:turn:${game.id}:0`, at),
  ];
}
/** The game is over (or called off): the lead passes on and the wait for the next game starts. */
const passLead = (db: D1Database, guard: string, token: string, loaded: Loaded, from: string, reference: string, at: string): D1PreparedStatement[] => {
  const next = nextLeader(loaded, from);
  return [
    db.prepare(`UPDATE bingo_state SET leader_id = ?, waiting_since = ? WHERE id = 1 AND ${guard}`).bind(next, at, token),
    notify(db, guard, token, next, 'bingo-lead', reference, at),
  ];
};

async function mutate(db: D1Database, user: Actor, action: BingoAction, input: Record<string, unknown>, now: Date, makeWords: BingoWordMaker): Promise<void> {
  if (input.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new BingoError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
  if (user.role !== 'player') throw new BingoError(403, 'CANNOT_PLAY', '플레이어만 빙고에 참여할 수 있어요.');
  const at = now.toISOString(), time = now.getTime();
  const loaded = await load(db);
  const { state } = loaded;
  if (action === 'create') {
    if (!requestIdValid(input.requestId)) throw new BingoError(400, 'INVALID_REQUEST_ID', '요청 번호를 확인해 주세요.');
    // A retried create (lost response) finds the game it already opened.
    if (await db.prepare('SELECT 1 FROM bingo_games WHERE leader_id = ? AND request_id = ?').bind(user.id, input.requestId).first()) return;
    if (state.generating && input.words !== undefined) throw creating();
    const problem = bingoTopicProblem(input.topic);
    if (problem) throw new BingoError(400, 'INVALID_TOPIC', problem);
    if (!BINGO_RULES.lineChoices.includes(input.lines as never)) throw new BingoError(400, 'INVALID_LINES', '3줄과 5줄 중에서 골라 주세요.');
    if (active(loaded.game)) throw new BingoError(409, 'GAME_ACTIVE', '이미 진행 중인 빙고가 있어요.');
    const leader = waitingLeader(loaded);
    if (leader && leader !== user.id) throw new BingoError(403, 'NOT_LEADER', '이번 판의 리더만 주제를 정할 수 있어요.');
    const topic = cleanBingoTopic(input.topic as string);
    const requestId = input.requestId, count = state.word_count;
    let claim: string | null = null;
    let words: string[];
    try {
      if (input.words !== undefined) {
        const wordsProblem = bingoWordsProblem(input.words, count);
        if (wordsProblem) throw new BingoError(400, 'INVALID_WORDS', wordsProblem);
        words = (input.words as string[]).map(cleanBingoWord);
      } else {
        // One generation per board at a time, even if two tabs use different request IDs.
        // A stopped Worker releases its lease implicitly. The provider reservation also
        // deduplicates the original request if it is retried after that lease expires.
        const token = crypto.randomUUID(), key = `bingo:${user.id}:${requestId}`;
        const held = await db.prepare(`UPDATE bingo_state SET ai_claim = ?, ai_request = ?, ai_claim_until = unixepoch('now') * 1000 + ?
          WHERE id = 1 AND version = ? AND (ai_claim IS NULL OR ai_claim_until <= unixepoch('now') * 1000)
            AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1)
            AND ${SWITCH_UNCHANGED}`)
          .bind(token, key, BINGO_RULES.ai.timeoutMs * 2, state.version, user.id, loaded.resumedAt).run();
        if (!held.meta.changes) return awaitCreatingGame(db, user.id, requestId, key, count);
        claim = token;
        const made = await makeWords(topic, count, undefined, key);
        if (!made || bingoWordsProblem(made, count)) throw aiUnavailable(count);
        words = made;
      }
      const id = crypto.randomUUID();
      await commit(db, user, loaded, (guard, token) => [
        db.prepare(`INSERT INTO bingo_games (id, number, leader_id, request_id, topic, lines, words_json, source, status, calls_json, created_at)
          SELECT ?, COALESCE((SELECT MAX(number) FROM bingo_games), 0) + 1, ?, ?, ?, ?, ?, ?, 'filling', ?, ? WHERE ${guard}`)
          .bind(id, user.id, requestId, topic, input.lines, JSON.stringify(words), claim ? 'ai' : 'manual', storedHistory([], state.item_count ? newBingoPlus(state.item_count) : undefined), at, token),
        db.prepare(`UPDATE bingo_state SET leader_id = ?, game_id = ?, waiting_since = NULL WHERE id = 1 AND ${guard}`).bind(user.id, id, token),
      ], claim);
    } catch (error) {
      if (claim) await db.prepare('UPDATE bingo_state SET ai_claim = NULL, ai_request = NULL, ai_claim_until = NULL WHERE id = 1 AND ai_claim = ?').bind(claim).run();
      throw error;
    }
    return;
  }
  if (action === 'skip' && !active(loaded.game)) {
    if (state.generating) throw creating();
    // Between games: the lead passes on when the leader has kept everyone waiting.
    const leader = waitingLeader(loaded);
    if (!leader || input.expectedTurnId !== leader) throw changed();
    if (leader === user.id) throw new BingoError(403, 'OWN_TURN', '내 차례는 넘길 수 없어요. 주제를 정해 주세요.');
    if (!(time >= after(state.waiting_since, loaded))) throw new BingoError(409, 'SKIP_NOT_READY', '10분이 지나면 리더 차례를 넘길 수 있어요.');
    await commit(db, user, loaded, (guard, token) => passLead(db, guard, token, loaded, leader, `notification:bingo:lead:${state.version}`, at), null);
    return;
  }
  const game = loaded.game;
  if (!active(game) || game.id !== input.gameId) throw changed();
  const { calls, plus } = historyOf(game);
  const seats = seatsOf(loaded), mine = seats.find(seat => seat.userId === user.id);
  if (action === 'board') {
    if (game.status !== 'filling') throw new BingoError(409, 'ALREADY_STARTED', '빙고가 이미 시작돼서 판을 바꿀 수 없어요.');
    if ('cells' in input) throw invalidBoard();
    // Reproduce the preview from the stored pool. Only a Plus player editing
    // just their items may omit the shuffle id and keep their submitted board.
    let cells: readonly string[];
    if (validBingoShuffleId(input.shuffleId)) {
      cells = await randomBingoBoard(JSON.parse(game.words_json), game.id, user.id, input.shuffleId);
    } else if (input.shuffleId === undefined && plus && mine && input.items !== undefined) {
      cells = mine.cells;
    } else throw invalidBoard();
    if (plus) {
      // Reshuffling alone retains the player’s saved choices.
      const hand = input.items === undefined ? plus.players[user.id]?.hand : input.items;
      const count = plus.itemCount ?? DEFAULT_BINGO_ITEM_COUNT;
      if (hand === undefined) throw new BingoError(409, 'ITEMS_REQUIRED', `새로고침하고 시작 아이템 ${count}개를 골라 주세요.`);
      if (!validBingoItems(hand, count)) throw new BingoError(400, 'INVALID_ITEMS', `시작 아이템 ${count}개를 중복 없이 골라 주세요.`);
      plus.players[user.id] = { hand, stamped: [] };
    } else if (input.items !== undefined && !validBingoItems(input.items, 0)) {
      throw new BingoError(400, 'INVALID_ITEMS', '이 판은 아이템 없이 진행해요.');
    }
    // Once every active player has a board there is nobody left to wait for.
    const seated = [...seats.filter(seat => seat.userId !== user.id), { userId: user.id, username: loaded.people.get(user.id)?.username ?? user.id, cells, rank: null, active: true }];
    const everyone = [...loaded.people.values()].filter(playing).every(person => seated.some(seat => seat.userId === person.id));
    await commit(db, user, loaded, (guard, token) => [
      db.prepare(`INSERT INTO bingo_boards (game_id, user_id, cells_json, submitted_at) SELECT ?, ?, ?, ? WHERE ${guard}
        ON CONFLICT (game_id, user_id) DO UPDATE SET cells_json = excluded.cells_json, submitted_at = excluded.submitted_at`)
        .bind(game.id, user.id, JSON.stringify(cells), at, token),
      ...(plus ? [db.prepare(`UPDATE bingo_games SET calls_json = ? WHERE id = ? AND ${guard}`).bind(storedHistory(calls, plus), game.id, token)] : []),
      ...(everyone && seated.length >= BINGO_RULES.minPlayers ? startStatements(db, guard, token, loaded, game, seated, at) : []),
    ]);
    return;
  }
  if (action === 'cancel') {
    if (game.status !== 'filling' || game.leader_id !== user.id) throw new BingoError(403, 'CANNOT_CANCEL', '판을 채우는 동안에만 리더가 취소할 수 있어요.');
    await commit(db, user, loaded, (guard, token) => [
      db.prepare(`UPDATE bingo_games SET status = 'cancelled', ended_at = ? WHERE id = ? AND ${guard}`).bind(at, game.id, token),
      ...passLead(db, guard, token, loaded, game.leader_id, `notification:bingo:lead:${game.id}`, at),
    ]);
    return;
  }
  if (action === 'start') {
    if (game.status !== 'filling') return;
    if (seats.length < BINGO_RULES.minPlayers) throw new BingoError(409, 'NOT_ENOUGH_PLAYERS', `판을 낸 사람이 ${BINGO_RULES.minPlayers}명은 있어야 시작할 수 있어요.`);
    if (game.leader_id !== user.id && !(mine && time >= after(game.created_at, loaded))) throw new BingoError(403, 'CANNOT_START', '리더가 시작하거나, 판을 낸 사람이 10분 뒤에 시작할 수 있어요.');
    await commit(db, user, loaded, (guard, token) => startStatements(db, guard, token, loaded, game, seats, at));
    return;
  }
  if (game.status !== 'playing') throw changed();
  if (action === 'recover') {
    if (input.expectedVersion !== state.version || !needsRecovery(loaded)) throw changed();
    // Anyone still playing can request this deterministic repair, including
    // a spectator if no active board remains. Never replay calls or payouts.
    const next = nextBingoTurn(seats, loaded.people.get(game.turn_id ?? '')?.username ?? '');
    if (plus && game.turn_id) endBingoTurn(plus, game.turn_id);
    const status = next ? 'playing' : seats.some(seat => seat.rank !== null) ? 'ended' : 'cancelled';
    await commit(db, user, loaded, (guard, token) => [
      db.prepare(`UPDATE bingo_games SET status = ?, turn_id = ?, turn_started_at = ?, ended_at = ?, calls_json = ? WHERE id = ? AND status = 'playing' AND ${guard}`)
        .bind(status, next?.userId ?? null, next ? at : null, next ? null : at, storedHistory(calls, plus), game.id, token),
      ...(next ? [notify(db, guard, token, next.userId, 'bingo', `notification:bingo:recover:${game.id}:${state.version}`, at)]
        : passLead(db, guard, token, loaded, game.leader_id, `notification:bingo:lead:${game.id}`, at)),
    ]);
    return;
  }
  if (!mine) throw new BingoError(403, 'NOT_SEATED', '이번 판에 참여한 사람만 할 수 있어요.');
  if (!mine.active) throw new BingoError(403, 'CANNOT_PLAY', '활성 플레이어만 빙고에 참여할 수 있어요.');
  if (action === 'item' && !plus) throw new BingoError(409, 'CLASSIC_GAME', '이 판은 아이템 없이 진행해요.');
  if ((action === 'item' || input.expectedVersion !== undefined) && input.expectedVersion !== state.version) throw changed();
  if (action === 'skip') {
    if (!game.turn_id || input.expectedTurnId !== game.turn_id) throw changed();
    if (game.turn_id === user.id) throw new BingoError(403, 'OWN_TURN', '내 차례는 넘길 수 없어요. 단어를 골라 주세요.');
    if (!(time >= after(game.turn_started_at, loaded))) throw new BingoError(409, 'SKIP_NOT_READY', '10분이 지나면 차례를 넘길 수 있어요.');
    const next = nextBingoTurn(seats, loaded.people.get(game.turn_id)?.username ?? '');
    if (!next) throw changed();
    if (plus) endBingoTurn(plus, game.turn_id);
    await commit(db, user, loaded, (guard, token) => [
      db.prepare(`UPDATE bingo_games SET turn_id = ?, turn_started_at = ?, calls_json = ? WHERE id = ? AND status = 'playing' AND ${guard}`)
        .bind(next.userId, at, storedHistory(calls, plus), game.id, token),
      notify(db, guard, token, next.userId, 'bingo', `notification:bingo:skip:${game.id}:${state.version}`, at),
    ]);
    return;
  }
  // Both moves can settle a place. Only a normal call changes the public word list.
  if (playClosed(time)) throw new BingoError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  if (game.turn_id !== user.id || mine.rank !== null) throw new BingoError(403, 'NOT_YOUR_TURN', '지금은 내 차례가 아니에요.');
  const isItem = action === 'item';
  const word = typeof input.word === 'string' ? input.word : '';
  const called = new Set(calls.map(call => call.word));
  if (!isItem) {
    if (!mine.cells.includes(word)) throw new BingoError(400, 'INVALID_WORD', '내 빙고판에 있는 단어를 골라 주세요.');
    if (called.has(word)) throw new BingoError(409, 'ALREADY_CALLED', '이미 지워진 단어예요.');
  }
  const move = isItem ? { item: input.item, targetId: input.targetId, row: input.row, cells: input.cells } : { word };
  const result = plus
    ? playBingoPlus(plus, seats, game.lines, called, user.id, at, move, randomUnit)
    : { plus: undefined, changedBoard: undefined, settlement: settleBingoCall(seats, game.lines, called.add(word), user.id) };
  if ('problem' in result) throw new BingoError(400, isItem ? 'INVALID_ITEM' : 'INVALID_WORD', result.problem);
  const { settlement, changedBoard } = result;
  if (!isItem) calls.push({ word, by: user.id, at });
  // An item that didn't win a place leaves the turn and its skip timer intact.
  const ended = settlement?.ended;
  const turn = ended ? null : settlement ? settlement.next!.userId : user.id;
  const turnStartedAt = ended ? null : settlement ? at : game.turn_started_at;
  const reference = isItem ? `notification:bingo:item:${game.id}:${state.version}` : `notification:bingo:turn:${game.id}:${calls.length}`;
  await commit(db, user, loaded, (guard, token) => [
    db.prepare(`UPDATE bingo_games SET calls_json = ?, turn_id = ?, turn_started_at = ?, status = ?, ended_at = ? WHERE id = ? AND status = 'playing' AND ${guard}`)
      .bind(storedHistory(calls, result.plus), turn, turnStartedAt, ended ? 'ended' : 'playing', ended ? at : null, game.id, token),
    ...(changedBoard ? [db.prepare(`UPDATE bingo_boards SET cells_json = ? WHERE game_id = ? AND user_id = ? AND ${guard}`)
      .bind(JSON.stringify(changedBoard.cells), game.id, changedBoard.userId, token)] : []),
    ...(settlement?.ranked ?? []).flatMap(place => [
      db.prepare(`UPDATE bingo_boards SET rank = ?, points = ?, ranked_at = ? WHERE game_id = ? AND user_id = ? AND rank IS NULL AND ${guard}`)
        .bind(place.rank, place.points, at, game.id, place.userId, token),
      // A place is paid the moment it is settled, into the week of that moment.
      ...(place.points ? [db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
        SELECT ?, ?, 'score', ?, ?, ?, ?, ? WHERE ${guard}`)
        .bind(crypto.randomUUID(), place.userId, place.points, `${plus ? '빙고 플러스' : '빙고'} ${place.rank}등`, `bingo:${game.id}:${place.userId}:score`, at, weekStart(now), token)] : []),
    ]),
    ...(ended ? passLead(db, guard, token, loaded, game.leader_id, `notification:bingo:lead:${game.id}`, at)
      : turn && turn !== user.id ? [notify(db, guard, token, turn, 'bingo', reference, at)] : []),
  ]);
}

export async function bingoRoute(db: D1Database, user: Actor, action: string | undefined, method: string, input: Record<string, unknown> | undefined, now: Date, makeWords: BingoWordMaker, since?: number): Promise<BingoPollResponse> {
  if (!action && method === 'GET') {
    if (since !== undefined) {
      // Deactivation can strand a game without a version change. A stale
      // leader can likewise stop being eligible between games.
      const version = await db.prepare(`SELECT s.version FROM bingo_state s LEFT JOIN bingo_games g ON g.id = s.game_id
        WHERE s.id = 1 AND (g.status IS NULL OR g.status <> 'playing' OR (
          EXISTS (SELECT 1 FROM bingo_boards WHERE game_id = g.id AND user_id = g.turn_id AND rank IS NULL)
          AND EXISTS (SELECT 1 FROM bingo_boards b JOIN users u ON u.id = b.user_id
            WHERE b.game_id = g.id AND b.rank IS NULL AND u.active = 1 AND u.role = 'player')))
        AND (g.status IN ('playing', 'filling') OR s.leader_id IS NULL
          OR EXISTS (SELECT 1 FROM users WHERE id = s.leader_id AND role = 'player' AND active = 1))`).first<number>('version');
      if (version === since) return { unchanged: true, version, viewerId: user.id, serverTime: now.toISOString(), play: playWindow(now.getTime()) };
    }
    return respond(await load(db), user, now);
  }
  const actions: BingoAction[] = ['create', 'board', 'start', 'item', 'call', 'skip', 'cancel', 'recover'];
  if (!actions.includes(action as BingoAction)) throw new BingoError(404, 'NOT_FOUND', '요청한 빙고 기능이 없어요.');
  if (method !== 'POST') throw new BingoError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  await mutate(db, user, action as BingoAction, input!, now, makeWords);
  return respond(await load(db), user, now);
}
