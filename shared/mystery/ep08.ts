// EP.08 — the judging side (docs/plan-mystery-season2.md, EP.08). Spoilers.
import type { EpisodeRules, EpisodeSecrets } from "./types";

const H = (name: string) => `ep08_${name}`;
export const EP08_RULES: EpisodeRules = {
  episodeId: "ep08",
  contentVersion: "2026-12-01.1",
  startScene: "north",
  hotspots: {
    [H("north_poster")]: { sceneId: "north" },
    [H("north_rack")]: { sceneId: "north" },
    [H("north_tags")]: { sceneId: "north" },
    [H("east_window")]: { sceneId: "east" },
    [H("east_sign")]: { sceneId: "east" },
    [H("east_compare")]: { sceneId: "east" },
    [H("south_view")]: { sceneId: "south" },
    [H("south_turn")]: { sceneId: "south" },
    [H("south_notes")]: { sceneId: "south" },
    [H("west_box")]: { sceneId: "west", grants: { evidence: ["ep08_c3"] } },
    [H("west_seat")]: { sceneId: "west", grants: { items: ["ep08_item_firstline"] } },
    [H("west_guestbook")]: { sceneId: "west" },
  },
  itemIds: ["ep08_item_firstline"],
  clueIds: ["ep08_c1", "ep08_c2", "ep08_c3", "ep08_t"],
  suspectIds: ["danchu", "bakery_owner", "old_viewer"],
  claimIds: ["painted", "sign", "clock"],
  statementRequires: { inspected: [H("south_notes")] },
  puzzles: {
    p1: { kind: "order", sequence: ["fern", "vine", "tree"], requires: { inspected: [H("north_poster"), H("north_tags")] }, grants: { evidence: ["ep08_c1"] } },
    p2: { kind: "choice", answers: { marks: "both", origin: "bakery" },
      requires: { inspected: [H("north_poster"), H("east_window"), H("east_sign")] }, grants: { evidence: ["ep08_c2"] } },
    p3: { kind: "choice", answers: { half: "head" }, requires: { items: ["ep08_item_firstline"] }, grants: { evidence: ["ep08_t"] } },
    p4: { kind: "claim", claimId: "sign", clueIds: ["ep08_c1", "ep08_c2"],
      requires: { solved: ["p1", "p2"], readClues: ["ep08_c1", "ep08_c2", "ep08_c3"], readStatements: ["danchu", "bakery_owner", "old_viewer"] }, grants: {},
      feedback: [
        { clueId: "ep08_c3", text: "빈 상자만으로는 달의 정체를 특정할 수 없어. 관객이 보는 구멍과 그 뒤에 올 물체를 짝지어 보자." },
        { claimId: "painted", text: "판에 그린 달이라면 일어선 뒤에도 보였겠지. 옛 관객은 일어서자 하늘만 보였다고 했어." },
      ] },
    p5: { kind: "choice", answers: { eye: "low", direction: "right" }, requires: { solved: ["p1", "p2", "p4"], inspected: [H("south_view")] }, grants: {},
      feedback: [
        { when: { eye: "high" }, text: "위쪽 안내선에서는 판의 위 테두리가 달 자리를 가려." },
        { when: { eye: "back" }, text: "무대 뒤에서는 숲 판의 뒷면만 보여. 관객 자리에서 확인하자." },
        { when: { direction: "left" }, text: "둥근 창 안에 꽃집 차양 끝만 들어와." },
        { when: { direction: "front" }, text: "둥근 창 안이 빈 하늘이야." },
      ] },
  },
  combines: [],
  uses: [],
  hints: {
    p1: ["포스터 속 덩굴의 양 끝이 어디로 숨는지 보자.", "고사리가 덩굴을 덮고 덩굴은 나무 밑동을 덮는다.", "관객 앞부터 고사리 → 덩굴 → 나무."],
    p2: ["달 가장자리에는 홈과 이음새가 있다.", "7시 V홈과 3시 이음새가 모두 있어야 한다.", "두 표시를 모두 고르고 빵집 간판을 고른다."],
    p3: ["발판 밑 종이에 낙서의 첫 절반이 남아 있다.", "꼬인 머리핀과 뒤통수의 선이 이어지는 장을 보자.", "첫 줄 + ‘내 뒤통수를 봤다’ → 기록 읽기."],
    p4: ["숲 너머를 볼 수 있는 증거, 밖에서 달 역할을 한 물건의 증거를 찾자.", "세 판은 시선을 열고 테두리 자국은 빵집을 가리킨다.", "간판을 보름달처럼 보이게 했다 + 관람구에서 본 세 판 + 달과 간판의 같은 가장자리."],
    p5: ["관람구 사진에서 어린 관객의 눈높이를 보자.", "낮은 구멍에 눈을 대고 창 건너 간판이 들어올 때까지 돌리자.", "낮은 관람구 → 오른쪽(빵집) → 막 올리기."],
  },
  ending: { requires: ["p1", "p2", "p4", "p5"], trueEvidenceId: "ep08_t", trueNeedsRead: true },
};

export const EP08_SECRETS: EpisodeSecrets = {
  clues: {
    ep08_c1: { name: "관람구에서 본 세 판", lines: ["고사리 잎이 덩굴 끝을 가리고 덩굴이 나무 밑동을 가린다.",
      "앞 고사리·가운데 덩굴·뒤 나무를 꽂으면 낮은 관람구에서 세 판의 뚫린 자리가 한 개의 둥근 창으로 포개진다. 밖으로 종이 표식을 넣으면 창 너머에서 그대로 보인다."] },
    ep08_c2: { name: "달과 간판의 같은 가장자리", lines: ["포스터 속 달과 빵집 간판에는 7시 방향의 V자 홈과 3시 방향의 짧은 세로 이음새가 함께 있다.", "두 윤곽을 겹치면 홈과 이음새가 동시에 맞는다."] },
    ep08_c3: { name: "소품 상자 바닥", lines: ["세 판과 토끼·지붕은 각자 제자리에 있다. 이번 상자에서 달 전용 보관 홈은 보이지 않는다."],
      note: "상자가 온전하다는 보조 자료. 달의 정체는 말해 주지 않는다." },
    ep08_t: { name: "할아버지가 본 첫 그림", lines: ["“나는 달을 봤고 할아버지는 내 뒤통수를 봤다. 집에 가서 내 그림으로 달을 보여 드렸다.”", "낙서첩 한 면에 둥근 달 그림, 그 아래 마주 보는 사람 둘."] },
  },
  items: {
    ep08_item_firstline: { name: "첫 줄 카드", description: "“나는 달을 봤고 할아버지는…” 여기서 끊긴 반쪽 메모. 남은 그림 반쪽에 커다란 둥근 뒷머리와 꼬인 머리핀이 보인다.", glyph: "paper" },
  },
  solvedNotes: {
    p1: "앞에 고사리, 가운데 덩굴, 뒤에 나무. 낮은 관람구로 들여다보니 세 판의 구멍이 하나의 둥근 창으로 포개졌다.",
    p2: "달의 7시 V홈과 3시 이음새가 빵집 간판과 동시에 맞는다.",
    p3: "머리핀과 뒤통수 선이 맞은편 장으로 그대로 이어진다. 낙서첩 그 장을 펼쳤다.",
    p4: "세 판은 관객 눈높이에 둥근 창을 열고, 그 너머의 빵집 간판이 달 역할을 했다. 단추: “무대 상자에 빵집까지 넣을 수는 없었겠네요.”",
    p5: "낮은 관람구, 오른쪽. 막을 올리자 종이 숲 사이 둥근 창에 빵집 간판이 꼭 찼다. 토끼가 그 아래로 지나간다.",
  },
  endings: {
    normal: { title: "숲 위에 뜬 간판", text: "옛 무대의 보름달은 종이 숲 너머로 보이던 빵집 간판이었다.",
      scene: ["작업대 위로 둥근 달이 떠오른다. 단추는 토끼를 숲 사이로 걸어 보낸다.", "단추는 새 포스터의 달 자리를 비워 둔다. “저 자리는 빵집에 맡길게요.”"] },
    true: { title: "내 그림 속의 달", text: "옛 무대의 보름달은 종이 숲 너머로 보이던 빵집 간판이었다. 그리고 달을 본 높이는 사람마다 달랐다.",
      scene: ["단추가 낙서첩을 낮은 관람구 옆에 펼쳐 둔다. 손님은 거기서 본 자기 눈높이의 장면을 그린다.",
        "보리가 높은 자리에서 그림을 건네받는다. “난 위에서 네 뒤통수 봤어. 근데 덕분에 달도 봤네.”"] },
  },
  bridge: { title: "어린이 한 명 몫",
    lines: ["단추가 포스터의 ‘첫 공연 장소’ 칸을 가리킨다. “사진관·세탁소·빵집에서 전부 자기 가게 앞이었다고 해요. 어느 자리에 무대를 세워야 하죠?”",
      "문방구 주인이 옛 표 세 장을 봉투째 보낸다. 겉에는 ‘어린이 한 명 몫’이라고 쓰였다.", "{player}: “한 사람이 왜 세 장을 갖고 있었지?”"],
    quote: "첫 공연 / 어린이 한 명 몫 / 돌려받은 표" },
};
