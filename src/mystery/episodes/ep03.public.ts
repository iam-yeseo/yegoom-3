// EP.03 — what the screens show (docs/plan-mystery-season1.md §6).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[5.5, 22, 36, 75.7], [39.3, 24.7, 69, 77.3], [74.2, 21.7, 93, 60.3]],
  east: [[3.2, 40.7, 30.8, 75.7], [34.3, 31.7, 65.3, 54.9], [69.2, 41.1, 96.5, 75.7]],
  south: [[5, 29.3, 30.8, 78], [35.7, 27.3, 66, 55.7], [71.5, 35.7, 94, 54.9]],
  west: [[7.8, 22.9, 29.2, 73.3], [34, 46.7, 64.5, 74.4], [69.5, 30.1, 93.3, 72.3]],
};

export const EP03: EpisodePublic = {
  episodeId: "ep03",
  number: "EP.03",
  title: "새벽 3시의 편의점",
  tagline: "새벽 3시, 손님 없는 편의점. 소포는 있는데 받을 사람이 없다.",
  estimate: "12~18분",
  goal: "소포 S-03이 왜 전달되지 않았는지 기록으로 확인하자.",
  intro: [{ title: "03:00, 편의점",
    lines: ["편의점은 환하고 손님은 없다. 카운터 위에는 막 데운 컵수프 하나와, 수취인 칸이 빈 소포 안내가 놓여 있다.",
      "소라: “분실은 아니야. 여기 있어. 다만 ‘누구 거냐’에서 일이 멈췄어.”", "두두가 보낸 메시지에는 ‘내가 받아 갈게’라는 문장만 남아 있다."],
    quote: "물품 원본 안내는 새벽 편의점 보관소로. 보관번호 0300. 발신: 산타 작업실." }],
  scenes: scenes({ north: "출입문 쪽", east: "진열대 쪽", south: "취식대 쪽", west: "직원 구역 쪽" }),
  ...places("ep03", {
    north: [
      ["door", "출입문", { lines: ["출입문 옆에 방문자 안내 인계 패널이 있다. 현장 수령 확인 번호 네 자리를 넣는다."],
        widget: { kind: "code", puzzleId: "p5", length: 4 }, exit: { unlocked: ["현장 수령 확인이 끝났다. 문이 열려 있다."] } }],
      ["parcel", "택배함", { lines: ["출입문 옆 택배함. 안은 비어 있다.", "문 안쪽에 보관대장 한 장과 찢어진 라벨 조각이 붙어 있다."], after: ["비어 있는 택배함. 대장과 라벨 조각은 챙겼다."] }],
      ["hours", "영업 안내", { lines: ["‘24시간 영업’.", "벽시계는 03:00을 가리킨다. 그냥 지금 시각이다."] }],
    ],
    east: [
      ["receipt", "영수증", { lines: ["계산대에 영수증 한 장이 놓여 있다. 번호는 R-31."], quotes: ["관리번호 확인용 / 구매 순서: 우유 → 샌드위치 → 컵수프 → 생수"] }],
      ["shelf", "진열대", { lines: ["진열대 가격표 옆에 품목 관리 숫자가 적혀 있다."], quotes: ["직원 서랍: 영수증의 구매 순서대로 관리 숫자 입력"],
        table: { caption: "품목 관리 숫자", head: ["품목", "숫자"], rows: [["우유", "5"], ["샌드위치", "2"], ["컵수프", "8"], ["생수", "1"]] } }],
      ["drawer", "직원 서랍", { lines: ["계산대 아래의 직원 서랍. 네 자리 숫자 자물쇠가 달려 있다."], after: ["서랍이 열려 있다. 안에 있던 것은 모두 챙겼다."],
        widget: { kind: "code", puzzleId: "p1", length: 4 } }],
    ],
    south: [
      ["table", "취식대", { lines: ["따뜻한 컵수프가 놓여 있다. ‘드시기 전에 한 번 저어 주세요.’", "소라: “그건 단서 아니고 야식이야. 식기 전에 먹어도 돼.”"] }],
      ["statements", "진술 카드", { lines: ["이 소포와 관련된 세 사람의 진술. 눌러서 들어 보자."], widget: { kind: "statements" } }],
      ["coupon", "선결제 보관함", { lines: ["계산대 옆 선결제 보관함. 반쪽짜리 쿠폰 한 장이 꽂혀 있다."], after: ["선결제 보관함. 쿠폰은 챙겼다."] }],
    ],
    west: [
      ["storage", "직원 보관함", { lines: ["직원 보관함. 소라의 확인 없이는 열 수 없다."], afterWhen: { solved: "p2" },
        after: ["소라가 열어 준 직원 보관함. 소포 S-03이 봉인된 채 들어 있다. 함께 있던 서류는 수첩에 넣어 두었다."] }],
      ["label", "라벨 복원판", { lines: ["훼손된 라벨을 맞춰 보는 복원판. 조각을 모두 올리면 받는 사람과 보관 분류를 확인할 수 있다."],
        after: ["복원판 위에서 라벨이 한 장으로 이어졌다."],
        widget: { kind: "choice", puzzleId: "p2", submit: "라벨 확인", wrong: "두 조각을 이어 읽은 내용과 맞지 않아.", pieces: ["ep03_item_label_a", "ep03_item_label_b"], fields: [
          { id: "recipient", label: "받는 사람", options: [{ id: "dudu", label: "두두" }, { id: "first", label: "처음 온 사람" }, { id: "santa", label: "산타" }] },
          { id: "category", label: "보관 분류", options: [{ id: "return", label: "반품" }, { id: "welcome", label: "환영" }, { id: "discard", label: "폐기" }] }] } }],
      ["terminal", "조회 단말", { lines: ["영수증 조회 단말. 쿠폰을 대면 번호가 일치하는 결제 기록을 찾아 준다.", "직원 단말이라 소라가 허락해야 쓸 수 있다."],
        afterWhen: { solved: "p3" }, after: ["단말에 결제 기록이 떠 있다. 수첩에서 다시 읽을 수 있다."] }],
    ],
  }, BOXES),
  suspects: [
    person("sora", "S-03은 수취인을 확인할 수 없어 직원 보관으로 돌렸어. 내 서명도 있어."),
    person("suspect_dudu", "내가 받아 간 건 D-11 간식 꾸러미야. S-03은 손대지 않았어."),
    person("naru", "W-06 안의 안내를 전달했어. 이 가게 소포를 가져가진 않았고."),
  ],
  deduction: { question: "S-03을 직원 보관함으로 옮긴 사람과 이유는?", reasonLabel: "옮긴 이유",
    wrong: "선택한 기록과 이유로는 설명이 맞지 않아. 소포 번호와 봉인, 기록에 적힌 사유를 다시 보자.",
    reasons: [{ id: "gift", label: "개인 선물로 가져가려고" }, { id: "hold", label: "수취인 확인을 위한 임시 보관" }, { id: "expired", label: "유통기한이 지나서" }] },
  exitLocked: "소포가 옮겨진 경위를 먼저 정리해 주세요",
  leaveNotice: "아직 조사하지 않은 흔적이 있어요. 지금 나가도 사건 해결은 완료돼요.",
  hintTopics: { p1: "직원 서랍", p2: "라벨 복원판", p3: "숨은 흔적", p4: "최종 추리", p5: "출입문" },
};
