// EP.05 — the judging side (docs/plan-mystery-season1.md §8). Spoilers.
import { useKey } from "./engine";
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep05_${name}`;
export const EP05_RULES: EpisodeRules = {
  episodeId: "ep05",
  contentVersion: "2026-11-30.1",
  startScene: "north",
  hotspots: {
    [H("north_door")]: { sceneId: "north" },
    [H("north_sign")]: { sceneId: "north" },
    [H("north_timeline")]: { sceneId: "north" },
    [H("east_register")]: { sceneId: "east", grants: { evidence: ["ep05_c1"] } },
    [H("east_request")]: { sceneId: "east" },
    [H("east_drawer")]: { sceneId: "east" },
    [H("south_photo")]: { sceneId: "south" },
    [H("south_statements")]: { sceneId: "south" },
    [H("south_chair")]: { sceneId: "south", grants: { evidence: ["ep05_letter"] } },
    [H("west_boxes")]: { sceneId: "west" },
    [H("west_transfer")]: { sceneId: "west" },
    [H("west_player")]: { sceneId: "west", grants: { items: ["ep05_item_opener"] } },
  },
  itemIds: ["ep05_item_opener", "ep05_item_tape", "ep05_item_envelope", "ep05_item_sealed"],
  clueIds: ["ep05_c1", "ep05_c2", "ep05_c3", "ep05_guide", "ep05_letter", "ep05_t"],
  suspectIds: ["yeoul", "gaon", "suspect_momo"],
  statementRequires: { inspected: [H("south_statements")] },
  puzzles: {
    p1: { kind: "order", sequence: ["request", "mask", "transfer"], requires: { inspected: [H("east_request"), H("south_photo"), H("west_transfer")] },
      grants: { items: ["ep05_item_tape"], evidence: ["ep05_guide"] } },
    p2: { kind: "choice", answers: { box: "b", bundle: "404" }, requires: { solved: ["p1"], readClues: ["ep05_guide"] },
      grants: { items: ["ep05_item_envelope"], evidence: ["ep05_c2", "ep05_c3"] } },
    p3: { kind: "use", requires: {}, grants: { evidence: ["ep05_t"] } },
    p4: { kind: "deduction", suspectId: "gaon", clueIds: ["ep05_c1", "ep05_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep05_c1", "ep05_c2", "ep05_c3"], inspected: [H("east_request")], readStatements: ["yeoul", "gaon", "suspect_momo"] }, grants: {},
      feedback: [{ suspectId: "yeoul", text: "연락처를 가린 기록과 자료 전체를 제외한 기록은 다른 작업이야." },
        { suspectId: "suspect_momo", text: "모모는 새 명부를 받아 본 사람이야. 명부를 만든 기록에는 다른 이름이 있어." }] },
    p5: { kind: "code", answer: "4406",
      requires: { solved: ["p1", "p2", "p4"], readClues: ["ep05_c3", "ep05_guide"], usedKeys: [useKey("ep05_item_sealed", { kind: "hotspot", id: H("north_door") })] }, grants: {} },
  },
  combines: [{ inputs: ["ep05_item_envelope", "ep05_item_tape"], output: "ep05_item_sealed" }],
  uses: [
    // The letter can be opened where it lies or from the notebook; neither needs any other puzzle.
    { itemId: "ep05_item_opener", targets: [{ kind: "hotspot", id: H("south_chair") }, { kind: "clue", id: "ep05_letter" }], requires: { evidence: ["ep05_letter"] }, grants: {}, solves: "p3" },
    { itemId: "ep05_item_sealed", targets: [{ kind: "hotspot", id: H("north_door") }], requires: {}, grants: {} },
  ],
  hints: {
    p1: ["세 문서의 날짜를 보자.", "비공개 요청 뒤에 마스킹, 그다음 이관이 있었다.", "요청 11/3 → 마스킹 11/4 → 이관 11/5"],
    p2: ["원본을 버리는 상자와 보존하는 상자는 다르다.", "B는 원본 보존, 찾는 묶음은 방 번호와 같다.", "B → 404"],
    p3: ["빈 의자와 메시지 보관 안내 주변을 살펴보자.", "편지와 개봉 도구를 함께 사용하자.", "개봉 도구를 의자 아래 편지에 사용, 편지 읽기"],
    p4: ["빠진 결과와 빠뜨린 작업을 연결하자.", "R-2 발행 명세와 같은 R-2 이관 기록을 비교하자.", "가온+C1+C2"],
    p5: ["반출 지침대로 원본을 봉인하자.", "봉투+테이프를 조합하고 출입문에 사용하자.", "봉인된 반출 봉투 사용 후 4406"],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep05_t", trueNeedsRead: true },
};

export const EP05_SECRETS: EpisodeSecrets = {
  clues: {
    ep05_c1: { name: "발행 명세", lines: ["신규 명부 R-2 / 생성 입력 묶음: 101·202·303 / 제외 묶음: 404 / 환영 프로젝트 행: 없음."] },
    ep05_c2: { name: "이관 상세 기록", lines: ["11월 5일 / 신규 명부 R-2 / 담당 가온 / 필터 ‘폐쇄 공간 자료 제외’ 적용 / 제외 404 / 원본 대조: 미실시."] },
    ep05_c3: { name: "404 원본 표지", lines: ["보관 묶음 404 / 최초 기획 하루 / 프로젝트 상태: 계속 / 공간 폐쇄와 별개로 행사 자료 유지 / 물품 여섯 묶음의 협력처 인계표 첨부."] },
    ep05_guide: { name: "반출 지침", lines: ["보존본 상자 B에서 404 원본을 읽고 반출 확인번호 4406을 사용. 문서 원본은 반출 봉투에 넣고 봉인 테이프로 마감."] },
    ep05_letter: { name: "닫힌 편지", lines: ["의자 아래에 있던 편지. 봉투가 단단히 붙어 있어 손으로는 열 수 없다."], note: "겉에는 아무것도 적혀 있지 않다." },
    ep05_t: { name: "하루의 편지",
      lines: ["나는 다른 동네로 이사 가. 여기서의 이름까지 지우려는 건 아니야.", "처음 왔던 날, 다들 친해 보여서 문 앞에서 돌아갔어. 다음 사람에게는 누가 먼저 자리를 내주면 좋겠어.",
        "내 의자는 비워 둬. 돌아오지 못해서가 아니라, 누군가 새로 앉을 수 있게."] },
  },
  items: {
    ep05_item_opener: { name: "편지 개봉 도구", description: "메시지 보관 안내 옆에 놓여 있던 작은 종이칼.", glyph: "tool" },
    ep05_item_tape: { name: "봉인 테이프", description: "‘반출 확인’이라고 찍힌 봉인용 테이프.", glyph: "tape" },
    ep05_item_envelope: { name: "반출 봉투", description: "404 원본 문서를 넣은 봉투. 아직 봉인하지 않았다.", glyph: "envelope" },
    ep05_item_sealed: { name: "봉인된 반출 봉투", description: "원본을 넣고 봉인 테이프로 마감한 반출 봉투.", glyph: "envelope-sealed" },
  },
  solvedNotes: {
    p1: "요청, 마스킹, 이관. 순서가 맞자 원본 서랍의 잠금이 풀렸다.",
    p2: "보존본 상자 B에서 묶음 404를 찾았다. 여울: “가린 곳을 봐. 연락처 한 줄이야. 사람 한 명을 가린 게 아니야.”",
    p3: "종이칼이 봉투 가장자리를 따라 조용히 지나간다. 편지가 열렸다.",
    p4: "새 명부 R-2는 404 묶음을 제외하고 만들어졌고, 그 이관을 맡은 사람의 기록이 남아 있다. 연락처를 가린 일과 자료를 통째로 뺀 일은 다른 작업이다. 가온: “끝난 자료인 줄 알았어. 확인은… 안 했어. 그건 내 잘못이야.”",
    p5: "반출 승인. 원본 기록을 들고 기록실을 나선다.",
  },
  endings: {
    normal: { title: "원본 확보", text: "하루의 기록은 남아 있었다. 공간 폐쇄를 자료 종료로 잘못 판단한 이관이 이름을 누락시켰다.",
      scene: ["원본을 확보해 자료가 빠진 원인을 설명한다."] },
    true: { title: "문 쪽을 향한 의자", text: "하루의 기록은 남아 있었다. 비워 둔 자리는 버려진 자리가 아니었다.",
      scene: ["빈 의자를 창가에서 문 쪽으로 살짝 돌려 둔다.", "{player}: “비워 둔 자리와 버려진 자리는 다르구나.”", "여울: “누가 앉아도 되는 쪽으로 두자.”",
        "“내 의자는 비워 둬. 돌아오지 못해서가 아니라, 누군가 새로 앉을 수 있게.”"] },
  },
  bridge: { title: "전광판 미리보기",
    lines: ["모모의 휴대전화에 행사 전광판 미리보기가 도착한다.", "모모: “내일 아홉 시에 이대로 공개된대. 원본부터 가져가자.”"],
    quote: "환영 프로젝트 잔여 물품 0 / 지원 기록 0 / 종료 예정" },
};
