import { operate } from './workshop';
import { books } from './escape-rules';
import { shortestClear } from './escape-pace';
import { episodes, type Episode, type Progress, finalClueAvailable, guestName, phases, score, type Clue, type EscapeRun, type EscapeScore, type EscapeState, type Names, type Phase } from '../shared/escape';
import { GAME_OFF_MESSAGE } from '../shared/game-switches';
import { CASE_PUBLIC, caseEpisodes, type CaseEpisode, type Line } from '../shared/case';
import { earned, playCase } from './case';

export class EscapeError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

type Player = { audience: 'public'; owner: string } |
  { audience: 'arcade'; owner: string; displayName: string; admin: boolean };
type Input = Record<string, unknown>;
const CAST: Record<Player['audience'], Names> = {
  arcade: ['시원', '민지', '예서'], public: ['하린', '준호', '다온'],
};

const tips: Record<Exclude<Phase, 'done'>, string[]> = {
  chest: ['초록 스탠드가 켜진 책상부터 살펴봐.', '수첩에 찍힌 도장을 세어 봐. 상자 위 그림 순서대로야.', '파란 상자에 별 3, 달 1, 구름 2를 맞추고 열어 봐.'],
  gate: ['왼쪽 빨간 우체통에 아직 한 통 남았어.', '편지를 챙겼으면 위쪽 초록 문을 살펴봐.', '빨간 우체통을 조사한 뒤 초록 문에서 별 열쇠를 써.'],
  press: ['접수실의 창가 소포와 작업실 왼쪽 소포를 모두 살펴봐.', '접수실 송장 순서대로 작업실 소포의 그림을 찾아. 가방에 단서가 있어.', '두 소포를 조사한 뒤 빨간 기계에서 달, 구름, 하트 순서로 눌러.'],
  clock: ['작업실 아래 양쪽 구석에 단서가 하나씩 있어.', '책에서 시를, 종이비행기에서 분을 읽어 봐.', '별자리 책과 종이비행기를 조사하고 괘종시계에 9시 20분을 맞춰.'],
  stamp: ['이제 우표와 편지가 모두 있어.', '가방을 열어 두 물건을 확인해 봐.', '화면의 가방을 열고 ‘편지에 우표 붙이기’를 눌러.'],
  exit: ['작업실 창가의 망원경을 들여다봐.', '첫 별에서 꼬리별까지 이어진 선을 따라가. 이동 방향이 중요해.', '망원경을 보고 별 문에서 위, 오른쪽, 오른쪽, 아래를 눌러.'],
};

const required: Record<Exclude<Phase, 'done'>, [Clue[], string, string]> = {
  chest: [['desk'], '312', '먼저 접수실 책상에서 도장 수첩을 찾아봐.'],
  gate: [['post'], 'key', '빨간 우체통에서 배달할 편지를 챙겨야 해.'],
  press: [['slip', 'parcels'], 'moon,cloud,heart', '접수실과 작업실의 소포를 한 번씩 확인해 봐.'],
  clock: [['atlas', 'plane'], '9:20', '별자리 책과 종이비행기 속 메모가 필요해.'],
  stamp: [[], 'stamp', ''],
  exit: [['scope'], 'URRD', '망원경에서 오늘의 별길을 먼저 찾아봐.'],
};
const invalid = () => new EscapeError(400, 'INVALID_ACTION', '지금 할 수 없는 행동이에요.');
const changed = () => new EscapeError(409, 'STALE_RUN', '진행 상황이 바뀌었어요. 최신 기록을 다시 불러와 주세요.');

export function advanceEscape(current: EscapeRun, action: Input, now: number, episode: Episode = 1): EscapeRun {
  const phase = current.phase;
  if (phase === 'done') throw changed();
  if(current.workshop)return operate(episode,current,action,now,(code,message)=>{throw new EscapeError(code==='WRONG'?422:400,code,message);});
  if(episode>4)throw invalid();
  const rule = episode === 1 ? null : books[episode as keyof typeof books][phase];
  const next = { ...current, revision: current.revision + 1 };
  if (action.type === 'hint') {
    const tip = (rule?.tips ?? tips[phase])[current.tips.length];
    if (!tip) throw invalid();
    return { ...next, tips: [...current.tips, tip], hints: current.hints + 1 };
  }
  if (action.type === 'find') {
    const clue = action.clue as Clue;
    const allowed: Clue[] = ['desk', 'post', 'slip'];
    if (phases.indexOf(phase) >= phases.indexOf('press')) allowed.push('parcels', 'atlas', 'plane');
    if (finalClueAvailable(episode, phase)) allowed.push('scope');
    if (!allowed.includes(clue) || current.found.includes(clue)) throw invalid();
    return { ...next, found: [...current.found, clue] };
  }
  if (action.type !== 'solve') throw invalid();
  const [clues, pilotAnswer, message] = required[phase];
  if (!clues.every(clue => current.found.includes(clue))) throw new EscapeError(422, 'MISSING_CLUE', rule?.missing ?? message);
  if (action.answer !== (rule?.answer ?? pilotAnswer)) throw new EscapeError(422, 'WRONG', '아직 맞지 않아. 가방 속 단서를 다시 살펴볼까?');
  const after = phases[phases.indexOf(phase) + 1]!;
  return { ...next, phase: after, tips: [], finished: after === 'done' ? now : null };
}

// The first episode has already shipped. Use its tables as-is, even for an old tab
// which has no episode parameter. SQL names come only from this closed selection.
function storage(episode: Episode | CaseEpisode) {
  return episode === 1
    ? { runs: 'escape_runs', bests: 'escape_bests', filter: '', column: '', value: '', peers: '' }
    : { runs: 'escape_episode_runs', bests: 'escape_episode_bests', filter: ` AND episode = ${episode}`,
        column: ', episode', value: `, ${episode}`, peers: ' AND t.episode = b.episode' };
}

// A personal best survives both restarts and save expiry. Count even a zero-ms clear,
// but never let an out-of-order record from an older release skip a missing episode.
const personalBests = `SELECT 1 AS ep, 0 AS active, ms FROM escape_bests WHERE audience = ?1 AND owner = ?2
  UNION ALL SELECT episode, 0, ms FROM escape_episode_bests WHERE audience = ?1 AND owner = ?2`;

function arcadeLimit(rows: Record<string, unknown>[]): Episode {
  const cleared = new Set(rows.filter(row => row.ms != null).map(row => Number(row.ep)));
  return episodes.find(ep => !cleared.has(ep)) ?? episodes[episodes.length - 1];
}

async function standings(db: D1Database, player: Player, episode: Episode | CaseEpisode): Promise<Pick<EscapeState, 'best' | 'top' | 'progress' | 'unlockedThrough'>> {
  const { audience, owner } = player;
  const { bests, filter, peers } = storage(episode);
  const [top, mine, summary] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT name, ms, hints, owner = ? AS mine FROM ${bests}
      WHERE audience = ?${filter} ORDER BY ms, finished, owner LIMIT 20`).bind(owner, audience),
    db.prepare(`SELECT ms, 1 + (SELECT COUNT(*) FROM ${bests} t WHERE t.audience = b.audience${peers}
        AND (t.ms, t.finished, t.owner) < (b.ms, b.finished, b.owner)) AS rank
      FROM ${bests} b WHERE audience = ? AND owner = ?${filter}`).bind(audience, owner),
    db.prepare(`SELECT 1 AS ep, json_extract(state, '$.finished') IS NULL AS active, NULL AS ms
        FROM escape_runs WHERE audience = ?1 AND owner = ?2
      UNION ALL SELECT episode, json_extract(state, '$.finished') IS NULL, NULL
        FROM escape_episode_runs WHERE audience = ?1 AND owner = ?2
      UNION ALL ${personalBests}`).bind(audience, owner),
  ]);
  const progress: Progress = {};
  for (const row of summary.results) {
    const entry = progress[row.ep as Episode] ??= { active: false, best: null };
    if (row.active) entry.active = true;
    if (row.ms != null) entry.best = Number(row.ms);
  }
  return { progress,
    ...(player.audience === 'arcade' && !player.admin ? { unlockedThrough: arcadeLimit(summary.results) } : {}),
    top: top.results.map(row => ({ name: String(row.name), ms: Number(row.ms), hints: Number(row.hints), mine: !!row.mine } satisfies EscapeScore)),
    best: (mine.results[0] as EscapeState['best']) ?? null };
}

/** Save one accepted action, and the record it may have set. */
async function store(db: D1Database, player: Player, episode: Episode | CaseEpisode, input: Input, run: EscapeRun, now: number, ranked = true) {
  const { runs, bests, filter, column, value } = storage(episode);
  const { audience, owner } = player;
  const start = input.type === 'start';
  // Compare-and-swap includes restart. A delayed tab can neither reset a newer run
  // nor charge the same hint twice. Refuse new runs during an operator pause.
  const args = [run.id, run.revision, JSON.stringify(run), now, audience, owner];
  const enabled = "NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'escape' AND enabled = 0)";
  const write = input.id === null
    ? db.prepare(`INSERT OR IGNORE INTO ${runs} (run_id, revision, state, updated_at, audience, owner${column})
        SELECT ?, ?, ?, ?, ?, ?${value} WHERE ${enabled}`).bind(...args)
    : db.prepare(`UPDATE ${runs} SET run_id = ?, revision = ?, state = ?, updated_at = ?
        WHERE audience = ? AND owner = ? AND run_id = ? AND revision = ?${filter} ${start ? 'AND ' + enabled : ''}`)
        .bind(...args, input.id, input.revision);
  const statements = [write];
  if (run.finished !== null && ranked) {
    // Record only a successful final transition, in the very same transaction.
    statements.push(db.prepare(`INSERT INTO ${bests} (audience, owner, name, ms, hints, finished${column})
      SELECT ?, ?, ?, ?, ?, ?${value} WHERE changes() = 1
      ON CONFLICT (audience, owner${column}) DO UPDATE SET
        name = excluded.name, ms = excluded.ms, hints = excluded.hints, finished = excluded.finished
      WHERE excluded.ms < ${bests}.ms`).bind(audience, owner, run.name, score(run, now), run.hints, now));
  }
  const [written] = await db.batch(statements);
  if (!written.meta.changes) {
    if (start && await db.prepare('SELECT 1 FROM game_switches WHERE game_id = ? AND enabled = 0').bind('escape').first())
      throw new EscapeError(409, 'GAME_PAUSED', GAME_OFF_MESSAGE);
    throw changed();
  }
}

function runnerName(player: Player, input: Input) {
  if (player.audience === 'arcade') return player.displayName;
  const name = String(input.name ?? '').trim();
  if (typeof input.name !== 'string' || !guestName.test(name))
    throw new EscapeError(400, 'INVALID_NAME', '이름은 한글, 영문, 숫자, 밑줄로 1~12자만 써 주세요.');
  return name;
}
const tooFast = () => new EscapeError(422, 'TOO_FAST', '기록을 확인하고 있어. 잠시 뒤에 다시 눌러 줘.');

/** The season under construction. Its answers and what they unlock stay in worker/case.ts. */
async function playCaseEpisode(db: D1Database, player: Player, input: Input | null, now: number, episode: CaseEpisode) {
  const operator = player.audience === 'arcade' && player.admin;
  if (!CASE_PUBLIC && !operator) throw new EscapeError(404, 'NO_EPISODE', '에피소드를 찾지 못했어요.');
  const { runs, filter } = storage(episode);
  const saved = await db.prepare(`SELECT state FROM ${runs} WHERE audience = ? AND owner = ?${filter}`)
    .bind(player.audience, player.owner).first<string>('state');
  let run: EscapeRun | null = saved ? JSON.parse(saved) : null;
  let reply: Line[] | undefined;
  if (input) {
    if (input.id !== (run?.id ?? null) || input.revision !== (run?.revision ?? 0)) throw changed();
    if (input.type === 'start') {
      run = { id: crypto.randomUUID(), revision: 1, phase: 'chest', started: now, finished: null, name: runnerName(player, input),
        hints: 0, tips: [], found: [], workshop: { seed: crypto.getRandomValues(new Uint32Array(1))[0]!, completed: [], tips: {} } };
    } else {
      if (!run?.workshop || run.phase === 'done') throw changed();
      const before = run;
      ({ run, reply } = playCase(episode, before, input, now, (code, message) => { throw new EscapeError(code === 'WRONG' ? 422 : 400, code, message); }));
      if (run === before) return { run, now, reply, pages: earned(episode, run) };
      if (run.finished !== null && now - run.started < shortestClear(episode, run)) throw tooFast();
    }
    // An operator tries the episode out. Those clears never reach the ranking.
    await store(db, player, episode, input, run, now, !operator);
    if (run.finished === null) return { run, now, pages: earned(episode, run) };
  }
  const { best, top, progress } = await standings(db, player, episode);
  return { run, now, names: CAST[player.audience], canPlay: true, best, top, progress, pages: earned(episode, run) };
}

export async function playEscape(db: D1Database, player: Player, input: Input | null, now: number, selected: string | null = null) {
  const rebuilt = caseEpisodes.find(id => String(id) === selected);
  if (rebuilt) return playCaseEpisode(db, player, input, now, rebuilt);
  const episode = episodes.find(id => String(id) === (selected ?? '1'));
  if (!episode) throw new EscapeError(404, 'NO_EPISODE', '에피소드를 찾지 못했어요.');
  const { runs, filter } = storage(episode);
  const { audience, owner } = player;
  const canPlay = audience === 'public' || !player.admin;
  if (input && !canPlay) throw new EscapeError(403, 'READ_ONLY', '운영자는 랭킹을 확인할 수 있어요.');
  const readSave = db.prepare(`SELECT state FROM ${runs} WHERE audience = ? AND owner = ?${filter}`)
    .bind(audience, owner);
  let saved: string | null;
  if (input && audience === 'arcade' && episode > 1) {
    // Check every mutation, including legacy starts and hints on out-of-order saves.
    const [slot, records] = await db.batch<{ state?: string; ep?: number; ms?: number }>([
      readSave, db.prepare(personalBests).bind(audience, owner),
    ]);
    const limit = arcadeLimit(records.results);
    if (episode > limit) throw new EscapeError(403, 'EPISODE_LOCKED', limit + '편부터 순서대로 클리어해 주세요.');
    saved = slot.results[0]?.state ?? null;
  } else {
    saved = await readSave.first<string>('state');
  }
  let run: EscapeRun | null = saved ? JSON.parse(saved) : null;
  if (input) {
    if (input.id !== (run?.id ?? null) || input.revision !== (run?.revision ?? 0)) throw changed();
    const start = input.type === 'start';
    if (start) {
      const name = runnerName(player, input);
      const seasonOne = input.season === 1 || episode > 4 || !!run?.workshop;
      run = { id: crypto.randomUUID(), revision: 1, phase: 'chest', started: now, finished: null,
        name, hints: 0, tips: [], found: [] };
      // Already open tabs from the four-episode release can still use the original protocol.
      if (seasonOne)
        run.workshop = {seed: crypto.getRandomValues(new Uint32Array(1))[0], completed: [], tips: {}};
    } else {
      if (!run) throw changed();
      run = advanceEscape(run, input, now, episode);
      // Nothing is saved, so a person who somehow gets here just presses again.
      if (run.finished !== null && now - run.started < shortestClear(episode, run))
        throw tooFast();
    }
    await store(db, player, episode, input, run, now);
    if (run.finished === null) return { run, now };
  }
  const board = await standings(db, player, episode);
  const locked = board.unlockedThrough != null && episode > board.unlockedThrough;
  return { run: locked ? null : run, now, names: CAST[audience], canPlay: canPlay && !locked,
    ...(CASE_PUBLIC || (player.audience === 'arcade' && player.admin) ? { preview: true } : {}), ...board } satisfies EscapeState;
}
