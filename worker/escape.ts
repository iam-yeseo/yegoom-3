import type { Line } from '../shared/case';
import { ESCAPE_RULES, guestName, score, type EscapeRun, type EscapeScore, type EscapeState, type Names, type Progress } from '../shared/escape';
import { closedMessage } from '../shared/guides';
import { chapters, numberOf, type Episode } from '../shared/season';
import { earned, playCase } from './case';
import { shortestClear } from './escape-pace';
import { weekStart } from './rules';

export class EscapeError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

type Player = { audience: 'public'; owner: string } |
  { audience: 'arcade'; owner: string; displayName: string; admin: boolean };
type Input = Record<string, unknown>;
const CAST: Record<Player['audience'], Names> = {
  arcade: ['시원', '민지', '예서'], public: ['하린', '준호', '다온'],
};
const changed = () => new EscapeError(409, 'STALE_RUN', '진행 상황이 바뀌었어요. 최신 기록을 다시 불러와 주세요.');

/** An operator tries episodes out. Those clears never reach the ranking. */
const ranks = (player: Player) => player.audience === 'public' || !player.admin;

/** Numbers under 100 belong to the retired season: its records stay, but nothing here counts them. */
async function standings(db: D1Database, player: Player, episode: Episode): Promise<Pick<EscapeState, 'best' | 'top' | 'progress'>> {
  const { audience, owner } = player;
  const [top, mine, summary] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT name, ms, hints, owner = ? AS mine FROM escape_episode_bests
      WHERE episode = ? AND audience = ? ORDER BY ms, finished, owner LIMIT 20`).bind(owner, episode, audience),
    db.prepare(`SELECT ms, 1 + (SELECT COUNT(*) FROM escape_episode_bests t WHERE t.episode = b.episode AND t.audience = b.audience
        AND (t.ms, t.finished, t.owner) < (b.ms, b.finished, b.owner)) AS rank
      FROM escape_episode_bests b WHERE audience = ? AND owner = ? AND episode = ?`).bind(audience, owner, episode),
    db.prepare(`SELECT episode, json_extract(state, '$.finished') IS NULL AS active, NULL AS ms
        FROM escape_episode_runs WHERE audience = ?1 AND owner = ?2 AND episode > 100
      UNION ALL SELECT episode, 0, ms FROM escape_episode_bests WHERE audience = ?1 AND owner = ?2 AND episode > 100`).bind(audience, owner),
  ]);
  const progress: Progress = {};
  for (const row of summary.results) {
    const entry = progress[row.episode as Episode] ??= { active: false, best: null };
    if (row.active) entry.active = true;
    if (row.ms != null) entry.best = Number(row.ms);
  }
  return { progress,
    top: top.results.map(row => ({ name: String(row.name), ms: Number(row.ms), hints: Number(row.hints), mine: !!row.mine } satisfies EscapeScore)),
    best: (mine.results[0] as EscapeState['best']) ?? null };
}

/** Save one accepted action, and the record it may have set. */
async function store(db: D1Database, player: Player, episode: Episode, input: Input, run: EscapeRun, now: number) {
  const { audience, owner } = player;
  const start = input.type === 'start';
  // Compare-and-swap includes restart. A delayed tab can neither reset a newer run
  // nor charge the same hint twice. Clock-only saves keep the same revision, so
  // don't overwrite a larger total committed since the read. Refuse starts during a pause.
  const args = [run.id, run.revision, JSON.stringify(run), now, audience, owner, episode];
  const enabled = "NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'escape' AND enabled = 0)";
  const write = input.id === null
    ? db.prepare(`INSERT OR IGNORE INTO escape_episode_runs (run_id, revision, state, updated_at, audience, owner, episode)
        SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${enabled}`).bind(...args)
    : db.prepare(`UPDATE escape_episode_runs SET run_id = ?, revision = ?, state = ?, updated_at = ?
        WHERE audience = ? AND owner = ? AND episode = ? AND run_id = ? AND revision = ?
          AND ${start ? enabled : "COALESCE(json_extract(state, '$.played'), 0) <= ?"}`)
        .bind(...args, input.id, input.revision, ...(start ? [] : [run.played]));
  const statements = [write];
  if (run.finished !== null && ranks(player)) {
    // Record only a successful final transition, in the very same transaction.
    const won = `EXISTS (SELECT 1 FROM escape_episode_runs WHERE audience = ? AND owner = ? AND episode = ? AND state = ?)`;
    const wonBy = [audience, owner, episode, args[2]];
    const prizes = player.audience === 'arcade' ? ([['score', ESCAPE_RULES.firstScore], ['gold', ESCAPE_RULES.firstGold]] as const).filter(([, amount]) => amount > 0) : [];
    // Before the record is written: an episode cleared earlier already has one.
    for (const [currency, amount] of prizes) statements.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${won}
        AND NOT EXISTS (SELECT 1 FROM escape_episode_bests WHERE audience = ? AND owner = ? AND episode = ?)`)
      .bind(crypto.randomUUID(), owner, currency, amount, `예굼방탈출 ${numberOf(episode)}편 첫 탈출`, `escape:first:${episode}:${owner}:${currency}`,
        new Date(now).toISOString(), currency === 'score' ? weekStart(new Date(now)) : null, ...wonBy, audience, owner, episode));
    statements.push(db.prepare(`INSERT INTO escape_episode_bests (audience, owner, name, ms, hints, finished, episode)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${won}
      ON CONFLICT (audience, owner, episode) DO UPDATE SET
        name = excluded.name, ms = excluded.ms, hints = excluded.hints, finished = excluded.finished
      WHERE excluded.ms < escape_episode_bests.ms`).bind(audience, owner, run.name, score(run), run.hints, now, episode, ...wonBy));
  }
  const [written] = await db.batch(statements);
  if (!written.meta.changes) {
    if (start && await db.prepare('SELECT 1 FROM game_switches WHERE game_id = ? AND enabled = 0').bind('escape').first())
      throw new EscapeError(409, 'GAME_PAUSED', closedMessage('escape', 'off'));
    throw changed();
  }
}

/** Compare like with like: two consecutive requests may have very different transit times.
 * Never move a clock back, even if another tab already saved a larger total. */
function playedTime(run: EscapeRun, saved: number, input: Input, now: number) {
  const { total, active } = input;
  if (typeof total === 'number' && Number.isFinite(total) && total >= 0)
    return Math.max(run.played, Math.min(Math.round(total), now - run.started));
  if (input.type === 'clock') throw new EscapeError(400, 'INVALID_ACTION', '지금 할 수 없는 행동이에요.');
  // Older tabs send only the delta, or nothing at all. Keep their original upper bound.
  const passed = Math.max(0, now - saved);
  return run.played + (typeof active === 'number' && active >= 0 ? Math.min(Math.round(active), passed) : passed);
}

function runnerName(player: Player, input: Input) {
  if (player.audience === 'arcade') return player.displayName;
  const name = String(input.name ?? '').trim();
  if (typeof input.name !== 'string' || !guestName.test(name))
    throw new EscapeError(400, 'INVALID_NAME', '이름은 한글, 영문, 숫자, 밑줄로 1~12자만 써 주세요.');
  return name;
}

function chosen(selected: string | null): Episode {
  const chapter = chapters.find(c => String(c.id) === selected);
  if (chapter) return chapter.id;
  // Tabs opened before the season changed ask for no number, or for 1 to 10.
  if (selected === null || /^([1-9]|10)$/.test(selected))
    throw new EscapeError(410, 'SEASON_OVER', '새 시즌이 열렸어요! 페이지를 새로고침하거나 앱을 다시 열어 주세요.');
  throw new EscapeError(404, 'NO_EPISODE', '에피소드를 찾지 못했어요.');
}

type Answer = Pick<EscapeState, 'run' | 'now' | 'pages'> & Partial<EscapeState>;
export async function playEscape(db: D1Database, player: Player, input: Input | null, now: number, selected: string | null): Promise<Answer> {
  const episode = chosen(selected);
  const saved = await db.prepare('SELECT state, updated_at FROM escape_episode_runs WHERE audience = ? AND owner = ? AND episode = ?')
    .bind(player.audience, player.owner, episode).first<{ state: string; updated_at: number }>();
  let run: EscapeRun | null = saved ? JSON.parse(saved.state) : null;
  // Saves from before 2026-12-25 only knew when they began.
  if (run) run.played ??= (run.finished ?? saved!.updated_at) - run.started;
  if (input) {
    if (input.id !== (run?.id ?? null) || input.revision !== (run?.revision ?? 0)) throw changed();
    if (input.type === 'start') {
      run = { id: crypto.randomUUID(), revision: 1, started: now, finished: null, played: 0, name: runnerName(player, input),
        hints: 0, seed: crypto.getRandomValues(new Uint32Array(1))[0]!, known: [], tips: {} };
    } else {
      if (!run || run.finished !== null) throw changed();
      const played = playedTime(run, saved!.updated_at, input, now);
      if (input.type === 'clock') {
        // Leaving the episode changes no answers, hints or revision. A retry is a no-op.
        if (played > run.played) {
          run = { ...run, played };
          await store(db, player, episode, input, run, now);
        }
        return { run, now, pages: earned(episode, run) };
      }
      const before = run;
      let reply: Line[] | undefined;
      ({ run, reply } = playCase(episode, before, input, now, (code, message) => { throw new EscapeError(code === 'WRONG' ? 422 : 400, code, message); }));
      if (run === before) return { run, now, reply, pages: earned(episode, run) };
      run.played = played;
      // Nothing is saved, so a person who somehow gets here just presses again.
      if (run.finished !== null && run.played < shortestClear(episode))
        throw new EscapeError(422, 'TOO_FAST', '기록을 확인하고 있어. 잠시 뒤에 다시 눌러 줘.');
    }
    await store(db, player, episode, input, run, now);
    if (run.finished === null) return { run, now, pages: earned(episode, run) };
  }
  return { run, now, names: CAST[player.audience], ranked: ranks(player), pages: earned(episode, run),
    ...await standings(db, player, episode) } satisfies EscapeState;
}
