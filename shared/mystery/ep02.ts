// EP.02 — the judging side (docs/plan-mystery-season1.md §5). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep02_${name}`;
export const EP02_RULES: EpisodeRules = {
  episodeId: "ep02",
  contentVersion: "2026-11-30.1",
  startScene: "north",
  hotspots: {
    [H("north_door")]: { sceneId: "north" },
    [H("north_display")]: { sceneId: "north" },
    [H("north_route")]: { sceneId: "north" },
    [H("east_clock")]: { sceneId: "east" },
    [H("east_service")]: { sceneId: "east" },
    [H("east_terminal")]: { sceneId: "east" },
    [H("south_seat")]: { sceneId: "south" },
    [H("south_statements")]: { sceneId: "south" },
    [H("south_envelope")]: { sceneId: "south", grants: { items: ["ep02_item_envelope_a"] } },
    [H("west_locker")]: { sceneId: "west" },
    [H("west_tag")]: { sceneId: "west" },
    [H("west_notice")]: { sceneId: "west" },
  },
  itemIds: ["ep02_item_envelope_a", "ep02_item_envelope_b"],
  clueIds: ["ep02_c1", "ep02_c2", "ep02_c3", "ep02_card", "ep02_t"],
  suspectIds: ["naru", "suspect_bori", "suspect_momo"],
  statementRequires: { inspected: [H("south_statements")] },
  puzzles: {
    p1: { kind: "code", answer: "2340", requires: { inspected: [H("east_clock"), H("east_service")] }, grants: { evidence: ["ep02_c1"] },
      feedback: [{ code: "2336", text: "여기는 역 기준 시각을 쓰는 칸이야." }] },
    p2: { kind: "choice", answers: { zone: "B", slot: "4" }, requires: { inspected: [H("north_route"), H("west_tag"), H("west_notice")] },
      grants: { items: ["ep02_item_envelope_b"], evidence: ["ep02_c2", "ep02_c3", "ep02_card"] } },
    p3: { kind: "use", requires: {}, grants: {} },
    p4: { kind: "deduction", suspectId: "naru", clueIds: ["ep02_c1", "ep02_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep02_c1", "ep02_c2"], inspected: [H("east_service")], readStatements: ["naru", "suspect_bori", "suspect_momo"] }, grants: {},
      feedback: [{ suspectId: "suspect_bori", text: "보리가 맡긴 건 B-02야. W-06과는 다른 물품이지." }] },
    p5: { kind: "code", answer: "2340", requires: { solved: ["p1", "p2", "p4"], readClues: ["ep02_card"] }, grants: {},
      feedback: [{ code: "2336", text: "여기는 역 기준 시각을 쓰는 칸이야." }] },
  },
  combines: [{ inputs: ["ep02_item_envelope_a", "ep02_item_envelope_b"], grants: { evidence: ["ep02_t"] }, solves: "p3" }],
  uses: [],
  hints: {
    p1: ["동쪽 시계와 점검표를 보자.", "객실 시계에 4분을 더하자.", "23:36+4분, 2340"],
    p2: ["접수 역과 노선 카드의 보관칸을 비교하자.", "접수 역은 예굼, 예굼의 칸은 B-4다.", "문자 B, 숫자 4"],
    p3: ["남쪽 봉투와 보관함 안을 살펴보자.", "두 봉투 조각을 가방에서 조합하자.", "조각 A+조각 B → 편지 읽기"],
    p4: ["시간보다 먼저 물품 번호와 봉인을 맞춰 보자.", "두 기록 모두 W-06, S-09다.", "나루 + C1 발견 기록 + C2 보호 보관표"],
    p5: ["관리 카드의 기준을 확인하자.", "객실 시각이 아닌 보정한 시각이다.", "2340"],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep02_t", trueNeedsRead: true },
};

export const EP02_SECRETS: EpisodeSecrets = {
  clues: {
    ep02_c1: { name: "발견 기록", lines: ["객실 시각 23:36 / 좌석 2 / 물품 W-06 / 봉인 S-09 미개봉 / 발견 처리."] },
    ep02_c2: { name: "보호 보관표", lines: ["역 기준 23:40 / W-06 / 봉인 S-09 미개봉 / 승무원 보관함 B-4 / 인계 담당 나루."] },
    ep02_c3: { name: "수령 안내", lines: ["물품 원본 안내는 새벽 편의점 보관소로. 보관번호 0300. 발신: 산타 작업실."] },
    ep02_card: { name: "관리 카드", lines: ["인계 완료 번호는 역 기준 발견 시각 네 자리. 시·분 순으로 입력."] },
    ep02_t: { name: "늦은 손님에게", lines: ["막차로 와도 늦은 손님은 아니야. 네 자리는 남겨 둘게. — 환영 프로젝트, 404호."] },
  },
  items: {
    ep02_item_envelope_a: { name: "봉투 조각 A", description: "좌석 틈에 끼어 있던 찢긴 봉투의 반쪽. 글씨가 중간에서 끊겨 있다.", glyph: "paper" },
    ep02_item_envelope_b: { name: "봉투 조각 B", description: "보관함 안에 있던 찢긴 봉투의 나머지 반쪽.", glyph: "paper" },
  },
  solvedNotes: {
    p1: "단말이 보정한 시각을 받아들였다. “네 분 동안 사라진 게 아니라, 시계가 네 분 달랐던 거네.”",
    p2: "보관함 B-4가 열렸다. 안에는 소포 W-06과 서류가 들어 있다.",
    p3: "두 조각을 이어 붙이자 찢긴 편지가 한 장으로 돌아왔다.",
    p4: "두 기록 모두 W-06, 봉인 S-09 미개봉. 좌석에서 사라진 순간과 보관함에 들어간 순간은 같은 사건이다. 나루: “맞아. 내가 옮겼어. 분실물이 또 분실되면 역무원도 좀 민망하니까.”",
    p5: "인계 완료. 나루가 바깥에서 문을 열어 준다.",
  },
  endings: {
    normal: { title: "인계 완료", text: "W-06 회수 완료. 마지막 이동은 나루의 보호 보관이었다.",
      scene: ["보호 보관된 소포를 인계받고 객실 밖으로 나온다."] },
    true: { title: "남겨 둔 자리", text: "W-06 회수 완료. 소포는 늦게 도착한 첫 방문자를 위한 물건이었다.",
      scene: ["마지막 빈 좌석에 따뜻한 빛이 잠깐 남는다.", "나루: “마지막 손님을 기다렸던 물건이네.”", "{player}: “기다린 게 아니라 자리를 남겨 둔 거겠지.”"] },
  },
  bridge: { title: "수령 안내",
    lines: ["수령 안내에는 새벽 03:00에 편의점에서 찾아가라고 적혀 있다.", "행선 카드의 ‘404’ 옆에는 작은 글씨로 ‘기록실’이라고 쓰여 있다.", "받는 사람 이름은 어디에도 적혀 있지 않았다."],
    quote: "물품 원본 안내는 새벽 편의점 보관소로. 보관번호 0300. 발신: 산타 작업실." },
};
