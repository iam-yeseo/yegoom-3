import { archeryTie } from "../../shared/olympics/archery";
import { cleanOlympic, freeThrowRate, judgeOlympic, olympicSeed, type OlympicDetail } from "../../shared/olympics/judge";
import { randomOf, seedOf } from "../../shared/olympics/math";
import {
  OLYMPICS, OLYMPIC_END, OLYMPIC_SPORTS, OLYMPIC_START, RESUMABLE, ceremoniesDue, ceremonyAt, olympicMoment, sessionOpens,
  type OlympicHalf, type OlympicSport,
} from "../../shared/olympics/rules";
import { dayMedals, finalsOf, standingsOf, type Medal, type RankableAttempt } from "../../shared/olympics/standings";
import type { OlympicAttempt, OlympicDayResult, OlympicFinishResponse, OlympicRow, OlympicStartInput, OlympicStartResponse, OlympicsState, OlympicsSummary } from "../../shared/olympics/types";
import { ApiFailure } from "../api";

// The whole event without a server, for #/preview. It follows worker/olympics.ts
// with four sample friends, and can be looked at in every phase: the event is a
// week long, so the preview sets its own clock.

export type PreviewScene = "before" | "play" | "done" | "ceremony" | "ended";
export const PREVIEW_SCENES: readonly { value: PreviewScene; label: string }[] = [
  { value: "before", label: "시작 전" }, { value: "play", label: "경기 중" }, { value: "done", label: "다 마친 뒤" }, { value: "ceremony", label: "22시 시상" }, { value: "ended", label: "끝난 뒤" },
];
const at = (text: string) => Date.parse(`${text}+09:00`);
const SCENE_TIME: Record<PreviewScene, number> = {
  before: at("2027-01-03T21:00:00"), play: at("2027-01-06T10:24:00"), done: at("2027-01-06T20:10:00"), ceremony: at("2027-01-06T22:05:00"), ended: at("2027-01-10T22:05:00"),
};
const FRIENDS = ["siwon", "min", "soeun"] as const;
/** How well each of them plays, from 0 to 1. */
const SKILL: Record<string, number> = { siwon: .66, min: .58, soeun: .46, me: .62 };

type Sample = Omit<RankableAttempt, "userId" | "sport" | "half">;
/** A believable record: `luck` runs from a poor game (0) to a very good one (1). */
function sampleRecord(sport: OlympicSport, luck: number, random: () => number): Sample {
  const between = (low: number, high: number) => low + (high - low) * Math.max(0, Math.min(1, luck));
  switch (sport) {
    case "freethrow": { const shots = 20 + Math.floor(random() * 9), made = Math.min(shots, Math.round(between(7, 23))), rate = freeThrowRate(made, shots); return { score: made, tie: rate, detail: { sport, made, shots, rate } }; }
    case "curling": { const points = Math.round(between(8, 42)), gap = Math.round(between(620, 40) + random() * 60); return { score: points, tie: 0 - gap, detail: { sport, points, gap, stones: 5 } }; }
    case "penalty": { const goals = Math.round(between(7, 18)), cs = Math.round(between(6_900, 4_300) + random() * 300); return { score: goals, tie: 0 - cs, detail: { sport, goals, kicks: 20, cs } }; }
    case "bowling": {
      const frames = Array.from({ length: 10 }, () => {
        const roll = random();
        if (roll < between(.12, .5)) return { throws: [10], points: 30 };
        const first = 5 + Math.floor(random() * 5), left = 10 - first;
        if (random() < between(.3, .7)) return { throws: [first, left], points: 10 + first };
        const second = Math.floor(random() * left);
        return { throws: [first, second], points: first + second };
      });
      const points = frames.reduce((sum, frame) => sum + frame.points, 0);
      return { score: points, tie: 0, detail: { sport, points, frames, strikes: frames.filter(frame => frame.points === 30).length, spares: frames.filter(frame => frame.throws.length === 2 && frame.throws[0]! + frame.throws[1]! === 10).length } };
    }
    case "archery": {
      const points = Math.round(between(104, 141)), average = Math.round((150 - points) * 6.1 / 1.5 + random() * 8);
      const tens = Math.max(0, Math.round((points - 110) / 4)), x10 = Math.round(tens * random() * .65);
      return { score: points, tie: archeryTie(tens, x10, average), detail: { sport, points, average, tens, x10, arrows: 15 } };
    }
    case "shooting": { const tenths = Math.round(between(1_980, 2_470)), cs = Math.round(between(9_800, 6_200) + random() * 900); return { score: tenths, tie: 0 - cs, detail: { sport, tenths, cs, tens: Math.max(0, Math.round((tenths - 2_150) / 17)), shots: 24 } }; }
    case "golf": {
      const holes = [3, 4, 5].map(par => par + Math.round(between(2, -1) + random() - .5));
      const strokes = holes.reduce((sum, hole) => sum + hole, 0);
      return { score: 0 - strokes, tie: 0, detail: { sport, strokes, holes } };
    }
    case "sprint": { const cs = Math.round(between(1_420, 1_010) + random() * 20); return { score: 0 - cs, tie: 0, detail: { sport, status: "finish", cs, warnings: random() < .2 ? 1 : 0, metres: 100 } }; }
  }
}
function sampleAttempt(name: string, userId: string, date: string, half: OlympicHalf, sport: OlympicSport): RankableAttempt | null {
  const random = randomOf(seedOf(`sample:${name}:${date}:${half}:${sport}`));
  // Nobody makes it to every session.
  if (random() < .12) return null;
  const luck = (SKILL[name] ?? .5) + (random() + random() - 1) * .55;
  return { userId, sport, half, ...sampleRecord(sport, luck, random) };
}

interface LocalAttempt { id: string; requestId: string; sport: OlympicSport; half: OlympicHalf; date: string; inputs: unknown[]; startedAt: number; finishedAt: string | null; detail: OlympicDetail | null; rank: { score: number; tie: number } | null }
const closed = (message: string, code = "SESSION_CLOSED") => new ApiFailure(409, message, code);

export function createOlympicsPreview(userId: string, admin = false) {
  let scene: PreviewScene = "play", base = SCENE_TIME.play, setAt = Date.now();
  /** The games really played in this preview, by scene: each scene is its own day. */
  let attempts: LocalAttempt[] = [];
  const now = () => base + (Date.now() - setAt);
  const people = () => [...(admin ? [] : [["me", userId] as const]), ...FRIENDS.map(name => [name, name] as const)];
  /** Records everyone has had time for by now; `mine` counts only games played here. */
  function records(date: string, time: number, mine: "sample" | "played"): RankableAttempt[] {
    const rows: RankableAttempt[] = [];
    for (const [name, id] of people()) for (const half of ["am", "pm"] as const) {
      if (time < sessionOpens(date, half)) continue;
      if (name === "me" && mine === "played") continue;
      for (const [index, sport] of OLYMPIC_SPORTS.entries()) {
        // Today's friends have got only so far, each at their own pace.
        const open = sessionOpens(date, half), share = (time - open) / ((half === "am" ? 12 : 10) * 3_600_000);
        if (share < 1 && (index + 1) / 8 > share * (name === "siwon" ? 1.15 : name === "min" ? .8 : .62)) continue;
        const record = sampleAttempt(name, id, date, half, sport);
        if (record) rows.push(record);
      }
    }
    if (mine === "played" && !admin) for (const attempt of attempts) if (attempt.date === date && attempt.finishedAt && attempt.rank) {
      rows.push({ userId, sport: attempt.sport, half: attempt.half, score: attempt.rank.score, tie: attempt.rank.tie, detail: attempt.detail! });
    }
    return rows;
  }
  const today = () => olympicMoment(now()).date;
  const medalsOf = (date: string): Medal[] => dayMedals(records(date, ceremonyAt(date), attempts.some(attempt => attempt.date === date && attempt.finishedAt) && date === today() ? "played" : "sample"));
  const view = (attempt: LocalAttempt): OlympicAttempt => ({ id: attempt.id, requestId: attempt.requestId, sport: attempt.sport, half: attempt.half, date: attempt.date,
    inputs: attempt.finishedAt ? [] : [...attempt.inputs], finished: attempt.finishedAt !== null, finishedAt: attempt.finishedAt, detail: attempt.detail });
  function seedGames() {
    // What the reader has already done today, so that every state of a tile can be seen.
    attempts = [];
    const date = today();
    if (admin || !date || scene === "ceremony") return;
    const add = (sport: OlympicSport, half: OlympicHalf, inputs: unknown[] | null) => {
      const record = sampleAttempt("me", userId, date, half, sport) ?? { userId, sport, half, ...sampleRecord(sport, .6, randomOf(7)) };
      attempts.push({ id: `sample-${date}-${half}-${sport}`, requestId: `sample-${half}-${sport}-request`, sport, half, date, inputs: inputs ?? [], startedAt: sessionOpens(date, half),
        finishedAt: inputs ? null : new Date(now() - 600_000).toISOString(), detail: inputs ? null : record.detail, rank: inputs ? null : { score: record.score, tie: record.tie } });
    };
    if (scene === "play") {
      for (const sport of ["freethrow", "curling", "penalty"] as const) add(sport, "am", null);
      add("bowling", "am", [{ pos: 6, aim: 4, power: 72 }, { pos: -6, aim: -4, power: 70 }, { pos: 10, aim: -6, power: 60 }, { pos: 0, aim: 14, power: 55 }, { pos: 8, aim: 2, power: 74 }].slice(0, 5));
    } else for (const half of ["am", "pm"] as const) for (const sport of OLYMPIC_SPORTS) add(sport, half, null);
  }
  function leftNow(half: OlympicHalf | null, date: string | null) {
    if (!half || admin) return 0;
    return OLYMPIC_SPORTS.filter(sport => { const played = attempts.find(row => row.date === date && row.half === half && row.sport === sport); return !played || (!played.finishedAt && RESUMABLE[sport]); }).length;
  }
  function summary(): OlympicsSummary | null {
    const time = now(), moment = olympicMoment(time);
    const news = moment.phase === "ceremony" ? moment.date! : moment.phase === "ended" ? OLYMPICS.dates[6] : null;
    const won = news ? medalsOf(news).filter(medal => medal.userId === userId) : [], count = (place: number) => won.filter(medal => medal.place === place).length;
    return { ...moment, serverNow: time, isAdmin: admin, left: leftNow(moment.half, moment.date),
      tonight: news && !admin ? { date: news, gold: count(1), silver: count(2), bronze: count(3), reward: won.reduce((sum, medal) => sum + medal.gold, 0) } : null,
      champions: moment.phase === "ended" ? finals().filter(final => final.place === 1).map(final => final.userId) : [] };
  }
  const allMedals = (time: number) => ceremoniesDue(time).map(date => ({ date, medals: medalsOf(date) }));
  const ids = () => people().map(([, id]) => id);
  const finals = () => finalsOf(ids(), allMedals(OLYMPIC_END).flatMap(day => day.medals));
  function state(): OlympicsState {
    const time = now(), moment = olympicMoment(time), days = allMedals(time);
    const entries = moment.date ? records(moment.date, time, "played") : [];
    const doneBy = (id: string, half: OlympicHalf) => (id === userId ? attempts.filter(row => row.date === moment.date && row.half === half && row.finishedAt).map(row => row.sport)
      : entries.filter(row => row.userId === id && row.half === half).map(row => row.sport));
    return { ...summary()!, mine: attempts.filter(row => row.date === moment.date).map(view),
      entries: ids().map(id => ({ userId: id, am: moment.date ? doneBy(id, "am") : [], pm: moment.date ? doneBy(id, "pm") : [] })),
      standings: standingsOf(ids(), days.flatMap(day => day.medals)), settled: days.map(day => day.date),
      daily: days.flatMap(({ date, medals }) => ids().map(id => ({ date, userId: id, points: medals.filter(medal => medal.userId === id).reduce((sum, medal) => sum + medal.points, 0) }))),
      finals: time >= OLYMPIC_END ? finals() : null };
  }
  seedGames();
  return {
    get scene() { return scene; },
    setScene(next: PreviewScene) { scene = next; base = SCENE_TIME[next]; setAt = Date.now(); seedGames(); },
    summary, now,
    async state(): Promise<OlympicsState> { return state(); },
    async day(date: string): Promise<OlympicDayResult> {
      if (!ceremoniesDue(now()).includes(date)) throw closed("이날 결과는 밤 10시 시상 때 열려요.", "NOT_SETTLED");
      const medals = medalsOf(date);
      return { date, sports: OLYMPIC_SPORTS.map(sport => ({ sport, rows: medals.filter(medal => medal.sport === sport)
        .map<OlympicRow>(({ userId: id, place, points, gold, half, detail }) => ({ userId: id, place, points, gold, half, detail })) })) };
    },
    async start(input: OlympicStartInput): Promise<OlympicStartResponse> {
      if (admin) throw new ApiFailure(403, "플레이어만 올림픽에 참가할 수 있어요. 연습은 누구나 할 수 있어요.", "CANNOT_PLAY");
      const known = attempts.find(row => row.requestId === input.requestId);
      if (known) return { state: state(), attempt: view(known) };
      const time = now(), moment = olympicMoment(time);
      if (moment.phase !== "play") throw closed(time < OLYMPIC_START ? "올림픽은 1월 4일 0시에 시작해요." : "오늘 경기는 밤 10시에 끝났어요. 자정에 다시 열려요.");
      if (attempts.some(row => row.date === moment.date && row.half === moment.half && row.sport === input.sport)) throw closed("이번 기회는 이미 썼어요.", "GAME_USED");
      const attempt: LocalAttempt = { id: crypto.randomUUID(), requestId: input.requestId, sport: input.sport, half: moment.half!, date: moment.date!, inputs: [], startedAt: time, finishedAt: null, detail: null, rank: null };
      attempts.push(attempt);
      return { state: state(), attempt: view(attempt) };
    },
    async save(attemptId: string, inputs: readonly unknown[]): Promise<void> {
      const attempt = attempts.find(row => row.id === attemptId);
      if (attempt && !attempt.finishedAt && inputs.length >= attempt.inputs.length) attempt.inputs = [...inputs];
    },
    async finish(attemptId: string, inputs: readonly unknown[]): Promise<OlympicFinishResponse> {
      const attempt = attempts.find(row => row.id === attemptId);
      if (!attempt) throw new ApiFailure(404, "이 경기를 찾을 수 없어요.", "GAME_NOT_FOUND");
      if (attempt.finishedAt) return { state: state(), attempt: view(attempt), replayed: true };
      const clean = cleanOlympic(attempt.sport, [...inputs]);
      const result = typeof clean === "string" ? clean : judgeOlympic(attempt.sport, clean, olympicSeed(attempt.sport, attempt.date, attempt.half, attempt.id));
      if (typeof result === "string") throw new ApiFailure(400, result, "INVALID_GAME");
      Object.assign(attempt, { inputs: [], finishedAt: new Date(now()).toISOString(), detail: result.detail, rank: result.rank });
      return { state: state(), attempt: view(attempt), replayed: false };
    },
  };
}
export type OlympicsPreview = ReturnType<typeof createOlympicsPreview>;
const engines = new Map<string, OlympicsPreview>();
/** One event per preview identity for the page session. */
export function previewOlympics(userId: string, admin: boolean): OlympicsPreview {
  const key = `${admin}:${userId}`;
  let engine = engines.get(key);
  if (!engine) engines.set(key, engine = createOlympicsPreview(userId, admin));
  return engine;
}
