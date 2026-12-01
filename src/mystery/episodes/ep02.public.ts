// EP.02 — what the screens show (docs/plan-mystery-season1.md §5).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[6, 29.3, 38.8, 78.7], [42.8, 34.9, 70.2, 60.3], [78.2, 38.7, 92.2, 59.7]],
  east: [[7.8, 36.8, 33.6, 58.4], [42, 28.7, 58.2, 62.7], [70, 33.3, 91, 62.7]],
  south: [[7.5, 34.4, 29, 62], [35.7, 34.1, 61.2, 60], [67.5, 37.3, 93.8, 62]],
  west: [[9.5, 30, 32, 69.1], [42.8, 33.1, 59.2, 62.7], [69, 37.3, 90.3, 61.1]],
};

const LEAVE = "아직 조사하지 않은 흔적이 있어요. 지금 나가도 사건 해결은 완료돼요.";
export const EP02: EpisodePublic = {
  episodeId: "ep02",
  number: "EP.02",
  title: "마지막 지하철",
  tagline: "운행이 끝난 마지막 열차. 접수증의 소포를 누가, 어디로 옮겼는지 밝혀라.",
  estimate: "12~18분",
  goal: "소포 W-06의 마지막 이동 기록을 확인하자.",
  intro: [{ title: "23:40, 예굼역",
    lines: ["역에 도착했을 때 마지막 열차는 이미 운행을 마친 뒤다. 역무원 나루는 접수증의 소포가 이 객실로 옮겨졌다고 말한다.",
      "나루: “운행은 끝났어. 찾을 물건이 있는 사람까지 끝난 건 아니고.”", "모모가 보내 준 물품 사진에는 여섯 칸짜리 별 표시가 보인다."],
    quote: "예굼역 / 보관물 W-06 / 최종 확인 23:40." }],
  scenes: scenes({ north: "객실 문 쪽", east: "시계와 단말 쪽", south: "좌석 쪽", west: "보관함 쪽" }),
  ...places("ep02", {
    north: [
      ["door", "객실 출입문", { lines: ["객실 출입문 옆에 ‘인계 완료’ 패널이 있다. 인계 완료 번호 네 자리를 넣으면 나루가 밖에서 문을 열어 준다."],
        widget: { kind: "code", puzzleId: "p5", length: 4 }, exit: { unlocked: ["인계가 끝났다. 나루가 문을 열어 두었다."] } }],
      ["display", "역 안내 화면", { lines: ["문 위 안내 화면에 역 기준 시각이 떠 있다.", "화면 아래에는 ‘객실 시계와 별개로 표시됩니다’라고 적혀 있다."], quotes: ["역 기준 시각 23:40"] }],
      ["route", "노선 카드", { lines: ["문 옆에 꽂힌 노선 카드. 역마다 승무원 보관함의 구역과 칸이 적혀 있다."],
        table: { caption: "역별 보관칸", head: ["역", "보관칸"], rows: [["솔빛", "A-2"], ["예굼", "B-4"], ["달숲", "C-1"]] } }],
    ],
    east: [
      ["clock", "객실 시계", { lines: ["객실 벽의 디지털 시계.", "날짜는 오늘, 같은 날이다."], quotes: ["객실 시각 23:36"] }],
      ["service", "점검표", { lines: ["시계 아래에 점검표가 붙어 있다."], quotes: ["객실 시계는 역 기준보다 4분 느림"] }],
      ["terminal", "기록 단말", { lines: ["분실물 발견 기록을 여는 단말. 화면에 입력 칸이 떠 있다."], quotes: ["발견 시각을 역 기준으로 보정해 네 자리로 입력 (시·분)"],
        after: ["단말에 발견 기록이 열려 있다. 수첩에서 다시 읽을 수 있다."], widget: { kind: "code", puzzleId: "p1", length: 4 } }],
    ],
    south: [
      ["seat", "빈 좌석", { lines: ["좌석 2. 아무것도 놓여 있지 않다.", "손잡이에 분실물 고리 태그가 걸려 있다."], quotes: ["W-06"] }],
      ["statements", "진술 카드", { lines: ["이 소포와 관련된 세 사람의 진술. 눌러서 들어 보자."], widget: { kind: "statements" } }],
      ["envelope", "좌석 틈", { lines: ["좌석 틈에 찢긴 봉투 조각이 끼어 있다."], after: ["좌석 틈에는 이제 아무것도 없다."] }],
    ],
    west: [
      ["locker", "승무원 보관함", { lines: ["객실 끝의 승무원 보관함. 구역 문자와 칸 번호를 골라야 열린다."], after: ["보관함이 열려 있다. 안에 있던 것은 모두 챙겼다."],
        widget: { kind: "choice", puzzleId: "p2", submit: "보관함 열기", wrong: "그 칸은 열리지 않아. 접수 역과 노선 카드를 다시 보자.", fields: [
          { id: "zone", label: "구역 문자", options: [{ id: "A", label: "A" }, { id: "B", label: "B" }, { id: "C", label: "C" }] },
          { id: "slot", label: "칸 번호", options: [{ id: "1", label: "1" }, { id: "2", label: "2" }, { id: "4", label: "4" }] }] } }],
      ["tag", "보관 안내", { lines: ["보관함 문에 안내가 붙어 있다."], quotes: ["접수 역의 구역 문자와 칸 번호를 선택"] }],
      ["notice", "접수증", { lines: ["모모에게서 받은 접수증을 다시 펼쳐 본다.", "봉투 겉면의 여섯 칸짜리 별 표시가 눈에 들어온다."], quotes: ["접수 역: 예굼 / 보관물 W-06 / 최종 확인 23:40"] }],
    ],
  }, BOXES),
  suspects: [
    person("naru", "기준 시각 23:40에 내가 소포를 보관함으로 옮겼어. 접수표도 썼고."),
    person("suspect_bori", "22:50에 빈 포장 상자를 역에 맡겼어. 접수 번호는 B-02였어."),
    person("suspect_momo", "W-06 접수증을 갖고 있었지만, 오늘 소포를 직접 만지지는 않았어."),
  ],
  deduction: { question: "W-06을 마지막으로 보관함에 옮긴 사람은?", wrong: "선택한 기록으로는 그 사람의 행동을 설명하기 어려워. 물품 번호와 봉인을 다시 보자." },
  exitLocked: "인계 기록 정리를 먼저 마쳐 주세요",
  leaveNotice: LEAVE,
  hintTopics: { p1: "기록 단말", p2: "승무원 보관함", p3: "숨은 흔적", p4: "최종 추리", p5: "출입문" },
};
