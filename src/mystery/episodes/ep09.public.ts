// EP.09 — what the screens show (docs/plan-mystery-season2.md, EP.09).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[8, 42, 30, 63], [34, 42, 65, 63], [69, 41, 94, 63]],
  east: [[6, 40, 33, 64], [38, 36, 61, 63], [67, 38, 92, 64]],
  south: [[8, 38, 36, 62], [43, 37, 63, 62], [74, 39, 87, 62]],
  west: [[10, 35, 29, 65], [37, 33, 61, 65], [68, 36, 90, 60]],
};

const ACTS = [{ id: "1", label: "1막" }, { id: "2", label: "2막" }, { id: "3", label: "3막" }];
export const EP09: EpisodePublic = {
  episodeId: "ep09",
  number: "EP.09",
  title: "표 한 장으로 세 번 입장",
  tagline: "어린이 한 명 몫이라는 봉투에서 표가 세 장 나왔다.",
  estimate: "12~16분",
  goal: "한 아이의 입장권이 왜 세 장인지 밝혀, 토요일 공연에 쓸 표 견본을 만들자.",
  intro: [{ title: "시장 문방구 재단대",
    lines: ["단추와 함께 표가 든 봉투를 돌려주러 문방구에 들어선다. 주인이 납작한 봉투를 탁자 위에 턴다. 날짜가 같은 종이 세 장이 스르르 미끄러져 나온다.",
      "문방구 주인: “첫 공연 끝나고 한 아이가 맡긴 거야. ‘제 표 한 장이요’ 하고. 근데 세어 봐. 하나, 둘, 셋.”",
      "보리: “셋이 나란히 놓이니까 벌써 가족사진 같다. 가운데 애가 누구 닮았는지 봐도 돼?”",
      "단추: “올해도 아이가 한 번만 표를 받으면 끝까지 볼 수 있게 하고 싶어. 옛날엔 어떻게 썼을까?”"],
    quote: "조각마다 모서리에 ‘위 ↑’ 표시가 있다. 앞뒤는 버튼처럼 넘겨 보면 된다." }],
  scenes: scenes({ north: "재단대 쪽", east: "견본 진열장 쪽", south: "계산대 쪽", west: "인쇄기 쪽" }),
  ...places("ep09", {
    north: [
      ["envelope", "돌려받은 표 봉투", { lines: ["납작한 종이 봉투. 겉에 연필 글씨가 적혀 있다. 수첩에 옮겨 적었다."], quotes: ["첫 공연 / 어린이 한 명 몫 / 돌려받은 표"] }],
      ["tray", "표 조각 세 장", { lines: ["재단대 위 조각 세 장. 위 조각 A, 가운데 B, 아래 C. 앞뒤를 모두 확대했다."],
        table: { caption: "조각 자세히 보기 (위 ↑ 맞춤)", head: ["조각", "왼쪽 가장자리", "오른쪽 가장자리", "뚫린 구멍(받침판이 비침)", "인쇄된 잉크 무늬", "뒷그림"], rows: [
          ["A", "뜯김 · 작은 별의 오른쪽 반쪽", "뜯김 · 쌍별의 왼쪽 반쪽", "물결 모양", "세모 무늬", "개울의 물수제비"],
          ["B", "뜯김 · 쌍별의 오른쪽 반쪽", "둥근 바깥 모서리", "동그라미 모양", "물결 무늬", "현관등 켜진 집"],
          ["C", "곧은 바깥 테두리", "뜯김 · 작은 별의 왼쪽 반쪽", "세모 모양", "동그라미 무늬", "바깥으로 나서는 토끼"]] } }],
      ["lightbox", "비침판", { lines: ["아래에서 빛이 올라오는 비침판. 왼쪽·가운데·오른쪽 칸에 조각을 한 장씩 놓고 이어 보자."],
        after: ["세 조각이 한 장으로 이어져 있다. 이어진 절취선은 수첩에 적었다."],
        widget: { kind: "order", puzzleId: "p1", slots: ["왼쪽", "가운데", "오른쪽"], submit: "이어 보기", wrong: "별을 하나 이었어도 반대쪽 테두리가 맞는지 봐.",
          cards: [{ id: "a", label: "조각 A" }, { id: "b", label: "조각 B" }, { id: "c", label: "조각 C" }] } }],
    ],
    east: [
      ["sample", "인쇄 견본", { lines: ["진열장 속 같은 표의 인쇄 견본. 왼쪽은 곧은 테두리, 오른쪽은 둥근 바깥 모서리다."], quotes: ["위 ↑를 맞추고 잘린 별을 이으세요."] }],
      ["legend", "검표 판독표", { lines: ["옛 검표 담당자의 판독표. 현장에서는 막마다 해당 펀치를 한 번씩 찍었다."],
        table: { caption: "검표 펀치", head: ["막", "펀치 모양"], rows: [["1막", "세모"], ["2막", "물결"], ["3막", "동그라미"]] } }],
      ["decoder", "검표 자국 대조판", { lines: ["조각마다 뚫린 구멍을 판독표와 대 보고, 몇 막에서 찍힌 것인지 적는 칸이 세 개 있다."],
        widget: { kind: "choice", puzzleId: "p2", submit: "판독 결과 적기", wrong: "잉크로 찍은 무늬는 검표 구멍이 아니야. 종이 너머로 받침판이 보이는 자국을 봐.", fields: [
          { id: "a", label: "조각 A의 구멍", options: ACTS }, { id: "b", label: "조각 B의 구멍", options: ACTS }, { id: "c", label: "조각 C의 구멍", options: ACTS }] } }],
    ],
    south: [
      ["witness", "진술 카드", { lines: ["질문 카드: ‘한 장을 어떻게 썼을까?’ 세 사람의 이야기를 들어 보자."], widget: { kind: "statements" } }],
      ["pocket", "봉투 속주머니", { lines: ["봉투 안쪽에 작은 속주머니가 있다. ‘내가 고른 자리’라고 쓴 반투명 종이가 들어 있다."], after: ["속주머니는 비었다. 반투명 종이는 가방에 넣었다."] }],
      ["lamp", "엽서 등", { lines: ["계산대 옆 작은 등. 반투명 종이를 엽서 위에 겹쳐 비춰 볼 수 있다."],
        widget: { kind: "choice", puzzleId: "p3", submit: "겹쳐 비춰 보기", wrong: "바늘구멍이 맞지 않아. 종이를 떼어 다른 엽서에 올려 보자.", pieces: ["ep09_item_tracing"], fields: [
          { id: "postcard", label: "반투명 종이를 올릴 엽서", options: [{ id: "flower", label: "꽃 벤치" }, { id: "umbrella", label: "우산 벤치" }, { id: "bird", label: "새 벤치" }] }] } }],
    ],
    west: [
      ["postcards", "어린이 엽서첩", { lines: ["어린이용 그림 엽서 세 종. 모서리에 바늘구멍이 있다."],
        table: { caption: "엽서 모서리의 바늘구멍", head: ["엽서", "바늘구멍"], rows: [["꽃 벤치", "두 개"], ["우산 벤치", "삼각형으로 세 개"], ["새 벤치", "일렬로 세 개"]] } }],
      ["press", "복사 견본 인쇄기", { lines: ["새 공연용 표 견본을 뽑는 인쇄기. 빈 견본의 왼쪽 칸부터 그림 타일을 놓고 인쇄한 뒤 점선 두 곳을 접는다."],
        widget: { kind: "order", puzzleId: "p5", slots: ["왼쪽 칸", "가운데 칸", "오른쪽 칸"], submit: "인쇄하고 점선 접기", wrong: "펼쳤을 때 이야기 순서가 어긋나.",
          cards: [{ id: "lamp", label: "현관등" }, { id: "ripple", label: "물수제비" }, { id: "rabbit", label: "문 밖의 토끼" }] },
        exit: { confirm: "단추에게 건네기", unlocked: ["견본이 접혀 있다. 단추에게 건네면 조사가 끝난다."] } }],
      ["counter", "완성본 안내", { lines: ["문방구 주인이 쓰는 완성본 안내문."], quotes: ["표를 펼치면 집을 나서고, 개울을 건너고, 집에 닿습니다. 바깥쪽에는 표지를 세우세요."] }],
    ],
  }, BOXES),
  suspects: [
    person("stationer", "언제 받은 건지 기억해. 아이가 연필 한 자루도 같이 맡겼는데 세 장 사이에 끼워 뒀더라고."),
    person("suspect_bori", "같은 날 인쇄한 종이는 색이 같을 수 있어. 하지만 손으로 뜯은 자리가 한 별을 두 조각으로 나눈 건 맞춰 봐야 알지."),
    person("danchu", "옛 안내에선 검표가 끝나면 그 막의 표 조각을 손님에게 돌려줬대. ‘끝나고 뒷그림도 봐 주세요’라고 쓰여 있어."),
  ],
  deduction: { question: "종이 세 장은 어떻게 쓰였을까?", wrong: "결론과 두 기록이 서로 맞지 않아. 한 장이었다는 증거와 실제로 쓴 흔적을 하나씩 골라 보자.",
    claims: [{ id: "friends", label: "세 친구의 좌석표" }, { id: "one", label: "한 아이의 한 장짜리 3막 관람권" }, { id: "postcards", label: "문방구 사은 엽서 세 장" }] },
  exitLocked: "종이 세 장의 쓰임을 먼저 밝혀 주세요",
  leaveNotice: "아직 펼쳐 보지 않은 엽서가 있어요. 지금 건네도 사건 해결은 완료돼요.",
  hintTopics: { p1: "비침판", p2: "검표 자국", p3: "숨은 흔적", p4: "최종 추리", p5: "새 표 인쇄" },
};
