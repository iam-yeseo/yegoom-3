// EP.16 — prerequisites, answers and earned content.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep16_${name}`;
const witnesses = ["laundry_daughter", "laundry_owner", "naru"];

export const EP16_RULES: EpisodeRules = {
  episodeId: "ep16",
  contentVersion: "2026-12-14.1",
  startScene: "north",
  hotspots: {
    [H("north_tomato")]: { sceneId: "north" },
    [H("north_can")]: { sceneId: "north" },
    [H("north_tub")]: { sceneId: "north" },
    [H("east_blind")]: { sceneId: "east" },
    [H("east_chime")]: { sceneId: "east", grants: { evidence: ["ep16_c2"] } },
    [H("east_recorder")]: { sceneId: "east" },
    [H("south_gloves")]: { sceneId: "south" },
    [H("south_seedlings")]: { sceneId: "south" },
    [H("south_apron")]: { sceneId: "south" },
    [H("west_log")]: { sceneId: "west" },
    [H("west_notes")]: { sceneId: "west" },
    [H("west_mailbox")]: { sceneId: "west" },
  },
  itemIds: [],
  clueIds: ["ep16_c1", "ep16_c2", "ep16_c3", "ep16_t"],
  suspectIds: witnesses,
  claimIds: ["wind", "play", "rain"],
  statementRequires: { inspected: [H("west_notes")] },
  puzzles: {
    p1: { kind: "choice", answers: { water: "empty", short: "rim", long: "body" },
      requires: { inspected: [H("east_recorder"), H("north_tub")] }, grants: { evidence: ["ep16_c1"] },
      feedback: [
        { when: { water: "full" }, text: "물이 찰랑이면 한 소리가 더 나. 녹음에서는 세 번만 들렸어." },
        { when: { water: "half" }, text: "물이 몸통에 닿아 마지막 소리가 금세 멎었어. 물통에 적힌 실험을 다시 보자." },
        { wrongField: "short", text: "처음 두 번은 똑같이 높고 짧아. 한 번 쳐도 두 번씩 달각거리는 곳은 빼야 해." },
        { wrongField: "long", text: "마지막은 낮고 길었어. 넓게 울리는 곳을 찾아보자." },
      ] },
    p2: { kind: "pick", options: ["f36", "f40", "f42", "f44", "f46"], answer: ["f40", "f46"],
      requires: { inspected: [H("north_tomato"), H("west_log"), H("east_recorder")] }, grants: { evidence: ["ep16_c3"] },
      feedback: [
        { picked: "f36", text: "시장에서는 이제 32초야. 사진기 시계가 시장보다 먼저 가고 있어." },
        { picked: "f42", text: "사진기 42초는 시장 시각으로 38초야. 시작과 끝 사이에 찍혔어." },
        { picked: "f44", text: "마지막 여운이 아직 남은 때야. 첫 사진부터 마지막 사진까지 꼬박 6초가 벌어져야 해." },
      ] },
    p3: { kind: "order", sequence: ["moon", "sun", "star"],
      requires: { inspected: [H("south_gloves"), H("south_apron")] }, grants: { evidence: ["ep16_t"] },
      feedback: [
        { wrongAt: 2, text: "별은 첫날에 심지 않았어. 달과 해가 이틀 연속이라면 별이 들어갈 자리가 어디지?" },
        { wrongAt: 0, text: "장갑 속 팻말을 다시 보자. 해를 심은 바로 전날이 첫날이야." },
      ] },
    p4: { kind: "claim", claimId: "play", clueIds: ["ep16_c1", "ep16_c3"],
      requires: { solved: ["p1", "p2"], readClues: ["ep16_c1", "ep16_c2", "ep16_c3"], readStatements: witnesses }, grants: {},
      feedback: [
        { clueId: "ep16_c2", text: "풍경을 흔든 건 오늘이야. 그날의 녹음과 높이까지 맞는 시험 결과가 필요해." },
        { clueId: "ep16_t", text: "그림 편지는 모종을 심은 순서를 알려 줘. 소리가 난 바로 그때의 기록을 골라 줘." },
        { claimId: "wind", text: "풍경은 세 번 다 높게 울려. 마지막에 낮고 길게 남은 소리를 기억해 봐." },
        { claimId: "rain", text: "물이 닿은 몸통에서도 마지막 소리가 그렇게 길게 났을까?" },
      ] },
    p5: { kind: "code", answer: "0201", requires: { solved: ["p1", "p2", "p4"] }, grants: {},
      feedback: [
        { code: "0102", text: "테두리와 몸통이 서로 바뀌었어. 먼저 두 번 친 곳이 두 번째 칸이야." },
        { code: "2010", text: "손잡이부터 세어야 해. 맨 앞칸이 비어 있어도 숫자 하나가 필요해." },
        { code: "0210", text: "셋째 칸은 주둥이야. 낮고 긴 울림을 낸 건 어디였지?" },
      ] },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["동쪽 녹음기에서 세 소리를 확인하고 북쪽 물통의 글을 읽어 봐.", "첫 두 소리는 짧고 높아. 마지막에 낮은 여운이 길게 남으려면 몸통 안쪽에 물이 닿아도 될까?", "북쪽 물뿌리개에서 빈 통 · 테두리 · 몸통을 골라."],
    p2: ["북쪽 토마토 덩굴의 사진, 서쪽 작업 일지, 동쪽 녹음기를 조사해.", "시장 시각이 0초일 때 사진기는 벌써 4초였어. 녹음의 양끝 시각에 각각 4초를 더하자.", "동쪽 대나무 발에서 사진기 40초와 46초를 골라 확대해."],
    p3: ["남쪽 장갑과 앞치마를 살펴봐.", "달과 해를 붙이면 별은 맨 앞 아니면 맨 뒤야. 앞치마에 적힌 날짜를 빼 봐.", "모종 상자에서 달 → 해 → 별로 이어 붙인 뒤 그림 편지를 읽어."],
    p4: ["동쪽 풍경과 서쪽 쪽지를 보고 수첩을 펼쳐 봐.", "세 소리를 재현한 기록 한 장, 그때 누가 무엇을 했는지 담긴 기록 한 장을 골라.", "물 당번이 빈 물뿌리개를 숟가락으로 연주했다 + 물뿌리개 소리 시험 + 여섯 초의 양끝 사진."],
    p5: ["서쪽 우편함의 다이얼 순서를 확인해. 소리 시험 기록에서 각각 몇 번 쳤는지 세어 봐.", "손잡이와 주둥이는 치지 않았어. 테두리를 두 번 치고 몸통을 한 번 쳤어.", "손잡이 0, 테두리 2, 주둥이 0, 몸통 1. 0201을 넣고 첫 편지를 꺼내."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep16_t", trueNeedsRead: true },
};

export const EP16_SECRETS: EpisodeSecrets = {
  clues: {
    ep16_c1: { name: "물뿌리개 소리 시험", lines: ["빈 물뿌리개의 테두리를 두 번. 높고 짧게 톡, 톡. 몸통을 한 번. 낮게 또옥―.",
      "나무 숟가락으로 친 세 번의 높이와 여운이 나루의 녹음과 맞는다. 물을 채우면 마지막 울림이 금방 끊긴다."] },
    ep16_c2: { name: "처마 밑 풍경 소리", lines: ["오늘 줄을 당겨 보니 세 번 울렸다. 세 번 다 높고 맑았다.", "다시 당기자 이번에는 다섯 번이나 울렸다."] },
    ep16_c3: { name: "여섯 초의 양끝 사진", lines: ["시장 시각 36초. 물 당번의 오른손이 구름 새긴 숟가락 자루로 물뿌리개 테두리를 친다.",
      "시장 시각 42초. 숟가락은 몸통 옆에서 멈췄고 왼손 검지가 입술에 닿아 있다.",
      "두 사진에 똑같이 찍힌 악보 한 장. 작은 동그라미 둘, 꼬리를 길게 뺀 큰 동그라미 하나."] },
    ep16_t: { name: "한 포기는 엄마 거", lines: ["이어 붙인 그림 편지. 달 화분에는 내 얼굴, 해 화분에는 엄마 얼굴, 별 화분에는 처음 보는 아기 토마토 얼굴.",
      "“엄마 거는 맨날 해가 드는 자리. 가게 안에는 햇빛이 잘 안 드니까.”"] },
  },
  items: {},
  solvedNotes: {
    p1: "빈 물뿌리개 테두리를 두 번, 몸통을 한 번. 나루의 녹음이 끝나는 자리에 마지막 울림도 꼭 맞게 가라앉는다.",
    p2: "사진기에서 4초씩 빼니 녹음의 양끝이다. 사진을 크게 뽑자 숟가락의 작은 구름 무늬까지 보인다.",
    p3: "달, 해, 별을 이었다. 모종 밑에서 세 얼굴이 하나씩 방긋 웃는다.",
    p4: "처음 올라가 연습하고, 두 번째엔 사진기를 놓고, 마지막엔 악보를 가져왔다. 물 당번의 첫 연주가 나루의 테이프에 남았다.",
    p5: "서랍에서 작은 봉투가 고개를 내민다. 받는 사람 이름이 적힌 자리에 마이크 하나가 그려져 있다.",
  },
  endings: {
    normal: { title: "물 한 방울 안 쓰고", text: "비가 오는 날, 물 당번은 빈 물뿌리개로 짧은 곡을 연주했다.",
      scene: ["딸이 편지 봉투로 부채질을 한다. “그때는 이게 세상에서 제일 긴 곡이었어요. 실수할까 봐 물을 세 번이나 털어 냈거든요.”",
        "어머니: “그날 저녁에 국 먹을 숟가락이 한 개 모자랐지.”", "딸: “엄마, 내가 그때 안 돌려줬어?”",
        "어머니가 물통에 걸친 숟가락의 구름 무늬를 엄지로 쓸어 준다. “첫 공연에 쓴 건데 그걸로 어떻게 국을 먹니.”"] },
    true: { title: "해 화분이 다녀간 자리", text: "물 당번의 첫 연주가 끝나고도, 해를 따라 오르내린 작은 화분이 있었다.",
      scene: ["어머니가 그림 편지를 보더니 양철 컵에 담긴 새싹을 창가에 둔다. 컵에는 다 닳은 해 그림이 있다.",
        "어머니: “아침엔 옥상에 내놓고 저녁에 데리고 내려오면, 잎사귀가 한참 따뜻했어.”",
        "딸: “엄마, 이거 설마 그때 그 토마토야?”", "“아니. 그 토마토의 토마토의 토마토의…….”",
        "어머니가 손가락을 다 접고도 모자라서 딸의 손을 빌린다."] },
  },
  bridge: { title: "맨 처음 받은 편지",
    lines: ["딸이 봉투에서 초대장을 꺼내 내민다. “이걸 받았을 때가 생각나요. 옥상에서 혼자 놀고 있었는데 아래에선 누가 듣고 있었대요.”",
      "마이크 도장 아래로 옛 시장방송실 약도가 이어진다."],
    quote: "시장방송 마지막 저녁 / 옥상 연주자님께. 방송실에 자리를 비워 두었습니다. 편하실 때 놀러 오세요." },
};
