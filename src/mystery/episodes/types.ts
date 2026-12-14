// 예굼탐정단 — what the screens show of an episode: scenes, hotspots and the
// words printed on things in the room. Nothing here judges an answer; rules,
// rewards and everything earned live in shared/mystery (server side).
import type { Hotspot, PuzzleId, SceneId } from "../../../shared/mystery/types";

export type SymbolGlyph = "star" | "moon" | "heart";
export interface ChoiceOption { id: string; label: string; note?: string }
export interface ChoiceField { id: string; label: string; options: readonly ChoiceOption[] }
/** What a hotspot's dialog offers besides its text. Each is one of a fixed set of views. */
export type Widget =
  | { kind: "clock"; hour: number; minute: number; label: string }
  | { kind: "symbols"; rows: readonly { glyph: SymbolGlyph; name: string; value: number }[] }
  | { kind: "statements" }
  | { kind: "code"; puzzleId: PuzzleId; length: number }
  /** One option per field. `pieces` are items whose text is laid out here once held. */
  | { kind: "choice"; puzzleId: PuzzleId; fields: readonly ChoiceField[]; submit: string; wrong?: string; pieces?: readonly string[];
      /** What the player would see with these fields set, before submitting: `frames` is keyed by the chosen option ids joined with "|". */
      preview?: { fields: readonly string[]; label: string; frames: Readonly<Record<string, string>> } }
  /** `slots` names the places instead of 1, 2, 3. */
  | { kind: "order"; puzzleId: PuzzleId; cards: readonly { id: string; label: string }[]; wrong?: string; slots?: readonly string[]; submit?: string }
  /** Exactly `count` of the options, in any order. */
  | { kind: "pick"; puzzleId: PuzzleId; options: readonly ChoiceOption[]; count: number; submit: string; wrong?: string }
  | { kind: "steps"; puzzleId: PuzzleId; steps: readonly { id: string; label: string; done: string }[] };
export type SoundCue = "tick" | "paper" | "clock" | "bike" | "tin" | "bell";
export interface HotspotView {
  title: string;
  lines: readonly string[];
  /** Optional, captioned listening samples. No puzzle requires audio. */
  sound?: readonly SoundCue[];
  /** Replaces `lines` once whatever was here has been taken, opened or solved. */
  after?: readonly string[];
  /** When `after` applies. Default: this hotspot's own puzzle is solved, or (without one) it has been looked at before. */
  afterWhen?: { solved?: PuzzleId; evidence?: string };
  /** Words written on the thing itself, shown as notes. */
  quotes?: readonly string[];
  table?: { caption: string; head?: readonly string[]; rows: readonly (readonly string[])[] };
  widget?: Widget;
  /** This hotspot is the way out (its widget is the last puzzle). `needsUse`: an item has to be used on it first.
   * `confirm`: solving it does not leave at once; the player reads the result and leaves with this button. */
  exit?: { needsUse?: boolean; panel?: readonly string[]; unlocked: readonly string[]; confirm?: string; sound?: readonly SoundCue[] };
}
/** Where a wall clock's blank face sits in its scene's picture: centre and
 * radius as fractions of the frame's width (cy of its height). */
export interface ClockSpot { sceneId: SceneId; hour: number; minute: number; cx: number; cy: number; r: number }

export interface EpisodePublic {
  episodeId: string;
  number: string;
  title: string;
  tagline: string;
  estimate: string;
  /** What the player is trying to do, in one sentence. */
  goal: string;
  intro: readonly { title: string; lines: readonly string[]; quote?: string; list?: boolean }[];
  scenes: Record<SceneId, { name: string; caption: string }>;
  hotspots: readonly Hotspot[];
  views: Record<string, HotspotView>;
  clock?: ClockSpot;
  suspects: readonly { id: string; name: string; role: string; statement: string }[];
  /** `claims`: the case proves what happened, so a conclusion is chosen instead of a person. */
  deduction: { question: string; wrong: string; reasonLabel?: string; reasons?: readonly { id: string; label: string }[]; claims?: readonly { id: string; label: string }[] };
  exitLocked: string;
  leaveNotice: string;
  hintTopics: Record<PuzzleId, string>;
}

export const HINT_LEVELS = ["볼 곳", "연결", "해답"] as const;
export const HOW_TO: readonly string[] = [
  "화면 속 물건을 누르면 조사해요. 잘 안 보이면 아래 ‘조사 대상’ 목록에서 골라도 돼요.",
  "좌우 버튼으로 방의 네 방향을 둘러봐요.",
  "가방에서 아이템을 고른 뒤, 쓰고 싶은 대상을 누르면 사용해요.",
  "모은 기록과 진술은 수첩에서 언제든 다시 읽을 수 있어요.",
  "막히면 힌트를 열어요. 무료지만, 몇 단계나 봤는지는 기록에 남아요.",
];
export const PEOPLE = {
  suspect_momo: { name: "모모", role: "행사 담당" },
  suspect_bori: { name: "보리", role: "소품 담당" },
  suspect_dudu: { name: "두두", role: "간식 담당" },
  naru: { name: "나루", role: "역무원" },
  sora: { name: "소라", role: "야간 편의점 직원" },
  santa: { name: "산타", role: "작업실 책임자" },
  tori: { name: "토리", role: "포장 담당" },
  yeoul: { name: "여울", role: "기록 담당" },
  gaon: { name: "가온", role: "행사 총괄" },
  guest: { name: "손님", role: "두 번째로 온 손님" },
  danchu: { name: "단추", role: "시장 인형극 단장" },
  photo_owner: { name: "사진관 주인", role: "시장 사진관" },
  bakery_owner: { name: "빵집 주인", role: "시장 빵집" },
  old_viewer: { name: "옛 관객", role: "첫 공연을 본 사람" },
  stationer: { name: "문방구 주인", role: "시장 문방구" },
  laundry_owner: { name: "세탁소 주인", role: "시장 세탁소" },
  laundry_daughter: { name: "세탁소 딸", role: "세탁소 주인의 딸" },
} as const;
/** One person's card. `role` replaces the usual one where an episode sees the person differently. */
export const person = (id: keyof typeof PEOPLE, statement: string, role?: string) => ({ id, ...PEOPLE[id], ...(role ? { role } : {}), statement });
const SCENE_NAMES: Record<SceneId, string> = { north: "북쪽", east: "동쪽", south: "남쪽", west: "서쪽" };
export const scenes = (captions: Record<SceneId, string>) =>
  Object.fromEntries((Object.keys(SCENE_NAMES) as SceneId[]).map(id => [id, { name: SCENE_NAMES[id], caption: captions[id] }])) as EpisodePublic["scenes"];

/** Where each thing sits in its wall's picture: [left, top, right, bottom] in % of the picture, in the order the wall lists them. */
export type Boxes = Record<SceneId, readonly (readonly [left: number, top: number, right: number, bottom: number])[]>;
/** Without measured boxes the three places of a wall stand side by side. */
const TRIO = [0.06, 0.37, 0.68].map(x => ({ x, y: 0.2, width: 0.26, height: 0.5 }));
const rectOf = ([left, top, right, bottom]: Boxes[SceneId][number]) => ({ x: left / 100, y: top / 100, width: (right - left) / 100, height: (bottom - top) / 100 });
/** Builds an episode's hotspots and their views from one list per wall. */
export function places(prefix: string, walls: Record<SceneId, readonly [id: string, label: string, view: Omit<HotspotView, "title"> & { title?: string }][]>, boxes?: Boxes) {
  const hotspots: Hotspot[] = [], views: Record<string, HotspotView> = {};
  for (const sceneId of Object.keys(walls) as SceneId[]) walls[sceneId].forEach(([name, label, view], index) => {
    const id = `${prefix}_${sceneId}_${name}`;
    const box = boxes?.[sceneId][index];
    hotspots.push({ id, sceneId, label, rect: box ? rectOf(box) : TRIO[index]!, actionId: view.widget?.kind ?? "text" });
    views[id] = { title: label, ...view };
  });
  return { hotspots, views };
}
