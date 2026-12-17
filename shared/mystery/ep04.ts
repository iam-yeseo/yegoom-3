// EP.04 — the judging side (docs/plan-mystery-season1.md §7). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep04_${name}`;
export const EP04_RULES: EpisodeRules = {
  episodeId: "ep04",
  contentVersion: "2026-11-30.1",
  startScene: "north",
  hotspots: {
    [H("north_exit")]: { sceneId: "north" },
    [H("north_board")]: { sceneId: "north" },
    [H("north_boxes")]: { sceneId: "north" },
    [H("east_printer")]: { sceneId: "east" },
    [H("east_order")]: { sceneId: "east", grants: { evidence: ["ep04_c1"] } },
    [H("east_tools")]: { sceneId: "east" },
    [H("south_statements")]: { sceneId: "south" },
    [H("south_prototype")]: { sceneId: "south" },
    [H("south_pattern")]: { sceneId: "south", grants: { items: ["ep04_item_frame", "ep04_item_back"] } },
    [H("west_symbols")]: { sceneId: "west" },
    [H("west_archive")]: { sceneId: "west", grants: { evidence: ["ep04_c3"] } },
    [H("west_pass")]: { sceneId: "west" },
  },
  itemIds: ["ep04_item_key", "ep04_item_frame", "ep04_item_back"],
  clueIds: ["ep04_c1", "ep04_c2", "ep04_move", "ep04_c3", "ep04_card", "ep04_t"],
  suspectIds: ["santa", "tori", "suspect_bori"],
  statementRequires: { inspected: [H("south_statements")] },
  puzzles: {
    p1: { kind: "choice", answers: { star: "room", moon: "station", heart: "store" }, requires: { inspected: [H("north_board")] },
      grants: { evidence: ["ep04_card"] } },
    p2: { kind: "code", answer: "613", requires: { inspected: [H("west_symbols"), H("east_tools")] }, grants: { items: ["ep04_item_key"] } },
    p3: { kind: "use", requires: {}, grants: {} },
    p4: { kind: "deduction", suspectId: "tori", clueIds: ["ep04_c1", "ep04_c2"], reasonId: "hub",
      requires: { solved: ["p1", "p2"], readClues: ["ep04_c1", "ep04_c2"], readStatements: ["santa", "tori", "suspect_bori"] }, grants: {},
      feedback: [{ suspectId: "suspect_bori", text: "보리는 라벨에 적힌 칸으로 옮겼을 뿐이야. 옮긴 일과 라벨을 출력한 일은 다른 작업이지. 지난 사건은 이번 근거가 아니야." }] },
    p5: { kind: "code", answer: "0613", requires: { solved: ["p1", "p2", "p4"], readClues: ["ep04_card", "ep04_c3"] }, grants: {} },
  },
  combines: [{ inputs: ["ep04_item_frame", "ep04_item_back"], grants: { evidence: ["ep04_t"] }, solves: "p3" }],
  uses: [{ itemId: "ep04_item_key", targets: [{ kind: "hotspot", id: H("east_printer") }], requires: {}, grants: { evidence: ["ep04_c2", "ep04_move"] } }],
  hints: {
    p1: ["북쪽 최종 수령지 표를 읽자.", "배송 거점이 아니라 최종 받는 장소를 고르자.", "별→예굼방, 달→예굼역, 하트→새벽 편의점"],
    p2: ["기호 표와 공구함 옆 순서를 비교하자.", "고리·종·양말의 숫자를 이어 쓰자.", "613, 점검키를 프린터에 사용"],
    p3: ["이름표의 빈 틀과 메모 뒷장을 살펴보자.", "두 장을 겹치면 가려지지 않은 부분을 읽을 수 있다.", "이름표 틀+메모 뒷장 → 메모 읽기"],
    p4: ["지시서의 올바른 열과 실제 출력한 열을 비교하자.", "L-06 출력 담당과 선택한 주소 열을 확인하자.", "토리+C1+C2 / 중간 배송 거점 열"],
    p5: ["정정 완료 뒤 생긴 출고 카드를 확인하자.", "앞자리 0도 포함하는 네 자리다.", "0613"],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep04_t", trueNeedsRead: true },
};

export const EP04_SECRETS: EpisodeSecrets = {
  clues: {
    ep04_c1: { name: "포장 지시서", lines: ["묶음 L-06 / 최종 수령지 열을 라벨에 사용 / 중간 배송 거점 열은 운송 기사 참고용 / 여섯 상자 봉인 F-01~F-06 유지."] },
    ep04_c2: { name: "출력 기록", lines: ["13:20 / 묶음 L-06 / 출력 담당 토리 / 선택한 주소 열: 중간 배송 거점 / 출력 수 6 / 재출력 0."] },
    ep04_move: { name: "보조 이동표", lines: ["13:25 / 보리 / 출력 라벨에 적힌 칸으로 L-06 여섯 상자 이동 / 봉인 F-01~F-06 미개봉."] },
    ep04_c3: { name: "기획서 사본", lines: ["처음 온 사람을 위한 여섯 가지 환영 / 최초 기획 하루 / 원본·수정 이력은 404호 기록실 / 쿠지·길안내·수프 쿠폰·이름표·기록 노트·다음 초대장."] },
    ep04_card: { name: "출고 확인 카드", lines: ["정정 묶음 L-06 / 출고 확인 0613. 원인을 정리한 뒤 출입 패널에 입력.", "나머지 세 상자도 같은 표에 따라 함께 정정됩니다."] },
    ep04_t: { name: "시제품 메모", lines: ["이름표는 미리 채우지 말 것. 자기 이름을 말할 작은 시간을 남길 것. 내가 처음 왔을 때도 누가 물어봐 줬다면 좋았을 테니까. — 하루."] },
  },
  items: {
    ep04_item_key: { name: "출력 점검키", description: "공구함에서 나온 작은 열쇠. 출력 장치의 기록 덮개를 여는 데 쓴다.", glyph: "key" },
    ep04_item_frame: { name: "이름표 틀", description: "가운데가 창처럼 뚫린 이름표 틀. 무언가를 겹쳐 보라는 듯하다.", glyph: "tag" },
    ep04_item_back: { name: "메모 뒷장", description: "글씨가 빼곡해서 그냥은 읽기 어려운 메모의 뒷장.", glyph: "paper" },
  },
  solvedNotes: {
    p1: "세 상자가 최종 수령지 표와 맞았다. 나머지 세 상자도 같은 기준으로 함께 정정된다.",
    p2: "공구함이 열렸다. 안에 출력 점검키가 있다.",
    p3: "틀을 뒷장 위에 겹치자, 창 안에 들어온 글씨만 또렷하게 읽힌다.",
    p4: "지시서는 최종 수령지 열을 쓰라고 했고, 출력 기록에는 중간 배송 거점 열이 찍혀 있다. 내용물과 봉인은 그대로였다. 토리: “주소는 다 같은 주소인 줄 알았어. 어디를 거치는지랑 누가 받는지는 다른 거구나.”",
    p5: "정정 출고 승인. 404호 기록실 안내가 함께 출력됐다.",
  },
  endings: {
    normal: { title: "정정 출고", text: "내용물은 그대로였다. 잘못 선택한 주소 열이 모든 선물을 엇갈리게 했다.",
      scene: ["라벨 오류를 바로잡고 여섯 물품의 원래 목적을 확인한다.", "산타는 틀린 라벨도 버리지 않고 정정표와 함께 묶어 둔다."] },
    true: { title: "빈 이름표", text: "내용물은 그대로였다. 그리고 이름표는 처음부터 비워 두기로 한 것이었다.",
      scene: ["보리가 빈 이름표를 건넨다.", "보리: “미리 안 썼어. 네가 적는 게 맞는 것 같아서.”", "이름표에 ‘{player}’라고 적는다."] },
  },
  bridge: { title: "기획서 사본",
    lines: ["기획서 사본에서 ‘하루’라는 이름을 처음으로 확인한다.", "산타는 404호를 ‘비어 있는 방’이라고 알고 있다.", "모모의 메시지: “그런데 새 행사 명부에는 하루라는 이름이 없어.”"],
    quote: "처음 온 사람을 위한 여섯 가지 환영 / 최초 기획 하루 / 원본·수정 이력은 404호 기록실." },
};
