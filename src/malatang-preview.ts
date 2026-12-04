import { MALATANG_RULES } from "../shared/balance";
import {
  MALATANG_INGREDIENTS, bowlTotal, bowlVolume, cleanBowl, compareMalatangResults, dumplingCount, dumplingEffectBp, errorBp, guessPoints, isMalatangHint, kstDateOf, layersOf,
  malatangDay, malatangPhase, rollExtra, rollUnits, settleMalatang, visibleLayers,
  type MalatangDay, type MalatangHint, type MalatangMode, type MalatangLayer, type MalatangPhase, type MalatangUnitWeight,
} from "../shared/malatang";
import type {
  CatchmindPlayer, LedgerEntry, MalatangAction, MalatangBowlView, MalatangCodexResponse, MalatangHistoryResponse, MalatangResponse, MalatangRoundView, MalatangSummary,
} from "../shared/types";
import { ApiFailure } from "./api";

interface Bowl { owner: string; layers: MalatangLayer[]; units: MalatangUnitWeight[]; extra: number; total: number; volume: number }
interface Round {
  day: MalatangDay; bowls: Map<string, Bowl>;
  /** `${guesser}:${owner}` → grams, and the hints bought the same way. */
  guesses: Map<string, number>; hints: Map<string, MalatangHint[]>;
  settled: ReturnType<typeof settleMalatang> | null;
}
const DAY_MS = 86_400_000;

/** A serverless 마라탕집 for #/preview: the viewer and two friends. The friends
 * fill their bowls at once and guess as soon as guessing opens. The phase
 * follows the clock unless the preview's switch picks one, so every screen
 * can be tried at any hour. The rules are the Worker's (shared/malatang.ts). */
export function createMalatangPreview(viewer: CatchmindPlayer, admin = false) {
  const friends: CatchmindPlayer[] = (["min", "siwon"] as const).filter(name => name !== viewer.username)
    .map(username => ({ id: username, username, displayName: username, photoVersion: null, character: username === "min" ? "axolotl" : "cat" }));
  const people = new Map<string, CatchmindPlayer>([...(admin ? [] : [viewer]), ...friends].map(person => [person.id, person]));
  const ledger: LedgerEntry[] = [];
  let gold = 0, score = 0, override: MalatangPhase | null = null;

  const randomBowl = (day: MalatangDay, owner: string): Bowl => {
    const open = MALATANG_INGREDIENTS.filter(item => !day.soldOut.includes(item.id)).map(item => item.id);
    const taps: string[] = [];
    const size = 7 + Math.floor(Math.random() * (MALATANG_RULES.maxTaps - 6));
    while (taps.length < size) {
      const id = open[Math.floor(Math.random() * open.length)]!;
      const run = 1 + Math.floor(Math.random() * 3);
      for (let index = 0; index < run && taps.length < size; index++) taps.push(id);
    }
    return bowlOf(day, owner, layersOf(taps));
  };
  const bowlOf = (day: MalatangDay, owner: string, layers: MalatangLayer[]): Bowl => {
    const units = rollUnits(layers, Math.random), extra = rollExtra(day, Math.random);
    return { owner, layers, units, extra, total: bowlTotal(units, extra, day), volume: bowlVolume(layers) };
  };
  /** The day for a date; the preview's mode switch can borrow another weekday's setup for it. */
  let forced: MalatangMode | null = null;
  const dayOf = (date: string): MalatangDay => {
    const day = malatangDay(date);
    if (!forced || forced === day.mode) return day;
    // The nearest earlier day of the wanted kind, moved onto this date.
    for (let back = 1; back <= 7; back++) {
      const other = malatangDay(kstDateOf(Date.parse(`${date}T12:00:00+09:00`) - back * DAY_MS));
      if (other.mode !== forced) continue;
      const shift = back * DAY_MS;
      return { ...other, date, fillEndsAt: other.fillEndsAt + shift, revealAt: other.revealAt + shift };
    }
    return day;
  };
  const roundOf = (date: string, withViewer: boolean): Round => {
    const day = dayOf(date);
    const round: Round = { day, bowls: new Map(), guesses: new Map(), hints: new Map(), settled: null };
    for (const friend of friends) round.bowls.set(friend.id, randomBowl(day, friend.id));
    if (withViewer && !admin) round.bowls.set(viewer.id, randomBowl(day, viewer.id));
    return round;
  };
  /** Friends guess within a quarter of the truth, and the viewer too on past days. */
  const friendsGuess = (round: Round, alsoViewer = false) => {
    if (round.day.mode !== "guess") return;
    for (const guesser of [...friends.map(friend => friend.id), ...(alsoViewer && !admin ? [viewer.id] : [])]) {
      for (const bowl of round.bowls.values()) {
        const key = `${guesser}:${bowl.owner}`;
        if (bowl.owner === guesser || round.guesses.has(key)) continue;
        round.guesses.set(key, Math.max(1, Math.round(bowl.total * (0.75 + Math.random() * 0.5))));
      }
    }
  };
  const settle = (round: Round) => {
    if (round.settled) return;
    const bowls = [...round.bowls.values()].map(bowl => ({ owner: bowl.owner, total: bowl.total, layers: bowl.layers }));
    const guesses = [...round.guesses].map(([key, grams]) => {
      const [guesser, owner] = key.split(":") as [string, string];
      return { guesser, owner, grams, hints: round.hints.get(key)?.length ?? 0 };
    });
    round.settled = settleMalatang(round.day, bowls, guesses);
  };

  const today = kstDateOf(Date.now());
  let round = roundOf(today, false);
  const past = [1, 2, 3].map(back => {
    const old = roundOf(kstDateOf(Date.now() - back * DAY_MS), true);
    friendsGuess(old, true);
    settle(old);
    return old;
  });
  const phase = (): MalatangPhase => override ?? malatangPhase(round.day, Date.now());
  /** Moves the preview's round to the phase it is in now: guessing brings the friends' guesses, the weigh-in the payouts. */
  function advance() {
    if (kstDateOf(Date.now()) !== round.day.date) round = roundOf(kstDateOf(Date.now()), false);
    const now = phase();
    if (now !== "fill") friendsGuess(round);
    if (now === "weighed" && !round.settled) {
      settle(round);
      const at = new Date().toISOString(), label = round.day.mode === "target" ? `마라탕 딱 ${round.day.target}g` : "마라탕의 무게는?";
      const mine = round.settled!.results.find(entry => entry.userId === viewer.id);
      if (round.bowls.has(viewer.id)) { gold += MALATANG_RULES.joinGold; ledger.unshift({ id: `preview-malatang-join-${round.day.date}`, currency: "gold", amount: MALATANG_RULES.joinGold, reason: `${label} · 그릇 담기`, createdAt: at }); }
      if (mine?.points) { score += mine.points; ledger.unshift({ id: `preview-malatang-score-${round.day.date}`, currency: "score", amount: mine.points, reason: `${label} · 점수`, createdAt: at }); }
      const bet = round.settled!.bet;
      if (bet && (bet.payer === viewer.id || bet.winner === viewer.id)) {
        const amount = bet.payer === viewer.id ? -bet.amount : bet.amount;
        gold += amount;
        ledger.unshift({ id: `preview-malatang-bet-${round.day.date}`, currency: "gold", amount, reason: `${label} · ${amount < 0 ? "꼴찌가 쏜다" : "1등 마라탕 얻어먹기"}`, createdAt: at });
      }
      if (mine && bet) mine.bet = bet.payer === viewer.id ? -bet.amount : bet.winner === viewer.id ? bet.amount : 0;
      for (const entry of round.settled!.results) if (bet && entry.userId !== viewer.id) entry.bet = entry.userId === bet.payer ? -bet.amount : entry.userId === bet.winner ? bet.amount : 0;
    }
  }

  function view(entry: Round, now: MalatangPhase): MalatangRoundView {
    const weighed = now === "weighed" && !!entry.settled;
    const bowls: MalatangBowlView[] = [...entry.bowls.values()].flatMap((bowl): MalatangBowlView[] => {
      const owner = people.get(bowl.owner);
      if (!owner) return [];
      const key = `${viewer.id}:${bowl.owner}`, bought = entry.hints.get(key) ?? [];
      const base = { owner, myGuess: entry.guesses.get(key) ?? null, myHints: bought, total: null, extra: null, units: null, guesses: [] };
      const taps = bowl.units.length, { shown, buried } = visibleLayers(bowl.layers);
      if (weighed) {
        const guesses = [...entry.guesses].filter(([guess]) => guess.endsWith(`:${bowl.owner}`)).flatMap(([guess, grams]) => {
          const guesser = people.get(guess.split(":")[0]!);
          if (!guesser) return [];
          const bp = errorBp(grams, bowl.total), hints = entry.hints.get(guess)?.length ?? 0;
          return [{ guesser, grams, bp, points: guessPoints(bp, hints), hints }];
        });
        return [{ ...base, layers: bowl.layers, buried: 0, taps, bottom: bowl.layers[0] ?? null, volume: bowl.volume, total: bowl.total, extra: bowl.extra, units: bowl.units, guesses }];
      }
      if (bowl.owner === viewer.id) return [{ ...base, layers: bowl.layers, buried, taps, bottom: bowl.layers[0] ?? null, volume: bowl.volume }];
      if (now === "fill") return [{ ...base, layers: [], buried: null, taps: null, bottom: null, volume: null }];
      return [{ ...base, layers: shown, buried: bought.includes("side") ? buried : null, taps: bought.includes("side") ? taps : null,
        bottom: bought.includes("bottom") ? bowl.layers[0] ?? null : null, volume: bowl.volume }];
    });
    const settled = weighed ? entry.settled! : null;
    const bet = settled?.bet;
    const dumplings = weighed ? dumplingCount([...entry.bowls.values()]) : null;
    return {
      date: entry.day.date, mode: entry.day.mode, event: entry.day.event, target: entry.day.target, soldOut: entry.day.soldOut,
      phase: now, fillEndsAt: new Date(entry.day.fillEndsAt).toISOString(), revealAt: new Date(entry.day.revealAt).toISOString(),
      status: settled?.status ?? "open", bowls,
      results: (settled?.results ?? []).flatMap(result => {
        const player = people.get(result.userId);
        return player ? [{ player, sight: result.sight, bluff: result.bluff, points: result.points, bestBp: result.bestBp, guessedBy: result.guessedBy, fooled: result.fooled, bet: result.bet }] : [];
      }).sort(compareMalatangResults),
      bet: bet && people.get(bet.payer) && people.get(bet.winner) ? { payer: people.get(bet.payer)!, winner: people.get(bet.winner)!, amount: bet.amount } : null,
      dumplings, stockBp: dumplings === null ? null : dumplingEffectBp(dumplings),
    };
  }
  function respond(): MalatangResponse {
    const now = phase(), today = view(round, now);
    const others = today.bowls.filter(bowl => bowl.owner.id !== viewer.id).length;
    return { malatang: { today, canFill: !admin && now === "fill", canGuess: !admin && round.day.mode === "guess" && now === "guess" && others > 0 }, viewerId: viewer.id, serverTime: new Date().toISOString() };
  }
  const changed = (message: string) => new ApiFailure(409, message);

  return {
    get score() { return score; }, get gold() { return gold; }, get ledger() { return ledger; },
    get phase() { return override; },
    get mode() { return round.day.mode; },
    /** The preview's mode switch: a normal guessing day or Friday's target challenge, starting today's round afresh. */
    setMode(mode: MalatangMode) {
      if (admin || mode === round.day.mode) return;
      forced = mode;
      round = roundOf(round.day.date, false);
    },
    /** The preview's phase switch; null follows the clock. */
    setPhase(next: MalatangPhase | null) {
      if (next !== "weighed" && round.settled) round = { ...round, settled: null };
      override = next;
    },
    summary(): MalatangSummary {
      advance();
      const now = phase(), filled = round.bowls.has(viewer.id);
      const guessed = [...round.guesses.keys()].filter(key => key.startsWith(`${viewer.id}:`)).length;
      return {
        date: round.day.date, mode: round.day.mode, phase: now, status: now === "weighed" ? round.settled?.status ?? "open" : "open", target: round.day.target,
        bowls: round.bowls.size, filled, guessesLeft: now === "guess" && round.day.mode === "guess" ? Math.max(0, round.bowls.size - (filled ? 1 : 0) - guessed) : 0,
        points: now === "weighed" ? round.settled?.results.find(entry => entry.userId === viewer.id)?.points ?? 0 : null,
      };
    },
    read(): MalatangResponse { advance(); return respond(); },
    async mutate(action: MalatangAction, input: Record<string, unknown>): Promise<MalatangResponse> {
      advance();
      if (admin) throw new ApiFailure(403, "플레이어만 마라탕을 담을 수 있어요.");
      if (input.date !== round.day.date) throw changed("새로운 하루가 시작됐어요. 화면을 새로고침해 주세요.");
      const now = phase();
      if (action === "bowl") {
        if (now !== "fill") throw changed("그릇 담기는 마감됐어요.");
        const layers = cleanBowl(input.layers, round.day);
        if (typeof layers === "string") throw new ApiFailure(400, layers);
        round.bowls.set(viewer.id, bowlOf(round.day, viewer.id, layers));
        return respond();
      }
      if (round.day.mode !== "guess") throw changed("오늘은 딱 맞추기 챌린지라서 맞히기가 없어요.");
      if (now !== "guess") throw changed(now === "fill" ? "맞히기는 13시에 열려요." : "이미 저울에 올렸어요.");
      const owner = String(input.owner), bowl = round.bowls.get(owner);
      if (!bowl || owner === viewer.id) throw new ApiFailure(400, "맞힐 그릇을 골라 주세요.");
      const key = `${viewer.id}:${owner}`;
      if (action === "guess") {
        const grams = input.grams;
        if (typeof grams !== "number" || !Number.isInteger(grams) || grams < 1 || grams > MALATANG_RULES.maxGuess) throw new ApiFailure(400, "1g부터 9,999g 사이로 적어 주세요.");
        round.guesses.set(key, grams);
        return respond();
      }
      if (!isMalatangHint(input.hint)) throw new ApiFailure(400, "힌트를 골라 주세요.");
      const owned = round.hints.get(key) ?? [];
      if (owned.includes(input.hint)) throw changed("이미 산 힌트예요.");
      if (input.hint === "bottom" && !visibleLayers(bowl.layers).buried) throw changed("이 그릇은 바닥까지 다 보여요.");
      round.hints.set(key, [...owned, input.hint]);
      gold -= MALATANG_RULES.hintGold;
      ledger.unshift({ id: `preview-malatang-hint-${key}-${input.hint}`, currency: "gold", amount: -MALATANG_RULES.hintGold, reason: "마라탕의 무게는? · 힌트", createdAt: new Date().toISOString() });
      return respond();
    },
    history(before?: string): MalatangHistoryResponse {
      const rounds = past.filter(entry => !before || entry.day.date < before);
      return { rounds: rounds.map(entry => view(entry, "weighed")), nextBefore: null };
    },
    codex(): MalatangCodexResponse {
      advance();
      const weighed = [...past, ...(phase() === "weighed" ? [round] : [])].flatMap(entry => [...entry.bowls.values()]);
      const stats = new Map<string, number[]>();
      for (const unit of weighed.flatMap(bowl => bowl.units)) stats.set(unit.id, [...stats.get(unit.id) ?? [], unit.grams]);
      return {
        bowls: weighed.length,
        entries: [...stats].map(([id, grams]) => ({ id, taps: grams.length, average: Math.round(grams.reduce((sum, value) => sum + value, 0) / grams.length * 10) / 10, min: Math.min(...grams), max: Math.max(...grams) }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      };
    },
  };
}
export type MalatangPreview = ReturnType<typeof createMalatangPreview>;
const engines = new Map<string, MalatangPreview>();
/** One preview 마라탕집 per preview identity for the page session. */
export function previewMalatang(viewer: CatchmindPlayer, admin: boolean): MalatangPreview {
  const key = `${admin ? "admin" : "player"}:${viewer.username}`;
  let engine = engines.get(key);
  if (!engine) { engine = createMalatangPreview(viewer, admin); engines.set(key, engine); }
  return engine;
}
/** The home row before the preview has been opened. */
export function previewMalatangSummary(): MalatangSummary {
  const date = kstDateOf(Date.now()), day = malatangDay(date), phase = malatangPhase(day, Date.now());
  return { date, mode: day.mode, phase, status: "open", target: day.target, bowls: 2, filled: false, guessesLeft: phase === "guess" && day.mode === "guess" ? 2 : 0, points: null };
}
