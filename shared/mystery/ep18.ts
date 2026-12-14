import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => "ep18_" + name;
const witnesses = ["guest", "suspect_dudu", "yeoul"];
export const EP18_RULES: EpisodeRules = {
  episodeId: "ep18", contentVersion: "2026-12-14.1", startScene: "north",
  hotspots: {
    [H("north_mic")]: { sceneId: "north" },
    [H("north_mixer")]: { sceneId: "north" },
    [H("north_lamp")]: { sceneId: "north" },
    [H("east_notes")]: { sceneId: "east" },
    [H("east_window")]: { sceneId: "east" },
    [H("east_radio")]: { sceneId: "east" },
    [H("south_tape")]: { sceneId: "south" },
    [H("south_book")]: { sceneId: "south" },
    [H("south_bell")]: { sceneId: "south", grants: { evidence: ["ep18_c2"] } },
    [H("west_seat")]: { sceneId: "west" },
    [H("west_mail")]: { sceneId: "west" },
    [H("west_phones")]: { sceneId: "west" },
  },
  itemIds: [], clueIds: ["ep18_c1", "ep18_c2", "ep18_c3", "ep18_t"],
  suspectIds: witnesses, claimIds: ["archive", "live", "late", "solo"],
  statementRequires: { inspected: [H("east_notes")] },
  puzzles: {
    p1: { kind: "choice", answers: { market: "45", lamp: "47" },
      requires: { inspected: [H("south_book"), H("west_phones")] }, grants: { evidence: ["ep18_c1"] },
      feedback: [
        { wrongField: "market", text: "먼저 시장 시계만 보자. 물뿌리개의 마지막 울림이 끝난 뒤 3초를 비워 줘." },
        { wrongField: "lamp", text: "시장 시계가 0초일 때 신호등은 이미 2초였어. 어느 쪽 숫자가 더 클까?" },
      ] },
    p2: { kind: "pick", options: ["a", "b", "c", "d", "e"], answer: ["c", "d"],
      requires: { inspected: [H("north_mic"), H("east_window"), H("south_tape")] }, grants: { evidence: ["ep18_c3"] },
      feedback: [
        { picked: "a", text: "빗방울까지 녹음됐어. 오늘 창밖에서는 참새 소리가 났지." },
        { picked: "b", text: "진행자가 발음 연습하는 소리까지 들어갔어. 작은 종만 잡는 입력이 또 있어." },
        { picked: "e", text: "마에는 큰 종이 빠졌어. 다른 곳에서 큰 종을 더하면 자전거가 두 번 울려." },
      ] },
    p3: { kind: "choice", answers: { who: "player", what: "full" },
      requires: { inspected: [H("west_mail")] }, grants: { evidence: ["ep18_t"] },
      feedback: [{ wrongField: "who", text: "두두가 답장을 준비한 건 맨 마지막 연주자야. 누가 어떤 악기로 합주를 마치지?" }, { wrongField: "what", text: "자기 차례를 기다리다 오늘의 첫 소리를 놓쳤대." }] },
    p4: { kind: "claim", claimId: "live", clueIds: ["ep18_c1", "ep18_c3"],
      requires: { solved: ["p1", "p2"], readClues: ["ep18_c1", "ep18_c2", "ep18_c3"], readStatements: witnesses }, grants: {},
      feedback: [
        { clueId: "ep18_c2", text: "종이 한 번 울리는 건 맞아. 그 소리가 방송으로 나가는지도 보여 줘." },
        { clueId: "ep18_t", text: "그건 방송이 다 끝난 뒤의 약속이야." },
        { claimId: "late", text: "47은 어떤 기계에 찍히는 숫자였지?" },
        { claimId: "archive", text: "오늘 창밖 사람들은 자기 소리를 기다리고 있어." },
        { claimId: "solo", text: "유리 너머에서 종을 눌렀을 때 창가 바늘은 움직이지 않았어." },
      ] },
    p5: { kind: "choice", answers: { source: "pair", cue: "47", action: "on" },
      requires: { solved: ["p1", "p2", "p4"] }, grants: {},
      feedback: [
        { wrongField: "source", text: "오늘의 창밖과 손님 자리를 한 번씩 담아야 해." },
        { wrongField: "cue", text: "예약할 숫자는 빨간 신호등의 눈금이야. 시장 시계로는 45초가 되게 하자." },
        { wrongField: "action", text: "불은 딱 1초 켜져. 손님이 보기로 한 건 불이 들어오는 순간이야." },
      ] },
  },
  combines: [], uses: [],
  hints: {
    p1: ["남쪽 합주 수첩의 끝 시각과 서쪽 헤드폰의 두 눈금을 확인해 봐.", "42초 뒤에 3초를 비우고, 신호등에는 거기서 2초를 더한다.", "시장 시각 45초, 신호등 47초로 맞춘다."],
    p2: ["북쪽 마이크의 규칙, 동쪽 창문, 남쪽 카세트를 살피자.", "참새가 들어간 쪽이 오늘이다. 큰 종부터 물뿌리개까지 모두 들리고 작은 종만 따로 더할 수 있어야 한다.", "시험용 스피커에서 다와 라를 골라 함께 듣는다."],
    p3: ["서쪽 우편함의 약속을 찾아보자.", "자기 차례에 신경 쓰느라 놓친 게 무엇일까?", "방석에서 ‘종을 친 사람에게’와 ‘오늘 합주 전체를’을 골라 답장을 읽는다."],
    p4: ["남쪽 탁상종과 동쪽 메모를 확인하자. 연습에서 확인한 사실 두 가지가 필요하다.", "받침대와 창가가 함께 열려야 해. 47은 신호등에 뜨는 숫자다.", "창가와 받침대, 시장 시각 45초 + 나란히 적은 두 시각 + 두 입력의 시험 녹음."],
    p5: ["추리한 순서를 북쪽 조정대에 옮겨 보자.", "시장 시각을 신호등에 맞게 바꾸고, 손님이 기다리는 신호를 다시 읽자.", "창가와 받침대 → 47초 → 불이 켜지자마자 한 번 누르기. 마지막 연습을 마친 뒤 방송 시작."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep18_t", trueNeedsRead: true },
};

const concert = [
  "시보가 끝난다. 손님이 종 위 한 뼘 높이에서 손가락을 멈춘다.",
  "댕―. 세 박자 뒤에 따릉, 딱. 한참 뒤 옥상에서 톡, 톡, 또옥―.",
  "첫째 초엔 숨을 들이마신다. 둘째 초엔 두두가 눈을 꼭 감는다. 셋째 초에 불이 들어온다.",
  "딩.",
  "모든 창문에서 같은 소리가 돌아온다. 그제야 두두가 눈을 뜬다.",
  "여섯 시 일 분. 여울이 수첩에 마지막 시각을 적는다. 손님이 마이크 앞에서 준비해 온 한 줄을 읽는다.",
  "“잘 들었습니다.”",
];

export const EP18_SECRETS: EpisodeSecrets = {
  clues: {
    ep18_c1: { name: "나란히 적은 두 시각", lines: ["물뿌리개 여운은 시장 시각 42초에 끝났다. 3초를 비우면 손님의 차례는 45초다.", "신호등은 항상 2초 앞선다. 예약 눈금은 47초. 켜지는 순간 한 번 누른다."] },
    ep18_c2: { name: "탁상종 사용 설명서", lines: ["윗단추를 한 번 누르면 한 번 울린다. 손을 떼야 다음 소리를 낼 수 있다."], note: "아래쪽에 두두가 오래 눌러 본 손자국이 남아 있다." },
    ep18_c3: { name: "두 입력의 시험 녹음", lines: ["다 선은 오늘의 창가. 참새가 잠깐 끼어들고 큰 종부터 물뿌리개까지 모두 들어왔다.", "라 선은 탁상종 받침대. 둘을 함께 열어야 창밖 연주와 손님의 소리가 모두 한 번씩 들어온다."] },
    ep18_t: { name: "한 사람을 위한 재방송", lines: ["방송이 끝나면 노란 헤드폰을 마지막 연주자에게. 눈을 감고 첫 소리부터 다시 들을 수 있게.", "덧붙임. 그동안엔 과자 봉지도 안 뜯겠음. 두두 씀."] },
  },
  items: {},
  solvedNotes: {
    p1: "시장 시각 45초, 신호등 눈금 47초. 같은 순간을 가리키는 두 숫자에 동그라미를 쳤다.",
    p2: "참새가 한 번, 큰 종부터 작은 종까지 차례로 한 번씩. 두두가 손가락을 접어 가며 확인했다.",
    p3: "방석 밑 메모를 채우자 우편함의 마지막 봉투가 열렸다.",
    p4: "유리 안과 밖을 함께 열었다. 손님이 처음으로 종에서 양손을 뗀다. “이거 하나로 되네요.”",
    p5: "여울이 두 손으로 동그라미를 만든다. 뒤에서 두두가 더 큰 동그라미를 만든다.",
  },
  endings: {
    normal: { title: "여섯 시의 빈칸", text: "그날의 1분에 오늘의 손님이 한 번 울린 종이 들어왔다.",
      scene: [...concert, "손님이 창밖으로 몸을 내민다. “저, 들렸어요?”", "시장 사람들이 입을 모아 대답한다. “잘 들었습니다!”", "편성표의 빈칸에 여울이 아주 작은 종을 그려 넣는다."] },
    true: { title: "이쪽에서도", text: "손님의 첫 방송과, 청취자가 단 한 명인 두 번째 방송.",
      scene: [...concert, "“저, 들렸어요?” 창밖에서 여러 목소리가 한꺼번에 돌아온다. “잘 들었습니다!”",
        "불이 꺼진 방송실. 두두가 보라색 방석에 손님을 앉히고 노란 헤드폰을 씌운다.",
        "처음엔 못 들었던 소리가 하나 있다. 작은 종이 울리기 바로 직전, 시장 사람들이 한꺼번에 숨을 들이마시는 소리.",
        "손님은 한 손으로 가슴을 짚는다. 그때 자기도 똑같이 숨을 들이마셨다.",
        "두두가 메모지를 한 장 내민다. ‘이쪽에서도 기다리고 있었음.’",
        "손님이 웃는다. 가만히 앉아서, 이번엔 자기 차례가 다 지나갈 때까지 듣는다."] },
  },
  bridge: null,
};
