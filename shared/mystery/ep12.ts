// EP.12 — the judging side (docs/plan-mystery-season2.md, EP.12). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep12_${name}`;
export const EP12_RULES: EpisodeRules = {
  episodeId: "ep12",
  contentVersion: "2026-12-01.1",
  startScene: "north",
  hotspots: {
    [H("north_poster")]: { sceneId: "north", grants: { evidence: ["ep12_c3"] } },
    [H("north_map")]: { sceneId: "north" },
    [H("north_start")]: { sceneId: "north" },
    [H("east_viewfinder")]: { sceneId: "east" },
    [H("east_sight")]: { sceneId: "east" },
    [H("east_rope")]: { sceneId: "east" },
    [H("south_roof")]: { sceneId: "south" },
    [H("south_poster8")]: { sceneId: "south" },
    [H("south_notes")]: { sceneId: "south" },
    [H("west_mini")]: { sceneId: "west" },
    [H("west_card")]: { sceneId: "west" },
    [H("west_book")]: { sceneId: "west" },
  },
  itemIds: [],
  clueIds: ["ep12_c1", "ep12_c2", "ep12_c3", "ep12_t"],
  suspectIds: ["danchu", "guest", "bakery_owner"],
  claimIds: ["side_bakery", "yard_studio", "yard_bakery", "corner_bakery"],
  statementRequires: { inspected: [H("south_notes")] },
  puzzles: {
    p1: { kind: "choice", answers: { height: "child", place: "yard" },
      requires: { inspected: [H("north_map"), H("east_viewfinder"), H("east_rope")] }, grants: { evidence: ["ep12_c1"] },
      feedback: [{ wrongField: "height", text: "첫 줄 의자에 앉은 사람 높이로 보자." }] },
    p2: { kind: "choice", answers: { direction: "bakery" }, requires: { inspected: [H("north_map"), H("south_poster8")] }, grants: { evidence: ["ep12_c2"] } },
    p3: { kind: "choice", answers: { first: "lay", second: "dim" }, requires: { inspected: [H("west_card")] }, grants: { evidence: ["ep12_t"] },
      feedback: [{ when: { first: "dim", second: "lay" }, text: "불이 먼저 꺼지면 빵집 주인이 토끼가 누운 걸 볼 수 없어." }] },
    p4: { kind: "claim", claimId: "yard_bakery", clueIds: ["ep12_c1", "ep12_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep12_c1", "ep12_c2", "ep12_c3"], readStatements: ["danchu", "guest", "bakery_owner"] }, grants: {},
      feedback: [
        { clueId: "ep12_c3", text: "옛 지도에 지금의 화단이나 새 첫 줄이 찍혀 있을까?" },
        { claimId: "yard_studio", text: "자리는 맞았어. 사진관 쪽으로 돌리면 창 안에 네모 필름 간판이 들어와." },
      ] },
    p5: { kind: "choice", answers: { place: "yard", direction: "bakery", check: "child" }, requires: { solved: ["p1", "p2", "p4"] }, grants: {},
      feedback: [
        { wrongField: "place", text: "그 정차지에서는 앞줄 아이에게 달이 가려져. 지도에서 수레 자리를 다시 골라 보자." },
        { wrongField: "direction", text: "지붕 창 안에 다른 간판이 들어와. 창 방향을 다시 정하자." },
        { wrongField: "check", text: "이번 공연의 기준은 첫 줄에 앉은 아이야. 그 자리에서 마지막 리허설을 보자." },
      ] },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["첫 줄 표시끈에 관객 시점이 적혀 있다.", "낮은 위치에서 세 곳을 비교해 달의 가장자리와 토끼 발을 함께 보자.", "어린이 높이로 세 곳을 보고 골목 건너 작은 마당을 고른다."],
    p2: ["옛 포스터에 있는 달의 홈을 찾아보자.", "지붕 창에 둥근 테두리와 작은 홈이 함께 들어와야 한다.", "회전판을 빵집 쪽에 맞추고 창을 고정한다."],
    p3: ["작은 집 뒤에 놓인 빵집 카드를 뒤집어 보자.", "마지막 배우가 누워야 빵집에 신호가 간다.", "모형 토끼 눕히기 → 모형 불 어둡게 → 기록 읽기."],
    p4: ["올해 관객 눈높이 비교와 창 방향 시험을 다시 열자.", "장소는 시야표, 방향은 회전 시험으로 입증한다.", "작은 마당·빵집 방향 + 어린이 눈높이 시야 비교 + 종이 지붕 회전 시험."],
    p5: ["연출 수첩의 배치를 지도와 지붕 창에 적용하자.", "아이 앞줄에서 마지막 컷을 보고 단추에게 개막 신호를 준다.", "작은 마당 → 빵집 방향 → 어린이 앞줄 확인 → 공연 시작."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep12_t", trueNeedsRead: true },
};

export const EP12_SECRETS: EpisodeSecrets = {
  clues: {
    ep12_c1: { name: "어린이 눈높이 시야 비교", lines: ["빵집 옆 — 가까운 지붕 뒤로 달이 숨음.", "세탁소 모퉁이 — 차양에 달 반쪽이 가려짐.",
      "작은 마당 — 가게 간판의 테두리가 전부 보이고, 앞줄 아래 시야에 토끼의 두 발이 들어옴."],
      note: "지붕 창 회전판을 치운 상태에서, 주변 건물과 수레 틀에 가리는지만 본 결과다." },
    ep12_c2: { name: "종이 지붕 회전 시험", lines: ["작은 마당의 첫 줄에서 회전판을 빵집에 맞추면 창 안에 작은 홈이 있는 둥근 달이 들어온다.", "사진관 쪽은 필름 간판, 세탁소 쪽은 집게 간판."],
      note: "후보 위치를 고정하고 지붕 창 방향만 바꾼 세 컷이다." },
    ep12_c3: { name: "옛날 관람 지도", lines: ["사진관 → 세탁소 → 빵집 앞 옛 자리. 관객이 세 장면을 따라 걸었다.", "지금 빵집 앞 옛 자리에는 금잔화 화단이 생겼다."],
      note: "옛 장소를 입증하지만, 올해의 시야와 창 방향을 정하는 근거로는 부족하다." },
    ep12_t: { name: "빵집과 약속한 마지막 인사", lines: ["“공연이 다 끝나고 빈 마당에서 토끼를 재우면, 빵집도 오늘의 마지막 불을 끄기로 했다.”", "모형 리허설에서 단추와 빵집 주인이 눈인사를 주고받는다. 실제 간판은 공연 내내 켜져 있다."] },
  },
  items: {},
  solvedNotes: {
    p1: "어린이 눈높이로 세 곳을 보았다. 골목 건너 작은 마당에서만 달의 테두리와 토끼의 두 발이 함께 보인다.",
    p2: "회전판을 빵집 쪽에 맞추자 지붕 창 안에 작은 홈이 있는 둥근 달이 들어왔다.",
    p3: "토끼를 작은 집에 눕히고, 빵집 불 모형을 어둡게 했다. 맞은편에서 빵집 주인이 고개를 끄덕인다.",
    p4: "앞줄에서 확인한 자리와 지붕 창이 향할 곳을 둘 다 정했다. 장소는 시야표가, 방향은 회전 시험이 입증한다.",
    p5: "마지막 리허설. 지붕 창에 달이 들어오고 토끼가 두 발로 문턱을 넘는다. 맨 앞 아이: “아, 집에 왔다.” 단추는 들고 있던 설명 대본을 접는다. “그 말이면 됐네.”",
  },
  endings: {
    normal: { title: "오늘 저녁, 골목극장", text: "사진관과 세탁소를 거쳐, 골목 건너 작은 마당에서 올해의 마지막 막이 올랐다.",
      scene: ["단추가 포스터의 세 칸에 ‘사진관 · 세탁소 · 작은 마당’을 그려 오늘의 경로를 게시한다.",
        "사진관에서 가방 멘 토끼, 세탁소 앞에서 파란 천 위를 건너는 토끼, 작은 마당에서 달 아래 귀가하는 토끼.", "세 가게 사람들이 길을 따라와 박수를 친다.",
        "커튼콜에 손님이 사진관 네 컷 사진기를 가져온다. 구석의 반달 바느질 장갑 손이 먼저 브이를 한다.",
        "두두는 양손의 호빵 중 하나를 옆 사람에게 건네고 빈손으로 브이를 보탠다. 이번에는 손님이 셔터를 누르고, 마지막 컷에는 모두의 손이 들어온다."] },
    true: { title: "마지막 불", text: "골목 건너 작은 마당에서 올해의 마지막 막이 올랐다. 그리고 모두가 돌아간 뒤, 약속한 인사가 남았다.",
      scene: ["같은 공연, 같은 기념사진. 출력된 사진 아래 제목은 ‘오늘 저녁, 골목극장’.",
        "사람들이 떠난 빈 마당. 둥근 간판과 종이 지붕이 아직 켜져 있다.", "단추가 종이집에 토끼를 눕히고 손을 거둔다.", "맞은편 빵집 주인이 간판 불을 끈다. 지붕 위의 달이 진다."] },
  },
  bridge: { title: "한 장 더", lines: [
    "기념사진을 한 장씩 나눠 주던 손님이 마지막 한 장을 남긴다.",
    "“이건 잠깐 맡아 주실래요? 딱 맞는 크기의 상자가 집에 있거든요.”",
    "예굼방에 돌아와 사진이 구겨지지 않게 책 사이에 끼우는데, 벌써 문을 두드리는 소리가 난다.",
  ] },
};
