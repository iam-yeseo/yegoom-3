// EP.08 — what the screens show (docs/plan-mystery-season2.md, EP.08).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[6, 17, 29, 59], [34, 26, 66, 56], [72, 27, 94, 60]],
  east: [[5, 19, 41, 59], [46, 32, 65, 61], [71, 33, 96, 57]],
  south: [[6, 22, 31, 60], [36, 44, 61, 61], [65, 27, 94, 59]],
  west: [[7, 21, 34, 61], [41, 27, 52, 61], [66, 29, 96, 61]],
};

const EYE = { low: "낮은 관람구", high: "위쪽 안내선", back: "무대 뒤(단추 자리)" } as const;
const DIRECTION = { left: "왼쪽", front: "정면", right: "오른쪽" } as const;
const LOW = { left: "둥근 창 안에 꽃집의 둥근 차양 끝이 걸린다.", front: "둥근 창 안이 빈 낮 하늘이다.", right: "둥근 창 안에 둥근 간판이 꼭 찬다. 7시 방향의 작은 홈까지 보인다." } as const;
const frames: Record<string, string> = {};
for (const eye of Object.keys(EYE) as (keyof typeof EYE)[]) for (const direction of Object.keys(DIRECTION) as (keyof typeof DIRECTION)[])
  frames[`${eye}|${direction}`] = eye === "low" ? LOW[direction] : eye === "high" ? "판의 위 테두리가 둥근 창 윗부분을 가린다. 숲 꼭대기만 보인다." : "숲 판의 뒷면과 토끼 손잡이만 보인다.";

export const EP08: EpisodePublic = {
  episodeId: "ep08",
  number: "EP.08",
  title: "달이 뜨지 않는 무대",
  tagline: "달토끼의 귀갓길인데, 상자에 달이 없다.",
  estimate: "15~20분",
  goal: "옛 포스터 속 숲 위에 떠 있던 달을 오늘의 작업대에서 다시 띄우자.",
  intro: [{ title: "시장 인형극장 연습 작업실",
    lines: ["단추가 뚜껑을 활짝 연 소품 상자를 가리킨다. “종이 숲, 토끼, 지붕. 이걸로 〈달토끼의 귀갓길〉을 하래요. 달토끼에서 달을 빼면 토끼의 야근인데요.”",
      "상자에는 달을 걸 고리도, 빠진 소품이 들어갈 자리도 없다. 작업대 앞 낮은 관람구로 들여다본 숲 뒤쪽에는 대낮의 하늘이 보인다.",
      "단추: “상자에 손전등까지 비춰 봤어요. 달이 있으면 이 정도는 반짝여 줘야 예의잖아요.”",
      "보리: “저 포스터, 달 한쪽이 깨져 있어. 소품이면 그 자국도 같이 남았겠네.”"],
    quote: "작업대 북쪽 끝이 무대 뒤편, 남쪽 끝이 관객석이다. 동쪽 창밖으로 시장 골목이 보인다." }],
  scenes: scenes({ north: "무대 뒤편 쪽", east: "골목 창 쪽", south: "관객석 쪽", west: "소품 상자 쪽" }),
  ...places("ep08", {
    north: [
      ["poster", "옛 포스터", { lines: ["첫 공연 장면을 사진으로 찍어 인쇄한 옛 포스터. 녹슨 못 구멍이 원래 붙어 있던 자리를 알려 준다."],
        table: { caption: "포스터 자세히 보기", head: ["볼 곳", "보이는 것"], rows: [
          ["고사리 잎 끝", "덩굴 판의 끝을 덮고 있다"], ["덩굴 끝", "나무 판의 밑동을 덮고 있다"],
          ["숲 위의 달", "둥근 보름달. 7시 방향 가장자리에 V자 홈, 3시 방향에 짧은 세로 이음새"]] } }],
      ["rack", "판 거치대", { lines: ["나무 판, 덩굴 판, 고사리 판. 세 판 모두 가운데쯤에 구멍이 뚫려 있다. 관객 쪽부터 한 장씩 꽂아 보자.", "판 앞면에는 공통 별 스티커가 있어 앞뒤를 헷갈릴 일은 없다."],
        after: ["세 판이 받침에 꽂혀 있다. 낮은 관람구에서 둥근 창을 확인했다."],
        widget: { kind: "order", puzzleId: "p1", slots: ["앞", "가운데", "뒤"], submit: "꽂고 관람구로 확인", wrong: "잎 끝이 끊겨 보이는 건 다른 판 뒤에 숨은 쪽이야.",
          cards: [{ id: "tree", label: "나무 판" }, { id: "fern", label: "고사리 판" }, { id: "vine", label: "덩굴 판" }] } }],
      ["tags", "받침 설명", { lines: ["받침대에 붙은 설명. 화살표가 관객에서 숲 쪽을 가리키고, 슬롯 세 칸에 앞·가운데·뒤가 적혀 있다."],
        quotes: ["관객 → 숲 / 앞 · 가운데 · 뒤, 한 칸에 한 판"] }],
    ],
    east: [
      ["window", "창밖 둥근 것들", { lines: ["창밖에 둥근 물건이 셋 보인다. 하나씩 확대해 보자."],
        table: { caption: "창밖 후보", head: ["후보", "7시 방향", "3시 방향"], rows: [
          ["꽃집 둥근 차양 장식", "V자 홈", "이음새 없음"], ["극장 벽시계 외곽", "매끈함", "짧은 세로 이음새"], ["빵집 원형 간판", "가까이 가서 봐야 보인다", "가까이 가서 봐야 보인다"]] } }],
      ["sign", "빵집 간판", { lines: ["창 바로 건너 빵집의 둥근 간판. 가장자리를 확대했다.", "7시 방향 아래 귀퉁이에 오래전 깨진 V자 홈이 있다. 3시 방향에는 테를 고쳐 단 짧은 세로 이음새가 남아 있다."] }],
      ["compare", "윤곽 대조판", { lines: ["포스터 속 달의 투명 윤곽을 후보 위에 같은 배율로 얹어 보는 대조판. 달 가장자리의 표시를 짚고, 달이 된 물건을 고르자."],
        widget: { kind: "choice", puzzleId: "p2", submit: "윤곽 겹쳐 보기", wrong: "둥근 물건 셋이 다 비슷하지. 두 자국이 동시에 맞는 걸 찾아 보자.", fields: [
          { id: "marks", label: "달 가장자리에서 짚은 표시", options: [{ id: "v", label: "7시 V홈만" }, { id: "seam", label: "3시 이음새만" }, { id: "both", label: "7시 V홈과 3시 이음새" }] },
          { id: "origin", label: "달이 된 물건", options: [{ id: "flower", label: "꽃집 차양 장식" }, { id: "clock", label: "극장 벽시계" }, { id: "bakery", label: "빵집 간판" }] }] } }],
    ],
    south: [
      ["view", "관람구", { lines: ["작업대 남쪽 끝의 관람구. 어린 관객 높이에 낮은 구멍이 있고, 그 위로 어른 눈높이 안내선이 그어져 있다.",
        "옆에 붙은 옛 사진: 아이들이 낮은 구멍에 눈을 대고 있다. 관람구 높이는 고정이다."] }],
      ["turn", "무대 회전 밑판", { lines: ["무대 밑판을 왼쪽·정면·오른쪽 멈춤점으로 돌릴 수 있다. 어디서 볼지와 방향을 정하고 막을 올린다."],
        widget: { kind: "choice", puzzleId: "p5", submit: "이 시야로 시험하기", fields: [
          { id: "eye", label: "볼 자리", options: Object.entries(EYE).map(([id, label]) => ({ id, label })) },
          { id: "direction", label: "밑판 방향", options: Object.entries(DIRECTION).map(([id, label]) => ({ id, label })) }],
          preview: { fields: ["eye", "direction"], label: "지금 시야", frames } },
        exit: { confirm: "막 올리기", unlocked: ["단추: “관객 자리에서 먼저 확인해 주세요. 전 뒤에서 토끼를 움직일게요.”", "준비가 끝났다. 막을 올리면 조사가 끝난다."] } }],
      ["notes", "진술 메모", { lines: ["단추·빵집 주인·옛 관객의 이야기를 적은 메모. 눌러서 들어 보자."], widget: { kind: "statements" } }],
    ],
    west: [
      ["box", "소품 상자", { lines: ["모양대로 판 고정 홈 세 개, 토끼 주머니, 접이식 지붕. 상자 목록과 도면을 수첩에 옮겨 적었다."] }],
      ["seat", "접이식 발판", { lines: ["접이식 발판 밑에 종이 한 장이 끼어 있다. 공연 뒤에 쓴 짧은 메모의 앞부분이다."], after: ["발판 밑은 비었다. 첫 줄 카드는 가방에 넣었다."] }],
      ["guestbook", "낙서첩", { lines: ["어린 관객들이 남긴 낙서첩. 반으로 찢긴 장 세 개가 있다. 첫 줄 카드와 이어지는 뒷문장을 찾아 보자."],
        table: { caption: "찢긴 뒷문장", head: ["뒷문장", "남은 그림 반쪽"], rows: [["…내 뒤통수를 봤다", "둥근 뒷머리 선, 꼬인 머리핀의 아래쪽"], ["…포스터를 접었다", "접힌 종이 모서리"], ["…토끼를 옮겼다", "토끼 귀 한쪽"]] },
        widget: { kind: "choice", puzzleId: "p3", submit: "맞대 보기", wrong: "반쪽 그림에 머리핀이 남아 있어. 맞은편 선도 이어질까?", pieces: ["ep08_item_firstline"], fields: [
          { id: "half", label: "첫 줄에 이어 붙일 뒷문장", options: [{ id: "head", label: "내 뒤통수를 봤다" }, { id: "poster", label: "포스터를 접었다" }, { id: "rabbit", label: "토끼를 옮겼다" }] }] } }],
    ],
  }, BOXES),
  suspects: [
    person("danchu", "무대판 세 장 모두 상자 속 제 모양 홈에 꽂혀 있었어요. 달을 걸었을 실이나 고리는 못 찾았고요."),
    person("bakery_owner", "간판 아래쪽 한 귀퉁이가 오래전에 깨졌어. 테를 고쳐 달 때는 오른쪽에 짧은 이음새를 남겼지."),
    person("old_viewer", "막 앞에 앉으면 숲 위에 보름달이 떴어. 끝나고 벌떡 일어선 다음엔 하늘만 보였지."),
  ],
  deduction: { question: "옛 무대의 보름달은 무엇이었을까?", wrong: "가설과 두 기록이 서로 맞지 않아. 관객이 보는 구멍과 그 뒤에 올 물체를 짝지어 보자.",
    claims: [{ id: "painted", label: "종이판에 달을 그렸다" }, { id: "sign", label: "숲 사이로 빵집 간판을 보름달처럼 보이게 했다" }, { id: "clock", label: "토끼가 둥근 시계를 들었다" }] },
  exitLocked: "달의 정체를 먼저 입증해 주세요",
  leaveNotice: "아직 맞춰 보지 않은 낙서가 있어요. 지금 막을 올려도 사건 해결은 완료돼요.",
  hintTopics: { p1: "세 판 꽂기", p2: "윤곽 대조판", p3: "숨은 흔적", p4: "최종 추리", p5: "막 올리기" },
};
