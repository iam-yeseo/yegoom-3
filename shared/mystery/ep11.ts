// EP.11 — the judging side (docs/plan-mystery-season2.md, EP.11). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep11_${name}`;
export const EP11_RULES: EpisodeRules = {
  episodeId: "ep11",
  contentVersion: "2026-12-01.1",
  startScene: "north",
  hotspots: {
    [H("north_poster")]: { sceneId: "north" },
    [H("north_sign")]: { sceneId: "north" },
    [H("north_back")]: { sceneId: "north", grants: { evidence: ["ep11_c3"] } },
    [H("east_photos")]: { sceneId: "east" },
    [H("east_wheel")]: { sceneId: "east" },
    [H("east_marks")]: { sceneId: "east" },
    [H("south_prints")]: { sceneId: "south" },
    [H("south_film")]: { sceneId: "south" },
    [H("south_voices")]: { sceneId: "south" },
    [H("west_step")]: { sceneId: "west", grants: { items: ["ep11_item_top"] } },
    [H("west_wrap")]: { sceneId: "west" },
    [H("west_board")]: { sceneId: "west" },
  },
  itemIds: ["ep11_item_top"],
  clueIds: ["ep11_c1", "ep11_c2", "ep11_c3", "ep11_t"],
  suspectIds: ["photo_owner", "laundry_owner", "bakery_owner"],
  claimIds: ["cart", "three", "backdrop"],
  statementRequires: { inspected: [H("south_voices")] },
  puzzles: {
    p1: { kind: "pick", options: ["groove", "knot", "poster", "awning"], answer: ["groove", "knot"], requires: { inspected: [H("east_photos")] }, grants: { evidence: ["ep11_c1"] },
      feedback: [
        { picked: "poster", text: "같은 극을 올린 다른 무대에도 이 종이를 붙일 수 있어. 무대 아래를 보자." },
        { picked: "awning", text: "차양은 가게마다 달라. 세 사진에 똑같이 남은 걸 골라 보자." },
      ] },
    p2: { kind: "order", sequence: ["a", "x", "b", "y", "c"], requires: { inspected: [H("east_marks"), H("south_prints")] }, grants: { evidence: ["ep11_c2"] },
      feedback: [{ wrongAt: 0, text: "개막 촬영표가 첫 칸에 오도록 놓자." }] },
    p3: { kind: "choice", answers: { turn: "keep", place: "below" }, requires: { items: ["ep11_item_top"] }, grants: { evidence: ["ep11_t"] },
      feedback: [{ when: { turn: "half" }, text: "왼쪽 홈이 오른쪽 빗금과 만났어." }] },
    p4: { kind: "claim", claimId: "cart", clueIds: ["ep11_c1", "ep11_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep11_c1", "ep11_c2", "ep11_c3"], readStatements: ["photo_owner", "laundry_owner", "bakery_owner"] }, grants: {},
      feedback: [
        { clueId: "ep11_c3", text: "그날 봤다는 사실만으로는 한 수레가 가게 사이를 지났는지 몰라." },
        { claimId: "backdrop", text: "가게 경계를 함께 담은 연결 컷이 있어. 사진관 한 곳에서만 찍었다면 그 컷은 나올 수 없지." },
      ] },
    p5: { kind: "choice", answers: { studio: "bag", laundry: "stream", bakery: "window" }, requires: { solved: ["p1", "p2", "p4"], inspected: [H("north_poster"), H("east_photos")] }, grants: {},
      feedback: [
        { wrongField: "studio", text: "첫 사진에서 토끼가 메고 나온 물건이 보여." },
        { wrongField: "laundry", text: "세탁소 앞 사진에는 파란 천이 출렁여." },
        { wrongField: "bakery", text: "빵집 주인은 토끼가 눈앞에서 지붕 창을 닫았다고 했어." },
      ] },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["바퀴 확대대에서 세 가게 사진의 아래쪽을 보자.", "헌 물건의 흠집과 끈 매는 버릇은 포스터보다 오래 남는다.", "왼쪽 바퀴 반달 홈과 왼쪽 차축 매듭을 고른다."],
    p2: ["간판 견본과 연속 촬영 사진을 곁에 놓자.", "개막에서 출발해 이웃 가게 두 곳이 같이 담긴 컷을 사이에 넣자.", "사진관 A → X → 세탁소 B → Y → 빵집 C."],
    p3: ["발판 사진이 아이들 발밑에서 뚝 잘렸다.", "종이 뒤쪽 사진의 프레임과 왼쪽 홈을 이어 보자.", "아래 사진을 돌리지 않고 그대로 아래에 붙이고 기록을 읽는다."],
    p4: ["같은 무대라는 단서와 실제 골목을 지난 단서가 각각 있다.", "바퀴 비교 결과와 인화지의 가게 경계를 골라 보자.", "‘수레 한 대와 따라가는 관객’ + 세 정차 사진의 같은 수레 + 이어진 이동 인화지."],
    p5: ["포스터 막 그림을 정차 사진과 비교하자.", "개막에 가방, 2막에 개울, 인사할 때 지붕 창이 보인다.", "사진관에 가방, 세탁소에 개울, 빵집에 지붕 창을 놓고 펼친다."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep11_t", trueNeedsRead: true },
};

export const EP11_SECRETS: EpisodeSecrets = {
  clues: {
    ep11_c1: { name: "세 정차 사진의 같은 수레", lines: ["세 사진 모두 왼쪽 바퀴 고무에 반달 홈 하나. 왼쪽 차축 매듭은 짧은 끝 두 갈래, 긴 끝 한 갈래다.", "토끼 무대의 바퀴와 매듭 위치까지 일치한다."] },
    ep11_c2: { name: "이어진 이동 인화지", lines: ["사진관 → 세탁소 → 빵집. 두 경계 사진에 점점이 찍힌 왼쪽 바퀴 자국과 같은 매듭이 이어진다.",
      "수레 손잡이 뒤의 관객들도 가게 경계를 함께 건넌다. 자국은 검은 바퀴 자국 속에 반달 모양으로 비어 있는 부분이다."] },
    ep11_c3: { name: "같은 날의 가족 기념사진", lines: ["같은 날 같은 공연을 본 가족. 촬영 장소와 무대 아래는 프레임 밖이다."],
      note: "날짜는 확인되지만, 무대가 몇 대였는지와 어디로 갔는지는 알 수 없다." },
    ep11_t: { name: "발판을 들고 따라간 아이", lines: ["“높은 창문을 지나면 앞에 놓고, 막이 내리면 뒤에 온 친구에게 건네기.”", "위아래를 맞춘 사진 속에서 한 아이가 자기 발판을 더 작은 아이 발밑으로 밀어 주고 있다."] },
  },
  items: {
    ep11_item_top: { name: "발판 사진 위쪽", description: "관객 발밑에서 뚝 잘린 사진. 왼쪽 아래 끝에 세로 홈 하나, 오른쪽 아래 끝에 짧은 빗금 둘. “높은 창문을 지나면……”까지 적혀 있다.", glyph: "paper" },
  },
  solvedNotes: {
    p1: "세 정차 사진의 수레는 왼쪽 바퀴의 반달 홈과 왼쪽 차축 매듭까지 같다. 무대는 한 대였다.",
    p2: "개막의 A, 사진관과 세탁소 사이 X, 개울의 B, 세탁소와 빵집 사이 Y, 인사의 C. 바퀴 자국과 관객 발길이 끊기지 않는다.",
    p3: "아래 절반을 돌리지 않고 밑에 붙이자 왼쪽 홈과 빗금이 제자리에서 이어졌다. 사진 설명의 뒷부분도 이어 읽을 수 있다.",
    p4: "수레의 흠집은 세 정차지에서 같고, 관객 발길은 그 사이 두 골목에서도 끊기지 않았다. 단추: “이 아이는 공연 중에 왜 이렇게 많이 걸었지?” “무대도 걸어갔으니까.”",
    p5: "사진관에 가방 멘 토끼, 세탁소에 천 개울, 빵집에 지붕 창. 접으면 세 가게가 포개지고, 펼치면 토끼의 길 한 줄이 된다.",
  },
  endings: {
    normal: { title: "무대 한 대, 골목 전체", text: "옛날에는 수레 무대 한 대가 사진관, 세탁소, 빵집 순으로 골목을 지났고, 관객이 그 뒤를 따라 걸었다.",
      scene: ["단추가 빈 장소 칸 위에 세 정거장의 길 그림을 붙인다.", "단추: “만들 건 무대 한 대, 초대할 곳은 골목 전체.”", "옛 공연 경로를 그린 답사용 지도가 완성됐다. 올해 포스터는 답사 뒤에 마감한다."] },
    true: { title: "낮은 발판", text: "옛날에는 수레 무대 한 대가 골목을 지났고, 관객이 그 뒤를 따라 걸었다. 작은 발판 하나도 함께 걸었다.",
      scene: ["지도를 완성한 뒤, 사진관 주인이 사진 속 그 발판을 카운터 아래에서 꺼낸다.", "단추는 발판에 앉아 지도를 한 번 더 본다. “이 높이에서는 빵집 지붕이 먼저 보이네.”"] },
  },
  bridge: { title: "옛 정차 자리의 화단",
    lines: ["토요일 아침, 빵집 앞에 답사를 나갔다가 옛 정차 자리를 채운 새 화단을 발견한다.", "단추: “꽃은 여기 있어야지. 그럼 우리 토끼는 올해 어디에 세울까?”"],
    quote: "사진관(가방 멘 토끼) → 세탁소(천 개울) → 빵집(지붕 창)" },
};
