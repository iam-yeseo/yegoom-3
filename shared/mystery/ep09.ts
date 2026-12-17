// EP.09 — the judging side (docs/plan-mystery-season2.md, EP.09). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep09_${name}`;
export const EP09_RULES: EpisodeRules = {
  episodeId: "ep09",
  contentVersion: "2026-12-01.1",
  startScene: "north",
  hotspots: {
    [H("north_envelope")]: { sceneId: "north", grants: { evidence: ["ep09_c3"] } },
    [H("north_tray")]: { sceneId: "north" },
    [H("north_lightbox")]: { sceneId: "north" },
    [H("east_sample")]: { sceneId: "east" },
    [H("east_legend")]: { sceneId: "east" },
    [H("east_decoder")]: { sceneId: "east" },
    [H("south_witness")]: { sceneId: "south" },
    [H("south_pocket")]: { sceneId: "south", grants: { items: ["ep09_item_tracing"] } },
    [H("south_lamp")]: { sceneId: "south" },
    [H("west_postcards")]: { sceneId: "west" },
    [H("west_press")]: { sceneId: "west" },
    [H("west_counter")]: { sceneId: "west" },
  },
  itemIds: ["ep09_item_tracing"],
  clueIds: ["ep09_c1", "ep09_c2", "ep09_c3", "ep09_t"],
  suspectIds: ["stationer", "suspect_bori", "danchu"],
  claimIds: ["friends", "one", "postcards"],
  statementRequires: { inspected: [H("south_witness")] },
  puzzles: {
    p1: { kind: "order", sequence: ["c", "a", "b"], requires: { inspected: [H("north_tray"), H("east_sample")] }, grants: { evidence: ["ep09_c1"] } },
    p2: { kind: "choice", answers: { a: "2", b: "3", c: "1" }, requires: { inspected: [H("north_tray"), H("east_legend")] }, grants: { evidence: ["ep09_c2"] } },
    p3: { kind: "choice", answers: { postcard: "umbrella" }, requires: { items: ["ep09_item_tracing"], inspected: [H("west_postcards")] }, grants: { evidence: ["ep09_t"] } },
    p4: { kind: "claim", claimId: "one", clueIds: ["ep09_c1", "ep09_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep09_c1", "ep09_c2", "ep09_c3"], readStatements: ["stationer", "suspect_bori", "danchu"] }, grants: {},
      feedback: [
        { clueId: "ep09_c3", text: "봉투만으로는 사용 방식을 알 수 없어." },
        { claimId: "friends", text: "세 장의 별이 한 줄로 이어져. 원래 한 장이었던 종이를 세 사람이 나눠 쓸 수 있었을까?" },
      ] },
    p5: { kind: "order", sequence: ["rabbit", "ripple", "lamp"], requires: { solved: ["p1", "p2", "p4"], inspected: [H("west_counter")] }, grants: {},
      feedback: [{ wrongAt: 0, text: "토끼는 먼저 집을 나서야 해. 첫 칸부터 다시 보자." }] },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["세 장 앞뒤와 인쇄 견본을 펼쳐 봐.", "왼쪽 바깥 테두리, 작은 별, 쌍별, 둥근 끝 순서야.", "비침판에 C → A → B."],
    p2: ["동쪽 검표 표와 표 조각의 구멍을 봐.", "세모 1막, 물결 2막, 동그라미 3막이야. 잉크 무늬 말고 뚫린 구멍만 봐.", "A 2막 · B 3막 · C 1막."],
    p3: ["봉투 속주머니와 서쪽 엽서첩을 살펴봐.", "같은 삼각형 구멍 세 개면 선 그림이 이어져.", "종이를 우산 벤치 엽서에 겹치고 기록을 읽어."],
    p4: ["한 원지였다는 사실과 실제 사용 흔적을 각각 찾아봐.", "첫 증거는 이어지는 별, 둘째는 막별 펀치야.", "한 아이의 한 장짜리 3막 관람권 + 이어진 절취선 + 세 막의 검표."],
    p5: ["완성본 안내에서 토끼가 걷는 방향을 읽어.", "출발하고, 개울을 건너고, 집에 돌아와.", "문 밖의 토끼 → 물수제비 → 현관등. 인쇄·접기·건네기."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep09_t", trueNeedsRead: true },
};

export const EP09_SECRETS: EpisodeSecrets = {
  clues: {
    ep09_c1: { name: "이어진 절취선", lines: ["C와 A 사이에는 작은 별 한 개, A와 B 사이에는 나란한 쌍별이 정확히 이어진다. 뒷면 길도 한 줄로 통해 있다."],
      note: "같은 날짜·같은 종류보다 강한, 한 원지였다는 증거." },
    ep09_c2: { name: "세 막의 검표", lines: ["첫 공연, 같은 날짜. C의 세모 구멍은 1막, A의 물결 구멍은 2막, B의 동그라미 구멍은 3막.", "세 자국 모두 종이를 관통해 구멍 아래 받침판이 비친다. 인쇄된 잉크 무늬와는 다르다."] },
    ep09_c3: { name: "한 아이의 봉투", lines: ["“첫 공연 / 어린이 한 명 몫 / 돌려받은 표.”"],
      note: "어느 손님의 물건인지는 알려 주지만, 한 장이었는지·몇 막을 통과했는지는 이것만으로 알 수 없다." },
    ep09_t: { name: "두 사람이 앉은 엽서", lines: ["어린이의 글씨. “아빠는 내 옆에. 토끼가 개울을 건너면 내 무릎 두 번 톡톡. 내가 딴 데 볼까 봐.”", "반투명 종이의 두 사람 선화가 우산 벤치의 좌판 위에서 완성된다."] },
  },
  items: {
    ep09_item_tracing: { name: "반투명 종이", description: "봉투 속주머니에서 나온 반투명 종이. ‘내가 고른 자리’라는 글씨, 두 사람 선화, 삼각형으로 뚫린 바늘구멍 세 개.", glyph: "paper" },
  },
  solvedNotes: {
    p1: "왼쪽 바깥 테두리의 C, 작은 별로 이어지는 A, 쌍별로 이어지는 B. 뒷면의 길도 한 줄로 통했다.",
    p2: "C는 세모(1막), A는 물결(2막), B는 동그라미(3막). 세 구멍 모두 종이를 뚫었다.",
    p3: "바늘구멍 세 개가 우산 벤치의 구멍과 겹쳤다. 엽서를 펼쳐 보았다.",
    p4: "이어지는 별은 태어난 종이를 말해 주고, 구멍 셋은 이 표가 걸어온 차례를 말해 준다. 한 아이가 한 장짜리 표 하나로 세 막을 모두 보았다.",
    p5: "인쇄기에서 견본이 나왔다. 점선 두 곳을 접자 손바닥만 한 표가 됐다.",
  },
  endings: {
    normal: { title: "세 조각의 주인, 한 명", text: "세 장의 종이는 한 아이에게 준 접이식 관람권의 세 칸이었다. 아이는 그 표 한 장으로 세 막을 모두 보았다.",
      scene: ["단추가 견본을 한 칸씩 펼치자 책상 위로 토끼의 길이 생긴다.", "단추: “이거면 첫 막에 들어온 아이가 마지막 막까지 자기 표를 가지고 있겠네.”", "세 조각의 주인, 한 명 / 관람한 막, 세 막."] },
    true: { title: "같이 온 사람 칸", text: "세 장의 종이는 한 아이에게 준 접이식 관람권의 세 칸이었다. 그리고 그 아이 옆자리에는 아빠가 있었다.",
      scene: ["두 사람이 앉은 옛 엽서를 책상 위에 나란히 놓는다.", "단추가 새 표 뒷면에 재단선을 피해 연필 칸 하나를 그린다. “같이 온 사람이 누구였는지도 그려 넣게.”",
        "손님은 두두 옆에 호빵을 하나 그린다. 두두가 종이의 모서리를 눌러 준다. “세 칸이면 호빵도 세 개 그릴 수 있겠는데.”"] },
  },
  bridge: { title: "둘째 칸의 개울",
    lines: ["새 표를 본 세탁소 주인이 둘째 칸의 물수제비를 손가락으로 짚는다. “그 개울은 원래 내 손에 잡히던 건데.”",
      "옆의 딸이 되묻는다. “엄마, 그날 가게 문도 안 닫았잖아?”", "다음 의뢰는 세탁소로 향한다."] },
};
