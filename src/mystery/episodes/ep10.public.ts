// EP.10 — what the screens show (docs/plan-mystery-season2.md, EP.10).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[6, 25, 32, 59], [36, 30, 65, 79], [69, 29, 94, 57]],
  east: [[5, 34, 33, 58], [38, 33, 61, 56], [64, 35, 95, 61]],
  south: [[6, 30, 33, 57], [39, 32, 61, 55], [68, 31, 94, 56]],
  west: [[7, 29, 32, 57], [36, 31, 64, 58], [70, 26, 90, 59]],
};

const USES = [{ id: "sky", label: "밤하늘" }, { id: "stream", label: "개울" }, { id: "wall", label: "집 벽" }];
const HAND = [{ id: "pull", label: "당기기" }, { id: "release", label: "놓기" }, { id: "hold", label: "가만히 두기" }];
export const EP10: EpisodePublic = {
  episodeId: "ep10",
  number: "EP.10",
  title: "커튼 세 벌을 빤 날",
  tagline: "객석에 없던 어머니가 극 속의 개울을 움직였다.",
  estimate: "14~19분",
  goal: "첫 공연 날 가게를 지킨 어머니가 어떻게 둘째 막의 개울을 움직였는지 밝히자.",
  intro: [{ title: "시장 세탁소",
    lines: ["딸이 오래된 사진을 창가에 세운다. 앞줄에 어머니를 위해 비워 둔 의자가 보인다. 북쪽 작은 창은 예전 모습 그대로다.",
      "어머니는 다림질을 멈추고, 엄지와 새끼손가락 사이에 공중의 천 한 폭을 건 듯 손을 움직인다.",
      "딸: “내 옆자리는 막이 내릴 때까지 비어 있었어요. 엄마는 여기서 커튼을 세 벌이나 빨았다고 했고요.”",
      "어머니: “맞네. 그 세 벌 가운데 하나는 내 말을 아주 잘 들었지.”",
      "단추: “개울이 말을 들었다는 분은 처음 봐요. 손동작, 한 번만 천천히 다시 해 주실래요?”"] }],
  scenes: scenes({ north: "작은 창 쪽", east: "세탁물 걸이 쪽", south: "옛 객석 사진 쪽", west: "재봉대 쪽" }),
  ...places("ep10", {
    north: [
      ["window", "창 안쪽 낮은 줄", { lines: ["창 안쪽 아래에 낮은 줄이 걸려 있다. 고정 집게가 세 개, 좁은 간격 한 번과 넓은 간격 한 번으로 이어져 있다.", "창 바깥은 예전에 관객석이 있던 골목 쪽이다."] }],
      ["rehearsal", "재현대", { lines: ["둘째 막을 다시 해 보는 재현대. 어디서 볼지, 낮은 창에 어떤 천을 걸지, 토끼가 움직일 때 손잡이를 어떻게 할지 고른다."],
        widget: { kind: "choice", puzzleId: "p5", submit: "이 장면 재현하기", fields: [
          { id: "view", label: "설 자리", options: [{ id: "seats", label: "객석" }, { id: "inside", label: "가게 안쪽" }, { id: "stage", label: "무대 뒤(단추 자리)" }] },
          { id: "cloth", label: "낮은 창에 걸 천", options: [{ id: "star", label: "별 천" }, { id: "reed", label: "갈대 천" }, { id: "brick", label: "벽돌 천" }] },
          { id: "touch", label: "토끼 발이 물가에 닿을 때 손잡이", options: HAND },
          { id: "across", label: "토끼 발이 맞은편에 닿을 때 손잡이", options: HAND }] },
        exit: { confirm: "단추에게 이 장면 보여 주기", unlocked: ["둘째 막이 다시 움직였다. 단추에게 보여 주면 조사가 끝난다."] } }],
      ["cue", "옛 연습 카드", { lines: ["창틀 안쪽에 끼워 둔 옛 연습 카드."], quotes: ["2막 / 토끼 발이 물가에 닿으면 고리를 당기고, 반대편에 닿으면 놓기."] }],
    ],
    east: [
      ["rail", "천 세 폭", { lines: ["걸이에 걸린 천 세 폭. 앞뒤를 확대해 보았다. 색 말고도 무늬와 고정점이 다르다."],
        table: { caption: "천 자세히 보기", head: ["천", "무늬", "위쪽 고정점", "그 밖의 것"], rows: [
          ["별 천", "머리 위 별", "양끝 묶음끈 2개", "—"],
          ["갈대 천", "갈대와 낮은 풀", "집게 자국 3개 (좁게 한 번, 넓게 한 번)", "오른쪽 안감에 당김 고리 1개"],
          ["벽돌 천", "벽돌", "모서리 고리 4개", "—"]] } }],
      ["tags", "세탁표", { lines: ["보관된 옛 세탁표."], quotes: ["공연 전날 세 벌 세탁. 별막, 개울, 벽돌막. 말린 뒤 용도에 맞춰 되돌려 주세요."] }],
      ["sorter", "세탁물 분류대", { lines: ["천마다 무대 용도 라벨을 달고, 개울 천을 걸 자리를 정하는 분류대."],
        after: ["세 천이 제 용도로 돌아갔다. 개울 천의 자리는 수첩에 적었다."],
        widget: { kind: "choice", puzzleId: "p1", submit: "라벨 달기", wrong: "세탁표의 용도와 천의 무늬를 다시 맞춰 보자.", fields: [
          { id: "star", label: "별 천의 용도", options: USES }, { id: "reed", label: "갈대 천의 용도", options: USES }, { id: "brick", label: "벽돌 천의 용도", options: USES },
          { id: "line", label: "개울 천을 걸 자리", options: [{ id: "low", label: "낮은 창줄 (집게 3)" }, { id: "ceiling", label: "천장 (끈 2)" }, { id: "back", label: "뒤판 (고리 4)" }] }] } }],
    ],
    south: [
      ["statements", "진술 카드", { lines: ["질문 카드: ‘누가 어디서 무엇을 움직였나?’ 세 사람의 이야기를 들어 보자."], widget: { kind: "statements" } }],
      ["seats", "딸의 객석 사진", { lines: ["딸이 객석에서 찍힌 사진. 딸 옆 의자와 창이 한 프레임에 있지만, 창 안쪽에 있던 사람은 천과 창틀에 가려 보이지 않는다. 수첩에 적었다."] }],
      ["fish", "종이 물고기 그림", { lines: ["딸이 어릴 적 그린 ‘종이 물고기’ 그림.", "꼬리의 윗조각이 접혀 있고, 배 쪽 지느러미는 하나뿐이다. 양쪽이 조금 비대칭이다."] }],
    ],
    west: [
      ["proof", "2막 인화지", { lines: ["둘째 막을 찍은 인화지. 확대해 볼 곳을 고르고, 거기 보이는 소매 무늬를 적어 보자."],
        widget: { kind: "choice", puzzleId: "p2", submit: "확대 결과 적기", wrong: "그 부분과 그 소매로는 개울을 움직인 손이 설명되지 않아.", fields: [
          { id: "spot", label: "손이 움직인 부분", options: [
            { id: "chair", label: "빈 의자 등판", note: "확대: 체크무늬 등받이. 손은 보이지 않는다." },
            { id: "handle", label: "창손잡이", note: "확대: 오른쪽 창틀 안에서 천 고리를 쥔 손목. 소매에 네 잎 꽃 자수, 그중 한 잎에만 빗금." },
            { id: "ceiling", label: "무대 천장", note: "확대: 별 천의 묶음끈 두 개. 손은 보이지 않는다." }] },
          { id: "sleeve", label: "소매 무늬", options: [{ id: "flower", label: "한 잎 빗금 꽃" }, { id: "moon", label: "반달과 세 점" }, { id: "leaf", label: "나뭇잎 줄무늬" }] }] } }],
      ["cuffs", "소매 견본 사진", { lines: ["그날 있던 세 사람의 옷 견본 사진."],
        table: { caption: "소매 견본", head: ["사람", "소매 무늬"], rows: [["어머니", "네 잎 꽃. 한 잎만 빗금으로 덧기움"], ["딸", "반달과 세 점"], ["옛 무대 담당", "나뭇잎 줄무늬"]] } }],
      ["pocket", "개울 천 보관 주머니", { lines: ["개울 천 보관 주머니에 물고기 자수 세 마리가 달려 있다. 그림 속 물고기와 같은 것을 찾아 덧천을 들춰 보자."],
        table: { caption: "물고기 자수", head: ["자리", "접힌 꼬리", "배지느러미"], rows: [["왼쪽", "아랫조각", "하나"], ["가운데", "윗조각", "하나"], ["오른쪽", "윗조각", "둘"]] },
        widget: { kind: "choice", puzzleId: "p3", submit: "덧천 들춰 보기", wrong: "그 물고기는 그림과 달라. 실밥도 천도 그대로니 다시 골라 보자.", fields: [
          { id: "fish", label: "그림과 같은 물고기", options: [{ id: "left", label: "왼쪽 물고기" }, { id: "middle", label: "가운데 물고기" }, { id: "right", label: "오른쪽 물고기" }] }] } }],
    ],
  }, BOXES),
  suspects: [
    person("laundry_owner", "세 벌은 공연 전날 빨았어. 공연 날에도 가게를 비우지는 않았지. 한 발은 늘 계산대 쪽을 향하고 있었어.", "첫 공연 날 가게를 지킨 어머니"),
    person("laundry_daughter", "엄마 옆에 앉고 싶어서 내 왼편을 비워 뒀어요. 사진 속 등받이의 체크무늬가 끝까지 그대로 보여요."),
    person("danchu", "연습 카드에는 2막 때 개울을 건너라고 적혀 있어요. 이렇게 큰 천을 인형을 든 손으로 함께 당길 수는 없겠는데요?"),
  ],
  deduction: { question: "둘째 막의 개울은 누가 어디서 흔들었을까?", wrong: "결론과 두 기록이 서로 맞지 않아. 어디서 개울을 움직였는지와 누가 손잡이를 잡았는지를 한 장씩 골라 줘.",
    claims: [{ id: "fan", label: "딸이 객석에서 부채질했다" }, { id: "mother", label: "어머니가 가게 안 창에서 개울 천 고리를 당겼다" }, { id: "stagehand", label: "옛 무대 담당자가 인형과 천을 함께 흔들었다" }] },
  exitLocked: "개울을 누가 어떻게 움직였는지 먼저 밝혀 주세요",
  leaveNotice: "아직 들춰 보지 않은 자수가 있어요. 지금 보여 줘도 사건 해결은 완료돼요.",
  hintTopics: { p1: "세탁물 돌려주기", p2: "손목의 증인", p3: "숨은 흔적", p4: "최종 추리", p5: "둘째 막 재현" },
};
