// EP.04 — what the screens show (docs/plan-mystery-season1.md §7).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[5.2, 24.4, 33.5, 74], [37.6, 27.7, 61.2, 61.6], [65.2, 41.3, 96.8, 74.7]],
  east: [[6.2, 34.4, 33.8, 74.7], [40, 27.7, 60.2, 61.6], [68.5, 33.6, 92.5, 74.9]],
  south: [[6.2, 33.3, 33.5, 60.3], [39, 34, 61, 66], [66, 32.4, 95.2, 74.4]],
  west: [[6.2, 42.4, 32.2, 63.7], [37.2, 39.3, 65, 66], [71.2, 40, 94.5, 64.3]],
};

const DESTINATIONS = [{ id: "room", label: "예굼방" }, { id: "station", label: "예굼역" }, { id: "store", label: "새벽 편의점" }];
export const EP04: EpisodePublic = {
  episodeId: "ep04",
  number: "EP.04",
  title: "산타의 비밀 작업실",
  tagline: "선물은 하나도 없어지지 않았는데, 배달 결과는 전부 틀렸다.",
  estimate: "15~22분",
  goal: "라벨이 왜 전부 틀렸는지 찾아 바로잡자.",
  intro: [{ title: "14:00, 산타의 작업실",
    lines: ["연말 준비가 한창인 작업실. 오전에 행사 물품 여섯 묶음을 이곳으로 모았다.",
      "산타: “선물은 다 있는데 받을 사람이 전부 틀렸어. 이건 신기록이긴 해.”",
      "자동 분류대 위의 선물은 모두 엉뚱한 수령지 칸에 놓여 있다. 누군가 라벨을 바꿔치기했다는 소문이 돈다."],
    quote: "상자는 여섯 개, 라벨도 여섯 개, 틀린 것도 여섯 개." }],
  scenes: scenes({ north: "분류대 쪽", east: "출력 장치 쪽", south: "이름표 작업대 쪽", west: "보관 선반 쪽" }),
  ...places("ep04", {
    north: [
      ["exit", "출고 승인 패널", { lines: ["작업실 출구 옆의 출고 승인 패널. 출고 확인 번호 네 자리를 넣는다."],
        widget: { kind: "code", puzzleId: "p5", length: 4 }, exit: { unlocked: ["정정 출고가 승인됐다. 문이 열려 있다."] } }],
      ["board", "최종 수령지 표", { lines: ["분류대 위 벽에 손글씨 표가 붙어 있다."],
        table: { caption: "최종 수령지", head: ["상자", "최종 수령지"], rows: [["★ 별 상자", "예굼방"], ["☾ 달 상자", "예굼역"], ["♥ 하트 상자", "새벽 편의점"]] } }],
      ["boxes", "상자 분류대", { lines: ["분류대 위에 별·달·하트 표시가 붙은 대표 상자 세 개가 있다. 각 상자를 최종 수령지 칸에 다시 놓자.", "나머지 세 상자는 같은 기준으로 한꺼번에 정정된다."],
        after: ["세 상자가 제자리에 놓였다. 나머지 세 상자도 함께 정정됐다."],
        widget: { kind: "choice", puzzleId: "p1", submit: "배치 확인", wrong: "최종 수령지 표와 일치하지 않는 상자가 있어.", fields: [
          { id: "star", label: "★ 별 상자", options: DESTINATIONS }, { id: "moon", label: "☾ 달 상자", options: DESTINATIONS }, { id: "heart", label: "♥ 하트 상자", options: DESTINATIONS }] } }],
    ],
    east: [
      ["printer", "출력 장치", { lines: ["라벨 출력 장치. 기록 덮개가 잠겨 있고, 작은 열쇠 구멍이 보인다."], afterWhen: { evidence: "ep04_c2" },
        after: ["기록 덮개가 열려 있다. 출력 기록은 수첩에 넣어 두었다."] }],
      ["order", "포장 지시서", { lines: ["출력 장치 옆에 포장 지시서가 붙어 있다."], after: ["포장 지시서는 수첩에 넣어 두었다."] }],
      ["tools", "공구함", { lines: ["세 자리 숫자 자물쇠가 달린 공구함. 뚜껑에 메모가 붙어 있다."], quotes: ["고리 → 종 → 양말"], after: ["공구함이 열려 있다."],
        widget: { kind: "code", puzzleId: "p2", length: 3 } }],
    ],
    south: [
      ["statements", "진술 카드", { lines: ["작업실에 있던 세 사람의 진술. 눌러서 들어 보자."], widget: { kind: "statements" } }],
      ["prototype", "이름표 시제품", { lines: ["아무것도 적히지 않은 이름표 시제품. 이름 칸이 비어 있다.", "보리: “이번에는 옮긴 시각도 썼어. 내가 성장하는 속도보다 사건이 오는 속도가 빨라.”"] }],
      ["pattern", "이름표 작업대", { lines: ["작업대 위에 이름표 틀과 메모 뒷장이 놓여 있다."], after: ["작업대는 비어 있다. 틀과 뒷장은 챙겼다."] }],
    ],
    west: [
      ["symbols", "도구 라벨", { lines: ["도구 걸이마다 라벨이 붙어 있다."], table: { caption: "도구 라벨", head: ["도구", "숫자"], rows: [["고리", "6"], ["종", "1"], ["양말", "3"]] } }],
      ["archive", "보관 선반", { lines: ["선반에 낡은 기획서 사본이 꽂혀 있다."], after: ["기획서 사본은 수첩에 넣어 두었다."] }],
      ["pass", "출고 안내", { lines: ["출고 안내판. 상자 분류를 바로잡으면 출고 확인 카드가 발급된다."], afterWhen: { solved: "p1" },
        after: ["출고 확인 카드가 발급됐다. 수첩에서 읽을 수 있다."] }],
    ],
  }, BOXES),
  suspects: [
    person("santa", "최종 수령지 표는 내가 썼어. 우편 거점 표는 다른 종이야."),
    person("tori", "라벨은 내가 한 번에 출력했어. 화면에 제일 먼저 보이는 주소 열을 골랐지."),
    person("suspect_bori", "봉인 상자를 라벨 적힌 칸에 놨어. 이번엔 이동 기록도 남겼어."),
  ],
  deduction: { question: "잘못된 라벨이 만들어진 원인은?", reasonLabel: "원인",
    wrong: "선택한 기록과 원인으로는 설명이 맞지 않아. 지시서가 말한 기준과 실제로 출력한 기준을 다시 보자.",
    reasons: [{ id: "swap", label: "보리가 내용물을 교체" }, { id: "hub", label: "중간 배송 거점 열을 출력" }, { id: "fewer", label: "산타가 선물 개수를 줄임" }] },
  exitLocked: "라벨이 틀린 원인을 먼저 정리해 주세요",
  leaveNotice: "아직 조사하지 않은 흔적이 있어요. 지금 나가도 사건 해결은 완료돼요.",
  hintTopics: { p1: "상자 분류대", p2: "공구함", p3: "숨은 흔적", p4: "최종 추리", p5: "출고 승인" },
};
