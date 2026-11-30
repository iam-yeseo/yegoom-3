// EP.01 — what the screens show: scenes, hotspots and the words printed on
// things in the room. Prototype content (docs/plan-mystery.md). Nothing here
// judges an answer; rules and rewards live in ep01.fixture.ts.
import type { Hotspot, PuzzleId, SceneId } from "../../../shared/mystery/types";

export type HotspotView = "door" | "clock" | "case" | "note" | "drawer" | "underdesk" | "sofa" | "suspects" | "photo" | "books" | "wallnote" | "safe";
export interface HotspotText {
  title: string;
  /** Shown the first time and afterwards. */
  lines: readonly string[];
  /** Replaces `lines` once whatever was here has been taken or opened. */
  after?: readonly string[];
  /** Words written on the thing itself, shown as a note. */
  quote?: string;
}
export type ItemGlyph = "battery" | "uv-off" | "uv-on" | "key" | "kuji";
export type SymbolGlyph = "star" | "moon" | "heart";

export const EP01 = {
  episodeId: "ep01" as const,
  number: "EP.01",
  title: "사라진 황금 쿠지",
  tagline: "황금 쿠지가 사라졌다. 방 안의 단서를 모아 누가 옮겼는지 밝히고 탈출하라.",
  estimate: "7~15분",
  intro: [
    { title: "사건 접수",
      lines: ["오늘의 황금 쿠지 추첨 직전, 전시함이 비어 있다.", "정리하러 들어온 예굼방의 문까지 자동으로 잠겨 버렸다. 문 옆에는 안내문이 붙어 있다."],
      quote: "분실물 회수 후 비상키와 관리 암호로 나가 주세요. 시설은 정상입니다. 운영만 조금 이상합니다." },
    { title: "조사 방법",
      lines: ["화면 속 물건을 누르면 조사해요. 잘 안 보이면 아래 ‘조사 대상’ 목록에서 골라도 돼요.",
        "좌우 버튼으로 방의 네 방향을 둘러봐요.",
        "가방에서 아이템을 고른 뒤, 쓰고 싶은 대상을 누르면 사용해요.",
        "모은 기록과 진술은 수첩에서 언제든 다시 읽을 수 있어요.",
        "막히면 힌트를 열어요. 무료지만, 몇 단계나 봤는지는 기록에 남아요."] },
  ],
  scenes: {
    north: { name: "북쪽", caption: "출입문 쪽" },
    east: { name: "동쪽", caption: "책상 쪽" },
    south: { name: "남쪽", caption: "소파 쪽" },
    west: { name: "서쪽", caption: "책장 쪽" },
  } satisfies Record<SceneId, { name: string; caption: string }>,
  hotspots: [
    // Measured on the room pictures (public/mystery/ep01/room-*.webp). The door's box takes in the control box beside it.
    { id: "north_door", sceneId: "north", label: "출입문", rect: { x: 0.31, y: 0.21, width: 0.36, height: 0.59 }, actionId: "door" },
    { id: "north_clock", sceneId: "north", label: "멈춘 시계", rect: { x: 0.06, y: 0.12, width: 0.215, height: 0.3 }, actionId: "clock" },
    { id: "north_case", sceneId: "north", label: "빈 전시함", rect: { x: 0.72, y: 0.3, width: 0.22, height: 0.51 }, actionId: "case" },
    { id: "east_note", sceneId: "east", label: "책상 메모", rect: { x: 0.275, y: 0.28, width: 0.215, height: 0.22 }, actionId: "note" },
    { id: "east_drawer", sceneId: "east", label: "잠긴 서랍", rect: { x: 0.5, y: 0.54, width: 0.38, height: 0.21 }, actionId: "drawer" },
    { id: "east_underdesk", sceneId: "east", label: "책상 아래", rect: { x: 0.14, y: 0.56, width: 0.35, height: 0.25 }, actionId: "underdesk" },
    { id: "south_sofa", sceneId: "south", label: "소파", rect: { x: 0.05, y: 0.5, width: 0.49, height: 0.33 }, actionId: "sofa" },
    { id: "south_suspects", sceneId: "south", label: "인물 카드", rect: { x: 0.56, y: 0.13, width: 0.35, height: 0.33 }, actionId: "suspects" },
    { id: "south_photo", sceneId: "south", label: "사진과 배송표", rect: { x: 0.14, y: 0.13, width: 0.27, height: 0.35 }, actionId: "photo" },
    { id: "west_books", sceneId: "west", label: "기호 책", rect: { x: 0.115, y: 0.17, width: 0.28, height: 0.64 }, actionId: "books" },
    { id: "west_note", sceneId: "west", label: "벽 쪽 메모", rect: { x: 0.485, y: 0.16, width: 0.18, height: 0.28 }, actionId: "wallnote" },
    { id: "west_safe", sceneId: "west", label: "금고", rect: { x: 0.64, y: 0.48, width: 0.25, height: 0.34 }, actionId: "safe" },
  ] satisfies (Hotspot & { actionId: HotspotView })[] as readonly (Hotspot & { actionId: HotspotView })[],
  hotspotText: {
    north_door: { title: "출입문", lines: ["자동잠금 장치가 걸려 꿈쩍도 하지 않는다.", "손잡이 옆에 덮개 달린 패널이 있다. 덮개에는 작은 열쇠 구멍이 보인다."],
      quote: "분실물 회수 후 비상키와 관리 암호로 나가 주세요. 시설은 정상입니다. 운영만 조금 이상합니다." },
    north_clock: { title: "멈춘 시계", lines: ["벽시계가 멈춰 있다. 초침도 미동이 없다."] },
    north_case: { title: "빈 전시함", lines: ["황금 쿠지를 올려 두던 전시함. 받침대만 덩그러니 남았다.", "받침대 옆에 카드 한 장이 꽂혀 있다."],
      after: ["받침대만 덩그러니 남은 전시함. 카드는 이미 챙겼다."] },
    east_note: { title: "책상 메모", lines: ["책상 위에 메모지가 붙어 있다."],
      quote: "서랍 번호는 멈춘 시각. 오전·오후 구분 없이 시 두 자리, 분 두 자리. 네 칸을 모두 채울 것." },
    east_drawer: { title: "잠긴 서랍", lines: ["네 자리 숫자 자물쇠가 달린 서랍."], after: ["서랍이 열려 있다. 안에 있던 것은 모두 챙겼다."] },
    east_underdesk: { title: "책상 아래", lines: ["책상 아래에 손전등 하나가 굴러다닌다.", "스위치를 눌러도 켜지지 않는다. 배터리 칸이 비어 있다."],
      after: ["책상 아래에는 이제 먼지뿐이다. 먼지는 사건과 무관하다."] },
    south_sofa: { title: "소파", lines: ["푹신한 소파. 쿠션 사이에 종이 한 장이 끼어 있다."], after: ["푹신하다. 수사 중만 아니었다면 눕고 싶다."] },
    south_suspects: { title: "인물 카드", lines: ["오늘 예굼방에 있던 세 사람의 카드. 눌러서 진술을 들어 보자."] },
    south_photo: { title: "사진과 배송표", lines: ["벽에 걸린 단체 사진. 세 사람 모두 브이를 하고 있다.", "그 아래에는 간식 배송표가 붙어 있다."],
      quote: "간식 배송표 — 21:10 쿠키 1상자 수령. 서명: 두두." },
    west_books: { title: "기호 책", lines: ["책장에 꽂힌 책 세 권의 책등에 기호와 숫자가 적혀 있다."] },
    west_note: { title: "벽 쪽 메모", lines: ["벽에 메모 한 장이 붙어 있다."], quote: "별 → 달 → 하트 순서로 잠근다." },
    west_safe: { title: "금고", lines: ["세 자리 숫자를 누르는 금고. 문에 별, 달, 하트 스티커가 나란히 붙어 있다."], after: ["금고가 열려 있다. 안에 있던 것은 모두 챙겼다."] },
  } as Record<string, HotspotText>,
  /** The stopped clock, drawn exactly by code (never read from a picture). In the
   * north picture its blank face is centred at (cx, cy) with radius r, as fractions
   * of the frame's width (cy of its height); the hands are laid over it there. */
  clock: { hour: 9, minute: 15, label: "09:15", sceneId: "north" as SceneId, cx: 0.1671, cy: 0.2758, r: 0.0739 },
  /** The spines of the three books: symbol, its name and the number beside it. */
  symbols: [
    { glyph: "star", name: "별", value: 4 },
    { glyph: "moon", name: "달", value: 2 },
    { glyph: "heart", name: "하트", value: 7 },
  ] as readonly { glyph: SymbolGlyph; name: string; value: number }[],
  /** How many digits each keypad takes. */
  codeLength: { p1: 4, p2: 3, p5: 4 } as Record<"p1" | "p2" | "p5", number>,
  items: {
    item_uv_body: { name: "UV 손전등 (꺼짐)", description: "스위치를 눌러도 켜지지 않는다. 배터리 칸이 비어 있다.", glyph: "uv-off" },
    item_battery: { name: "배터리", description: "서랍에서 나온 건전지. 아직 쓸 만해 보인다.", glyph: "battery" },
    item_uv_ready: { name: "UV 손전등", description: "보랏빛이 켜진다. 눈에 보이지 않던 것을 비춰 볼 수 있다.", glyph: "uv-on" },
    item_exit_key: { name: "비상키", description: "‘출입문 패널’이라는 꼬리표가 달린 작은 열쇠.", glyph: "key" },
    item_golden_kuji: { name: "황금 쿠지", description: "오늘의 주인공. 봉인된 상자 안에 얌전히 들어 있었다.", glyph: "kuji" },
  } as Record<string, { name: string; description: string; glyph: ItemGlyph }>,
  suspects: [
    { id: "suspect_momo", name: "모모", role: "행사 담당", statement: "9시 정각에는 황금 쿠지가 전시함에 있었어." },
    { id: "suspect_bori", name: "보리", role: "소품 담당", statement: "빈 상자를 금고에 옮겼을 뿐이야." },
    { id: "suspect_dudu", name: "두두", role: "간식 담당", statement: "상자 대신 쿠키를 지켰어. 거의 경호였지." },
  ] as readonly { id: string; name: string; role: string; statement: string }[],
  deduction: {
    question: "황금 쿠지가 든 상자를 금고로 옮긴 사람은?",
    wrong: "선택한 기록으로는 그 사람의 행동을 설명하기 어려워. 상자 번호와 봉인을 다시 보자.",
  },
  door: {
    locked: "사건 정리를 먼저 마쳐 주세요",
    panel: ["덮개가 열리고 숫자 패널이 나타났다. 네 자리 관리 번호를 누르면 잠금이 풀린다."],
    unlocked: ["잠금이 풀렸다. 이제 나갈 수 있다."],
    leaveNotice: "아직 조사하지 않은 흔적이 있어요. 지금 나가도 사건 해결은 완료돼요.",
  },
  /** Hint topics, named without giving anything away. */
  hintTopics: { p1: "잠긴 서랍", p2: "금고", p3: "숨은 흔적", p4: "최종 추리", p5: "출입문" } satisfies Record<PuzzleId, string>,
  hintLevels: ["볼 곳", "연결", "해답"] as const,
};
export type Episode = typeof EP01;
export const hotspotById = (id: string) => EP01.hotspots.find(hotspot => hotspot.id === id);
