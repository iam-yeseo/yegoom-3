// EP.07 — the judging side (docs/plan-mystery-season2.md, EP.07). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep07_${name}`;
export const EP07_RULES: EpisodeRules = {
  episodeId: "ep07",
  contentVersion: "2026-12-01.1",
  startScene: "north",
  hotspots: {
    [H("north_strip")]: { sceneId: "north" },
    [H("north_camera")]: { sceneId: "north" },
    [H("north_counter")]: { sceneId: "north", grants: { items: ["ep07_item_paper"] } },
    [H("east_window")]: { sceneId: "east" },
    [H("east_sampler")]: { sceneId: "east" },
    [H("east_match")]: { sceneId: "east" },
    [H("south_bench")]: { sceneId: "south", grants: { evidence: ["ep07_c3"] } },
    [H("south_shutter")]: { sceneId: "south" },
    [H("south_badge")]: { sceneId: "south" },
    [H("west_statements")]: { sceneId: "west" },
    [H("west_caseboard")]: { sceneId: "west" },
    [H("west_gift")]: { sceneId: "west" },
  },
  itemIds: ["ep07_item_paper"],
  clueIds: ["ep07_c1", "ep07_c2", "ep07_c3", "ep07_t"],
  suspectIds: ["guest", "suspect_dudu", "photo_owner"],
  claimIds: ["extra", "mirror", "dudu"],
  statementRequires: { inspected: [H("west_statements")] },
  puzzles: {
    p1: { kind: "choice", answers: { from: "3", to: "4", change: "mirror" },
      requires: { inspected: [H("north_strip"), H("south_badge"), H("south_shutter")] }, grants: { evidence: ["ep07_c1"] } },
    p2: { kind: "choice", answers: { doll: "rabbit", stitch: "moon2" },
      requires: { inspected: [H("east_window"), H("east_sampler"), H("north_strip")] }, grants: { evidence: ["ep07_c2"] } },
    p3: { kind: "choice", answers: { envelope: "photo" }, requires: { items: ["ep07_item_paper"] }, grants: { evidence: ["ep07_t"] },
      feedback: [{ when: { envelope: "poster" }, text: "포스터 봉투 안에는 벌써 다음 공연 안내가 있어." }] },
    p4: { kind: "claim", claimId: "mirror", clueIds: ["ep07_c1", "ep07_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep07_c1", "ep07_c2", "ep07_c3"], readStatements: ["guest", "suspect_dudu", "photo_owner"] }, grants: {},
      feedback: [
        { clueId: "ep07_c3", text: "의자에 누가 앉았는지는 알겠어. 두 사람 사이에 맞은편이 찍힌 경로도 보여 줄래?" },
        { claimId: "dudu", text: "두 사람의 자리 기록을 다시 봐. 그 컷의 두두는 두 손 모두 호빵 근무 중이었어." },
        { claimId: "extra", text: "사진관 주인은 촬영 내내 옆에 있었어. 셔터 뒤에 누가 더 있었다면 먼저 봤겠지." },
      ] },
    p5: { kind: "choice", answers: { latch: "middle", signal: "rabbit" }, requires: { solved: ["p1", "p2", "p4"] }, grants: {},
      feedback: [
        { when: { latch: "folded" }, text: "지금 찍힌 것: 두 사람 사이에 나무판만 보여. 거울이 접혀 있어." },
        { when: { latch: "wall" }, text: "지금 찍힌 것: 두 사람 사이에 천장 조명이 비쳐. 거울이 너무 누웠어." },
        { when: { signal: "fox" }, text: "지금 찍힌 것: 거울 속 손목의 기운 자국이 달라. 매듭이 하나뿐이야." },
        { when: { signal: "empty" }, text: "지금 찍힌 것: 거울 속 인형극 창이 비어 있어. 팻말만 뒤집혀 보여." },
      ] },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["원본 오른쪽 가장자리에서 주인의 소매를 찾자.", "소매가 나온 뒤 글씨가 뒤집혀 나타나는 두 장을 이어 보자.", "③ → ④ → 거울 속 뒤집힌 글씨."],
    p2: ["동쪽 견본의 손목을 확대하자.", "반달 무늬뿐 아니라 끝 매듭 수도 맞아야 한다.", "토끼 + 반달 두 매듭."],
    p3: ["출력대 봉투에 여분 인화지가 있다.", "서쪽 전달구에서 같은 용도의 봉투를 고르자.", "여분 인화지 → 오늘 함께 찍은 사진 봉투 → 봉투 안쪽 기록 읽기."],
    p4: ["손의 주인과 손이 찍힌 경로를 구분하자.", "수선 견본은 주인을, 거울과 팻말은 경로를 증명한다.", "맞은편 토끼 인형이 덧문 거울에 비쳤다 + 덧문이 움직인 두 컷 + 수선 견본 대조."],
    p5: ["세 걸쇠를 하나씩 움직이면 거울에 비치는 풍경이 달라진다.", "인형극 창이 보이는 위치에서 같은 인형에게 같은 포즈를 부탁하자.", "가운데 걸쇠 → 토끼 브이 → 촬영."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep07_t", trueNeedsRead: true },
};

export const EP07_SECRETS: EpisodeSecrets = {
  clues: {
    ep07_c1: { name: "덧문이 움직인 두 컷", lines: ["③ 오른쪽 끝에 사각 패치 소매가 덧문을 민다.", "④ 두 의자 사이의 은색 테두리 안에 좌우가 뒤집힌 ‘영업 중’ 팻말과 브이 손이 함께 보인다."] },
    ep07_c2: { name: "수선 견본 대조", lines: ["넷째 컷 손목의 반달 바느질과 끝에서 두 번 묶인 실이 맞은편 극장의 토끼 인형 견본과 일치한다.", "인형극 창 옆에는 같은 모양의 팻말이 서 있다."] },
    ep07_c3: { name: "두 사람의 자리", lines: ["두 의자 간격은 모든 사진에서 같다. 두두는 양손에 호빵을 들었다."],
      note: "두두를 제외할 수는 있지만, 거울 속 손의 주인을 특정하지는 못한다." },
    ep07_t: { name: "두 번째 사진의 주인", lines: ["“토끼 손을 끼우고 다 같이 인사하면 늘 사진 밖에 있었지. 사진 한 장쯤은 나도 갖고 싶다.”", "— 단추, 공연팀 봉투 안쪽"] },
  },
  items: {
    ep07_item_paper: { name: "여분 인화지", description: "출력대 봉투에 남아 있던 길쭉한 네 컷용 인화지 한 장. 사진 한 장을 더 뽑을 수 있다.", glyph: "paper" },
  },
  solvedNotes: {
    p1: "③에서 주인의 소매가 덧문을 밀었고, 바로 다음 ④에서 뒤집힌 글씨가 나타났다. 덧문이 움직인 두 컷을 수첩에 적었다.",
    p2: "반달 바느질, 끝에서 두 번 묶인 매듭. 넷째 컷의 손은 맞은편 극장의 토끼 인형과 같다.",
    p3: "‘오늘 함께 찍은 사진’ 봉투를 펼치자 안쪽에 연필 글씨가 보인다. 여분 인화지는 마지막에 건넬 사진 자리로 남겨 두었다.",
    p4: "손과 글씨가 같은 작은 거울 면 안에서 나타났다. 수선 자국은 손의 주인을, 덧문이 움직인 두 컷은 맞은편이 찍힌 경로를 보여 준다. 저 팻말 옆에서 인사한 손님이라면 의자에 앉을 필요가 없었다.",
    p5: "덧문을 가운데 걸쇠에 걸고, 창 건너 단추에게 신호를 보냈다. 단추: “셋 하면 토끼도 브이!” 셔터를 눌렀다. 두 사람 사이 거울에 뒤집힌 ‘영업 중’과 반달 두 매듭 손이 함께 들어왔다.",
  },
  endings: {
    normal: { title: "세 번째 손님", text: "네 번째 컷의 손은 덧문 거울에 비친 맞은편 토끼 인형의 인사였다.",
      scene: ["손님이 새 인화지와 원본을 겹쳐 본다. 브이의 두 손끝이 포개진다.", "손님: “우리 사진에 들어온 거, 이제 보니까 인사였네요.”", "손님은 사진을 들고 창 건너 단추에게 손을 흔든다."] },
    true: { title: "같이 찍었으니까", text: "네 번째 컷의 손은 덧문 거울에 비친 맞은편 토끼 인형의 인사였다. 그리고 사진은 한 장 더 나왔다.",
      scene: ["재현한 사진이 한 장 더 나온다. 손님이 전달구에서 봉투를 받아 골목을 건넌다.", "인형극 창 밑으로 사진을 밀어 넣는다. 손님: “같이 찍었으니까 너도 한 장.”", "반달 자국이 있는 손이 봉투를 챙긴다. 두두는 호빵을 내려놓고 한 박자 늦게 브이를 한다."] },
  },
  bridge: { title: "달이 없는 무대",
    lines: ["단추가 창을 열고 토끼 손을 벗는다.", "단추: “무대 좀 봐주실래요? 토끼는 찾았는데 이번엔 달이 없어졌거든요.”"],
    quote: "토요일, 달토끼의 귀갓길" },
};
