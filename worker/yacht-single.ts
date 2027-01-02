import { PLAY_RULES, YACHT_RULES, playClosed } from '../shared/balance';
import { defaultCharacter, type ArtKey } from '../shared/characters';
import { closedMessage } from '../shared/guides';
import {
  moveYacht, startSingleYacht, yachtLeaders, yachtTotals, YachtRuleError,
  type YachtGame, type YachtMove, type YachtResponse, type YachtState,
} from '../shared/yacht';
import { isGameOff } from './game-switches';
import { kstDate } from './rules';
import { rollDie, YachtError } from './yacht';

interface Actor { id: string; role: 'player' | 'admin' }
interface Profile {
  id: string; username: string; display_name: string; character: ArtKey | null; photo_version: number | null;
}
interface LeaderRow extends Profile { best: number }
interface Row extends Profile {
  version: number | null; game_json: string | null; best: number | null; reward_date: string | null; enabled: number | null;
}
const changed = () => new YachtError(409, 'CHANGED', '그사이에 야추다이스 싱글 판이 바뀌었어요. 새로 불러올게요.');
const cannotPlay = () => new YachtError(403, 'CANNOT_PLAY', '활성 플레이어만 야추다이스 싱글에 참여할 수 있어요.');

const PROFILE = `u.id, u.username, u.display_name, u.character,
  CASE WHEN EXISTS (SELECT 1 FROM user_photos WHERE user_id = u.id) THEN u.photo_version END AS photo_version`;
const playerOf = (row: Profile) => ({
  id: row.id, username: row.username, displayName: row.display_name, photoVersion: row.photo_version,
  character: row.character ?? defaultCharacter(row.username),
});
// The board shares completed bests only, never other players' cards or reward dates.
const LEADERS = `SELECT ${PROFILE}, s.best FROM yacht_single_state s JOIN users u ON u.id = s.user_id
  WHERE s.best IS NOT NULL AND u.role = 'player' AND u.active = 1`;
const leadersOf = (rows: LeaderRow[]) => yachtLeaders(rows.map(row => ({ player: playerOf(row), best: row.best })));

async function load(db: D1Database, user: Actor): Promise<YachtState> {
  if (user.role === 'admin') {
    return { version: 0, enabled: !await isGameOff(db, 'yacht-single'), players: [], game: null, single: { best: null, rewardDate: null } };
  }
  const row = await db.prepare(`SELECT ${PROFILE}, s.version, s.game_json, s.best, s.reward_date, g.enabled
    FROM users u LEFT JOIN yacht_single_state s ON s.user_id = u.id
    LEFT JOIN game_switches g ON g.game_id = 'yacht-single'
    WHERE u.id = ? AND u.role = 'player' AND u.active = 1`).bind(user.id).first<Row>();
  if (!row) throw cannotPlay();
  const player = playerOf(row);
  const game = row.game_json ? JSON.parse(row.game_json) as YachtGame : null;
  if (game) game.seats[0]!.player = player;
  return {
    version: row.version ?? 0, enabled: row.enabled !== 0, players: [player], game,
    single: { best: row.best, rewardDate: row.reward_date },
  };
}

export async function yachtSingleRoute(db: D1Database, user: Actor, action: string | undefined, method: string,
  input: Record<string, unknown> | undefined, now: Date, roll = rollDie): Promise<YachtResponse> {
  const serverTime = now.toISOString(), time = now.getTime();
  if (!action && method === 'GET') {
    const [yacht, leaders] = await Promise.all([load(db, user), db.prepare(LEADERS).all<LeaderRow>()]);
    yacht.single!.leaders = leadersOf(leaders.results);
    return { yacht, serverTime };
  }
  if (action !== 'start' && action !== 'restart' && action !== 'roll' && action !== 'hold' && action !== 'score') {
    throw new YachtError(404, 'NOT_FOUND', '요청한 야추다이스 싱글 기능이 없어요.');
  }
  if (method !== 'POST') throw new YachtError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  if (user.role !== 'player') throw cannotPlay();
  const state = await load(db, user);
  if (!state.enabled) throw new YachtError(409, 'GAME_PAUSED', closedMessage('yacht-single', 'off'));
  if (playClosed(time)) throw new YachtError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  if (input?.version !== state.version) throw changed();

  let game: YachtGame;
  try {
    if (action === 'start') {
      if (state.game?.status === 'playing') throw new YachtError(409, 'GAME_ACTIVE', '이미 진행 중인 판이 있어요.');
      game = startSingleYacht(crypto.randomUUID(), state.players[0]!, time, roll);
    } else if (action === 'restart') {
      // Only an unfinished card can be thrown away. Its scores never reach the best.
      if (state.game?.status !== 'playing') throw changed();
      game = startSingleYacht(crypto.randomUUID(), state.players[0]!, time, roll);
    } else {
      if (state.game?.status !== 'playing') throw changed();
      game = moveYacht(state.game, user.id, { ...input, action } as YachtMove, time, roll);
    }
  } catch (error) {
    if (error instanceof YachtRuleError) throw new YachtError(409, 'INVALID_MOVE', error.message);
    throw error;
  }

  // Starting (and starting over) rolls the dice too. A game resumed the next day earns gold on
  // that day's first successful roll, never just for opening the card.
  const single = state.single!, day = kstDate(now);
  if (game.status === 'ended') single.best = Math.max(single.best ?? 0, yachtTotals(game.seats[0]!.card).total);
  const reward = (action === 'start' || action === 'restart' || action === 'roll') && single.rewardDate !== day;
  if (reward) single.rewardDate = day;

  // Version zero means there is no card yet. Only the winner of this write
  // can credit the ledger in the same transaction, including on first start.
  const token = crypto.randomUUID(), version = state.version + 1;
  const statements = [db.prepare(`INSERT INTO yacht_single_state (user_id, version, game_json, best, reward_date, token)
    SELECT u.id, ?, ?, ?, ?, ? FROM users u LEFT JOIN yacht_single_state s ON s.user_id = u.id
    WHERE u.id = ? AND u.role = 'player' AND u.active = 1 AND COALESCE(s.version, 0) = ?
      AND NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'yacht-single' AND enabled = 0)
    ON CONFLICT(user_id) DO UPDATE SET version = excluded.version, game_json = excluded.game_json,
      best = excluded.best, reward_date = excluded.reward_date, token = excluded.token`)
    .bind(version, JSON.stringify(game), single.best, single.rewardDate, token, user.id, state.version)];
  if (reward && YACHT_RULES.singleGold) {
    statements.push(db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      SELECT ?, user_id, 'gold', ?, '야추다이스 싱글 첫 플레이', ?, ? FROM yacht_single_state
      WHERE user_id = ? AND token = ? ON CONFLICT(reference) DO NOTHING`)
      .bind(crypto.randomUUID(), YACHT_RULES.singleGold, `yacht-single:${user.id}:${day}:gold`, serverTime, user.id, token));
  }
  // Return the updated standings in the same transaction as the final score.
  if (game.status === 'ended') statements.push(db.prepare(LEADERS));
  const [write, standings] = await db.batch<LeaderRow>(statements);
  if (!write!.meta.changes) throw changed();
  if (game.status === 'ended') single.leaders = leadersOf(standings!.results);
  return { yacht: { ...state, version, game, single }, serverTime };
}
