// EP.07 — what the screens show (docs/plan-mystery-season2.md, EP.07).
import { person, places, scenes, type Boxes, type EpisodePublic } from "./types";

/** Where the three things of each wall sit in its picture: left, top, right, bottom, in % of the picture. */
const BOXES: Boxes = {
  north: [[11, 17, 28, 78], [38, 25, 56, 79], [64, 36, 93, 78]],
  east: [[6, 28, 33, 64], [37, 30, 65, 60], [69, 34, 96, 62]],
  south: [[6, 26, 32, 70], [37, 26, 65, 70], [71, 24, 91, 68]],
  west: [[7, 28, 34, 58], [39, 34, 56, 70], [60, 33, 94, 56]],
};

const FRAMES = [{ id: "1", label: "①" }, { id: "2", label: "②" }, { id: "3", label: "③" }, { id: "4", label: "④" }];
const LATCH = { folded: "덧문을 접은 걸쇠", middle: "가운데 걸쇠", wall: "벽 쪽 걸쇠" } as const;
const SIGNAL = { rabbit: "토끼 브이", fox: "여우 브이", empty: "빈 창" } as const;
const MIRROR = { folded: "두 사람 사이에 나무판만 보인다.", wall: "두 사람 사이 은색 테두리 안에 천장 조명이 비친다." } as const;
const SEEN = {
  rabbit: "두 사람 사이 은색 테두리 안에 좌우가 뒤집힌 ‘영업 중’ 팻말과 작은 브이 손. 손목에 반달 바느질, 실 끝 매듭 둘.",
  fox: "두 사람 사이 은색 테두리 안에 뒤집힌 팻말과 브이 손. 손목에 반달 바느질, 실 끝 매듭 하나.",
  empty: "두 사람 사이 은색 테두리 안에 뒤집힌 팻말과 텅 빈 인형극 창.",
} as const;
const frames: Record<string, string> = {};
for (const latch of Object.keys(LATCH) as (keyof typeof LATCH)[]) for (const signal of Object.keys(SIGNAL) as (keyof typeof SIGNAL)[])
  frames[`${latch}|${signal}`] = latch === "middle" ? SEEN[signal] : MIRROR[latch];

export const EP07: EpisodePublic = {
  episodeId: "ep07",
  number: "EP.07",
  title: "네 번째 컷의 손님",
  tagline: "둘이 찍은 네 컷 사진, 마지막 컷에만 작은 손이 하나 더 있다.",
  estimate: "12~18분",
  goal: "셋째 컷과 넷째 컷 사이에 달라진 것을 찾아, 낯선 손이 찍힌 사진을 다시 찍자.",
  intro: [
    { title: "일주일 뒤, 예굼방",
      lines: ["환영 행사 날 “저… 처음 왔는데요”라고 말하던 손님이 이번에는 곧장 모모에게 걸어온다.",
        "손님: “저, 이번엔 물어볼 게 있어서 왔어요.”",
        "식탁에 펼친 건 시장 사진관에서 두두와 나란히 찍은 네 컷 사진. 첫 세 컷에서 두 사람 사이로 보이는 건 나무판뿐인데, 마지막 컷의 같은 자리에 작은 브이와 뒤집힌 글씨가 함께 들어와 있다."] },
    { title: "시장 사진관",
      lines: ["손님: “혼자 봤을 때는 조금 무서웠어요. 둘이서 보니까 두두가 호빵 먹는 것만 보여서요. 세 번째 사람 눈이 필요해요.”",
        "두두: “내 손은 내가 보증해. 그때 두 손 다 호빵 근무 중이었어.”",
        "보리: “손목에 반달이 달렸네. 무늬인지, 구멍을 기운 건지 실 끝을 봐.”"],
      quote: "카메라는 북쪽에서 남쪽의 두 의자를 찍는다. 동쪽 창은 골목 건너 인형극 창을 향한다." },
  ],
  scenes: scenes({ north: "카메라 쪽", east: "골목 창 쪽", south: "촬영 의자 쪽", west: "전달구 쪽" }),
  ...places("ep07", {
    north: [
      ["strip", "네 컷 원본", { lines: ["손님이 가져온 네 컷 원본. 테두리에 촬영 순서 ①~④가 찍혀 있다. 연속된 두 컷과 그 사이에 달라진 것을 골라 보자."],
        table: { caption: "네 컷 원본 자세히 보기", head: ["컷", "두 사람", "두 사람 사이", "가장자리"], rows: [
          ["①", "손님과 두두, 호빵은 아직 통째", "나무판", "—"],
          ["②", "두두가 호빵을 들어 보인다", "나무판", "—"],
          ["③", "두두가 호빵을 반으로 갈라 보여 준다", "나무판", "오른쪽 끝에 사각 패치가 달린 소매 끝"],
          ["④", "두두가 두 손으로 반쪽씩 들고 있다", "작은 은색 테두리. 그 안에 글자 획 방향이 가게 팻말과 반대인 글씨, 작은 브이 손. 손목에 반달 모양 바느질, 실 끝 매듭 둘", "—"]] },
        after: ["덧문이 움직인 두 컷은 수첩에 적어 두었다."],
        widget: { kind: "choice", puzzleId: "p1", submit: "비교 결과 적기", wrong: "앞 컷에서 뭔가 움직이고, 바로 다음 컷에서 글씨가 나타나.", fields: [
          { id: "from", label: "앞 컷", options: FRAMES }, { id: "to", label: "바로 다음 컷", options: FRAMES },
          { id: "change", label: "두 컷 사이에 달라진 것", options: [{ id: "bun", label: "호빵의 크기" }, { id: "mirror", label: "거울 속 뒤집힌 글씨" }, { id: "steps", label: "바닥 발자국" }] }] } }],
      ["camera", "네 컷 카메라", { lines: ["북쪽 카메라. 덧문을 어느 걸쇠에 걸지, 창 건너 단추에게 어떤 신호를 보낼지 정하고 시험 촬영한다. 시험 컷은 몇 번이든 다시 찍을 수 있다."],
        widget: { kind: "choice", puzzleId: "p5", submit: "셔터 누르기", fields: [
          { id: "latch", label: "덧문을 걸 걸쇠", options: Object.entries(LATCH).map(([id, label]) => ({ id, label })) },
          { id: "signal", label: "창 건너 단추에게 보낼 신호", options: Object.entries(SIGNAL).map(([id, label]) => ({ id, label })) }],
          preview: { fields: ["latch", "signal"], label: "뷰파인더", frames } },
        exit: { confirm: "사진 인쇄해서 건네기", unlocked: ["재현 성공. 인화지가 천천히 나온다. 인쇄해서 건네면 조사가 끝난다."] } }],
      ["counter", "출력대", { lines: ["출력대 위에 두 장용 사진 봉투와 길쭉한 인화지가 있다. 봉투에 여분 인화지가 한 장 남아 있다."],
        after: ["출력대는 비어 있다. 여분 인화지는 가방에 넣었다."] }],
    ],
    east: [
      ["window", "골목 건너 인형극 창", { lines: ["창 너머 골목 건너에 인형극 창이 있다.", "창 왼쪽에는 ‘영업 중’ 팻말, 오른쪽에는 손인형이 올라오는 턱. 팻말의 글씨는 정방향이다."] }],
      ["sampler", "수선 견본 카드", { lines: ["인형극장이 사진관에 빌려준 세 인형의 수선 견본 카드. 손등과 손목을 확대한 사진이 붙어 있다."],
        table: { caption: "인형 손목 수선 견본", head: ["인형", "손목 바느질", "실 끝 매듭"], rows: [["곰", "엑스(X) 모양", "하나"], ["여우", "반달 모양", "하나"], ["토끼", "반달 모양", "둘"]] } }],
      ["match", "손 대조판", { lines: ["넷째 컷 속 손의 윤곽과 수선 흔적을 견본에 대 보는 대조판."],
        widget: { kind: "choice", puzzleId: "p2", submit: "대조 결과 적기", wrong: "반달을 기운 인형은 둘이야. 실이 끝나는 자리도 세어 보자.", fields: [
          { id: "doll", label: "손의 주인", options: [{ id: "bear", label: "곰" }, { id: "fox", label: "여우" }, { id: "rabbit", label: "토끼" }] },
          { id: "stitch", label: "손목 수선 흔적", options: [{ id: "x1", label: "엑스 · 한 매듭" }, { id: "moon1", label: "반달 · 한 매듭" }, { id: "moon2", label: "반달 · 두 매듭" }] }] } }],
    ],
    south: [
      ["bench", "촬영 의자", { lines: ["의자 두 개와 바닥에 표시된 원래 발 위치. 두 사람의 자리를 수첩에 적었다."] }],
      ["shutter", "덧문 걸쇠", { lines: ["촬영 의자 뒤 전시용 접이문. 뒷면이 거울이다. 걸쇠가 세 개 있어 어디에 거느냐에 따라 거울이 비추는 쪽이 바뀐다."],
        table: { caption: "걸쇠별 거울 시야(카메라 자리에서)", head: ["걸쇠", "거울에 비치는 것"], rows: [["접힘", "목판(나무판)"], ["가운데", "골목 건너 인형극 창"], ["벽 쪽", "천장"]] } }],
      ["badge", "작업 앞치마", { lines: ["사진관 주인의 작업 앞치마. 소매 끝에 사각 패치가 덧대어 있다. 사진 속 소매와 똑같다."] }],
    ],
    west: [
      ["statements", "진술 카드", { lines: ["사진을 찍던 날 그 자리에 있던 세 사람의 진술. 눌러서 들어 보자."], widget: { kind: "statements" } }],
      ["caseboard", "사건 수첩 받침", { lines: ["가설 하나와 증거 두 장을 내는 자리. 아래 [추리] 버튼으로 연다."],
        quotes: ["누구의 손인가? 그리고 그 손은 어떤 길로 사진에 들어왔나?"] }],
      ["gift", "작은 전달구", { lines: ["창구 맞은편 작은 전달구. 봉투 세 개가 꽂혀 있다. 여분 인화지를 넣을 봉투를 골라 보자."],
        table: { caption: "전달구의 봉투", head: ["봉투", "앞면 표기"], rows: [["다음 공연 포스터", "포스터 1장, 큰 세로형"], ["오늘 함께 찍은 사진", "기념사진 1장, 네 컷 세로형"], ["인화 주문", "주문서 1장, 작은 가로형"]] },
        widget: { kind: "choice", puzzleId: "p3", submit: "봉투에 넣고 펼쳐 보기", wrong: "종이 폭과 봉투 표기가 맞지 않아.", pieces: ["ep07_item_paper"], fields: [
          { id: "envelope", label: "여분 인화지를 넣을 봉투", options: [{ id: "poster", label: "다음 공연 포스터" }, { id: "photo", label: "오늘 함께 찍은 사진" }, { id: "order", label: "인화 주문" }] }] } }],
    ],
  }, BOXES),
  suspects: [
    person("guest", "셋째 컷까지 우리 뒤는 나무색이었어요. 마지막 사진에서만 우리 사이에 조그만 테두리가 생겼어요."),
    person("suspect_dudu", "호빵을 반으로 갈라 보여 준 게 셋째 컷. 넷째 컷은 두 손으로 반쪽씩 들고 있어. 증거는 팥이랑 야채야."),
    person("photo_owner", "촬영 중엔 옆에 붙어 있었어요. 셋째로 찰칵 한 뒤 덧문이 흔들려서 가운데 걸쇠에 걸었죠."),
  ],
  deduction: { question: "네 번째 컷의 손은 어떻게 사진에 들어왔을까?", wrong: "가설과 두 기록이 서로 맞지 않아. 손의 주인과 손이 찍힌 길을 한 번씩 입증해 보자.",
    claims: [{ id: "extra", label: "셔터 뒤에 손님이 한 명 더 서 있었다" }, { id: "mirror", label: "맞은편 토끼 인형이 덧문 거울에 비쳤다" }, { id: "dudu", label: "두두가 브이를 했다" }] },
  exitLocked: "손이 어떻게 찍혔는지 먼저 입증해 주세요",
  leaveNotice: "아직 펼쳐 보지 않은 봉투가 있어요. 지금 마쳐도 사건 해결은 완료돼요.",
  hintTopics: { p1: "네 컷 비교", p2: "손 대조판", p3: "숨은 흔적", p4: "최종 추리", p5: "재현 촬영" },
};
