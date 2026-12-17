import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => "ep17_" + name;
const witnesses = ["yeoul", "guest", "danchu"];
export const EP17_RULES: EpisodeRules = {
  episodeId: "ep17", contentVersion: "2026-12-14.1", startScene: "north",
  hotspots: {
    [H("north_sheet")]: { sceneId: "north" },
    [H("north_deck")]: { sceneId: "north" },
    [H("north_phone")]: { sceneId: "north" },
    [H("east_phones")]: { sceneId: "east" },
    [H("east_desk")]: { sceneId: "east" },
    [H("east_mic")]: { sceneId: "east" },
    [H("south_photo")]: { sceneId: "south", grants: { evidence: ["ep17_c3"] } },
    [H("south_notes")]: { sceneId: "south" },
    [H("south_case")]: { sceneId: "south" },
    [H("west_drawers")]: { sceneId: "west", grants: { items: ["ep17_case"] } },
    [H("west_ribbon")]: { sceneId: "west", grants: { items: ["ep17_ribbon"] } },
    [H("west_lamp")]: { sceneId: "west" },
  },
  itemIds: ["ep17_case", "ep17_ribbon"],
  clueIds: ["ep17_c1", "ep17_c2", "ep17_c3", "ep17_t"],
  suspectIds: witnesses,
  claimIds: ["disc", "air", "off", "studio"],
  statementRequires: { inspected: [H("south_notes")] },
  puzzles: {
    p1: { kind: "order", sequence: ["first", "loop", "wind", "back", "end"],
      requires: { inspected: [H("north_phone"), H("south_case")] }, grants: { evidence: ["ep17_c1"] },
      feedback: [
        { wrongAt: 0, text: "정각 신호가 먼저야. 신호 직후에 빗물 소리가 이어져." },
        { wrongAt: 4, text: "인사로 끝나야 1분 뒤에 들은 한마디와 이어져." },
        { wrongAt: 1, text: "바람 쪽으로 바로 가면 몇 초가 될까? 기사가 남긴 전화부터 다시 들어 보자." },
      ] },
    p2: { kind: "choice", answers: { output: "c", location: "eaves", sneeze: "b" },
      requires: { inspected: [H("east_phones"), H("east_mic")] }, grants: { evidence: ["ep17_c2"] },
      feedback: [
        { wrongField: "sneeze", text: "‘가 + 나’와 ‘나 + 다’ 양쪽에서 에취가 들려. 두 묶음에 다 들어간 선부터 찾자." },
        { wrongField: "output", text: "종이 울린 두 묶음에서 공통으로 쓴 선을 찾아봐." },
        { wrongField: "location", text: "손님이 들은 비는 방음 유리 바깥에서 내렸어." },
      ] },
    p3: { kind: "use", requires: {}, grants: { evidence: ["ep17_t"] } },
    p4: { kind: "claim", claimId: "air", clueIds: ["ep17_c1", "ep17_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep17_c1", "ep17_c2", "ep17_c3"], readStatements: witnesses }, grants: {},
      feedback: [
        { clueId: "ep17_c3", text: "선을 설치한 날의 사진이야. 방송한 날 그 선을 실제로 썼다는 기록도 필요해." },
        { claimId: "studio", text: "두 선이 같이 나갔다면 손님의 녹음에도 그 큰 재채기가 들어갔을 거야." },
        { claimId: "off", text: "시보 뒤에 댕― 하고 울린 소리가 스피커에도 들어왔어." },
      ] },
    p5: { kind: "choice", answers: { reel: "green", line: "c" }, requires: { solved: ["p1", "p2", "p4"] }, grants: {},
      feedback: [{ wrongField: "reel", text: "편성표에서 바람이 시작된 초와 스티커 표를 맞춰 보자." }, { wrongField: "line", text: "종과 물뿌리개가 함께 들린 선이 필요해." }] },
  },
  combines: [{ inputs: ["ep17_case", "ep17_ribbon"], solves: "p3" }], uses: [],
  hints: {
    p1: ["북쪽 전화와 남쪽 가방에 서로 다른 설명이 있다.", "정각부터 30초가 지나야 바람이 시작된다. 10초 다음에 바로 12초를 이으면 너무 이르다.", "정각 → 빗물(10), 빗물 → 빗물(14), 빗물 → 바람(12), 바람 → 빗물(8), 빗물 → 인사(16)."],
    p2: ["동쪽 헤드폰과 마이크 명판을 살피자.", "재채기가 끼면 항상 나 선이 있다. 빗속의 종이 낀 두 묶음도 비교하자.", "스피커는 다 선, 시작은 시장 처마, 재채기는 나 선."],
    p3: ["서쪽 전등 밑을 보자.", "유리 케이스 뚜껑에 손잡이를 만들 끈이 필요하다.", "서쪽 분류 서랍과 살구색 끈을 조사하고 소지품에서 유리 케이스와 살구색 끈을 조합한다. 기록도 읽자."],
    p4: ["설치한 날의 사진과 실제 방송 기록을 구별하자.", "재채기와 왈츠가 둘 다 들리지 않는 선을 찾자. 기사의 편성대로라면 어떤 선일까?", "시장 처마 소리를 그대로 내보냈다 + 복원한 60초 편성표 + 세 선의 비교 기록."],
    p5: ["바람이 시작된 시점으로 원본의 구간을 고르자.", "36초 표시와 빗속의 종을 같이 찾아야 한다.", "초록 세모와 다 선을 고른 뒤 복사할 부분을 표시하고 복사한다."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep17_t", trueNeedsRead: true },
};

export const EP17_SECRETS: EpisodeSecrets = {
  clues: {
    ep17_c1: { name: "복원한 60초 편성표", lines: ["시보 뒤 10초, 14초, 12초. 합해서 36초에 바람이 시작된다. 바람이 8초간 불고 16초 뒤에 인사가 이어진다.", "기사의 지시대로라면 이 1분은 처음부터 끝까지 현장 소리 한 선만 전파를 탄다."] },
    ep17_c2: { name: "세 선의 비교 기록", lines: ["가 선은 음반대의 왈츠. 나 선은 진행석의 재채기. 다 선은 처마에서 받은 빗소리와 종, 물뿌리개 소리.", "가게 스피커의 녹음과 일치하는 건 다 선 하나다."] },
    ep17_c3: { name: "장비 설치 사진", lines: ["시장 처마에 마이크가 하나 매달려 있다. 그 뒤에서 긴 선이 창문으로 들어간다."], note: "촬영 날짜는 방송을 시작하기 한 달 전이다." },
    ep17_t: { name: "기사가 따로 감아 둔 소리", lines: ["재채기가 끝나고 나서 진행자가 한참을 웃는다. “선 내려 놔서 다행이네.”", "그때 유리 건너편에서 쪽지 하나가 올라온다. ‘안심하세요. 녹음만 했어요.’"] },
  },
  items: {
    ep17_case: { name: "유리 케이스", description: "작은 릴이 비친다. 뚜껑은 손잡이가 없어 열기 어렵다.", glyph: "tag" },
    ep17_ribbon: { name: "살구색 끈", description: "반으로 접으면 손가락 하나를 걸 만한 길이다.", glyph: "tape" },
  },
  solvedNotes: {
    p1: "정각에서 36초 뒤에 바람이 시작된다. 연필 자국이 겹친 편성표가 딱 1분으로 맞았다.",
    p2: "다 선만 올리자 재채기도 음악도 멎고 처마 밑의 빗소리가 남는다.",
    p3: "살구색 손잡이를 잡아당기자 유리 케이스가 열렸다. 작은 릴에 ‘당사자 동의하에 보관’이라고 적혀 있다.",
    p4: "여울이 편성표의 빈칸을 짚는다. “여기가 그날 방송에서 제일 중요한 1분이었네.”",
    p5: "잊고 있던 소리들이 이번에는 처음부터 끝까지 한 줄로 이어진다.",
  },
  endings: {
    normal: { title: "한 줄짜리 출연 명단", text: "한 줄 비었던 편성표에 그날의 출연자를 적었다.",
      scene: ["여울이 헤드폰을 쓰고, 단추가 연필을 든다. “시계점, 자전거, 옥상….”", "손님이 헤드폰 한쪽을 빌린다. 종소리 뒤로 들리는 가벼운 웃음, 창문을 여는 소리, 빗속에서 누군가 달려오는 소리.", "단추는 적었던 이름을 전부 지우고 한 줄만 남긴다.", "출연 · 그날 여섯 시에 시장에 있던 사람들."] },
    true: { title: "출연자 한 명 추가", text: "출연 명단이 끝났을 때 조그만 릴 하나가 더 굴러왔다.",
      scene: ["‘출연 · 그날 여섯 시에 시장에 있던 사람들.’ 단추가 종이를 내려놓는다.", "여울이 작은 유리 케이스에 살구색 매듭을 묶어 준다. 그 안에 잠든 소리를 손님이 흉내 낸다. “에취!”", "다들 웃고 나서, 명단 아래에 작은 글씨로 한 줄이 더 생긴다.", "특별 출연 · 그날 여섯 시에 시장에 있었으나 방송에 못 나간 코 하나."] },
  },
  bridge: { title: "위층에서 걸려 온 전화", lines: ["빨간 전화기가 운다. 관리인이 스피커 버튼을 누른다. “아래층이죠? 오늘 여섯 시에 딱 1분만 방송실을 빌릴 수 있을까요?”", "익숙한 목소리에 여울이 고개를 갸웃한다. 바로 옆에 서 있던 손님이 어느새 사라졌다."], quote: "“저도 한번 대답해 보고 싶어서요.”" },
};
