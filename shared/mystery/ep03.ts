// EP.03 — the judging side (docs/plan-mystery-season1.md §6). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep03_${name}`;
export const EP03_RULES: EpisodeRules = {
  episodeId: "ep03",
  contentVersion: "2026-11-30.1",
  startScene: "north",
  hotspots: {
    [H("north_door")]: { sceneId: "north" },
    [H("north_parcel")]: { sceneId: "north", grants: { items: ["ep03_item_label_a"], evidence: ["ep03_c1"] } },
    [H("north_hours")]: { sceneId: "north" },
    [H("east_receipt")]: { sceneId: "east" },
    [H("east_shelf")]: { sceneId: "east" },
    [H("east_drawer")]: { sceneId: "east" },
    [H("south_table")]: { sceneId: "south" },
    [H("south_statements")]: { sceneId: "south" },
    [H("south_coupon")]: { sceneId: "south", grants: { items: ["ep03_item_coupon"] } },
    [H("west_storage")]: { sceneId: "west" },
    [H("west_label")]: { sceneId: "west" },
    [H("west_terminal")]: { sceneId: "west" },
  },
  itemIds: ["ep03_item_label_a", "ep03_item_label_b", "ep03_item_coupon"],
  clueIds: ["ep03_c1", "ep03_c2", "ep03_c3", "ep03_guide", "ep03_card", "ep03_t"],
  suspectIds: ["sora", "suspect_dudu", "naru"],
  statementRequires: { inspected: [H("south_statements")] },
  puzzles: {
    p1: { kind: "code", answer: "5281", requires: { inspected: [H("east_receipt"), H("east_shelf")] },
      grants: { items: ["ep03_item_label_b"], evidence: ["ep03_guide"] } },
    // Both halves of the label have to be in hand: the answer is only readable from the two together.
    p2: { kind: "choice", answers: { recipient: "first", category: "welcome" }, requires: { items: ["ep03_item_label_a", "ep03_item_label_b"] },
      grants: { evidence: ["ep03_c2", "ep03_c3", "ep03_card"] } },
    p3: { kind: "use", requires: {}, grants: { evidence: ["ep03_t"] } },
    p4: { kind: "deduction", suspectId: "sora", clueIds: ["ep03_c1", "ep03_c2"], reasonId: "hold",
      requires: { solved: ["p1", "p2"], readClues: ["ep03_c1", "ep03_c2"], readStatements: ["sora", "suspect_dudu", "naru"] }, grants: {},
      feedback: [{ suspectId: "suspect_dudu", text: "두두가 받아 간 건 D-11 간식 꾸러미야. S-03과는 다른 물품이지." },
        { suspectId: "naru", text: "나루가 전달한 건 W-06 안의 안내야. 이 가게의 S-03과는 다른 물품이지." }] },
    p5: { kind: "code", answer: "2604", requires: { solved: ["p1", "p2", "p4"], readClues: ["ep03_card"] }, grants: {} },
  },
  combines: [],
  uses: [{ itemId: "ep03_item_coupon", targets: [{ kind: "hotspot", id: H("west_terminal") }], requires: { solved: ["p2"] }, grants: {}, solves: "p3" }],
  hints: {
    p1: ["영수증과 진열대 숫자를 비교하자.", "가격이 아니라 품목 관리 숫자다.", "우유5·샌드위치2·수프8·생수1 → 5281"],
    p2: ["택배함과 직원 서랍의 라벨을 모으자.", "‘처음’과 ‘온 사람’을 연결하고 분류를 읽자.", "수령인 ‘처음 온 사람’, 분류 ‘환영’"],
    p3: ["남쪽 쿠폰에 번호가 남아 있다.", "직원 보관함을 확인한 뒤 조회 단말에 쿠폰을 써 보자.", "K-12 쿠폰 사용 → 선결제 기록 읽기"],
    p4: ["메시지의 ‘받았다’보다 소포 번호를 보자.", "S-03·P-12가 이어지는 두 기록이 필요하다.", "소라+C1+C2 / 수취인 확인을 위한 임시 보관"],
    p5: ["현장 수령 인계 카드를 열어 보자.", "이 번호는 직접 읽는 확인용 번호다.", "2604"],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep03_t", trueNeedsRead: true },
};

export const EP03_SECRETS: EpisodeSecrets = {
  clues: {
    ep03_c1: { name: "보관대장", lines: ["02:40 / S-03 / 봉인 P-12 / 출입구 택배함 입고 / 상태: 수취인 확인 대기."] },
    ep03_c2: { name: "이동 서명표", lines: ["02:55 / S-03 / 봉인 P-12 미개봉 / 출입구 택배함 → 직원 보관함 / 처리 소라 / 사유: 수취인 확인."] },
    ep03_c3: { name: "작업실 반송표", lines: ["환영 상자 분류표를 산타 작업실에서 재확인해 주세요. 물품 묶음: 별 여섯 칸."] },
    ep03_guide: { name: "분류 안내", lines: ["훼손된 라벨은 서쪽 복원판에 조각을 모두 올린 뒤, 받는 사람과 보관 분류를 확인합니다."] },
    ep03_card: { name: "인계 카드", lines: ["현장 수령 확인 번호 2604. 안내를 받은 뒤 북쪽 패널에 입력."] },
    ep03_t: { name: "선결제 기록",
      lines: ["쿠폰 K-12 / 결제자 두두 / 사용 대상: 처음 온 손님 한 명 / 따뜻한 간식 1개 / 메모: 배고픈 채로 자기소개하면 이름보다 꼬르륵 소리가 먼저 나니까."] },
  },
  items: {
    ep03_item_label_a: { name: "라벨 조각 A", description: "“발신: 산타 작업실 / 받는 사람: 처음 … / 물품 S-03.”", glyph: "paper" },
    ep03_item_label_b: { name: "라벨 조각 B", description: "“… 온 사람 / 협력점 전달용 / 배송이 아니라 현장 수령 / 보관 분류: 환영.”", glyph: "paper" },
    ep03_item_coupon: { name: "쿠폰 반쪽 K-12", description: "선결제 보관함에 꽂혀 있던 쿠폰의 반쪽. 번호 K-12가 남아 있다.", glyph: "ticket" },
  },
  solvedNotes: {
    p1: "서랍이 열렸다. 안에는 접힌 라벨 조각과 안내 한 장이 있다.",
    p2: "“‘처음 온 사람’이 이름이 아니라 조건이었구나.” 소라: “현장 수령용이었구나. 이제 직원 보관함을 확인해도 돼.”",
    p3: "단말이 쿠폰 번호 K-12와 일치하는 기록을 찾아냈다.",
    p4: "S-03, 봉인 P-12 미개봉. 택배함에 들어온 소포를 소라가 직원 보관함으로 옮겼고, 사유는 수취인 확인이다. 소라: “확인 전에는 누구에게도 주면 안 된다고 생각했어. 다음엔 이유도 앞에 붙여 둘게.”",
    p5: "현장 수령 확인 완료. 소라가 문을 열어 준다.",
  },
  endings: {
    normal: { title: "현장 수령", text: "S-03은 분실되지 않았다. 이름 없는 수취인은 처음 온 방문자였다.",
      scene: ["소포를 정식으로 인계받고, 작업실로 보낼 분류 확인서를 챙긴다."] },
    true: { title: "비워 둔 의자", text: "S-03은 분실되지 않았다. 이름 없는 수취인도, 그 사람의 간식값을 미리 낸 사람도 있었다.",
      scene: ["두두에게서 메시지가 온다.", "두두: “아, 그 영수증까지 찾았어? 영웅 취급은 말고. 다음엔 네가 수프 저어 줘.”",
        "수프 옆의 빈 의자를 본다. 아까는 빈 자리였지만, 이제는 누군가를 위해 비워 둔 자리로 보인다."] },
  },
  bridge: { title: "작업실 반송표",
    lines: ["반송표의 별 여섯 칸 가운데 세 칸에는 지금까지 본 것과 같은 도장이 찍혀 있다.", "소라: “작업실에는 같은 표시가 붙은 상자가 아직 다섯 개 더 있대.”", "날이 밝는다."],
    quote: "환영 상자 분류표를 산타 작업실에서 재확인해 주세요. 물품 묶음: 별 여섯 칸." },
};
