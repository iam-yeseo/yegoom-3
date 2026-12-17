import { SUBWAY_RULES, subwayDeadline, subwayGold, subwaySlot, subwaySlotStart } from "../../shared/balance";
import { cleanSubwayInputs, simulateRun, subwayCourse, subwayReason } from "../../shared/subway-engine";
import type {
  LedgerEntry, SubwayBoardEntry, SubwayFinishInput, SubwayFinishResponse, SubwayKind, SubwayRun, SubwayRunInput, SubwayState, SubwaySummary,
} from "../../shared/types";
import { ApiFailure } from "../api";

const { engine } = SUBWAY_RULES;
const kstDate = (time: number) => new Date(time + 9 * 3_600_000).toISOString().slice(0, 10);
interface LocalRun { id: string; requestId: string; slot: number; inputs: string | null; kind: SubwayKind | null; errorCm: number | null; gold: number }

/** Serverless runs for #/preview, following worker/subway.ts. The engine lives
 * for the page session so navigation keeps its runs and rewards. */
export function createSubwayPreview(username: string, admin = false) {
  const runs: LocalRun[] = [];
  const ledger: LedgerEntry[] = [];
  let gold = 0;
  const completed = (run: LocalRun) => run.kind !== null;
  const finished = (run: LocalRun, now: number) => completed(run) || now >= subwayDeadline(run.slot);
  function recent(now: number) {
    const slot = subwaySlot(now);
    const thisSlot = runs.find(run => run.slot === slot) ?? null;
    return { thisSlot, current: thisSlot ?? runs.find(run => run.slot === slot - 1 && !finished(run, now)) ?? null };
  }
  function summary(now = Date.now()): SubwaySummary {
    const run = recent(now).thisSlot, done = !!run && completed(run);
    return { available: !admin && !run, played: !admin && !!run, completed: !admin && done,
      kind: done ? run.kind : null, errorCm: done ? run.errorCm : null, gold: done ? run.gold : 0,
      nextSlotAt: subwaySlotStart(subwaySlot(now) + 1), serverNow: now, isAdmin: admin };
  }
  /** Friends' sample runs earlier today, so the board is never empty. */
  function sample(now: number): SubwayBoardEntry[] {
    const slot = subwaySlot(now), date = kstDate(now);
    return ([["min", slot - 2, "stop", 7], ["siwon", slot - 1, "stop", -142], ["min", slot - 1, "stop", 38], ["siwon", slot, "pass", 5003]] as const)
      .filter(([, sampleSlot]) => kstDate(subwaySlotStart(sampleSlot)) === date)
      .map(([name, sampleSlot, kind, errorCm]) => ({ username: name, slot: sampleSlot, slotStart: subwaySlotStart(sampleSlot), kind, errorCm, gold: subwayGold(kind, errorCm) }));
  }
  function view(run: LocalRun, now: number): SubwayRun {
    return { id: run.id, requestId: run.requestId, slot: run.slot, slotStart: subwaySlotStart(run.slot), deadline: subwayDeadline(run.slot), engine,
      completed: completed(run), finished: finished(run, now), kind: run.kind, errorCm: run.errorCm, gold: run.gold };
  }
  function state(now = Date.now()): SubwayState {
    const slot = subwaySlot(now), date = kstDate(now), { current } = recent(now);
    const mine = runs.filter(run => completed(run) && kstDate(subwaySlotStart(run.slot)) === date)
      .map(run => ({ username, slot: run.slot, slotStart: subwaySlotStart(run.slot), kind: run.kind!, errorCm: run.errorCm!, gold: run.gold }));
    return { ...summary(now), date, slot, slotStart: subwaySlotStart(slot), current: current ? view(current, now) : null,
      today: [...sample(now), ...mine].sort((a, b) => a.slot - b.slot || a.username.localeCompare(b.username)) };
  }
  return {
    get gold() { return gold; }, get ledger() { return ledger; },
    summary, state,
    async load(): Promise<SubwayState> { return state(); },
    async start(input: SubwayRunInput): Promise<SubwayState> {
      const now = Date.now();
      if (admin) throw new ApiFailure(403, "플레이어만 열차를 운행할 수 있어요.");
      if (runs.some(run => run.requestId === input.requestId)) return state(now);
      if (input.expectedSlot !== undefined && input.expectedSlot !== subwaySlot(now)) throw new ApiFailure(409, "도전 시간이 바뀌었어요. 새 기록을 확인해 주세요.", "SLOT_CHANGED");
      if (recent(now).thisSlot) throw new ApiFailure(409, "이번 시간의 열차는 이미 출발했어요. 다음 열차를 기다려 주세요.");
      runs.push({ id: crypto.randomUUID(), requestId: input.requestId, slot: subwaySlot(now), inputs: null, kind: null, errorCm: null, gold: 0 });
      return state(now);
    },
    async finish(input: SubwayFinishInput): Promise<SubwayFinishResponse> {
      const now = Date.now(), run = runs.find(candidate => candidate.id === input.runId);
      if (!run) throw new ApiFailure(404, "이 운행을 찾을 수 없어요.");
      const course = subwayCourse(run.slot), inputs = cleanSubwayInputs(input.inputs, course);
      if (!inputs) throw new ApiFailure(400, "운행 기록이 올바르지 않아요.");
      const json = JSON.stringify(inputs);
      if (completed(run)) {
        if (run.inputs === json) return { ...state(now), run: view(run, now), replayed: true };
        throw new ApiFailure(409, "이 운행은 이미 다르게 기록됐어요.");
      }
      if (finished(run, now)) throw new ApiFailure(409, "이 운행의 시간이 끝나서 미완료로 기록됐어요.");
      const result = simulateRun(course, inputs);
      Object.assign(run, { inputs: json, kind: result.kind, errorCm: result.errorCm, gold: subwayGold(result.kind, result.errorCm) });
      gold += run.gold;
      ledger.unshift({ id: `preview-subway-${run.id}`, currency: "gold", amount: run.gold, reason: subwayReason(result.kind, result.errorCm), createdAt: new Date(now).toISOString() });
      return { ...state(now), run: view(run, now), replayed: false };
    },
  };
}
export type SubwayPreview = ReturnType<typeof createSubwayPreview>;
const engines = new Map<string, SubwayPreview>();
/** One preview engine per preview identity for the page session. */
export function previewSubwayEngine(username: string, admin: boolean): SubwayPreview {
  const key = `${admin ? "admin" : "player"}:${username}`;
  let engine = engines.get(key);
  if (!engine) { engine = createSubwayPreview(username, admin); engines.set(key, engine); }
  return engine;
}
