// EP.15 — prerequisites, answers and earned content.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep15_${name}`;
const witnesses = ["naru", "bakery_owner", "laundry_daughter"];

export const EP15_RULES: EpisodeRules = {
  episodeId: "ep15",
  contentVersion: "2026-12-14.1",
  startScene: "north",
  hotspots: {
    [H("north_basket")]: { sceneId: "north" },
    [H("north_samples")]: { sceneId: "north" },
    [H("north_bench")]: { sceneId: "north" },
    [H("east_map")]: { sceneId: "east" },
    [H("east_board")]: { sceneId: "east" },
    [H("east_calendar")]: { sceneId: "east" },
    [H("south_book")]: { sceneId: "south", grants: { evidence: ["ep15_c1"] } },
    [H("south_notes")]: { sceneId: "south" },
    [H("south_bag")]: { sceneId: "south", grants: { items: ["ep15_item_charm"] } },
    [H("west_bell")]: { sceneId: "west" },
    [H("west_helmet")]: { sceneId: "west" },
    [H("west_player")]: { sceneId: "west" },
  },
  itemIds: ["ep15_item_charm"],
  clueIds: ["ep15_c1", "ep15_c2", "ep15_c3", "ep15_t"],
  suspectIds: witnesses,
  claimIds: ["deliver", "playback", "collect"],
  statementRequires: { inspected: [H("south_notes")] },
  puzzles: {
    p1: { kind: "choice", answers: { load: "recorder", face: "street" },
      requires: { inspected: [H("north_basket"), H("north_samples")] }, grants: { evidence: ["ep15_c2"] },
      feedback: [
        { when: { load: "parcel" }, text: "큰 사각형은 맞았어. 소포 밑면에 둥근 발도 있었나?" },
        { when: { load: "bottle" }, text: "물병 통은 옆으로 6cm나 비어. 자국의 가로 길이를 다시 재 보자." },
        { wrongField: "face", text: "발 자국 두 개가 놓인 쪽으로 마이크까지 돌아가야 해." },
      ] },
    p2: { kind: "order", sequence: ["stationery", "clock", "bakery", "laundry"],
      requires: { inspected: [H("east_map"), H("east_calendar"), H("west_bell")] }, grants: { evidence: ["ep15_c3"] },
      feedback: [
        { wrongAt: 0, text: "비가 와서 출발점이 바뀌었어. 달력과 노선도 아래 글씨를 봐." },
        { wrongAt: 1, text: "두 번째로 멈춘 15초에 종을 울렸어. 확인표에 적힌 가게를 찾아봐." },
        { wrongAt: 2, text: "두 번째 가게에서 되돌아가면 첫 번째 가게야. 남은 이웃은 어디지?" },
      ] },
    p3: { kind: "use", requires: {}, grants: { evidence: ["ep15_t"] } },
    p4: { kind: "claim", claimId: "collect", clueIds: ["ep15_c2", "ep15_c3"],
      requires: { solved: ["p1", "p2"], readClues: ["ep15_c1", "ep15_c2", "ep15_c3"], readStatements: witnesses }, grants: {},
      feedback: [
        { clueId: "ep15_c1", text: "장부에는 심부름값만 적혀 있어. 무엇을 실었는지, 가게마다 무얼 했는지 보여 주는 한 쌍을 찾아보자." },
        { clueId: "ep15_t", text: "헬멧의 글씨는 두 사람만의 약속이야. 그날 한 일을 입증하려면 길에서 얻은 기록이 필요해." },
        { claimId: "playback", text: "재생을 했다면 네 가게에서 같은 소리가 나지 않았을까? 빵판 떨어진 순간을 누가 어느 쪽에서 들었는지 떠올려 봐." },
        { claimId: "deliver", text: "끈을 한 번도 풀지 않았는데 어떻게 짐을 내렸을까?" },
      ] },
    p5: { kind: "choice", answers: { stop: "34", track: "right" }, requires: { solved: ["p1", "p2", "p4"] }, grants: {},
      feedback: [
        { when: { stop: "03" }, text: "문방구의 연필 소리야. 처음 멈춘 곳에서 더 가야 해." },
        { when: { stop: "23" }, text: "빵판과 봉투가 있는 건 빵집 차례야. 마지막 정거장을 찾아봐." },
        { when: { track: "left" }, text: "양동이만 가득 들려. 사진을 찍은 사람과 나루는 서로 마주 보고 서 있어." },
        { when: { track: "both" }, text: "빗물 소리에 마지막 울림이 묻혀. 세탁소 쪽 마이크 하나만 살려 봐." },
      ] },
  },
  combines: [],
  uses: [{ itemId: "ep15_item_charm", targets: [{ kind: "hotspot", id: H("west_helmet") }], requires: {}, grants: {}, solves: "p3" }],
  hints: {
    p1: ["북쪽 앞바구니와 짐 견본을 둘 다 살펴봐.", "사각형의 크기와 둥근 발 자국 두 개가 모두 맞아야 해. 앞면이 어느 쪽일까?", "눈금 작업대에서 녹음기의 앞면을 길 쪽으로 놓아."],
    p2: ["동쪽 달력과 노선도, 서쪽 종 밑의 확인표를 찾아봐.", "비 오는 날의 출발점이 첫 칸, 15초에 종이 울린 곳이 둘째 칸. 되돌아가지 말고 이웃한 가게로 가자.", "문방구 → 시계 수리점 → 빵집 → 세탁소 순서로 자석을 붙여."],
    p3: ["안장 가방 안감 속에 작은 물건이 있어.", "글씨가 반쪽씩 새겨진 두 곳의 모양을 맞춰 봐.", "남쪽 안장 가방에서 작은 헬멧 장식을 꺼내. 소지품에서 장식을 선택한 뒤 서쪽 헬멧의 빈 홈에 쓰고 기록을 읽어."],
    p4: ["남쪽 장부를 보고 세 사람의 답장을 읽어. 바구니에 담은 물건은 왜 길 쪽을 보고 있었을까?", "받침에 남은 자국으로 짐을 확인하고, 운행 기록에서 녹음과 재생 중 어떤 버튼을 눌렀는지 봐.", "동네 소리를 녹음했다 + 앞바구니의 두 발 자국 + 27호 운행 기록."],
    p5: ["운행 기록에서 마지막으로 멈춘 초를 찾아 서쪽 재생기에 맞춰 줘.", "사진을 찍은 사람의 왼쪽은 그와 마주 보는 나루의 어느 쪽일까?", "34초 · 오른쪽 마이크만 골라 마지막 소리를 따로 담아 들려줘."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep15_t", trueNeedsRead: true },
};

export const EP15_SECRETS: EpisodeSecrets = {
  clues: {
    ep15_c1: { name: "심부름값을 적은 장부", lines: ["27호 대여자 나루. 심부름 한 바퀴. 배달료는 27호 한 바퀴 더 타기.", "바로 밑에 덧붙인 작은 글씨. ‘비 그친 뒤 타도 됨.’"] },
    ep15_c2: { name: "앞바구니의 두 발 자국", lines: ["16 × 10cm 눌린 자리 안에 둥근 발 자국이 둘. 녹음기의 밑면만 꼭 맞는다.", "마이크를 길 쪽으로 돌려야 두 자국이 포개진다."],
      note: "무슨 버튼을 눌렀는지는 자국으로는 알 수 없다." },
    ep15_c3: { name: "27호 운행 기록", lines: ["보드 뒷면에 적힌 나루의 일지. ‘여섯 시에 녹음 버튼 꾹. 한 바퀴 다 돌아올 때까지 안 끄기.’",
      "03초 문방구에서 연필 깎는 소리. 15초 시계 수리점 앞에서 내 종. 23초 빵집의 빵판.", "34초 세탁소 앞 정차. 잠시 뒤 위에서 들린 6초간의 소리 이름은 (　　　). 48초 다시 출발."],
      note: "시각은 18시 00분 00초부터 센 초." },
    ep15_t: { name: "두 번째 바퀴", lines: ["헬멧 끈과 장식의 글씨가 만났다. ‘두 번째 바퀴는 아빠랑.’",
      "나루의 답장에 사진 한 장이 덧붙었다. 큰 자전거와 작은 자전거 두 대. 앞바퀴끼리 살짝 닿아 있다."] },
  },
  items: {
    ep15_item_charm: { name: "작은 헬멧 장식", description: "엄지손톱만 한 헬멧. 글자의 윗부분만 보인다. 같은 모양의 홈이 있으면 꼭 끼겠다.", glyph: "tag" },
  },
  solvedNotes: {
    p1: "마이크가 길 쪽을 향하자 녹음기 밑의 둥근 발 두 개가 자국 안에 쏙 들어갔다.",
    p2: "마지막으로 세탁소 자석을 붙였다. 보드를 뒤집자 네 가게에서 적어 온 일지가 나왔다.",
    p3: "아랫글자와 윗글자가 이어진다. 사진을 찍어 나루에게 보냈다.",
    p4: "나루가 한 바퀴 돌며 녹음한 소리로 테이프가 가득 찼다. 서쪽 재생기에서 마지막 정차 구간을 따로 들어 보자.",
    p5: "빗물 받는 양동이 소리가 멀어지자 또렷해진 6초. 톡, 톡, 또옥―. 마지막 소리만 아래로 길게 울린다.",
  },
  endings: {
    normal: { title: "한 바퀴만큼 담긴 것", text: "27호는 가게 앞을 돌며 소리를 모았다. 마지막 소리는 세탁소 위에서 났다.",
      scene: ["좁은 자전거 가게에 연필이 깎이고, 종이 울리고, 빵판이 떨어진다.", "두두가 앞바구니에 귀를 바짝 댄다. “빵까지 다 왔는데 냄새만 안 왔네.”",
        "마지막 여섯 초를 들려주자 세탁소 딸이 휴대폰 너머에서 함박웃음을 짓는다. “저거, 저 알아요.”"] },
    true: { title: "나란히 한 바퀴", text: "27호가 동네 소리를 모은 뒤, 심부름값으로 받은 한 바퀴가 남았다.",
      scene: ["마지막 여섯 초를 들은 세탁소 딸이 그 소리를 안다고 한다. 그때 나루에게서 답장이 하나 더 온다.",
        "‘아빠가 가게 끝날 때까지 기다렸어. 녹음기는 바구니에서 빼 놓고.’", "두두: “왜? 그때도 녹음해 두면 좋았을 텐데.”",
        "‘그땐 두 손으로 핸들 잡고 옆만 봤거든. 아빠가 처음으로 보조 바퀴를 뗀 날이야.’",
        "사진을 다시 보니 큰 자전거 쪽에만 십자렌치가 놓여 있다."] },
  },
  bridge: { title: "세탁소보다 한 층 위",
    lines: ["주인이 녹음기를 꺼낸다. 바구니 끈 사이로 말라붙은 잎 하나가 팔랑인다.",
      "화면에 잎을 비춰 주자 세탁소 딸이 말한다. “그해 우리 집 방울토마토예요. 세탁소에 오시면 바로 옆 계단으로 올라오세요.”"],
    quote: "“그 소리 나던 날도 비가 왔는데. 덕분에 물 줄 일이 없었죠.”" },
};
