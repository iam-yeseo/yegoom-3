// EP.01 — the judging side: answers, prerequisites, rewards and everything a
// player only gets to read after earning it (docs/plan-mystery.md). The Worker
// judges signed-in runs with it. In the browser only the serverless preview's
// client loads it, as a chunk of its own; the signed-in screens never import it.
import { useKey } from "./engine";
import type { EpisodeRules, EpisodeSecrets } from "./types";

export const EP01_RULES: EpisodeRules = {
  episodeId: "ep01",
  contentVersion: "2026-11-30.2",
  startScene: "north",
  hotspots: {
    north_door: { sceneId: "north" },
    north_clock: { sceneId: "north" },
    north_case: { sceneId: "north", grants: { evidence: ["clue_inventory"] } },
    east_note: { sceneId: "east" },
    east_drawer: { sceneId: "east" },
    east_underdesk: { sceneId: "east", grants: { items: ["item_uv_body"] } },
    south_sofa: { sceneId: "south", grants: { evidence: ["clue_wrapping_note"] } },
    south_suspects: { sceneId: "south" },
    south_photo: { sceneId: "south" },
    west_books: { sceneId: "west" },
    west_note: { sceneId: "west" },
    west_safe: { sceneId: "west" },
  },
  itemIds: ["item_uv_body", "item_battery", "item_uv_ready", "item_exit_key", "item_golden_kuji"],
  clueIds: ["clue_inventory", "clue_transfer", "clue_wrapping_note", "clue_surprise", "clue_exit_order"],
  suspectIds: ["suspect_momo", "suspect_bori", "suspect_dudu"],
  statementRequires: { inspected: ["south_suspects"] },
  puzzles: {
    p1: { kind: "code", answer: "0915", requires: { inspected: ["north_clock", "east_note"] },
      grants: { items: ["item_battery"], evidence: ["clue_exit_order"] } },
    p2: { kind: "code", answer: "427", requires: { inspected: ["west_books", "west_note"] },
      grants: { items: ["item_golden_kuji", "item_exit_key"], evidence: ["clue_transfer"] } },
    p3: { kind: "use", requires: {}, grants: { evidence: ["clue_surprise"] } },
    p4: { kind: "deduction", suspectId: "suspect_bori", clueIds: ["clue_inventory", "clue_transfer"],
      requires: { evidence: ["clue_inventory", "clue_transfer"], readStatements: ["suspect_momo", "suspect_bori", "suspect_dudu"] }, grants: {} },
    p5: { kind: "code", answer: "3142",
      requires: { solved: ["p1", "p2", "p4"], readClues: ["clue_exit_order"], usedKeys: [useKey("item_exit_key", { kind: "hotspot", id: "north_door" })] }, grants: {} },
  },
  combines: [{ inputs: ["item_uv_body", "item_battery"], output: "item_uv_ready" }],
  uses: [
    { itemId: "item_exit_key", targets: [{ kind: "hotspot", id: "north_door" }], requires: {}, grants: {} },
    { itemId: "item_uv_ready", targets: [{ kind: "hotspot", id: "south_sofa" }, { kind: "clue", id: "clue_wrapping_note" }],
      requires: { evidence: ["clue_wrapping_note"] }, grants: {}, solves: "p3" },
  ],
  hints: {
    p1: ["북쪽 시계를 살펴보자.", "시 두 자리와 분 두 자리를 이어 쓰자.", "0915"],
    p2: ["서쪽의 책과 메모를 비교하자.", "별·달·하트의 숫자를 순서대로 읽자.", "427"],
    p3: ["책상 아래와 서랍을 살펴보자.", "배터리로 UV를 켜서 포장 메모에 비추자.", "배터리 + UV → 소파 메모"],
    p4: ["재고 카드와 이동표를 함께 보자.", "G-01과 K-17이 같은지 비교하자.", "보리 + 재고 카드 + 이동표"],
    p5: ["서랍에서 얻은 관리 카드를 다시 보자.", "비상키로 문을 열고 북동남서 번호를 입력하자.", "비상키 사용 후 3142"],
  },
  // Finding the hidden record is reading it (it opens as it is found), and the leave notice waits for the note that hides it.
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "clue_surprise", trueNeedsRead: false, traceEvidenceId: "clue_wrapping_note" },
};

/** Handed to the screens only for what a run has earned. */
export const EP01_SECRETS: EpisodeSecrets = {
  clues: {
    clue_inventory: { name: "재고 카드", lines: ["21:00 확인. 상자 G-01의 내용물: 황금 쿠지 1장. 봉인 번호 K-17."] },
    clue_transfer: { name: "이동표", lines: ["21:10. G-01, 봉인 K-17 미개봉 상태로 금고 이동. 담당: 보리."] },
    clue_wrapping_note: { name: "포장 메모", lines: ["포장 준비"], note: "종이 위에 희미한 자국이 남아 있다." },
    clue_surprise: { name: "서프라이즈 준비표", lines: ["보리의 서프라이즈 준비표. 황금 쿠지를 선물 상자에 포장할 것. 모두 오기 전에는 비밀!"] },
    clue_exit_order: { name: "관리 카드",
      lines: ["출입문은 비상키로 패널을 연 뒤, 아래 방향 순서의 관리 번호를 입력하세요. 북 → 동 → 남 → 서. 북 3 / 동 1 / 남 4 / 서 2."] },
  },
  items: {
    item_uv_body: { name: "UV 손전등 (꺼짐)", description: "스위치를 눌러도 켜지지 않는다. 배터리 칸이 비어 있다.", glyph: "uv-off" },
    item_battery: { name: "배터리", description: "서랍에서 나온 건전지. 아직 쓸 만해 보인다.", glyph: "battery" },
    item_uv_ready: { name: "UV 손전등", description: "보랏빛이 켜진다. 눈에 보이지 않던 것을 비춰 볼 수 있다.", glyph: "uv-on" },
    item_exit_key: { name: "비상키", description: "‘출입문 패널’이라는 꼬리표가 달린 작은 열쇠.", glyph: "key" },
    item_golden_kuji: { name: "황금 쿠지", description: "오늘의 주인공. 봉인된 상자 안에 얌전히 들어 있었다.", glyph: "kuji" },
  },
  solvedNotes: {
    p1: "딸깍, 서랍이 열렸다.",
    p2: "묵직한 소리와 함께 금고가 열렸다. “없어진 게 아니라 옮겨진 거였네. 이제 기록을 맞춰 보자.”",
    p3: "보랏빛 아래에서 숨은 글씨가 떠올랐다.",
    p4: "같은 상자 G-01, 같은 봉인 K-17. 빈 상자였다는 말과 기록이 맞지 않는다. 모모: “같은 상자, 같은 봉인. 내용물이 중간에 바뀔 수는 없었겠네.”",
    p5: "삐빅. 잠금이 풀렸다.",
  },
  endings: {
    normal: { title: "일반 탈출", text: "황금 쿠지 회수 완료. 보리의 설명은 아직 조금 수상하다.",
      scene: ["보리: “옮긴 건 나야. 설명은… 조금 나중에 하려고 했어.”"] },
    true: { title: "트루 탈출", text: "황금 쿠지는 도난품이 아니라 서프라이즈 준비물이었다. 문제는 설명을 생략한 담당자.",
      scene: ["보리: “다 같이 열면 좋아할 줄 알았어. 찾느라 더 바빠질 줄은 몰랐고.”", "두두: “서프라이즈 성공. 놀라긴 엄청 놀랐거든.”",
        "세 사람이 포장을 함께 마무리한다. 보리는 상자 위에 새 인계 메모를 붙인다.", "“이 안에는 황금 쿠지. 옮긴 사람: 보리. 설명도 했음.”"] },
  },
  bridge: { title: "행사 봉투",
    lines: ["모모가 행사 봉투를 꺼낸다. 겉면에 여섯 칸짜리 별 표시가 있고, 안에는 오래된 분실물 접수증이 들어 있다.",
      "모모는 행사 자료를 되찾아 달라고 부탁한다.", "모모: “이 표시는 이번 행사에서 만든 게 아닌데?”"],
    quote: "예굼역 / 보관물 W-06 / 최종 확인 23:40." },
};
